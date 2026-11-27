const express = require('express');
const http = require('http');
const fs = require('fs');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static('public'));

// ICE servers. Add a TURN server via env vars for users on strict networks.
// TURN_URL=turn:your.turn.host:3478  TURN_USER=...  TURN_PASS=...
app.get('/ice', (req, res) => {
  const iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
  if (process.env.TURN_URL) {
    iceServers.push({ urls: process.env.TURN_URL.split(','), username: process.env.TURN_USER, credential: process.env.TURN_PASS });
  }
  res.json({ iceServers });
});

const queue = [];                 // waiting sockets
const partners = new Map();       // socket.id -> partner socket
const reportCounts = new Map();   // uid -> { count, bannedUntil }
const BAN_AFTER = 3, BAN_MS = 60 * 60 * 1000;

const isBanned = (uid) => (reportCounts.get(uid)?.bannedUntil || 0) > Date.now();
const compatible = (a, b) =>
  a.id !== b.id &&
  !a.data.blocked.has(b.data.uid) && !b.data.blocked.has(a.data.uid) &&
  (a.data.level === 'any' || b.data.level === 'any' || a.data.level === b.data.level);

function removeFromQueue(s) { const i = queue.indexOf(s); if (i >= 0) queue.splice(i, 1); }
function broadcastCount() { io.emit('online', io.engine.clientsCount); }

function leave(s) {
  removeFromQueue(s);
  const p = partners.get(s.id);
  if (p) {
    partners.delete(s.id); partners.delete(p.id);
    p.emit('partner-left');
  }
}

io.on('connection', (socket) => {
  socket.data = { uid: null, level: 'any', blocked: new Set(), lastMsg: 0 };
  broadcastCount();

  socket.on('join', ({ uid, level, blocked }) => {
    if (typeof uid !== 'string' || uid.length > 64) return;
    if (isBanned(uid)) return socket.emit('banned');
    leave(socket);
    socket.data.uid = uid;
    socket.data.level = ['beginner', 'intermediate', 'advanced', 'any'].includes(level) ? level : 'any';
    socket.data.blocked = new Set(Array.isArray(blocked) ? blocked.slice(0, 500) : []);

    const match = queue.find((q) => compatible(socket, q));
    if (match) {
      removeFromQueue(match);
      partners.set(socket.id, match); partners.set(match.id, socket);
      match.emit('matched', { initiator: true, level: socket.data.level, partnerUid: socket.data.uid });
      socket.emit('matched', { initiator: false, level: match.data.level, partnerUid: match.data.uid });
    } else {
      queue.push(socket);
      socket.emit('waiting');
    }
  });

  // Relay WebRTC signaling + chat + small state events to the partner only
  const relay = (event) => socket.on(event, (data) => partners.get(socket.id)?.emit(event, data));
  ['signal', 'peer-muted', 'topic'].forEach(relay);

  socket.on('chat', (text) => {
    if (typeof text !== 'string' || Date.now() - socket.data.lastMsg < 400) return; // rate limit
    socket.data.lastMsg = Date.now();
    partners.get(socket.id)?.emit('chat', text.slice(0, 500));
  });

  socket.on('report', ({ reason, partnerUid }) => {
    const entry = reportCounts.get(partnerUid) || { count: 0, bannedUntil: 0 };
    entry.count++;
    if (entry.count >= BAN_AFTER) { entry.bannedUntil = Date.now() + BAN_MS; entry.count = 0; }
    reportCounts.set(partnerUid, entry);
    fs.appendFile('reports.log', JSON.stringify({ t: new Date().toISOString(), reporter: socket.data.uid, reported: partnerUid, reason: String(reason).slice(0, 100) }) + '\n', () => {});
  });

  socket.on('leave', () => leave(socket));
  socket.on('disconnect', () => { leave(socket); broadcastCount(); });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`TalkPal running on http://localhost:${PORT}`));
