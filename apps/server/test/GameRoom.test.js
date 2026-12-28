import { describe, expect, it } from 'vitest';
import { Replies, ServerMessages } from '@hanzi-live/shared';
import { GameRoom } from '../src/game/GameRoom.js';
import { fakeClock, fakeOut } from './helpers.js';

const HOST_TOKEN = 'host-secret-token-abcdefgh';
const DRAGON = '小龙';
const PANDA = '快乐熊猫';
const TIGER = '老虎';

// Choice texts are unique, so a test can find the right answer after GameRoom shuffles them.
const makeQuestion = (char, extra = {}) => ({
  round: 'read',
  char,
  ask: 'pinyin',
  choices: [`${char}-a`, `${char}-b`, `${char}-c`, `${char}-d`],
  answer: 0,
  timerS: 20,
  ...extra,
});

function setup({ settings = {}, questions = [makeQuestion('好'), makeQuestion('你')] } = {}) {
  const clock = fakeClock();
  const out = fakeOut();
  const deck = { title: 'Test deck', questions };
  const fullSettings = { accuracyMode: false, allowLateJoin: false, ...settings };
  const room = new GameRoom('123456', HOST_TOKEN, deck, fullSettings, out, clock);
  return { room, clock, out, deck };
}

function addPlayers(room, ...names) {
  return names.map((name) => {
    const res = room.join(name);
    expect(res.ok).toBe(true);
    return res.playerId;
  });
}

/** Press Start and let the 3 s intro finish, so the question is open. */
function startAndOpen({ room, clock }) {
  expect(room.start()).toBeNull();
  clock.advance(3000);
}

/** The shuffled position of the right (or a wrong) choice on the question that is open now. */
function choiceIndex({ out, deck }, questionIndex, right) {
  const open = out.last('question:open', 'screens');
  const q = deck.questions[questionIndex];
  const rightIndex = open.choices.indexOf(q.choices[q.answer]);
  return right ? rightIndex : (rightIndex + 1) % 4;
}

function answer(ctx, playerId, right, questionIndex = 0) {
  const { questionId } = ctx.out.last('question:open', 'screens');
  ctx.room.answer(playerId, questionId, choiceIndex(ctx, questionIndex, right));
}

const youOnReveal = ({ out }, playerId) => out.last('question:reveal', playerId).you;

/** Both questions, start to podium. `a` is right twice; `b` is wrong, then right. */
function playFullGame(ctx, a, b) {
  startAndOpen(ctx);
  answer(ctx, a, true, 0);
  answer(ctx, b, false, 0);   // everyone has answered, so this reveals straight away
  ctx.room.next();            // → leaderboard
  ctx.room.next();            // → intro of question 2
  ctx.clock.advance(3000);
  answer(ctx, a, true, 1);
  answer(ctx, b, true, 1);
  ctx.room.next();            // → podium
}

describe('joining', () => {
  it('adds a player and tells everyone', () => {
    const { room, out } = setup();
    const res = room.join(DRAGON);
    expect(res.ok).toBe(true);
    expect(res.playerToken).toBeTruthy();
    expect(out.last('room:lobby', 'all')).toEqual({
      roomCode: '123456',
      players: [{ id: res.playerId, nickname: DRAGON }],
    });
  });

  it('refuses bad and duplicate names with a message', () => {
    const { room, out } = setup();
    expect(room.join('').ok).toBe(false);
    expect(room.join('Panda').ok).toBe(true);
    const dupe = room.join('panda');
    expect(dupe.ok).toBe(false);
    expect(dupe.message).toBeTruthy();
    expect(out.sent('room:lobby')).toHaveLength(1);
  });

  it('stops at 60 players', () => {
    const { room } = setup();
    for (let i = 1; i <= 60; i++) expect(room.join(`p${i}`).ok).toBe(true);
    expect(room.join('one-too-many').ok).toBe(false);
  });

  it('refuses new players after the start, unless late joining is on', () => {
    const closed = setup();
    addPlayers(closed.room, DRAGON);
    closed.room.start();
    expect(closed.room.join(PANDA).ok).toBe(false);

    const open = setup({ settings: { allowLateJoin: true } });
    addPlayers(open.room, DRAGON);
    open.room.start();
    expect(open.room.join(PANDA).ok).toBe(true);
  });
});

