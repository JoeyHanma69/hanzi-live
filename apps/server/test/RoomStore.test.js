import { describe, expect, it } from 'vitest';
import { RoomStore } from '../src/rooms/RoomStore.js';
import { fakeClock, fakeOut } from './helpers.js';

const deck = {
  title: 'Test',
  questions: [{ round: 'read', char: '好', ask: 'pinyin', choices: ['a', 'b', 'c', 'd'], answer: 0 }],
};
const settings = { accuracyMode: false, allowLateJoin: false };
const MIN = 60 * 1000;

function setup() {
  const clock = fakeClock();
  const store = new RoomStore(clock);
  const make = () => store.create(deck, settings, () => fakeOut());
  return { clock, store, make };
}

describe('RoomStore', () => {
  it('makes a room with a 6-digit code and a secret host token', () => {
    const { store, make } = setup();
    const room = make();
    expect(room.code).toMatch(/^\d{6}$/);
    expect(room.hostToken).toHaveLength(24);
    expect(store.get(room.code)).toBe(room);
    expect(store.size()).toBe(1);
  });

  it('gives every room its own code', () => {
    const { store, make } = setup();
    const codes = new Set(Array.from({ length: 50 }, () => make().code));
    expect(codes.size).toBe(50);
    expect(store.size()).toBe(50);
  });

  it('passes the code to makeOut', () => {
    const { store } = setup();
    let seen;
    const room = store.create(deck, settings, (code) => { seen = code; return fakeOut(); });
    expect(seen).toBe(room.code);
  });

  it('does not know a code it never gave out', () => {
    const { store } = setup();
    expect(store.get('000000')).toBeUndefined();
  });

  it('refuses a new room when the server is full', () => {
    const { make } = setup();
    for (let i = 0; i < 200; i++) expect(make()).not.toBeNull();
    expect(make()).toBeNull();
  });

  it('drops a game 2 h after the last activity, not before', () => {
    const { clock, store, make } = setup();
    const room = make();
    clock.advance(120 * MIN);
    expect(store.sweep()).toBe(0);
    clock.advance(MIN);
    expect(store.sweep()).toBe(1);
    expect(store.get(room.code)).toBeUndefined();
  });

  it('activity keeps a game alive', () => {
    const { clock, store, make } = setup();
    const room = make();
    clock.advance(100 * MIN);
    room.join('小龙');
    clock.advance(100 * MIN);
    expect(store.sweep()).toBe(0);
  });

  it('drops a finished game 30 min after it ended', () => {
    const { clock, store, make } = setup();
    const room = make();
    clock.advance(10 * MIN);
    room.end();
    clock.advance(30 * MIN);
    expect(store.sweep()).toBe(0);
    clock.advance(MIN);
    expect(store.sweep()).toBe(1);
  });

  it('stops the timers of a game it drops', () => {
    const { clock, store, make } = setup();
    const room = make();
    room.join('小龙');
    room.start();
    expect(clock.pending()).toBe(1);
    room.end();
    clock.advance(31 * MIN);
    store.sweep();
    expect(clock.pending()).toBe(0);
  });

  it('closeAll() empties the store', () => {
    const { store, make } = setup();
    make();
    make();
    store.closeAll();
    expect(store.size()).toBe(0);
  });
});
