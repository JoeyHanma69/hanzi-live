// Turns socket events into GameRoom calls. Every payload is checked with zod first (rule 7).
// Socket.IO rooms: `<code>` everyone, `<code>:screens` host and TV, `p:<playerId>` one phone.
import { timingSafeEqual } from 'node:crypto';
import { checkClientMessage } from '@hanzi-live/shared';

const copy = {
  noRoom: 'That code isn’t running. Check the TV.',
  notHost: 'Only the host can do that.',
  noDeck: 'That deck isn’t available. Pick another.',
  full: 'The server is busy. Try again in a few minutes.',
  writing: 'Writing rounds aren’t ready yet. Tap an answer instead.',
  oops: 'Something went wrong. Try again.',
};

const fail = (message) => ({ ok: false, message });

function sameToken(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y); // timing-safe, so guessing a token gets no hints
}

/** The `out` object GameRoom talks through. This is the only place Socket.IO meets the game. */
export function makeOutFor(io) {
  return (code) => ({
    all: (event, data) => io.to(code).emit(event, data),
    screens: (event, data) => io.to(`${code}:screens`).emit(event, data),
    player: (playerId, event, data) => io.to(`p:${playerId}`).emit(event, data),
  });
}

function attach(socket, room, role, playerId) {
  for (const name of socket.rooms) if (name !== socket.id) socket.leave(name);
  socket.join(room.code);
  if (role !== 'player') socket.join(`${room.code}:screens`);
  if (playerId) socket.join(`p:${playerId}`);
  socket.data = { code: room.code, role, playerId };
}

export function registerHandlers(io, { store, decks }) {
  const makeOut = makeOutFor(io);

  io.on('connection', (socket) => {
    socket.data = {};

    // One wrapper for every event: check the payload, run the handler, never let an error escape.
    const on = (event, handler) => {
      socket.on(event, (payload, ack) => {
        if (typeof payload === 'function') [payload, ack] = [{}, payload]; // sent with no payload
        const reply = typeof ack === 'function' ? ack : () => {};
        const checked = checkClientMessage(event, payload);
        if (!checked.ok) return reply(fail(checked.message));
        try {
          reply(handler(checked.data) ?? { ok: true });
        } catch (err) {
          console.error(`Error in ${event}:`, err.message);
          reply(fail(copy.oops));
        }
      });
    };

    const hostRoom = () => (socket.data.role === 'host' ? store.get(socket.data.code) : undefined);
    const playerRoom = () => (socket.data.role === 'player' ? store.get(socket.data.code) : undefined);
    const hostOnly = (run) => () => {
      const room = hostRoom();
      return room ? run(room) : fail(copy.notHost);
    };
    const orFail = (error) => (error ? fail(error) : { ok: true });

    on('host:create', ({ deckId, mode, settings }) => {
      const deck = decks.get(deckId);
      if (!deck) return fail(copy.noDeck);
      const room = store.create(deck, { ...settings, mode }, makeOut);
      if (!room) return fail(copy.full);
      attach(socket, room, 'host');
      return { ok: true, roomCode: room.code, hostToken: room.hostToken, state: room.screenState() };
    });

    // A wrong key and an unknown code get the same answer, so nobody can probe for live rooms.
    const joinScreen = (role) => ({ roomCode, hostToken }) => {
      const room = store.get(roomCode);
      if (!room || !sameToken(room.hostToken, hostToken)) return fail(copy.noRoom);
      attach(socket, room, role);
      return { ok: true, state: room.screenState() };
    };
    on('host:rejoin', joinScreen('host'));
    on('display:join', joinScreen('display'));

    on('host:start', hostOnly((room) => orFail(room.start())));
    on('host:next', hostOnly((room) => orFail(room.next())));
    on('host:end', hostOnly((room) => { room.end(); return { ok: true }; }));
    on('host:kick', ({ playerId }) => {
      const room = hostRoom();
      if (!room) return fail(copy.notHost);
      room.kick(playerId);
      return { ok: true };
    });

    on('player:join', ({ roomCode, nickname }) => {
      const room = store.get(roomCode);
      if (!room) return fail(copy.noRoom);
      const res = room.join(nickname);
      if (!res.ok) return res;
      attach(socket, room, 'player', res.playerId);
      if (room.phase !== 'lobby') room.catchUp(res.playerId); // late joiner
      return res;
    });

    on('player:rejoin', ({ roomCode, playerToken }) => {
      const room = store.get(roomCode);
      const playerId = room?.rejoin(playerToken);
      if (!playerId) return fail(copy.noRoom);
      attach(socket, room, 'player', playerId);
      room.catchUp(playerId);
      return { ok: true, nickname: room.nicknameOf(playerId) };
    });

    on('player:answer', (data) => {
      const room = playerRoom();
      if (!room) return fail(copy.noRoom);
      if (!('choice' in data)) return fail(copy.writing);
      room.answer(socket.data.playerId, data.questionId, data.choice);
      return { ok: true };
    });

    socket.on('disconnect', () => {
      const { code, role, playerId } = socket.data;
      if (role !== 'player') return;
      // The same phone may have already come back on a new socket. Only mark it gone if it has none.
      const stillThere = io.of('/').adapter.rooms.get(`p:${playerId}`)?.size ?? 0;
      if (stillThere > 0) return;
      store.get(code)?.disconnect(playerId);
    });
  });
}
