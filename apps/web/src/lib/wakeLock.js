// Keeps the TV or laptop screen on during a game. Fails quietly where unsupported.
let lock = null;

async function request() {
  try {
    lock = (await navigator.wakeLock?.request('screen')) ?? null;
  } catch {
    lock = null;
  }
}

export function keepScreenOn() {
  request();
  // The browser drops the lock when the tab is hidden, so ask again when it comes back.
  const again = () => { if (document.visibilityState === 'visible') request(); };
  document.addEventListener('visibilitychange', again);
  return () => {
    document.removeEventListener('visibilitychange', again);
    lock?.release();
  };
}
