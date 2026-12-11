// Static file server + multiplayer WebSocket server.
// Serves public/ pages/assets and src/ engine modules, answers
// GET /api/rooms with the public lobby list, GET /api/leaderboard with
// the top 20 players by wins, GET /api/config with the
// public (secret-free) client config, GET /healthz and /readyz for the
// monitoring watcher, and upgrades /ws to the game protocol (see
// src/net.js). Node built-ins only, no dependencies.
// Accounts + coins live in data/players.json (see src/accounts.js).
// All hosts/ports/URLs come from src/config.js (env vars, see
// .env.example); local defaults keep `npm start` working as before.
// Usage: node server.js  (or: npm start)  -> http://localhost:8080
// The server can also be started in-process (tests) via createGameServer.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachWebSocket } from './src/ws.js';
import { createLobby, handleConnection } from './src/net.js';
import { createAccountsStore } from './src/accounts.js';
import { loadConfig } from './src/config.js';

const ROOT = resolve(join(fileURLToPath(import.meta.url), '..'));
const cfg = loadConfig();
const startedAt = Date.now();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

export function createGameServer({ port = cfg.port, host = cfg.host, roomOpts = {}, dataDir = cfg.dataDir } = {}) {
  const accounts = createAccountsStore({ dataDir });
  const lobby = createLobby({ roomOpts, accounts });

  // Live counters for /healthz — cheap, no extra bookkeeping.
  function stats() {
    let players = 0;
    for (const room of lobby.rooms.values()) players += room.humanCount();
    return {
      status: 'ok',
      uptime: Math.floor(process.uptime()),
      startedAt: new Date(startedAt).toISOString(),
      rooms: lobby.rooms.size,
      players,
    };
  }

  const httpServer = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const json = (code, obj) => {
        res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(obj));
      };
      if (url.pathname === '/api/rooms' && req.method === 'GET') {
        json(200, lobby.listPublic());
        return;
      }
      // Leaderboard: top 20 players by wins. Public, no auth.
      if (url.pathname === '/api/leaderboard' && req.method === 'GET') {
        json(200, accounts.topPlayers(20));
        return;
      }
      // Public client config (secret-free): TURN URL + LiveKit URL.
      // No password or API key is ever sent to the browser.
      if (url.pathname === '/api/config' && req.method === 'GET') {
        json(200, cfg.publicConfig());
        return;
      }
      // The project handoff is intentionally public and rendered by handoff.html.
      if (url.pathname === '/handoff.md' && req.method === 'GET') {
        const handoff = await readFile(join(ROOT, 'HANDOFF.md'), 'utf8');
        res.writeHead(200, {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(handoff);
        return;
      }
      // Liveness: the process is up and answering.
      if (url.pathname === '/healthz' && req.method === 'GET') {
        json(200, stats());
        return;
      }
      // Readiness: up AND the player store is writable. The monitoring
      // watcher polls this; a 503 here means "restart me / look at disk".
      if (url.pathname === '/readyz' && req.method === 'GET') {
        if (accounts.checkWritable()) {
          json(200, { ...stats(), store: 'writable' });
        } else {
          json(503, { ...stats(), status: 'not-ready', store: 'not-writable' });
        }
        return;
      }
      let path = url.pathname === '/' ? '/public/index.html' : url.pathname;
      // Pages, styles and UI scripts live in public/; engine modules live
      // in src/ (the UI imports them as ../src/..., i.e. /src/...). Anything
      // else is a public asset too, so the browser's relative requests
      // (style.css, app.js, shelem.html, ...) resolve inside public/.
      if (!path.startsWith('/public/') && !path.startsWith('/src/')) {
        path = '/public' + path;
      }
      const file = resolve(join(ROOT, normalize(path)));
      if (!file.startsWith(ROOT)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      const data = await readFile(file);
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
      res.end(data);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    }
  });

  attachWebSocket(httpServer, (conn) => handleConnection(lobby, conn, accounts), { path: '/ws' });

  // Drop idle empty rooms every minute so a long-running server does not
  // accumulate dead tables. Unrefed: it never keeps the process alive.
  const pruneTimer = setInterval(() => lobby.prune(), 60 * 1000);
  pruneTimer.unref();

  const ready = new Promise((resolve) => {
    httpServer.listen(port, host, () => resolve(httpServer.address().port));
  });

  return {
    lobby,
    accounts,
    httpServer,
    ready,
    close() {
      clearInterval(pruneTimer);
      for (const room of [...lobby.rooms.values()]) lobby.remove(room.id);
      return new Promise((resolve) => httpServer.close(resolve));
    },
  };
}

// Run standalone only when this file is the entry point.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { ready } = createGameServer();
  ready.then((port) => {
    console.log(`Pasur card game — open http://localhost:${port}`);
    console.log(`Health: /healthz  Readiness: /readyz  Config: /api/config`);
    console.log('Lobby: /public/lobby.html — guest accounts with coins live in data/players.json.');
    console.log('Profile + shop: /public/profile.html.');
    console.log('Press Ctrl+C to stop.');
  });
}
