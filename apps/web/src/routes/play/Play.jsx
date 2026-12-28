import { useEffect, useReducer, useState } from 'react';
import { socket, call, listen } from '../../lib/socket.js';
import { syncClock } from '../../lib/serverClock.js';
import { AnswerTiles } from '../../components/AnswerTiles.jsx';
import { Timer } from '../../components/Timer.jsx';
import './play.css';

const copy = {
  title: 'Hanzi Live',
  code: '房间号 Game code',
  nickname: '昵称 Nickname',
  join: '加入 Join',
  joining: 'Joining…',
  youreIn: '你在里面了！ You’re in!',
  lookAtTv: '看电视 Look at the TV',
  getReady: '准备好了吗？ Get ready…',
  question: (i, n) => `Question ${i} / ${n}`,
  answerIn: '已提交 Answer in',
  waitOthers: 'Waiting for everyone else…',
  right: '对！ Correct',
  wrong: '不对 Not this time',
  noAnswer: '时间到 Time’s up',
  total: (n) => `Total ${n.toLocaleString()}`,
  rank: (r) => `第 ${r} 名 · You’re number ${r}`,
  ended: '谢谢参加！ Thanks for playing',
  kicked: 'The host removed you from this game.',
  playAgain: '再玩一次 Join another game',
};

const STORE = { room: 'hl.roomCode', token: 'hl.playerToken' };

const initial = { stage: 'join', nickname: '', question: null, picked: null, result: null, rank: null, score: 0, info: null };

// What a phone shows after it reconnects, from the phase the server says the game is in.
// "answering" here means this player already answered: an unanswered phone gets the question again.
function statusStage(phase) {
  if (phase === 'ended') return 'ended';
  if (phase === 'answering') return 'locked';
  return 'waiting';
}

function reducer(state, { type, data }) {
  switch (type) {
    // On a rejoin or late join the server sends the current screen before this reply arrives,
    // so only move on from the join form. Otherwise "You're in" would cover the question.
    case 'joined': return { ...state, stage: state.stage === 'join' ? 'waiting' : state.stage, nickname: data.nickname ?? state.nickname };
    case 'player:status': return { ...state, stage: statusStage(data.phase), score: data.score };
    case 'question:intro': return { ...state, stage: 'intro', info: data, question: null, picked: null, result: null };
    case 'question:open': return { ...state, stage: 'answering', question: data, picked: null };
    case 'picked': return { ...state, stage: 'answered', picked: data };
    case 'question:reveal': return { ...state, stage: 'result', result: data.you ?? null, score: data.you?.total ?? state.score };
    case 'leaderboard': return { ...state, stage: 'rank', rank: data.you?.rank ?? null };
    case 'game:podium': return { ...state, stage: 'final', rank: data.you?.rank ?? null };
    case 'game:ended': return { ...state, stage: 'ended' };
    case 'player:kicked': return { ...state, stage: 'kicked' };
    case 'reset': return initial;
    default: return state;
  }
}

