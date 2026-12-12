/* Neon Apex — multiplayer 3D racing server (rooms over WebSocket, HTTP polling fallback) */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const WebSocket = require('./vendor/ws');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const MAX_PLAYERS = 6;
const LAPS = 3;
const TICK_MS = 50;          // snapshot rate
const COUNTDOWN_MS = 3000;   // red -> yellow -> green (green = go)

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg'
};

const rooms = new Map();          // code -> Room
const sessions = new Map();       // cid -> { code, pid }
const COLORS = ['#ff4d5e', '#3fa9ff', '#ffc93c', '#34e07f', '#ff7ad9', '#a97bff'];

/* ------------------------------------------------------------------ rooms */

function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do {
    c = '';
    for (let i = 0; i < 4; i++) c += A[Math.floor(Math.random() * A.length)];
  } while (rooms.has(c));
  return c;
}

class Room {
  constructor(code) {
    this.code = code;
    this.players = new Map();
    this.status = 'lobby';
    this.hostId = null;
    this.startAt = 0;
    this.results = null;
    this.firstFinishAt = 0;
    this.track = 'apex';
  }
  add(player) {
    if (this.players.size >= MAX_PLAYERS) return false;
    this.players.set(player.id, player);
    if (!this.hostId) this.hostId = player.id;
    return true;
  }
  roster() {
    return [...this.players.values()].sort((a, b) => a.joined - b.joined).map(p => ({
      id: p.id, name: p.name, color: p.color, host: p.id === this.hostId
    }));
  }
  snapshot() {
    return {
      t: 'snap',
      st: this.status,
      host: this.hostId,
      laps: LAPS,
      max: MAX_PLAYERS,
      track: this.track,
      elapsed: this.status === 'racing' || this.status === 'finished' ? Date.now() - this.startAt : 0,
      players: this.roster(),
      cars: [...this.players.values()].map(p => ({
        i: p.id, x: r2(p.x), z: r2(p.z), h: r3(p.h), s: r1(p.spd),
        l: p.lap, pr: r3(p.prog), f: p.finished ? 1 : 0, ft: p.finishTime,
        bt: p.lapTimes.length ? Math.min(...p.lapTimes) : null,
        ln: p.lapTimes.length
      })),
      results: this.results
    };
  }
  reset() {
    this.status = 'lobby';
    this.results = null;
    this.firstFinishAt = 0;
    this.startAt = 0;
    for (const p of this.players.values()) {
      p.lap = 0; p.prog = 0; p.finished = false; p.finishTime = null; p.lapTimes = [];
      p.x = 0; p.z = 0; p.h = 0; p.spd = 0;
    }
  }
  endRace() {
    if (this.status === 'finished') return;
    const list = [...this.players.values()];
    list.sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return (b.lap + b.prog) - (a.lap + a.prog);
    });
    this.status = 'finished';
    this.results = list.map((p, idx) => ({
      pos: idx + 1, id: p.id, name: p.name, color: p.color,
      time: p.finished ? p.finishTime : null,
      best: p.lapTimes.length ? Math.min(...p.lapTimes) : null,
      laps: p.lapTimes.slice()
    }));
    broadcast(this, { t: 'results', results: this.results });
  }
}

const r1 = v => Math.round(v * 10) / 10;
const r2 = v => Math.round(v * 100) / 100;
const r3 = v => Math.round(v * 1000) / 1000;
const now = () => Date.now();

/* --------------------------------------------------------------- messaging */

function send(p, msg) {
  if (!p) return;
  if (p.mode === 'ws') {
    if (p.ws && p.ws.readyState === 1) {
      try { p.ws.send(JSON.stringify(msg)); } catch (_) {}
    }
  } else {
    p.queue.push(msg);
    if (p.queue.length > 60) p.queue.splice(0, p.queue.length - 60);
  }
}

function broadcast(room, msg) {
  for (const p of room.players.values()) send(p, msg);
}

function makePlayer(data, mode) {
  const id = 'p' + crypto.randomBytes(4).toString('hex');
  const used = new Set((data.room ? [...(rooms.get(data.room)?.players.values() || [])] : []).map(p => p.color));
  const color = /^#[0-9a-f]{6}$/i.test(data.color || '') ? data.color
    : COLORS.find(c => !used.has(c)) || COLORS[0];
  return {
    id, mode, ws: null,
    name: cleanName(data.name),
    color,
    joined: now(),
    lastSeen: now(),
    queue: [],
    x: 0, z: 0, h: 0, spd: 0,
    lap: 0, prog: 0, finished: false, finishTime: null, lapTimes: []
  };
}

