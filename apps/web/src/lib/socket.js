// One Socket.IO connection per page. Every message in or out is checked with the shared
// zod schemas before any screen sees it (ARCHITECTURE.md section 6).
import { io } from 'socket.io-client';
import { Replies, ServerMessages } from '@hanzi-live/shared';

export const SERVER_URL = import.meta.env.VITE_GAME_SERVER_URL ?? 'http://localhost:8080';

const copy = {
  noAnswer: 'No answer from the game server. Check your connection.',
  badReply: 'The game server sent something unexpected. Refresh the page.',
};

export const socket = io(SERVER_URL, { autoConnect: false, transports: ['websocket', 'polling'] });

/** Send an event and wait for the server's { ok, ... } reply. */
export function call(event, payload = {}) {
  return new Promise((resolve) => {
    socket.timeout(8000).emit(event, payload, (err, res) => {
      if (err) return resolve({ ok: false, message: copy.noAnswer });
      const schema = Object.hasOwn(Replies, event) ? Replies[event] : null;
      if (!schema) return resolve(res);
      const parsed = schema.safeParse(res);
      if (!parsed.success) {
        console.error('Bad reply from server:', event);
        return resolve({ ok: false, message: copy.badReply });
      }
      resolve(parsed.data);
    });
  });
}

/** Listen to every server event the screen cares about. Returns a function that stops listening. */
export function listen(events, onEvent) {
  const handlers = events.map((event) => {
    const handler = (data) => {
      if (Object.hasOwn(ServerMessages, event)) {
        const parsed = ServerMessages[event].safeParse(data);
        if (!parsed.success) {
          console.error('Bad message from server:', event);
          return;
        }
        data = parsed.data;
      }
      onEvent(event, data);
    };
    socket.on(event, handler);
    return [event, handler];
  });
  return () => handlers.forEach(([event, handler]) => socket.off(event, handler));
}
