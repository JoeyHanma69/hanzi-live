import { useEffect, useReducer, useState } from 'react';
import { socket, call, listen } from '../../lib/socket.js';
import { syncClock } from '../../lib/serverClock.js';
import { keepScreenOn } from '../../lib/wakeLock.js';
import { AnswerTiles } from '../../components/AnswerTiles.jsx';
import { Leaderboard } from '../../components/Leaderboard.jsx';
import { QrJoin } from '../../components/QrJoin.jsx';
import { Timer } from '../../components/Timer.jsx';
import './tv.css';

const copy = {
  join: '扫码加入 Scan to join',
  orGoTo: 'or go to',
  code: '房间号 Game code',
  players: (n) => `${n} 人 players`,
  waiting: '等待玩家… Waiting for players',
  question: (i, n) => `第 ${i} 题 · Question ${i} of ${n}`,
  rounds: { read: '看字选音 Read it', write: '听音写字 Write it', nameStroke: '认笔画 Name the stroke' },
  ask: { pinyin: '拼音是什么？ What’s the pinyin?', meaning: '什么意思？ What does it mean?' },
  answered: (a, n) => `${a} / ${n} answered`,
  top: '排行榜 Leaderboard',
  podium: '冠军 Winners',
  ended: '谢谢参加！ Thanks for playing',
  connecting: '连接中… Connecting…',
  lost: 'This TV isn’t connected to a game. Open it again from the host screen.',
};

const initial = { connected: false, phase: 'lobby', roomCode: '', players: [], intro: null, question: null, reveal: null, top: [], answered: 0 };

function reducer(state, { type, data }) {
  switch (type) {
    case 'joined': return { ...state, connected: true, phase: data.phase, roomCode: data.roomCode, players: data.players };
    case 'room:lobby': return { ...state, players: data.players };
    case 'question:intro': return { ...state, phase: 'intro', intro: data, question: null, reveal: null, answered: 0 };
    case 'question:open': return { ...state, phase: 'answering', question: data };
    case 'question:progress': return { ...state, answered: data.answered };
    case 'question:reveal': return { ...state, phase: 'reveal', reveal: data };
    case 'leaderboard': return { ...state, phase: 'leaderboard', top: data.top ?? [] };
    case 'game:podium': return { ...state, phase: 'podium', top: data.top ?? [] };
    case 'game:ended': return { ...state, phase: 'ended' };
    default: return state;
  }
}

/** Scale a fixed 1920×1080 stage to fit any screen, centred, so sizes in DESIGN-SYSTEM.md hold on every TV. */
function useStageFit() {
  const [fit, setFit] = useState({ scale: 1, x: 0, y: 0 });
  useEffect(() => {
    const measure = () => {
      const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
      setFit({ scale, x: (window.innerWidth - 1920 * scale) / 2, y: (window.innerHeight - 1080 * scale) / 2 });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  return fit;
}

export default function Tv() {
  const [state, dispatch] = useReducer(reducer, initial);
  const [error, setError] = useState('');
  const { scale, x, y } = useStageFit();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomCode = params.get('room');
    const hostToken = params.get('key');
    const join = async () => {
      const res = await call('display:join', { roomCode, hostToken });
      if (res.ok) { setError(''); dispatch({ type: 'joined', data: res.state }); }
      else setError(copy.lost);
    };
    const stop = listen(
      ['room:lobby', 'question:intro', 'question:open', 'question:progress', 'question:reveal', 'leaderboard', 'game:podium', 'game:ended'],
      (type, data) => {
        if (type === 'question:open') syncClock(data.serverNow);
        dispatch({ type, data });
      },
    );
    socket.on('connect', join); // first connect and every reconnect
    socket.connect();
    const release = keepScreenOn();
    return () => { stop(); socket.off('connect', join); socket.disconnect(); release(); };
  }, []);

  return (
    <div className="tv-viewport">
      <div className="tv-stage" style={{ transform: `translate(${x}px, ${y}px) scale(${scale})` }}>
        {error ? <p className="tv-message">{error}</p> : <Screen state={state} />}
      </div>
    </div>
  );
}

function Screen({ state }) {
  const { connected, phase, players, intro, question, reveal, top, answered, roomCode } = state;

  if (!connected) return <p className="tv-message">{copy.connecting}</p>;

  if (phase === 'lobby') {
    const joinUrl = `${window.location.origin}/join?code=${roomCode}`;
    return (
      <div className="tv-lobby">
        <section className="tv-join">
          <p className="tv-label">{copy.join}</p>
          <QrJoin url={joinUrl} size={280} />
          <p className="tv-label">{copy.code}</p>
          <p className="tv-code num">{roomCode.replace(/(\d{3})(\d{3})/, '$1 $2')}</p>
          <p className="muted tv-url">{copy.orGoTo} {window.location.host}/join</p>
        </section>
        <section className="tv-players">
          <h2 className="num">{copy.players(players.length)}</h2>
          {players.length === 0 && <p className="muted">{copy.waiting}</p>}
          <ul className="chips tv-chips">
            {players.map((p) => <li key={p.id} className="chip">{p.nickname}</li>)}
          </ul>
        </section>
      </div>
    );
  }

  if (phase === 'intro' && intro) {
    return (
      <div className="tv-center">
        <p className="tv-label num">{copy.question(intro.index + 1, intro.total)}</p>
        <h1 className="tv-round">{copy.rounds[intro.round] ?? intro.round}</h1>
      </div>
    );
  }

  if ((phase === 'answering' || phase === 'reveal') && question) {
    const total = question.endsAt - question.serverNow;
    return (
      <div className="tv-question">
        <header className="tv-q-top">
          {/* A deck writes the prompt out in full; the short keys in `copy.ask` are a fallback. */}
          <p className="tv-label">{copy.ask[question.ask] ?? question.ask}</p>
          {phase === 'answering' && <Timer endsAt={question.endsAt} totalMs={total} size={120} />}
        </header>
        {/* Step 3 swaps this text for the stroke-drawn ColouredCharacter. */}
        <div className="tv-hanzi zh" lang="zh-CN">{question.char}</div>
        <p className="tv-answered num" aria-live="polite">
          {phase === 'answering' ? copy.answered(answered, players.length) : ' '}
        </p>
        <AnswerTiles
          className="tv-tiles"
          choices={question.choices ?? []}
          correct={phase === 'reveal' ? reveal?.correct : null}
          counts={phase === 'reveal' ? reveal?.distribution : null}
        />
      </div>
    );
  }

  if (phase === 'leaderboard' || phase === 'podium') {
    return (
      <div className="tv-board">
        <h1 className={phase === 'podium' ? 'tv-podium-title' : ''}>{phase === 'podium' ? copy.podium : copy.top}</h1>
        <Leaderboard top={top} />
      </div>
    );
  }

  if (phase === 'ended') return <p className="tv-message">{copy.ended}</p>;
  return null;
}