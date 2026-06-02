const WebSocket = require('ws');
const PORT = process.env.PORT || 8080;
const server = new WebSocket.Server({ port: PORT, host: '0.0.0.0' });
const rooms = {};

function genCode() { return Math.random().toString(36).slice(2, 8).toUpperCase(); }

server.on('connection', (ws) => {
    ws.room = null;

    ws.on('message', (raw) => {
        let msg;
        try { msg = JSON.parse(raw); } catch (e) { return; }
        switch (msg.type) {
            case 'create_room': {
                if (ws.room && rooms[ws.room]) { ws.send(JSON.stringify({ type: 'error', text: 'Ты уже в комнате' })); return; }
                const code = genCode();
                rooms[code] = { queueSize: msg.queueSize || 0, nextIdx: 0, done: 0, clients: [] };
                ws.room = code;
                rooms[code].clients.push(ws);
                ws.send(JSON.stringify({ type: 'room_created', code: code }));
                return;
            }
            case 'join_room': {
                const room = rooms[msg.code];
                if (!room) { ws.send(JSON.stringify({ type: 'error', text: 'Комната не найдена' })); return; }
                if (room.clients.indexOf(ws) !== -1) { ws.send(JSON.stringify({ type: 'error', text: 'Ты уже в комнате' })); return; }
                ws.room = msg.code;
                room.clients.push(ws);
                broadcast(msg.code, { type: 'user_joined', code: msg.code, users: room.clients.length });
                ws.send(JSON.stringify({ type: 'room_joined', code: msg.code, queueSize: room.queueSize, users: room.clients.length }));
                // send preview and start state if host already set them
                if (room._previewData) ws.send(JSON.stringify(room._previewData));
                if (room._started) ws.send(JSON.stringify({ type: 'start_draw' }));
                return;
            }
            case 'set_queue': {
                const r = rooms[ws.room];
                if (!r) return;
                r.queueSize = msg.size || 0;
                return;
            }
            case 'next_pixel': {
                const r = rooms[ws.room];
                if (!r) return;
                if (r.nextIdx >= r.queueSize) { ws.send(JSON.stringify({ type: 'no_pixels' })); return; }
                ws.send(JSON.stringify({ type: 'assign', index: r.nextIdx++ }));
                return;
            }
            case 'pixel_done': {
                const r = rooms[ws.room];
                if (!r) return;
                r.done++;
                broadcast(ws.room, { type: 'progress', done: r.done, total: r.queueSize });
                return;
            }
            case 'preview_data': {
                const r = rooms[ws.room];
                if (!r) return;
                r._previewData = msg;
                broadcast(ws.room, msg);
                return;
            }
            case 'start_draw': {
                const r = rooms[ws.room];
                if (!r) return;
                r._started = true;
                broadcast(ws.room, { type: 'start_draw' });
                return;
            }
        }
    });

    ws.on('close', () => {
        if (ws.room && rooms[ws.room]) {
            const arr = rooms[ws.room].clients;
            const idx = arr.indexOf(ws);
            if (idx !== -1) arr.splice(idx, 1);
            if (arr.length === 0) delete rooms[ws.room];
            else broadcast(ws.room, { type: 'user_joined', code: ws.room, users: arr.length });
        }
    });
});

function broadcast(room, msg) {
    if (!rooms[room]) return;
    const data = JSON.stringify(msg);
    for (const ws of rooms[room].clients) {
        try { ws.send(data); } catch (e) { }
    }
}

console.log('Collab server running on port ' + PORT);
