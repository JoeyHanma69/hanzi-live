import { useEffect, useReducer, useState } from 'react';
import { socket, call, listen, SERVER_URL } from '../../lib/socket.js';
import './host.css';

const copy = {
  title: '主持 Host',
  deck: '选课 Deck',
  accuracy: '只算对错 Accuracy mode (speed doesn’t count)',
  create: '开始新游戏 Create game',
  openTv: '打开电视画面 Open TV screen',
  start: '开始 Start',
  end: '结束 End game',
  players: '玩家 Players',
  noPlayers: 'Waiting for players to join…',
  remove: (name) => `移除 Remove ${name}?`,
  yes: '移除 Remove',
  no: '取消 Cancel',
  next: {
    intro: '准备中 Get ready…',
    answering: '公布答案 Show answer',
    reveal: '排行榜 Leaderboard',
    revealLast: '颁奖 Podium',
    leaderboard: '下一题 Next question',
  },
  phase: {
    lobby: 'Lobby: players are joining',
    intro: 'Question coming up',
    answering: 'Players are answering',
    reveal: 'Answer shown',
    leaderboard: 'Leaderboard on the TV',
    podium: 'Game over: podium on the TV',
    ended: 'Game over',
  },
  noServer: 'Can’t reach the game server. Is it running?',
};

const STORE = { room: 'hl.host.roomCode', token: 'hl.host.hostToken' };

const initial = { room: null, deckTitle: '', phase: 'lobby', players: [], index: -1, total: 0, answered: 0 };

function reducer(state, { type, data }) {
  switch (type) {
    case 'created': return { ...initial, ...data };
    case 'room:lobby': return { ...state, players: data.players };
    case 'question:intro': return { ...state, phase: 'intro', index: data.index, total: data.total, answered: 0 };
    case 'question:open': return { ...state, phase: 'answering' };
    case 'question:progress': return { ...state, answered: data.answered };
    case 'question:reveal': return { ...state, phase: 'reveal' };
    case 'leaderboard': return { ...state, phase: 'leaderboard' };
    case 'game:podium': return { ...state, phase: 'podium' };
    case 'game:ended': return { ...state, phase: 'ended' };
    case 'reset': return initial;
    default: return state;
  }
}