describe('starting', () => {
  it('needs at least one player', () => {
    const { room } = setup();
    expect(room.start()).toEqual(expect.any(String));
    expect(room.phase).toBe('lobby');
  });

  it('cannot start twice', () => {
    const ctx = setup();
    addPlayers(ctx.room, DRAGON);
    ctx.room.start();
    expect(ctx.room.start()).toEqual(expect.any(String));
  });

  it('shows the intro for 3 s, then opens the question', () => {
    const { room, clock, out } = setup();
    addPlayers(room, DRAGON);
    expect(room.start()).toBeNull();
    expect(room.phase).toBe('intro');
    expect(out.last('question:intro', 'all')).toMatchObject({ index: 0, total: 2, round: 'read' });

    clock.advance(2999);
    expect(room.phase).toBe('intro');
    clock.advance(1);
    expect(room.phase).toBe('answering');
  });

  it('sends the character to screens and only the choices to phones', () => {
    const { room, clock, out } = setup();
    const [a] = addPlayers(room, DRAGON);
    startAndOpen({ room, clock });

    const screens = out.last('question:open', 'screens');
    expect(screens).toMatchObject({ char: '好', ask: 'pinyin', round: 'read' });
    expect([...screens.choices].sort()).toEqual(['好-a', '好-b', '好-c', '好-d']);
    expect(screens.endsAt - screens.serverNow).toBe(20000);

    const phone = out.last('question:open', a);
    expect(phone.choices).toEqual(screens.choices);
    expect(phone).not.toHaveProperty('char');
  });
});

describe('answer secrecy (rule 6)', () => {
  it('sends nobody the right answer until the reveal', () => {
    const ctx = setup();
    const [a, b] = addPlayers(ctx.room, DRAGON, PANDA);
    startAndOpen(ctx);
    answer(ctx, a, true);
    expect(ctx.room.phase).toBe('answering');
    expect(JSON.stringify(ctx.out.log)).not.toMatch(/"correct"/);

    answer(ctx, b, false);
    expect(ctx.room.phase).toBe('reveal');
    expect(ctx.out.last('question:reveal', 'screens')).toHaveProperty('correct');
    expect(ctx.out.last('question:reveal', a)).toHaveProperty('correct');
  });
});

