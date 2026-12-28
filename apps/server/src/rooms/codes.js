import { randomBytes, randomInt } from 'node:crypto';

// crypto, not Math.random: tokens are what stop a player from controlling the game.
export function newToken() {
  return randomBytes(18).toString('base64url');
}

// Short, non-secret id for players and questions.
export function newId() {
  return randomBytes(6).toString('base64url');
}

// 6 digits, no leading zero, so it never gets mistyped as 5 digits.
// `isTaken` lets RoomStore say which codes are already in use.
export function newRoomCode(isTaken = () => false) {
  for (let i = 0; i < 20; i++) {
    const code = String(randomInt(100000, 1000000));
    if (!isTaken(code)) return code;
  }
  throw new Error('No free room code');
}
