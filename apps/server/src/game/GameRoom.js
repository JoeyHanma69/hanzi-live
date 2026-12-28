// One live game. No Socket.IO in here: it talks to the outside world through `out`,
// so it can be tested with fakes and moved to another transport later.
//
// out = {
//   all(event, data)               TV, host and every player
//   screens(event, data)           TV and host only
//   player(playerId, event, data)  one player
// }
import { scoreChoice } from '@hanzi-live/shared';
import { checkNickname } from './nicknames.js';
import { newId, newToken } from '../rooms/codes.js';

export const realClock = { now: () => Date.now(), set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h) };

const INTRO_MS = 3000;
const DEFAULT_TIMER_S = 20;

// Phases: lobby → intro → answering → reveal → leaderboard → (next question) … → podium → ended
export class GameRoom {
  phase = 'lobby';
  lastActivity;
  #index = -1;
  #players = new Map();   // id → { id, token, nickname, score, connected, answer?, lastPoints, lastCorrect }
  #timer;
  #openedAt = 0;
  #endsAt = 0;
  #current;               // { q, choices, correct, questionId }

  constructor(code, hostToken, deck, settings, out, clock = realClock) {
    this.code = code;
    this.hostToken = hostToken;
    this.deck = deck;
    this.settings = settings;
    this.out = out;
    this.clock = clock;
    this.lastActivity = clock.now();
  }

