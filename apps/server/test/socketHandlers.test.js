import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Replies } from '@hanzi-live/shared';
import { createGameServer } from '../src/app.js';
import { connect } from '../scripts/client.js';

const ORIGIN = 'http://localhost:5173';
const DECKS_DIR = fileURLToPath(new URL('../../../content/decks', import.meta.url));
const INTRO_AND_MORE = 15000; // tests that start a game wait out the real 3 s intro

let server;
let url;
let clients = [];

beforeAll(async () => {
  server = createGameServer({ decksDir: DECKS_DIR, allowedOrigin: ORIGIN });
  await new Promise((resolve) => server.httpServer.listen(0, resolve));
  url = `http://localhost:${server.httpServer.address().port}`;
});

afterEach(() => {
  clients.forEach((c) => c.close());
  clients = [];
});

afterAll(async () => {
  await server.close();
});

async function newClient() {
  const c = connect(url);
  clients.push(c);
  await c.ready;
  return c;
}

async function newGame() {
  const host = await newClient();
  const created = await host.ask('host:create', { deckId: 'starter', mode: 'learner', settings: {} });
  const tv = await newClient();
  await tv.ask('display:join', { roomCode: created.roomCode, hostToken: created.hostToken });
  return { host, tv, ...created };
}

async function newPlayer(roomCode, nickname) {
  const phone = await newClient();
  const joined = await phone.ask('player:join', { roomCode, nickname });
  return { phone, ...joined };
}

async function until(check, ms = 2000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return check();
}

describe('HTTP', () => {
  it('answers /healthz and /decks for the web app’s origin only', async () => {
    const health = await fetch(`${url}/healthz`);
    expect(await health.json()).toEqual({ ok: true, rooms: expect.any(Number) });
    expect(health.headers.get('access-control-allow-origin')).toBe(ORIGIN);

    const decks = await (await fetch(`${url}/decks`)).json();
    expect(decks).toContainEqual({ id: 'starter', title: '入门 Starter', count: 6 });
    expect((await fetch(`${url}/nope`)).status).toBe(404);
  });
});

describe('starting a game', () => {
  it('replies in the shape the shared schemas expect', async () => {
    const { host, roomCode } = await newGame();
    const created = await host.ask('host:create', { deckId: 'starter', mode: 'learner', settings: { accuracyMode: true } });
    expect(Replies['host:create'].safeParse(created).success).toBe(true);
    const player = await newPlayer(roomCode, '小龙');
    expect(Replies['player:join'].safeParse({ ok: player.ok, playerId: player.playerId, playerToken: player.playerToken }).success).toBe(true);
  });

  it('refuses an unknown deck and survives rubbish without crashing', async () => {
    const host = await newClient();
    expect((await host.ask('host:create', { deckId: 'nope', mode: 'learner' })).ok).toBe(false);
    for (const junk of [null, 5, 'x', [], { deckId: 5 }, { deckId: 'starter', mode: 'x' }]) {
      const res = await host.ask('host:create', junk);
      expect(res.ok).toBe(false);
      expect(res.message).toEqual(expect.any(String));
    }
    expect((await host.ask('host:create', { deckId: 'starter', mode: 'learner' })).ok).toBe(true);
  });

  it('tells a player with a wrong code what to do', async () => {
    const phone = await newClient();
    const res = await phone.ask('player:join', { roomCode: '999999', nickname: '小龙' });
    expect(res).toEqual({ ok: false, message: expect.stringMatching(/isn’t running/) });
  });

  it('answers a wrong host key the same way as a missing room', async () => {
    const { roomCode } = await newGame();
    const tv = await newClient();
    const wrongKey = await tv.ask('display:join', { roomCode, hostToken: 'x'.repeat(24) });
    const noRoom = await tv.ask('display:join', { roomCode: '999999', hostToken: 'x'.repeat(24) });
    expect(wrongKey.ok).toBe(false);
    expect(wrongKey).toEqual(noRoom);
  });

  it('refuses a bad nickname with the reason', async () => {
    const { roomCode } = await newGame();
    const phone = await newClient();
    const res = await phone.ask('player:join', { roomCode, nickname: 'me@mail.com' });
    expect(res.ok).toBe(false);
    expect(res.message).toMatch(/emails/);
  });
});

