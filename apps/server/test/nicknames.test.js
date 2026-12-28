import { describe, expect, it } from 'vitest';
import { checkNickname } from '../src/game/nicknames.js';

describe('checkNickname', () => {
  it('accepts a normal name and trims it', () => {
    expect(checkNickname('  小龙  ', [])).toEqual({ ok: true, nickname: '小龙' });
  });

  it('rejects empty and whitespace-only', () => {
    expect(checkNickname('', []).ok).toBe(false);
    expect(checkNickname('   ', []).ok).toBe(false);
    expect(checkNickname(undefined, []).ok).toBe(false);
  });

  it('allows 16 characters, rejects 17', () => {
    expect(checkNickname('a'.repeat(16), []).ok).toBe(true);
    expect(checkNickname('a'.repeat(17), []).ok).toBe(false);
  });

  it('counts Chinese characters as one each', () => {
    expect(checkNickname('小'.repeat(16), []).ok).toBe(true);
  });

  it('rejects emails and phone numbers', () => {
    expect(checkNickname('me@mail.com', []).ok).toBe(false);
    expect(checkNickname('0412 345 678', []).ok).toBe(false);
    expect(checkNickname('Dragon7', []).ok).toBe(true);
  });

  it('rejects rude words, even disguised', () => {
    expect(checkNickname('sh1t', []).ok).toBe(false);
    expect(checkNickname('f.u.c.k', []).ok).toBe(false);
    expect(checkNickname('傻逼', []).ok).toBe(false);
  });

  it('rejects duplicates, ignoring case', () => {
    expect(checkNickname('Panda', ['panda']).ok).toBe(false);
  });
});
