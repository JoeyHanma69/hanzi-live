// Phones and TVs often have clocks a few seconds off. The server sends its own time with each
// question, so we keep the difference and count down to the server's endsAt.
let offset = 0;

export function syncClock(serverNow) {
  offset = serverNow - Date.now();
}

export function serverTime() {
  return Date.now() + offset;
}