function cleanName(n) {
  let s = String(n || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 14);
  return s || 'Racer';
}

function joinRoom(data, mode) {
  const p = makePlayer(data, mode);
  const wantJoin = String(data.room || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  const creating = String(data.action || '') === 'create';

  if (creating) {
    const room = new Room(newCode());
    rooms.set(room.code, room);
    room.add(p);
    return { ok: true, room, player: p, host: true };
  }
  if (!wantJoin || wantJoin.length !== 4) return { ok: false, error: 'Room code must be 4 characters.' };
  const room = rooms.get(wantJoin);
  if (!room) return { ok: false, error: 'No room with that code. Check the code and try again.' };
  if (room.players.size >= MAX_PLAYERS) return { ok: false, error: 'That room is full (6 racers max).' };
  if (room.status !== 'lobby') return { ok: false, error: 'A race is already running in that room. Ask them to return to the lobby.' };
  room.add(p);
  return { ok: true, room, player: p, host: false };
}

function removePlayer(room, player) {
  if (!room || !player) return;
  room.players.delete(player.id);
  if (room.hostId === player.id) {
    const next = [...room.players.values()].sort((a, b) => a.joined - b.joined)[0];
    room.hostId = next ? next.id : null;
  }
  if (room.players.size === 0) {
    rooms.delete(room.code);
  } else {
    send(room.players.get(room.hostId), { t: 'host' });
  }
}

function handleMessage(ctx, msg) {
  const { room, player } = ctx;
  if (!msg || typeof msg !== 'object') return;
  switch (msg.t) {
    case 'state': {
      if (room.status !== 'racing') return;
      player.x = num(msg.x); player.z = num(msg.z); player.h = num(msg.h); player.spd = num(msg.s);
      player.lap = clampInt(msg.l, 0, 99); player.prog = num(msg.pr);
      break;
    }
    case 'finish': {
      if (room.status !== 'racing' || player.finished) return;
      player.finished = true;
      player.finishTime = Math.max(0, now() - room.startAt);
      player.lap = LAPS;
      if (!room.firstFinishAt) room.firstFinishAt = now();
      if ([...room.players.values()].every(p => p.finished)) room.endRace();
      break;
    }
    case 'start': {
      if (player.id !== room.hostId) return;
      if (room.status === 'racing') return;
      if (room.players.size === 0) return;
      room.reset();
      room.status = 'racing';
      room.startAt = now() + COUNTDOWN_MS;
      broadcast(room, { t: 'race', inMs: COUNTDOWN_MS, startAt: room.startAt, laps: LAPS, track: room.track });
      break;
    }
    case 'track': {
      if (player.id !== room.hostId || room.status !== 'lobby') return;
      if (typeof msg.id !== 'string' || !/^[a-z0-9_-]{3,14}$/.test(msg.id)) return;
      room.track = msg.id;
      broadcast(room, { t: 'track', id: msg.id });
      break;
    }
    case 'lap': {
      if (room.status !== 'racing') return;
      const ms = Math.max(0, Math.min(900000, Math.round(num(msg.ms))));
      if (!ms) return;
      player.lapTimes.push(ms);
      break;
    }
    case 'lobby': {
      if (player.id !== room.hostId) return;
      room.reset();
      broadcast(room, { t: 'lobby' });
      break;
    }
    case 'profile': {
      if (room.status !== 'lobby') return;
      if (msg.name) player.name = cleanName(msg.name);
      if (/^#[0-9a-f]{6}$/i.test(msg.color || '')) player.color = msg.color;
      break;
    }
    case 'quit': {
      removePlayer(room, player);
      ctx.room = null;
      break;
    }
  }
}

const num = v => (Number.isFinite(+v) ? +v : 0);
const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(num(v))));

/* -------------------------------------------------------------- http setup */

function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  rel = decodeURIComponent(rel.split('?')[0]);
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const ext = path.extname(file).toLowerCase();
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
    /* always revalidate code so a reload picks up the newest build */
    headers['Cache-Control'] = ['.html', '.js', '.css'].includes(ext) ? 'no-cache' : 'public, max-age=3600';
    res.writeHead(200, headers);
    res.end(buf);
  });
}

