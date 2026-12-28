import { useEffect, useState } from 'react';
import { serverTime } from '../lib/serverClock.js';

const copy = {
  secondsLeft: (n) => `${n} seconds left`,
};

/** Ring that empties as time runs out. Counts down to the server's endsAt, never a local guess. */
export function Timer({ endsAt, totalMs, size = 56 }) {
  const [left, setLeft] = useState(() => Math.max(0, endsAt - serverTime()));

  useEffect(() => {
    const tick = () => setLeft(Math.max(0, endsAt - serverTime()));
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [endsAt]);

  const r = size / 2 - 5;
  const circumference = 2 * Math.PI * r;
  const share = totalMs > 0 ? left / totalMs : 0;
  const secs = Math.ceil(left / 1000);

  return (
    <div className={`timer${secs <= 5 ? ' last' : ''}`} role="timer" aria-label={copy.secondsLeft(secs)}>
      <svg width={size} height={size} aria-hidden="true">
        <circle className="track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="6" />
        <circle
          className="ring" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="6"
          strokeDasharray={circumference} strokeDashoffset={circumference * (1 - share)} strokeLinecap="round"
        />
      </svg>
      <span className="secs num" style={{ fontSize: size * 0.36 }}>{secs}</span>
    </div>
  );
}