export default function Host() {
  const [state, dispatch] = useReducer(reducer, initial);
  const [decks, setDecks] = useState([]);
  const [deckId, setDeckId] = useState('');
  const [accuracyMode, setAccuracyMode] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toRemove, setToRemove] = useState(null);

  // Connect, load the deck list, and take back a game after a page reload.
  useEffect(() => {
    socket.connect();
    fetch(`${SERVER_URL}/decks`)
      .then((r) => r.json())
      .then((list) => { setDecks(list); setDeckId(list[0]?.id ?? ''); })
      .catch(() => setError(copy.noServer));

    const stop = listen(
      ['room:lobby', 'question:intro', 'question:open', 'question:progress', 'question:reveal', 'leaderboard', 'game:podium', 'game:ended'],
      (type, data) => dispatch({ type, data }),
    );
    const rejoin = async () => {
      const roomCode = sessionStorage.getItem(STORE.room);
      const hostToken = sessionStorage.getItem(STORE.token);
      if (!roomCode || !hostToken) return;
      const res = await call('host:rejoin', { roomCode, hostToken });
      if (res.ok) dispatch({ type: 'created', data: { room: { roomCode, hostToken }, ...res.state } });
      else { sessionStorage.removeItem(STORE.room); sessionStorage.removeItem(STORE.token); dispatch({ type: 'reset' }); }
    };
    socket.on('connect', rejoin); // also runs after Wi-Fi drops and comes back
    return () => { stop(); socket.off('connect', rejoin); socket.disconnect(); };
  }, []);

  async function create() {
    setBusy(true); setError('');
    const res = await call('host:create', { deckId, mode: 'learner', settings: { accuracyMode } });
    setBusy(false);
    if (!res.ok) return setError(res.message);
    sessionStorage.setItem(STORE.room, res.roomCode);
    sessionStorage.setItem(STORE.token, res.hostToken);
    dispatch({ type: 'created', data: { room: { roomCode: res.roomCode, hostToken: res.hostToken }, ...res.state } });
  }

  async function send(event, payload) {
    setError('');
    const res = await call(event, payload);
    if (!res.ok) setError(res.message);
    return res;
  }

  function openTv() {
    const { roomCode, hostToken } = state.room;
    window.open(`/tv?room=${roomCode}&key=${encodeURIComponent(hostToken)}`, 'hanzi-live-tv');
  }

  async function endGame() {
    await send('host:end');
    sessionStorage.removeItem(STORE.room);
    sessionStorage.removeItem(STORE.token);
  }

  async function remove(player) {
    await send('host:kick', { playerId: player.id });
    setToRemove(null);
  }

  // ---------- before a game: pick a deck ----------
  if (!state.room) {
    return (
      <main className="host">
        <h1>{copy.title}</h1>
        <section className="card host-setup">
          <div className="field">
            <label htmlFor="deck">{copy.deck}</label>
            <select id="deck" className="select" value={deckId} onChange={(e) => setDeckId(e.target.value)}>
              {decks.map((d) => <option key={d.id} value={d.id}>{d.title} · {d.count}</option>)}
            </select>
          </div>
          <label className="check">
            <input type="checkbox" checked={accuracyMode} onChange={(e) => setAccuracyMode(e.target.checked)} />
            {copy.accuracy}
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn btn-primary" onClick={create} disabled={!deckId || busy}>{copy.create}</button>
        </section>
      </main>
    );
  }

  // ---------- during a game ----------
  const { phase, players, index, total, answered } = state;
  const isLast = index >= total - 1;
  const nextLabel = phase === 'reveal' && isLast ? copy.next.revealLast : copy.next[phase];
  const canNext = ['answering', 'reveal', 'leaderboard'].includes(phase);
  const over = phase === 'podium' || phase === 'ended';

  return (
    <main className="host">
      <header className="host-top">
        <div>
          <p className="muted">{state.deckTitle}</p>
          <h1 className="num">{state.room.roomCode.replace(/(\d{3})(\d{3})/, '$1 $2')}</h1>
        </div>
        <button className="btn" onClick={openTv}>{copy.openTv}</button>
      </header>

      <section className="card host-status" aria-live="polite">
        <p>{copy.phase[phase]}</p>
        {index >= 0 && <p className="muted num">Question {index + 1} / {total}</p>}
        {phase === 'answering' && <p className="num">{answered} / {players.length} answered</p>}
      </section>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="host-actions">
        {phase === 'lobby' && (
          <button className="btn btn-primary" onClick={() => send('host:start')} disabled={players.length === 0}>{copy.start}</button>
        )}
        {!over && phase !== 'lobby' && (
          <button className="btn btn-primary" onClick={() => send('host:next')} disabled={!canNext}>{nextLabel}</button>
        )}
        {!over && <button className="btn" onClick={endGame}>{copy.end}</button>}
        {over && <button className="btn btn-primary" onClick={() => { endGame(); dispatch({ type: 'reset' }); }}>{copy.create}</button>}
      </div>

      <section className="card">
        <h2>{copy.players} <span className="muted num">{players.length}</span></h2>
        {players.length === 0 && <p className="muted">{copy.noPlayers}</p>}
        <ul className="chips host-chips">
          {players.map((p) => (
            <li key={p.id}><button className="chip" onClick={() => setToRemove(p)}>{p.nickname}</button></li>
          ))}
        </ul>
        {toRemove && (
          <div className="host-confirm" role="dialog" aria-label={copy.remove(toRemove.nickname)}>
            <p>{copy.remove(toRemove.nickname)}</p>
            <button className="btn btn-small btn-primary" onClick={() => remove(toRemove)}>{copy.yes}</button>
            <button className="btn btn-small" onClick={() => setToRemove(null)}>{copy.no}</button>
          </div>
        )}
      </section>
    </main>
  );
}