describe('answering', () => {
  it('scores a fast right answer 1000 and a wrong one 0', () => {
    const ctx = setup();
    const [a, b] = addPlayers(ctx.room, DRAGON, PANDA);
    startAndOpen(ctx);
    answer(ctx, a, true);
    answer(ctx, b, false);
    expect(youOnReveal(ctx, a)).toEqual({ points: 1000, wasCorrect: true, total: 1000 });
    expect(youOnReveal(ctx, b)).toEqual({ points: 0, wasCorrect: false, total: 0 });
  });

  it('tells the phone its answer arrived, and the screens how many have answered', () => {
    const ctx = setup();
    const [a] = addPlayers(ctx.room, DRAGON, PANDA);
    startAndOpen(ctx);
    answer(ctx, a, true);
    expect(ctx.out.sent('answer:received', a)).toHaveLength(1);
    expect(ctx.out.last('question:progress', 'screens')).toEqual({ answered: 1, total: 2 });
    expect(ctx.room.phase).toBe('answering');
  });

  it('counts only a player’s first answer', () => {
    const ctx = setup();
    const [a, b] = addPlayers(ctx.room, DRAGON, PANDA);
    startAndOpen(ctx);
    answer(ctx, a, false);
    answer(ctx, a, true);
    answer(ctx, b, true);
    expect(youOnReveal(ctx, a).points).toBe(0);
  });

  it('ignores an answer for the wrong question or from a stranger', () => {
    const ctx = setup();
    const [a] = addPlayers(ctx.room, DRAGON);
    startAndOpen(ctx);
    ctx.room.answer(a, 'not-this-one', 0);
    ctx.room.answer('stranger', ctx.out.last('question:open', 'screens').questionId, 0);
    expect(ctx.room.phase).toBe('answering');
    expect(ctx.out.sent('answer:received')).toHaveLength(0);
  });

  it('takes the points from the time the server measured', () => {
    const ctx = setup();
    const [a] = addPlayers(ctx.room, DRAGON);
    startAndOpen(ctx);
    ctx.clock.advance(10250);
    answer(ctx, a, true);
    expect(youOnReveal(ctx, a).points).toBe(750);
  });

  it('accepts an answer in the 0.5 s grace after the timer, at the lowest points', () => {
    const ctx = setup();
    const [a] = addPlayers(ctx.room, DRAGON);
    startAndOpen(ctx);
    ctx.clock.advance(20400);
    answer(ctx, a, true);
    expect(youOnReveal(ctx, a).points).toBe(500);
  });

  it('closes the question when the timer and grace run out', () => {
    const ctx = setup();
    const [a, b] = addPlayers(ctx.room, DRAGON, PANDA);
    startAndOpen(ctx);
    answer(ctx, a, true);
    ctx.clock.advance(20499);
    expect(ctx.room.phase).toBe('answering');
    ctx.clock.advance(1);
    expect(ctx.room.phase).toBe('reveal');
    expect(youOnReveal(ctx, b)).toEqual({ points: 0, wasCorrect: false, total: 0 });
  });

  it('ignores an answer that comes after the reveal', () => {
    const ctx = setup();
    const [a, b] = addPlayers(ctx.room, DRAGON, PANDA);
    startAndOpen(ctx);
    answer(ctx, a, true);
    ctx.clock.advance(20500);
    answer(ctx, b, true);
    expect(ctx.out.sent('answer:received', b)).toHaveLength(0);
    expect(youOnReveal(ctx, b).points).toBe(0);
  });

  it('reveals at once when everyone connected has answered', () => {
    const ctx = setup();
    const [a, b] = addPlayers(ctx.room, DRAGON, PANDA);
    startAndOpen(ctx);
    answer(ctx, a, true);
    ctx.room.disconnect(b);
    expect(ctx.room.phase).toBe('reveal');
  });

  it('does not skip the question when every phone drops at once', () => {
    const ctx = setup();
    const joined = ctx.room.join(DRAGON);
    startAndOpen(ctx);
    ctx.room.disconnect(joined.playerId);
    expect(ctx.room.phase).toBe('answering');

    // The phone comes back (a reload) and can still answer, with the same question.
    expect(ctx.room.rejoin(joined.playerToken)).toBe(joined.playerId);
    ctx.out.clear();
    ctx.room.catchUp(joined.playerId);
    expect(ctx.out.sent('question:open', joined.playerId)).toHaveLength(1);

    // And if nobody comes back, the timer still ends the question.
    ctx.room.disconnect(joined.playerId);
    ctx.clock.advance(20500);
    expect(ctx.room.phase).toBe('reveal');
  });

  it('gives full points to every right answer in accuracy mode', () => {
    const ctx = setup({ settings: { accuracyMode: true } });
    const [a] = addPlayers(ctx.room, DRAGON);
    startAndOpen(ctx);
    ctx.clock.advance(15000);
    answer(ctx, a, true);
    expect(youOnReveal(ctx, a).points).toBe(1000);
  });

  it('uses the question’s own points for double or no points', () => {
    const double = setup({ questions: [makeQuestion('好', { points: 2000 })] });
    const [a] = addPlayers(double.room, DRAGON);
    startAndOpen(double);
    answer(double, a, true);
    expect(youOnReveal(double, a).points).toBe(2000);

    const none = setup({ questions: [makeQuestion('好', { points: 0 })] });
    const [b] = addPlayers(none.room, DRAGON);
    startAndOpen(none);
    answer(none, b, true);
    expect(youOnReveal(none, b).points).toBe(0);
  });

  it('counts how many players picked each choice', () => {
    const ctx = setup();
    const [a, b, c] = addPlayers(ctx.room, DRAGON, PANDA, TIGER);
    startAndOpen(ctx);
    const right = choiceIndex(ctx, 0, true);
    const wrong = choiceIndex(ctx, 0, false);
    answer(ctx, a, true);
    answer(ctx, b, true);
    answer(ctx, c, false);

    const reveal = ctx.out.last('question:reveal', 'screens');
    expect(reveal.correct).toBe(right);
    expect(reveal.distribution[right]).toBe(2);
    expect(reveal.distribution[wrong]).toBe(1);
    expect(reveal.distribution.reduce((x, y) => x + y)).toBe(3);
  });
});