  // ---------- players ----------
  join(rawNickname) {
    this.#touch();
    if (this.phase !== 'lobby' && !this.settings.allowLateJoin) return { ok: false, message: 'This game has already started.' };
    if (this.#players.size >= 60) return { ok: false, message: 'This game is full.' };
    const check = checkNickname(rawNickname, [...this.#players.values()].map((p) => p.nickname));
    if (!check.ok) return check;
    const p = { id: newId(), token: newToken(), nickname: check.nickname, score: 0, connected: true, lastPoints: 0, lastCorrect: false };
    this.#players.set(p.id, p);
    this.#sendLobby();
    return { ok: true, playerId: p.id, playerToken: p.token };
  }

  /** Phone came back after a disconnect. Returns the player id, or null if the token is unknown. */
  rejoin(token) {
    this.#touch();
    const p = [...this.#players.values()].find((x) => x.token === token);
    if (!p) return null;
    p.connected = true;
    if (this.phase === 'lobby') this.#sendLobby();
    return p.id;
  }

  nicknameOf(playerId) {
    return this.#players.get(playerId)?.nickname;
  }

  /** What a (re)connecting phone needs to catch up with the current screen. */
  catchUp(playerId) {
    const p = this.#players.get(playerId);
    if (!p) return;
    if (this.phase === 'answering' && this.#current && !p.answer) this.out.player(p.id, 'question:open', this.#playerQuestion());
    else this.out.player(p.id, 'player:status', { phase: this.phase, score: p.score });
  }

  disconnect(playerId) {
    const p = this.#players.get(playerId);
    if (!p) return;
    p.connected = false;                       // keep the score: phones lock and Wi-Fi drops
    if (this.phase === 'answering') this.#checkAllAnswered();
  }

  kick(playerId) {
    this.#touch();
    if (!this.#players.delete(playerId)) return;
    this.out.player(playerId, 'player:kicked', {});
    this.#sendLobby();
    if (this.phase === 'answering') this.#checkAllAnswered();
  }

  // ---------- host controls (return an error message, or null when fine) ----------
  start() {
    this.#touch();
    if (this.phase !== 'lobby') return 'The game has already started.';
    if (this.#players.size === 0) return 'Wait for at least one player.';
    this.#intro(0);
    return null;
  }

  /** The host's "Next" button: reveal → leaderboard → next question … → podium. */
  next() {
    this.#touch();
    if (this.phase === 'answering') { this.#reveal(); return null; }          // skip the rest of the timer
    if (this.phase === 'reveal') {
      if (this.#index >= this.deck.questions.length - 1) this.#podium(); else this.#leaderboard();
      return null;
    }
    if (this.phase === 'leaderboard') { this.#intro(this.#index + 1); return null; }
    return 'Nothing to move on to right now.';
  }

  end() {
    this.#touch();
    this.clock.clear(this.#timer);
    this.phase = 'ended';
    this.out.all('game:ended', {});
  }

  /** Lets a reconnecting host or TV redraw the current screen. */
  screenState() {
    return { phase: this.phase, roomCode: this.code, deckTitle: this.deck.title, players: this.#playerList(), index: this.#index, total: this.deck.questions.length };
  }

  // ---------- answers ----------
  answer(playerId, questionId, choice) {
    const p = this.#players.get(playerId);
    if (!p || this.phase !== 'answering' || !this.#current || questionId !== this.#current.questionId || p.answer) return;
    const atMs = this.clock.now() - this.#openedAt;
    if (atMs > this.#endsAt - this.#openedAt + 500) return;                  // too late (0.5 s grace)
    p.answer = { choice, atMs };
    this.#touch();
    this.out.player(p.id, 'answer:received', {});
    this.#checkAllAnswered();
  }

  dispose() { this.clock.clear(this.#timer); }

  // ---------- phases ----------
  #intro(i) {
    this.clock.clear(this.#timer);
    this.#index = i;
    const q = this.deck.questions[i];
    const order = shuffle([0, 1, 2, 3]);
    this.#current = { q, choices: order.map((k) => q.choices[k]), correct: order.indexOf(q.answer), questionId: newId() };
    for (const p of this.#players.values()) p.answer = undefined;
    this.phase = 'intro';
    this.out.all('question:intro', { questionId: this.#current.questionId, index: i, total: this.deck.questions.length, round: q.round });
    this.#timer = this.clock.set(() => this.#open(), INTRO_MS);
  }

  #open() {
    const c = this.#current;
    const timerMs = (c.q.timerS ?? DEFAULT_TIMER_S) * 1000;
    this.#openedAt = this.clock.now();
    this.#endsAt = this.#openedAt + timerMs;
    this.phase = 'answering';
    this.out.screens('question:open', {
      questionId: c.questionId, round: c.q.round, char: c.q.char, ask: c.q.ask,
      choices: c.choices, endsAt: this.#endsAt, serverNow: this.#openedAt,
    });
    for (const p of this.#players.values()) this.out.player(p.id, 'question:open', this.#playerQuestion());
    this.#timer = this.clock.set(() => this.#reveal(), timerMs + 500);
  }

  /** The phone gets the choices but never which one is right. */
  #playerQuestion() {
    const c = this.#current;
    return { questionId: c.questionId, round: c.q.round, choices: c.choices, endsAt: this.#endsAt, serverNow: this.clock.now() };
  }

  #checkAllAnswered() {
    const players = [...this.#players.values()];
    const connected = players.filter((p) => p.connected);
    const waiting = connected.filter((p) => !p.answer);
    const answered = players.filter((p) => p.answer).length;
    this.out.screens('question:progress', { answered, total: this.#players.size });
    // If every phone dropped at once (Wi-Fi blip, a reload) don't skip the question: wait for them or the timer.
    if (connected.length > 0 && waiting.length === 0) this.#reveal();
  }

  #reveal() {
    if (this.phase !== 'answering') return;
    this.clock.clear(this.#timer);
    const c = this.#current;
    const timerMs = this.#endsAt - this.#openedAt;
    const distribution = [0, 0, 0, 0];
    for (const p of this.#players.values()) {
      const correct = p.answer?.choice === c.correct;
      if (p.answer) distribution[p.answer.choice] += 1;
      p.lastCorrect = correct;
      p.lastPoints = p.answer
        ? scoreChoice({ correct, responseMs: p.answer.atMs, timerMs, basePoints: c.q.points ?? 1000, accuracyMode: this.settings.accuracyMode })
        : 0;
      p.score += p.lastPoints;
    }
    this.phase = 'reveal';
    this.out.screens('question:reveal', { correct: c.correct, distribution, isLast: this.#index >= this.deck.questions.length - 1 });
    for (const p of this.#players.values()) {
      this.out.player(p.id, 'question:reveal', { correct: c.correct, you: { points: p.lastPoints, wasCorrect: p.lastCorrect, total: p.score } });
    }
  }

  #ranked() { return [...this.#players.values()].sort((a, b) => b.score - a.score); }

  #leaderboard() {
    this.phase = 'leaderboard';
    const ranked = this.#ranked();
    this.out.screens('leaderboard', { top: ranked.slice(0, 5).map((p) => ({ nickname: p.nickname, score: p.score })) });
    ranked.forEach((p, i) => this.out.player(p.id, 'leaderboard', { you: { rank: i + 1, score: p.score } }));
  }

  #podium() {
    this.phase = 'podium';
    const ranked = this.#ranked();
    this.out.screens('game:podium', { top: ranked.slice(0, 3).map((p) => ({ nickname: p.nickname, score: p.score })) });
    ranked.forEach((p, i) => this.out.player(p.id, 'game:podium', { you: { rank: i + 1, score: p.score } }));
    this.phase = 'ended';
  }

  // ---------- helpers ----------
  #playerList() { return [...this.#players.values()].map((p) => ({ id: p.id, nickname: p.nickname })); }
  #sendLobby() { this.out.all('room:lobby', { roomCode: this.code, players: this.#playerList() }); }
  #touch() { this.lastActivity = this.clock.now(); }
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}