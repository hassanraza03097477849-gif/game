const WebSocket = require('ws');
const port = process.env.PORT || 3000; 
const wss = new WebSocket.Server({ port: port });
const rooms = {};
const roomStates = {}; 

wss.on('connection', (ws) => {
    let currentRoom = null;

    ws.on('message', (message) => {
        const data = JSON.parse(message);

        if (data.type === 'join') {
            currentRoom = data.room;
            if (!rooms[currentRoom]) rooms[currentRoom] = [];
            rooms[currentRoom].push(ws);
            
            const role = rooms[currentRoom].length === 1 ? 1 : 2;
            ws.send(JSON.stringify({ type: 'role', role: role }));

            if (roomStates[currentRoom]) {
                ws.send(JSON.stringify({ 
                    type: 'state_update', 
                    board: roomStates[currentRoom].board, 
                    turn: roomStates[currentRoom].turn 
                }));
            }
        }

        if (data.type === 'state_update' && currentRoom) {
            roomStates[currentRoom] = { board: data.board, turn: data.turn };
            
            rooms[currentRoom].forEach(client => {
                if (client !== ws && client.readyState === WebSocket.OPEN) {
                    client.send(JSON.stringify(data));
                }
            });
        }
    });

    ws.on('close', () => {
        if (currentRoom && rooms[currentRoom]) {
            rooms[currentRoom] = rooms[currentRoom].filter(client => client !== ws);
        }
    });
});

console.log('Stealth WebSocket Server running on port 3000');