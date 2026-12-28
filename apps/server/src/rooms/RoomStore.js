import { GameRoom, realClock } from '../game/GameRoom.js';
import { newRoomCode, newToken } from './codes.js';

const ENDED_KEEP_MS = 30 * 60 * 1000;   // a finished game stays 30 min, so a phone can still see its result
const IDLE_KEEP_MS = 2 * 60 * 60 * 1000; // a game nobody touches for 2 h is dropped
const MAX_ROOMS = 200;                   // stops a loop of host:create calls from filling memory

// Rooms live in memory only. Nothing about players is saved (rule 10).
export class RoomStore {
  #rooms = new Map();

  constructor(clock = realClock) {
    this.clock = clock;
  }

  /** `makeOut(code)` builds the `out` object for the new room. Returns null when the server is full. */
  create(deck, settings, makeOut) {
    if (this.#rooms.size >= MAX_ROOMS) return null;
    const code = newRoomCode((c) => this.#rooms.has(c));
    const room = new GameRoom(code, newToken(), deck, settings, makeOut(code), this.clock);
    this.#rooms.set(code, room);
    return room;
  }

  get(code) {
    return this.#rooms.get(code);
  }

  size() {
    return this.#rooms.size;
  }

  /** Drops finished and forgotten games. Returns how many it removed. */
  sweep() {
    const now = this.clock.now();
    let removed = 0;
    for (const [code, room] of this.#rooms) {
      const quiet = now - room.lastActivity;
      // lastActivity is the moment the game ended, because ending is a host action.
      const expired = room.phase === 'ended' ? quiet > ENDED_KEEP_MS : quiet > IDLE_KEEP_MS;
      if (!expired) continue;
      room.dispose();
      this.#rooms.delete(code);
      removed += 1;
    }
    return removed;
  }

  closeAll() {
    for (const room of this.#rooms.values()) room.dispose();
    this.#rooms.clear();
  }
}
