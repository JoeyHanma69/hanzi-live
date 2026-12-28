import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { loadDecks } from './game/decks.js';
import { RoomStore } from './rooms/RoomStore.js';
import { registerHandlers } from './transport/socketHandlers.js';

const SWEEP_EVERY_MS = 60 * 1000;

/** Builds the whole server without starting it, so tests can pick their own port. */
export function createGameServer({ decksDir, allowedOrigin }) {
  const decks = loadDecks(decksDir);
  const store = new RoomStore();

  const httpServer = createServer((req, res) => {
    const headers = {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': allowedOrigin, // only the web app's own address
      Vary: 'Origin',
    };
    const send = (status, body) => {
      res.writeHead(status, headers);
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };
    if (req.method === 'OPTIONS') return send(204);
    const { pathname } = new URL(req.url, 'http://localhost');
    // Room counts only. No player data is ever in a response or a log.
    if (pathname === '/healthz') return send(200, { ok: true, rooms: store.size() });
    if (pathname === '/decks') return send(200, decks.list());
    return send(404, { ok: false });
  });

  const io = new Server(httpServer, { cors: { origin: allowedOrigin } });
  registerHandlers(io, { store, decks });

  const sweeper = setInterval(() => store.sweep(), SWEEP_EVERY_MS);
  sweeper.unref();

  return {
    httpServer,
    io,
    store,
    decks,
    close: () => new Promise((resolve) => {
      clearInterval(sweeper);
      store.closeAll();
      io.close(() => resolve()); // also closes the HTTP server
    }),
  };
}
