// Fakes so GameRoom can be tested without sockets or real time.

/** A clock you move by hand. Timers run in order when you call advance(). */
export function fakeClock(start = 1_000_000) {
  let now = start;
  let nextId = 1;
  const timers = new Map(); // id → { at, fn }

  return {
    now: () => now,
    set(fn, ms) {
      const id = nextId++;
      timers.set(id, { at: now + ms, fn });
      return id;
    },
    clear(id) {
      timers.delete(id);
    },
    advance(ms) {
      const target = now + ms;
      for (;;) {
        const due = [...timers.entries()]
          .filter(([, t]) => t.at <= target)
          .sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
        if (!due) break;
        const [id, timer] = due;
        timers.delete(id);
        now = timer.at; // a timer sees the time it was set for, not the end of the jump
        timer.fn();
      }
      now = target;
    },
    pending: () => timers.size,
  };
}

/** Records everything GameRoom sends. `to` is 'all', 'screens' or a player id. */
export function fakeOut() {
  const log = [];
  const sent = (event, to) => log.filter((m) => m.event === event && (to === undefined || m.to === to));
  return {
    log,
    all: (event, data) => log.push({ to: 'all', event, data }),
    screens: (event, data) => log.push({ to: 'screens', event, data }),
    player: (id, event, data) => log.push({ to: id, event, data }),
    sent,
    last: (event, to) => sent(event, to).at(-1)?.data,
    clear: () => { log.length = 0; },
  };
}