function readBody(req, cb) {
  let raw = '';
  req.on('data', d => { raw += d; if (raw.length > 1e6) req.destroy(); });
  req.on('end', () => {
    try { cb(JSON.parse(raw || '{}')); } catch (_) { cb(null); }
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;

  if (p === '/healthz' || p === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
    return res.end('ok');
  }

  if (p === '/api/msg' && req.method === 'POST') {
    return readBody(req, body => {
      if (!body || !body.cid) return jsonOut(res, { error: 'bad request' });
      const cid = String(body.cid);

      if (body.msg && body.msg.t === 'join') {
        const r = joinRoom(body.msg, 'poll');
        if (!r.ok) return jsonOut(res, { error: r.error });
        sessions.set(cid, { code: r.room.code, pid: r.player.id });
        return jsonOut(res, {
          events: [{ t: 'welcome', id: r.player.id, room: r.room.code, host: r.host }],
          snap: r.room.snapshot()
        });
      }

      const ctx = pollSession(cid);
      if (!ctx) return jsonOut(res, { error: 'session' });
      if (ctx.player) ctx.player.lastSeen = now();
      handleMessage(ctx, body.msg);
      const room = rooms.get(sessions.get(cid)?.code || '');
      return jsonOut(res, { events: [], snap: room ? room.snapshot() : null });
    });
  }

  if (p === '/api/poll') {
    const ctx = pollSession(url.searchParams.get('cid'));
    if (!ctx) return jsonOut(res, { error: 'session' });
    ctx.player.lastSeen = now();
    const events = ctx.player.queue.splice(0, ctx.player.queue.length);
    return jsonOut(res, { events, snap: ctx.room.snapshot() });
  }

  if (p === '/api/leave') {
    const ctx = pollSession(url.searchParams.get('cid'));
    if (ctx) removePlayer(ctx.room, ctx.player);
    sessions.delete(url.searchParams.get('cid'));
    return jsonOut(res, { ok: true });
  }

  serveStatic(req, res, p);
});

function jsonOut(res, obj) {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

function pollSession(cid) {
  if (!cid) return null;
  const s = sessions.get(cid);
  if (!s) return null;
  const room = rooms.get(s.code);
  if (!room) { sessions.delete(cid); return null; }
  const player = room.players.get(s.pid);
  if (!player) { sessions.delete(cid); return null; }
  return { room, player };
}

/* ------------------------------------------------------------------- ws */

const wss = new WebSocket.Server({ server, path: '/ws', maxPayload: 64 * 1024 });

wss.on('connection', ws => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  let ctx = { room: null, player: null };

  ws.on('message', raw => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch (_) { return; }
    if (!msg || typeof msg !== 'object') return;

    if (msg.t === 'join') {
      if (ctx.player) return; // already joined on this socket
      const r = joinRoom(msg, 'ws');
      if (!r.ok) return send({ mode: 'ws', ws }, { t: 'error', msg: r.error });
      ctx = { room: r.room, player: r.player };
      r.player.ws = ws;
      r.player.lastSeen = now();
      send(r.player, { t: 'welcome', id: r.player.id, room: r.room.code, host: r.host });
      return;
    }
    if (!ctx.player) return;
    if (msg.t === 'ping') return send(ctx.player, { t: 'pong', c: msg.c });
    handleMessage(ctx, msg);
  });

  ws.on('close', () => { removePlayer(ctx.room, ctx.player); });
  ws.on('error', () => {});
});

/* ---------------------------------------------------------------- ticker */

setInterval(() => {
  for (const room of rooms.values()) {
    if (room.status === 'racing' && room.firstFinishAt && now() - room.firstFinishAt > 40000) room.endRace();
    const snap = room.snapshot();
    for (const p of room.players.values()) {
      if (p.mode === 'ws') send(p, snap);
    }
  }
}, TICK_MS);

setInterval(() => {
  for (const room of [...rooms.values()]) {
    for (const p of [...room.players.values()]) {
      if (p.mode === 'poll' && now() - p.lastSeen > 25000) removePlayer(room, p);
    }
  }
  for (const ws of wss.clients) {
    if (ws.isAlive === false) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch (_) {}
  }
}, 10000);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Neon Apex racing server listening on http://0.0.0.0:${PORT}`);
});
