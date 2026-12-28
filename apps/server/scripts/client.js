// A small socket client for the smoke script and the integration tests.
// It records every event from the moment it connects, so nothing is missed between awaits.
import { io } from 'socket.io-client';

export function connect(url) {
  const socket = io(url, { transports: ['websocket'], reconnection: false });
  const unread = new Map();   // event → payloads nobody has asked for yet
  const waiting = new Map();  // event → callbacks waiting for the next payload

  socket.onAny((event, data) => {
    const callback = waiting.get(event)?.shift();
    if (callback) return callback(data);
    if (!unread.has(event)) unread.set(event, []);
    unread.get(event).push(data);
  });

  return {
    socket,
    ready: new Promise((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
    }),
    /** Send an event and wait for its { ok, … } reply. */
    ask: (event, payload) => new Promise((resolve, reject) => {
      socket.timeout(5000).emit(event, payload, (err, res) => (err ? reject(err) : resolve(res)));
    }),
    /** The next payload of an event, in the order it arrived. */
    next(event, ms = 8000) {
      const queued = unread.get(event);
      if (queued?.length) return Promise.resolve(queued.shift());
      return new Promise((resolve, reject) => {
        const list = waiting.get(event) ?? [];
        waiting.set(event, list);
        const callback = (data) => { clearTimeout(timer); resolve(data); };
        const timer = setTimeout(() => {
          list.splice(list.indexOf(callback), 1);
          reject(new Error(`Timed out waiting for ${event}`));
        }, ms);
        list.push(callback);
      });
    },
    unreadCount: (event) => unread.get(event)?.length ?? 0,
    close: () => socket.close(),
  };
}