describe('playing', () => {
  it('only the host can control the game', async () => {
    const { host, tv, roomCode } = await newGame();
    const { phone } = await newPlayer(roomCode, '小龙');
    for (const who of [phone, tv]) {
      for (const event of ['host:start', 'host:next', 'host:end']) {
        expect((await who.ask(event, {})).ok).toBe(false);
      }
    }
    expect((await host.ask('host:start', {})).ok).toBe(true);
  });

  it('keeps the answer and the character off phones, and refuses writing answers', async () => {
    const { host, tv, roomCode } = await newGame();
    const a = await newPlayer(roomCode, '小龙');
    const b = await newPlayer(roomCode, '快乐熊猫');
    await host.ask('host:start', {});

    const screenOpen = await tv.next('question:open');
    expect(screenOpen).toHaveProperty('char');
    const phoneOpen = await a.phone.next('question:open');
    expect(phoneOpen).not.toHaveProperty('char');
    expect(phoneOpen).not.toHaveProperty('correct');

    const write = await a.phone.ask('player:answer', {
      questionId: phoneOpen.questionId, write: { finished: true, mistakes: 0, hints: 0 },
    });
    expect(write.ok).toBe(false);

    expect((await a.phone.ask('player:answer', { questionId: phoneOpen.questionId, choice: 0 })).ok).toBe(true);
    expect((await b.phone.ask('player:answer', { questionId: phoneOpen.questionId, choice: 1 })).ok).toBe(true);

    const reveal = await a.phone.next('question:reveal');
    expect(reveal).toHaveProperty('correct');
    expect(reveal.you).toEqual({ points: expect.any(Number), wasCorrect: expect.any(Boolean), total: expect.any(Number) });
  }, INTRO_AND_MORE);

  it('a phone that comes back on a new socket stays in the game', async () => {
    const { host, tv, roomCode } = await newGame();
    const a = await newPlayer(roomCode, '小龙');
    const b = await newPlayer(roomCode, '快乐熊猫');
    await host.ask('host:start', {});
    const open = await tv.next('question:open');
    const room = server.store.get(roomCode);

    // The phone reconnects before the old socket is noticed as gone.
    const back = await newClient();
    const rejoined = await back.ask('player:rejoin', { roomCode, playerToken: a.playerToken });
    expect(Replies['player:rejoin'].safeParse(rejoined).success).toBe(true);
    expect(rejoined).toEqual({ ok: true, nickname: '小龙' });
    expect((await back.next('question:open')).questionId).toBe(open.questionId);
    a.phone.close();
    await new Promise((r) => setTimeout(r, 200));

    // `a` is still connected and has not answered, so b answering must not end the question.
    await b.phone.ask('player:answer', { questionId: open.questionId, choice: 0 });
    expect(room.phase).toBe('answering');

    // When the new socket goes too, nobody is left to wait for.
    back.close();
    expect(await until(() => room.phase === 'reveal')).toBe(true);
  }, INTRO_AND_MORE);

  it('does not know a token it never gave out', async () => {
    const { roomCode } = await newGame();
    const phone = await newClient();
    const res = await phone.ask('player:rejoin', { roomCode, playerToken: 'y'.repeat(24) });
    expect(res.ok).toBe(false);
  });

  it('lets the host remove a player', async () => {
    const { host, roomCode } = await newGame();
    const a = await newPlayer(roomCode, '小龙');
    expect((await host.ask('host:kick', { playerId: a.playerId })).ok).toBe(true);
    expect(await a.phone.next('player:kicked')).toEqual({});
    const back = await newClient();
    expect((await back.ask('player:rejoin', { roomCode, playerToken: a.playerToken })).ok).toBe(false);
  });
});
