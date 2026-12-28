import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadDecks } from '../src/game/decks.js';

const question = (extra = {}) => ({
  round: 'read', char: '好', ask: 'pinyin', choices: ['a', 'b', 'c', 'd'], answer: 0, ...extra,
});
const deck = (questions = [question()]) => JSON.stringify({ title: 'Test', questions });

let dir;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'hanzi-decks-'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('loadDecks', () => {
  it('uses the file name as the deck id', () => {
    writeFileSync(path.join(dir, 'week-1.json'), deck());
    const decks = loadDecks(dir);
    expect(decks.get('week-1')).toMatchObject({ id: 'week-1', title: 'Test' });
    expect(decks.list()).toEqual([{ id: 'week-1', title: 'Test', count: 1 }]);
  });

  it('skips a broken deck, says why, and still loads the good ones', () => {
    writeFileSync(path.join(dir, 'good.json'), deck());
    writeFileSync(path.join(dir, 'not-json.json'), '{ nope');
    writeFileSync(path.join(dir, 'three-choices.json'), deck([question({ choices: ['a', 'b', 'c'] })]));
    writeFileSync(path.join(dir, 'twin-choices.json'), deck([question({ choices: ['a', 'a', 'c', 'd'] })]));
    writeFileSync(path.join(dir, 'bad-answer.json'), deck([question({ answer: 4 })]));
    writeFileSync(path.join(dir, 'empty.json'), deck([]));
    writeFileSync(path.join(dir, 'bad name.json'), deck());

    expect(loadDecks(dir).list().map((d) => d.id)).toEqual(['good']);
    expect(console.error).toHaveBeenCalledTimes(6);
  });

  it('ignores files that are not decks', () => {
    writeFileSync(path.join(dir, 'notes.txt'), 'hello');
    expect(loadDecks(dir).list()).toEqual([]);
  });

  it('returns undefined for an unknown deck', () => {
    expect(loadDecks(dir).get('missing')).toBeUndefined();
    expect(loadDecks(dir).get('constructor')).toBeUndefined();
  });
});

describe('the starter deck', () => {
  it('is valid and has 6 questions', () => {
    const realDir = fileURLToPath(new URL('../../../content/decks', import.meta.url));
    const starter = loadDecks(realDir).get('starter');
    expect(starter.questions).toHaveLength(6);
    expect(console.error).not.toHaveBeenCalled();
  });
});
