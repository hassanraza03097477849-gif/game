import * as vscode from 'vscode';

export function activate(context: vscode.ExtensionContext) {
    const provider = new CheckersSidebarProvider(context.extensionUri);
    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider('checkers-sidebar.view', provider)
    );
}

class CheckersSidebarProvider implements vscode.WebviewViewProvider {
    constructor(private readonly _extensionUri: vscode.Uri) {}

    public resolveWebviewView(
        webviewView: vscode.WebviewView,
        context: vscode.WebviewViewResolveContext,
        _token: vscode.CancellationToken,
    ) {
        webviewView.webview.options = { enableScripts: true };
        webviewView.webview.html = this._getHtmlForWebview();
    }

    private _getHtmlForWebview() {
        return `<!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src *;">
            <title>Sidebar Checkers</title>
            <style>
                html, body {
                    height: 100vh; width: 100%; margin: 0; padding: 0; overflow: hidden;
                    background-color: var(--vscode-editor-background);
                    color: var(--vscode-editor-foreground);
                    font-family: var(--vscode-editor-font-family, Consolas, 'Courier New', monospace);
                    font-size: 13px; line-height: 1.5;
                }
                #app { width: 100%; height: 100%; padding: 10px 0; box-sizing: border-box; display: flex; flex-direction: column; }
                .code-line { display: flex; white-space: pre; padding: 0 10px; align-items: center; }
                .line-num { color: var(--vscode-editorLineNumber-foreground); min-width: 30px; text-align: right; margin-right: 15px; user-select: none; }
                .keyword { color: #569cd6; } .variable { color: #4fc1ff; } .punctuation { color: #d4d4d4; } .number { color: #b5cea8; }
                .comment { color: #6A9955; cursor: pointer; } .str-p1 { color: #ce9178; } .str-p2 { color: #9cdcfe; }
                
                .code-cell {
                    display: inline-block; width: 48px; text-align: center; cursor: pointer;
                    border-radius: 2px; transition: background 0.1s;
                }
                .code-cell:hover { background: var(--vscode-editor-hoverHighlightBackground, rgba(255,255,255,0.05)); }
                .code-cell.selected { background: var(--vscode-editor-selectionBackground); }
                .code-cell.valid-move { text-decoration: underline; text-decoration-color: #d7ba7d; text-decoration-style: dashed; }
                
                .stealth-input {
                    background: transparent; border: none; color: #ce9178; font-family: inherit;
                    font-size: inherit; width: 90px; outline: none; padding: 0;
                    border-bottom: 1px dotted rgba(255,255,255,0.2);
                }
            </style>
        </head>
        <body>
            <div id="app">
                <div class="code-line"><span class="line-num">1</span><span class="keyword">const</span> <span class="variable">socket_url</span> <span class="punctuation">=</span> <span class="punctuation">"</span><input type="text" id="server-ip" value="ws://localhost:3000" class="stealth-input" style="width:140px;"/><span class="punctuation">";</span></div>
                <div class="code-line"><span class="line-num">2</span><span class="keyword">const</span> <span class="variable">session_id</span> <span class="punctuation">=</span> <span class="punctuation">"</span><input type="text" id="room-id" value="dev_room_1" class="stealth-input" /><span class="punctuation">";</span> <span class="comment" id="connect-btn" title="Click to Connect">// init_socket()</span></div>
                <div class="code-line"><span class="line-num">3</span><span class="comment" id="status-msg">// status: disconnected</span></div>
                <div class="code-line"><span class="line-num">4</span></div>
                <div id="matrix-container"></div>
            </div>

            <script>
                let ws = null;
                let myRole = 0; 
                let board = [
                    [0, 2, 0, 2, 0, 2, 0, 2], [2, 0, 2, 0, 2, 0, 2, 0], [0, 2, 0, 2, 0, 2, 0, 2],
                    [0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0],
                    [1, 0, 1, 0, 1, 0, 1, 0], [0, 1, 0, 1, 0, 1, 0, 1], [1, 0, 1, 0, 1, 0, 1, 0]
                ];
                let turn = 1; let selected = null; let validMoves = []; let multiJumpPiece = false;

                document.getElementById('connect-btn').addEventListener('click', function() {
                    const roomId = document.getElementById('room-id').value;
                    const serverIp = document.getElementById('server-ip').value;
                    document.getElementById('status-msg').innerText = '// status: connecting...';
                    
                    ws = new WebSocket(serverIp);
                    
                    ws.onopen = function() {
                        ws.send(JSON.stringify({ type: 'join', room: roomId }));
                        document.getElementById('status-msg').innerText = '// status: connected | synced';
                    };

                    ws.onmessage = function(event) {
                        const data = JSON.parse(event.data);
                        if (data.type === 'role') { myRole = data.role; render(); } 
                        else if (data.type === 'state_update') {
                            board = data.board; turn = data.turn;
                            selected = null; validMoves = []; multiJumpPiece = false;
                            render();
                        }
                    };
                    ws.onclose = function() { document.getElementById('status-msg').innerText = '// status: connection lost'; myRole = 0; render(); };
                });

                function isOpponent(val) {
                    if (val === 0) return false;
                    if (turn === 1) return val === 2 || val === 4;
                    return turn === 2 ? (val === 1 || val === 3) : false;
                }
                function isOwnPiece(val) {
                    if (turn === 1) return val === 1 || val === 3;
                    return turn === 2 ? (val === 2 || val === 4) : false;
                }

                function getAvailableMoves(r, c, pieceVal) {
                    let moves = []; let jumps = []; let directions = [];
                    if (pieceVal === 1) directions = [[-1, -1], [-1, 1]];
                    if (pieceVal === 2) directions = [[1, -1], [1, 1]];
                    if (pieceVal === 3 || pieceVal === 4) directions = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

                    directions.forEach(function(dir) {
                        let dr = dir[0], dc = dir[1]; let nr = r + dr, nc = c + dc;
                        if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr][nc] === 0) moves.push({ r: nr, c: nc, isJump: false });
                        let jr = r + dr * 2, jc = c + dc * 2;
                        if (jr >= 0 && jr < 8 && jc >= 0 && jc < 8 && isOpponent(board[nr][nc]) && board[jr][jc] === 0) {
                            jumps.push({ r: jr, c: jc, isJump: true, capR: nr, capC: nc });
                        }
                    });
                    return { moves: moves, jumps: jumps };
                }

                function isValidMoveDest(r, c) { return validMoves.some(function(m) { return m.r === r && m.c === c; }); }

                function handleCellClick(r, c) {
                    if (myRole !== 0 && myRole !== turn) return; 
                    const cellVal = board[r][c];

                    if (multiJumpPiece) {
                        if (isValidMoveDest(r, c)) executeMove(r, c);
                        return;
                    }

                    if (isOwnPiece(cellVal)) {
                        let result = getAvailableMoves(r, c, cellVal);
                        selected = { r: r, c: c }; validMoves = result.moves.concat(result.jumps); render(); return;
                    }
                    if (selected && isValidMoveDest(r, c)) executeMove(r, c);
                }

                function executeMove(r, c) {
                    const move = validMoves.find(function(m) { return m.r === r && m.c === c; });
                    const piece = board[selected.r][selected.c];
                    
                    board[r][c] = piece; board[selected.r][selected.c] = 0;

                    let didJump = false;
                    if (move.isJump) { board[move.capR][move.capC] = 0; didJump = true; }

                    let becameKing = false;
                    if (piece === 1 && r === 0) { board[r][c] = 3; becameKing = true; }
                    if (piece === 2 && r === 7) { board[r][c] = 4; becameKing = true; }

                    if (didJump && !becameKing) {
                        let nextMoves = getAvailableMoves(r, c, piece);
                        if (nextMoves.jumps.length > 0) {
                            selected = { r: r, c: c }; validMoves = nextMoves.jumps; multiJumpPiece = true; render(); return;
                        }
                    }
                    endTurn();
                }

                function endTurn() {
                    selected = null; validMoves = []; multiJumpPiece = false;
                    turn = turn === 1 ? 2 : 1;
                    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'state_update', board: board, turn: turn }));
                    render();
                }

                function render() {
                    const container = document.getElementById('matrix-container');
                    let html = ''; let lineCount = 5;

                    html += '<div class="code-line"><span class="line-num">' + (lineCount++) + '</span><span class="keyword">const</span> <span class="variable">active_nodes</span> <span class="punctuation">=</span> <span class="punctuation">[</span></div>';

                    for(let r=0; r<8; r++) {
                        let rowHtml = '<div class="code-line"><span class="line-num">' + (lineCount++) + '</span>  <span class="punctuation">[</span> ';
                        for(let c=0; c<8; c++) {
                            let isPlayable = (r+c)%2 === 1;
                            let isSelected = selected && selected.r === r && selected.c === c;
                            let isValid = isValidMoveDest(r, c);
                            
                            let cellClasses = 'code-cell';
                            if(isSelected) cellClasses += ' selected';
                            if(isValid) cellClasses += ' valid-move';

                            let contentHtml = ''; let val = board[r][c];
                            if(val === 1) contentHtml = '<span class="str-p1">"LCL"</span>';
                            else if(val === 3) contentHtml = '<span class="str-p1">"LCL*"</span>';
                            else if(val === 2) contentHtml = '<span class="str-p2">"RMT"</span>';
                            else if(val === 4) contentHtml = '<span class="str-p2">"RMT*"</span>';
                            else if(isPlayable) contentHtml = '<span class="keyword">null</span>';
                            else contentHtml = '<span class="number">0</span>';

                            rowHtml += '<span class="' + cellClasses + '" data-r="' + r + '" data-c="' + c + '">' + contentHtml + '</span>';
                            if(c < 7) rowHtml += '<span class="punctuation">, </span>';
                        }
                        rowHtml += ' <span class="punctuation">]</span>';
                        if(r < 7) rowHtml += '<span class="punctuation">,</span>';
                        rowHtml += '</div>';
                        html += rowHtml;
                    }

                    html += '<div class="code-line"><span class="line-num">' + (lineCount++) + '</span><span class="punctuation">];</span></div>';
                    html += '<div class="code-line"><span class="line-num">' + (lineCount++) + '</span></div>';
                    
                    let turnStr = turn === 1 ? '<span class="str-p1">"LCL"</span>' : '<span class="str-p2">"RMT"</span>';
                    html += '<div class="code-line"><span class="line-num">' + (lineCount++) + '</span><span class="keyword">let</span> <span class="variable">current_process</span> <span class="punctuation">=</span> ' + turnStr + '<span class="punctuation">;</span></div>';

                    if (myRole !== 0) {
                        let roleStr = myRole === 1 ? '<span class="str-p1">"LCL"</span>' : '<span class="str-p2">"RMT"</span>';
                        html += '<div class="code-line"><span class="line-num">' + (lineCount++) + '</span><span class="keyword">let</span> <span class="variable">my_assignment</span> <span class="punctuation">=</span> ' + roleStr + '<span class="punctuation">;</span></div>';
                    }

                    if (multiJumpPiece) {
                        html += '<div class="code-line"><span class="line-num">' + (lineCount++) + '</span><span class="comment" id="yield-btn" title="Click to end turn">// resolve_chain() -> End Turn</span></div>';
                    }

                    container.innerHTML = html;

                    document.querySelectorAll('.code-cell').forEach(function(cell) {
                        cell.addEventListener('click', function(e) {
                            const target = e.currentTarget;
                            const r = parseInt(target.getAttribute('data-r'));
                            const c = parseInt(target.getAttribute('data-c'));
                            handleCellClick(r, c);
                        });
                    });

                    let yieldBtn = document.getElementById('yield-btn');
                    if(yieldBtn) yieldBtn.addEventListener('click', endTurn);
                }

                render();
            </script>
        </body>
        </html>`;
    }
}

export function deactivate() {}