export default function Play() {
  const [state, dispatch] = useReducer(reducer, initial);
  const [code, setCode] = useState(() => new URLSearchParams(window.location.search).get('code') ?? '');
  const [nickname, setNickname] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const stop = listen(
      ['player:status', 'question:intro', 'question:open', 'question:reveal', 'leaderboard', 'game:podium', 'game:ended', 'player:kicked'],
      (type, data) => {
        if (type === 'question:open') syncClock(data.serverNow);
        if (type === 'player:kicked' || type === 'game:ended') forget();
        dispatch({ type, data });
      },
    );
    // Phone locked or Wi-Fi dropped: rejoin with the saved token and keep the score.
    const rejoin = async () => {
      const roomCode = sessionStorage.getItem(STORE.room);
      const playerToken = sessionStorage.getItem(STORE.token);
      if (!roomCode || !playerToken) return;
      const res = await call('player:rejoin', { roomCode, playerToken });
      if (res.ok) dispatch({ type: 'joined', data: { nickname: res.nickname } });
      else { forget(); dispatch({ type: 'reset' }); }
    };
    socket.on('connect', rejoin);
    socket.connect();
    return () => { stop(); socket.off('connect', rejoin); socket.disconnect(); };
  }, []);

  function forget() {
    sessionStorage.removeItem(STORE.room);
    sessionStorage.removeItem(STORE.token);
  }

  async function join(e) {
    e.preventDefault();
    setBusy(true); setError('');
    const roomCode = code.replace(/\D/g, '');
    const res = await call('player:join', { roomCode, nickname });
    setBusy(false);
    if (!res.ok) return setError(res.message);
    sessionStorage.setItem(STORE.room, roomCode);
    sessionStorage.setItem(STORE.token, res.playerToken);
    dispatch({ type: 'joined', data: { nickname: nickname.trim() } });
  }

  function pick(i) {
    socket.emit('player:answer', { questionId: state.question.questionId, choice: i });
    dispatch({ type: 'picked', data: i });
  }

  const { stage, question, picked, result, rank, score, info } = state;

  if (stage === 'join') {
    return (
      <main className="play play-join">
        <h1 className="play-logo">{copy.title}</h1>
        <form className="card play-form" onSubmit={join}>
          <div className="field">
            <label htmlFor="code">{copy.code}</label>
            <input id="code" className="input code num" inputMode="numeric" autoComplete="off" maxLength={7}
              value={code} onChange={(e) => setCode(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="nick">{copy.nickname}</label>
            <input id="nick" className="input" maxLength={16} autoComplete="off"
              value={nickname} onChange={(e) => setNickname(e.target.value)} required />
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn btn-primary" disabled={busy}>{busy ? copy.joining : copy.join}</button>
        </form>
      </main>
    );
  }

  return (
    <main className="play" aria-live="polite">
      <header className="play-top">
        <span>{state.nickname}</span>
        <span className="num muted">{score.toLocaleString()}</span>
      </header>

      {stage === 'waiting' && <Message big={copy.youreIn} small={copy.lookAtTv} />}

      {stage === 'locked' && <Message big={copy.answerIn} small={copy.waitOthers} />}

      {stage === 'intro' && info &&<Message big={copy.getReady} small={copy.question(info.index + 1, info.total)} />}

      {(stage === 'answering' || stage === 'answered') && question && (
        <section className="play-answer">
          <div className="play-timer">
            <Timer endsAt={question.endsAt} totalMs={question.endsAt - question.serverNow} size={56} />
            <span className="muted">{stage === 'answered' ? copy.answerIn : copy.lookAtTv}</span>
          </div>
          <AnswerTiles className="play-tiles" choices={question.choices ?? []} picked={picked} onPick={pick} />
          {stage === 'answered' && <p className="muted play-wait">{copy.waitOthers}</p>}
        </section>
      )}

      {stage === 'result' && (
        result?.wasCorrect
          ? <Message big={<span className="result-right">✓ {copy.right}</span>} small={<span className="points num">+{result.points}</span>} />
          : <Message big={picked === null ? copy.noAnswer : `✕ ${copy.wrong}`} small={copy.total(score)} />
      )}

      {(stage === 'rank' || stage === 'final') && rank && (
        <Message big={copy.rank(rank)} small={copy.total(score)} />
      )}

      {stage === 'ended' && <Message big={copy.ended} small={copy.total(score)} />}

      {stage === 'kicked' && <Message big={copy.kicked} small="" />}

      {(stage === 'ended' || stage === 'kicked' || stage === 'final') && (
        <button className="btn" onClick={() => { forget(); dispatch({ type: 'reset' }); }}>{copy.playAgain}</button>
      )}
    </main>
  );
}

function Message({ big, small }) {
  return (
    <section className="play-message">
      <h2>{big}</h2>
      {small && <p>{small}</p>}
    </section>
  );
}