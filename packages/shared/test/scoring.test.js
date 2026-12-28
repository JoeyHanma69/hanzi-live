import { describe, expect, it } from 'vitest';
import { scoreChoice } from '../src/scoring.js';

const timerMs = 20000;
const right = (responseMs, extra = {}) => scoreChoice({ correct: true, responseMs, timerMs, ...extra });

describe('scoreChoice', () => {
  it('gives 0 for a wrong answer, however fast', () => {
    expect(scoreChoice({ correct: false, responseMs: 100, timerMs })).toBe(0);
  });

  it('gives full points at or under 0.5 s', () => {
    expect(right(0)).toBe(1000);
    expect(right(500)).toBe(1000);
  });

  it('falls in a straight line to 500 at the end of the timer', () => {
    expect(right(10250)).toBe(750);
    expect(right(20000)).toBe(500);
  });

  it('never goes under half, even in the grace time after the timer', () => {
    expect(right(20500)).toBe(500);
  });

  it('never gives more points for a slower answer', () => {
    let last = Infinity;
    for (let ms = 0; ms <= 20500; ms += 250) {
      const points = right(ms);
      expect(points).toBeLessThanOrEqual(last);
      last = points;
    }
  });

  it('accuracy mode ignores speed but not correctness', () => {
    expect(right(19000, { accuracyMode: true })).toBe(1000);
    expect(scoreChoice({ correct: false, responseMs: 100, timerMs, accuracyMode: true })).toBe(0);
  });

  it('double points doubles the range', () => {
    expect(right(0, { basePoints: 2000 })).toBe(2000);
    expect(right(20000, { basePoints: 2000 })).toBe(1000);
  });

  it('no points means 0', () => {
    expect(right(0, { basePoints: 0 })).toBe(0);
  });

  it('does not divide by zero on a very short timer', () => {
    expect(scoreChoice({ correct: true, responseMs: 400, timerMs: 500 })).toBe(1000);
  });
});
