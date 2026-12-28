// Plays a whole fake game against a running server: 1 host, 1 TV, 3 phones, every question.
// Run the server first (pnpm dev:server), then: cd apps/server && pnpm smoke
import { connect } from './client.js';

const URL = process.env.SMOKE_URL ?? 'http://localhost:8080';
const NICKNAMES = ['小龙', '快乐熊猫', '老虎'];

const say = (line) => process.stdout.write(`${line}\n`);
const check = (ok, message) => { if (!ok) throw new Error(message); };

async function client() {
  const c = connect(URL);
  await c.ready;
  return c;
}

async function play() {
  const decks = await (await fetch(`${URL}/decks`)).json();
  const deck = decks[0];
  check(deck, 'The server has no decks.');
  say(`Deck: ${deck.title} (${deck.count} questions)`);

  const host = await client();
  const created = await host.ask('host:create', { deckId: deck.id, mode: 'learner', settings: { accuracyMode: false } });
  check(created.ok, `host:create failed: ${created.message}`);
  const { roomCode, hostToken } = created;
  say(`Room ${roomCode}`);

  const tv = await client();
  const shown = await tv.ask('display:join', { roomCode, hostToken });
  check(shown.ok, `display:join failed: ${shown.message}`);

  const phones = [];
  for (const nickname of NICKNAMES) {
    const phone = await client();
    const joined = await phone.ask('player:join', { roomCode, nickname });
    check(joined.ok, `player:join failed: ${joined.message}`);
    phones.push(phone);
  }
  const lobby = await tv.next('room:lobby');
  check(lobby.players.length >= 1, 'The TV saw no players.');

  const started = await host.ask('host:start', {});
  check(started.ok, `host:start failed: ${started.message}`);

  for (let i = 0; i < deck.count; i++) {
    await tv.next('question:intro');
    const open = await tv.next('question:open');
    const phoneOpens = await Promise.all(phones.map((p) => p.next('question:open')));
    check(phoneOpens.every((o) => !('correct' in o) && !('char' in o)), 'A phone got the answer or the character early.');

    // Phones can't know the answer, so each one just picks a different choice.
    const replies = await Promise.all(phones.map((p, k) => (
      p.ask('player:answer', { questionId: open.questionId, choice: (i + k) % 4 })
    )));
    check(replies.every((r) => r.ok), 'A phone answer was refused.');

    const reveal = await tv.next('question:reveal'); // everyone answered, so it comes straight away
    await Promise.all(phones.map((p) => p.next('question:reveal')));
    say(`Question ${i + 1}/${deck.count}: picks ${reveal.distribution.join('/')}, right answer was choice ${reveal.correct}`);

    check((await host.ask('host:next', {})).ok, 'host:next failed after the reveal.');
    if (!reveal.isLast) {
      await tv.next('leaderboard');
      check((await host.ask('host:next', {})).ok, 'host:next failed after the leaderboard.');
    }
  }

  const podium = await tv.next('game:podium');
  const ranks = await Promise.all(phones.map((p) => p.next('game:podium')));
  check(podium.top.length === Math.min(3, NICKNAMES.length), 'The podium has the wrong number of players.');
  check(ranks.every((r) => r.you.rank >= 1), 'A phone got no rank.');

  say('Podium:');
  podium.top.forEach((row, i) => say(`  ${i + 1}. ${row.nickname} ${row.score}`));

  [host, tv, ...phones].forEach((c) => c.close());
}

setTimeout(() => {
  say('Smoke test timed out after 90 s.');
  process.exit(1);
}, 90_000).unref();

play()
  .then(() => say('Smoke test passed.'))
  .catch((err) => {
    say(`Smoke test FAILED: ${err.message}`);
    process.exit(1);
  });
