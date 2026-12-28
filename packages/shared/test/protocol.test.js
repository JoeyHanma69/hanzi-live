import { describe, expect, it } from 'vitest';
import { ClientMessages, QuestionOpenPhone, Replies, ServerMessages, checkClientMessage } from '../src/protocol.js';

const token = 'abcdefghijklmnopqrstuvwx'; // 24 chars, like newToken()
const check = (event, payload) => checkClientMessage(event, payload);

describe('checkClientMessage', () => {
  it('accepts host:create and fills in the default settings', () => {
    const res = check('host:create', { deckId: 'starter-1', mode: 'learner' });
    expect(res).toEqual({
      ok: true,
      data: { deckId: 'starter-1', mode: 'learner', settings: { accuracyMode: false, allowLateJoin: false } },
    });
  });

  it('keeps the settings the host chose', () => {
    const res = check('host:create', { deckId: 'a', mode: 'learner', settings: { accuracyMode: true } });
    expect(res.data.settings).toEqual({ accuracyMode: true, allowLateJoin: false });
  });

  it('rejects an unknown mode', () => {
    expect(check('host:create', { deckId: 'a', mode: 'hard' }).ok).toBe(false);
  });

  it('needs a 6-digit room code to join', () => {
    expect(check('player:join', { roomCode: '123456', nickname: '小龙' }).ok).toBe(true);
    expect(check('player:join', { roomCode: '12345', nickname: '小龙' }).ok).toBe(false);
    expect(check('player:join', { roomCode: '12345a', nickname: '小龙' }).ok).toBe(false);
  });

  it('caps the raw nickname size but leaves the real rules to checkNickname', () => {
    expect(check('player:join', { roomCode: '123456', nickname: 'x'.repeat(100) }).ok).toBe(true);
    expect(check('player:join', { roomCode: '123456', nickname: 'x'.repeat(101) }).ok).toBe(false);
  });

  it('rejects unknown events, including names that exist on every object', () => {
    for (const event of ['nope', 'constructor', '__proto__', 'toString']) {
      expect(check(event, {}).ok).toBe(false);
    }
  });

  it('accepts a missing payload for events that carry nothing', () => {
    expect(check('host:start', undefined).ok).toBe(true);
    expect(check('host:next', null).ok).toBe(true);
  });

  it('never throws on rubbish', () => {
    for (const junk of [undefined, null, 5, 'x', [], [[]], { a: { b: 1 } }]) {
      for (const event of Object.keys(ClientMessages)) {
        expect(() => check(event, junk)).not.toThrow();
      }
    }
  });

  it('player:answer takes a tap or a write result, not both', () => {
    expect(check('player:answer', { questionId: 'q1abc', choice: 2 }).ok).toBe(true);
    expect(check('player:answer', { questionId: 'q1abc', write: { finished: true, mistakes: 1, hints: 0 } }).ok).toBe(true);
    expect(check('player:answer', { questionId: 'q1abc', choice: 2, write: { finished: true, mistakes: 0, hints: 0 } }).ok).toBe(false);
  });

  it('player:answer rejects a choice outside 0-3', () => {
    for (const choice of [-1, 4, 1.5, '1', null]) {
      expect(check('player:answer', { questionId: 'q1abc', choice }).ok).toBe(false);
    }
  });
});

describe('server messages', () => {
  const open = { questionId: 'q1abc', round: 'read', choices: ['a', 'b', 'c', 'd'], endsAt: 2000, serverNow: 1000 };

  it('a phone question has no answer and no character in it (rule 6)', () => {
    expect(QuestionOpenPhone.safeParse(open).success).toBe(true);
    expect(QuestionOpenPhone.safeParse({ ...open, correct: 1 }).success).toBe(false);
    expect(QuestionOpenPhone.safeParse({ ...open, char: '好' }).success).toBe(false);
  });

  it('question:open accepts the screens shape and the phone shape', () => {
    const schema = ServerMessages['question:open'];
    expect(schema.safeParse({ ...open, char: '好', ask: 'pinyin' }).success).toBe(true);
    expect(schema.safeParse(open).success).toBe(true);
    expect(schema.safeParse({ ...open, choices: ['a'] }).success).toBe(false);
  });

  it('question:reveal accepts both shapes', () => {
    const schema = ServerMessages['question:reveal'];
    expect(schema.safeParse({ correct: 2, distribution: [1, 0, 3, 0], isLast: false }).success).toBe(true);
    expect(schema.safeParse({ correct: 2, you: { points: 800, wasCorrect: true, total: 800 } }).success).toBe(true);
  });

  it('leaderboard shows at most 5 on the TV, podium at most 3', () => {
    const rows = (n) => Array.from({ length: n }, (_, i) => ({ nickname: `p${i}`, score: i }));
    expect(ServerMessages.leaderboard.safeParse({ top: rows(5) }).success).toBe(true);
    expect(ServerMessages.leaderboard.safeParse({ top: rows(6) }).success).toBe(false);
    expect(ServerMessages['game:podium'].safeParse({ top: rows(3) }).success).toBe(true);
    expect(ServerMessages['game:podium'].safeParse({ top: rows(4) }).success).toBe(false);
  });

  it('a phone leaderboard has your rank', () => {
    expect(ServerMessages.leaderboard.safeParse({ you: { rank: 1, score: 900 } }).success).toBe(true);
    expect(ServerMessages.leaderboard.safeParse({ you: { rank: 0, score: 900 } }).success).toBe(false);
  });
});

describe('replies', () => {
  it('every client event has a reply schema', () => {
    expect(Object.keys(Replies).sort()).toEqual(Object.keys(ClientMessages).sort());
  });

  it('every reply can be a plain failure', () => {
    for (const schema of Object.values(Replies)) {
      expect(schema.safeParse({ ok: false, message: 'Nope.' }).success).toBe(true);
    }
  });

  it('player:rejoin success carries the nickname', () => {
    expect(Replies['player:rejoin'].safeParse({ ok: true, nickname: '小龙' }).success).toBe(true);
    expect(Replies['player:rejoin'].safeParse({ ok: true }).success).toBe(false);
  });

  it('player:join success carries the token', () => {
    const ok = { ok: true, playerId: 'abcd1234', playerToken: token };
    expect(Replies['player:join'].safeParse(ok).success).toBe(true);
    expect(Replies['player:join'].safeParse({ ok: true }).success).toBe(false);
  });
});