describe('moving on', () => {
  it('has nothing to move on to in the lobby or the intro', () => {
    const { room } = setup();
    addPlayers(room, DRAGON);
    expect(room.next()).toEqual(expect.any(String));
    room.start();
    expect(room.next()).toEqual(expect.any(String));
  });

  it('skips the rest of the timer when the host presses Next', () => {
    const ctx = setup();
    addPlayers(ctx.room, DRAGON);
    startAndOpen(ctx);
    expect(ctx.room.next()).toBeNull();
    expect(ctx.room.phase).toBe('reveal');
    ctx.clock.advance(30000);
    expect(ctx.out.sent('question:reveal', 'screens')).toHaveLength(1);
  });

  it('goes reveal → leaderboard → next question → podium → ended', () => {
    const ctx = setup();
    const [a, b] = addPlayers(ctx.room, DRAGON, PANDA);
    startAndOpen(ctx);
    answer(ctx, a, true);
    answer(ctx, b, true);
    expect(ctx.out.last('question:reveal', 'screens').isLast).toBe(false);

    expect(ctx.room.next()).toBeNull();
    expect(ctx.room.phase).toBe('leaderboard');
    expect(ctx.room.next()).toBeNull();
    expect(ctx.room.phase).toBe('intro');
    expect(ctx.out.last('question:intro', 'all')).toMatchObject({ index: 1, total: 2 });

    ctx.clock.advance(3000);
    answer(ctx, a, true, 1);
    answer(ctx, b, true, 1);
    expect(ctx.out.last('question:reveal', 'screens').isLast).toBe(true);

    expect(ctx.room.next()).toBeNull();
    expect(ctx.room.phase).toBe('ended');
    expect(ctx.out.sent('game:podium', 'screens')).toHaveLength(1);
    expect(ctx.room.next()).toEqual(expect.any(String));
  });

  it('shows the top players on the leaderboard and each phone its rank', () => {
    const ctx = setup();
    const [a, b] = addPlayers(ctx.room, DRAGON, PANDA);
    startAndOpen(ctx);
    answer(ctx, b, false);
    answer(ctx, a, true);
    ctx.room.next();

    expect(ctx.out.last('leaderboard', 'screens').top).toEqual([
      { nickname: DRAGON, score: 1000 },
      { nickname: PANDA, score: 0 },
    ]);
    expect(ctx.out.last('leaderboard', a)).toEqual({ you: { rank: 1, score: 1000 } });
    expect(ctx.out.last('leaderboard', b)).toEqual({ you: { rank: 2, score: 0 } });
  });

  it('shows only the top 3 on the podium', () => {
    const ctx = setup({ questions: [makeQuestion('好')] });
    const ids = addPlayers(ctx.room, ...['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
    startAndOpen(ctx);
    ids.forEach((id) => answer(ctx, id, true));
    ctx.room.next();
    expect(ctx.out.sent('game:podium', 'screens')[0].data.top).toHaveLength(3);
  });

  it('adds scores up across questions for the podium', () => {
    const ctx = setup();
    const [a, b] = addPlayers(ctx.room, DRAGON, PANDA);
    playFullGame(ctx, a, b);
    expect(ctx.out.last('game:podium', 'screens').top).toEqual([
      { nickname: DRAGON, score: 2000 },
      { nickname: PANDA, score: 1000 },
    ]);
    expect(ctx.out.last('game:podium', b)).toEqual({ you: { rank: 2, score: 1000 } });
  });
});

describe('phones that drop and come back', () => {
  it('keeps the score and the id', () => {
    const ctx = setup();
    const joined = ctx.room.join(DRAGON);
    const [b] = addPlayers(ctx.room, PANDA);
    startAndOpen(ctx);
    answer(ctx, joined.playerId, true);
    answer(ctx, b, false);

    ctx.room.disconnect(joined.playerId);
    expect(ctx.room.rejoin(joined.playerToken)).toBe(joined.playerId);
    ctx.out.clear();
    ctx.room.catchUp(joined.playerId);
    expect(ctx.out.last('player:status', joined.playerId)).toEqual({ phase: 'reveal', score: 1000 });
  });

  it('does not know a token it never gave out', () => {
    const { room } = setup();
    addPlayers(room, DRAGON);
    expect(room.rejoin('made-up-token')).toBeNull();
  });

  it('shows a phone that has not answered the open question again', () => {
    const ctx = setup();
    const [a, b] = addPlayers(ctx.room, DRAGON, PANDA);
    startAndOpen(ctx);
    answer(ctx, b, true);
    ctx.out.clear();

    ctx.room.catchUp(a);
    expect(ctx.out.sent('question:open', a)).toHaveLength(1);
    expect(ctx.out.last('question:open', a)).not.toHaveProperty('char');

    ctx.room.catchUp(b);
    expect(ctx.out.last('player:status', b)).toEqual({ phase: 'answering', score: 0 });
  });
});

describe('removing a player', () => {
  it('tells the phone and updates the lobby', () => {
    const { room, out } = setup();
    const [a, b] = addPlayers(room, DRAGON, PANDA);
    room.kick(b);
    expect(out.last('player:kicked', b)).toEqual({});
    expect(out.last('room:lobby', 'all').players).toEqual([{ id: a, nickname: DRAGON }]);
  });

  it('reveals if the player everyone was waiting for is removed', () => {
    const ctx = setup();
    const [a, b] = addPlayers(ctx.room, DRAGON, PANDA);
    startAndOpen(ctx);
    answer(ctx, a, true);
    ctx.room.kick(b);
    expect(ctx.room.phase).toBe('reveal');
  });
});

describe('ending and cleaning up', () => {
  it('end() tells everyone and stops the clock', () => {
    const ctx = setup();
    addPlayers(ctx.room, DRAGON);
    ctx.room.start();
    ctx.room.end();
    expect(ctx.room.phase).toBe('ended');
    expect(ctx.out.last('game:ended', 'all')).toEqual({});
    expect(ctx.clock.pending()).toBe(0);
    ctx.clock.advance(5000);
    expect(ctx.out.sent('question:open')).toHaveLength(0);
  });

  it('dispose() clears the running timer', () => {
    const ctx = setup();
    addPlayers(ctx.room, DRAGON);
    ctx.room.start();
    expect(ctx.clock.pending()).toBe(1);
    ctx.room.dispose();
    expect(ctx.clock.pending()).toBe(0);
  });
});

describe('the shared protocol', () => {
  it('every message GameRoom sends matches a shared schema, and every schema is used', () => {
    const ctx = setup();
    const [a, b, c] = addPlayers(ctx.room, DRAGON, PANDA, TIGER);
    ctx.room.kick(c);
    playFullGame(ctx, a, b);
    ctx.room.catchUp(a);
    ctx.room.end();

    for (const { to, event, data } of ctx.out.log) {
      expect(Object.hasOwn(ServerMessages, event), `no schema for ${event}`).toBe(true);
      expect(ServerMessages[event].safeParse(data).success, `${event} to ${to}`).toBe(true);
    }
    const seen = [...new Set(ctx.out.log.map((m) => m.event))].sort();
    expect(seen).toEqual(Object.keys(ServerMessages).sort());
  });

  it('screenState() fits the reply the host and TV wait for', () => {
    const ctx = setup();
    addPlayers(ctx.room, DRAGON);
    expect(Replies['host:rejoin'].safeParse({ ok: true, state: ctx.room.screenState() }).success).toBe(true);
    startAndOpen(ctx);
    expect(Replies['display:join'].safeParse({ ok: true, state: ctx.room.screenState() }).success).toBe(true);
    const created = { ok: true, roomCode: '123456', hostToken: HOST_TOKEN, state: ctx.room.screenState() };
    expect(Replies['host:create'].safeParse(created).success).toBe(true);
  });
});
