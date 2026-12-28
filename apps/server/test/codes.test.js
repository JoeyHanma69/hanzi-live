import { describe, expect, it } from 'vitest';
import { newId, newRoomCode, newToken } from '../src/rooms/codes.js';

describe('codes', () => {
  it('room code is 6 digits', () => {
    for (let i = 0; i < 50; i++) expect(newRoomCode()).toMatch(/^[1-9]\d{5}$/);
  });

  it('room code skips taken codes', () => {
    let calls = 0;
    const code = newRoomCode(() => ++calls < 3);
    expect(calls).toBe(3);
    expect(code).toMatch(/^\d{6}$/);
  });

  it('room code gives up when everything is taken', () => {
    expect(() => newRoomCode(() => true)).toThrow();
  });

  it('tokens are 24 chars and do not repeat', () => {
    const a = newToken();
    expect(a).toHaveLength(24);
    expect(a).not.toBe(newToken());
  });

  it('ids are 8 chars', () => {
    expect(newId()).toHaveLength(8);
  });
});
