// The only place points are worked out. Server calls it; the browser never does.
const FULL_POINTS_MS = 500; // answer this fast and you get everything
const FLOOR_RATIO = 0.5;    // slowest correct answer still gets half

/**
 * Points for one tap answer.
 * @param {object} a
 * @param {boolean} a.correct
 * @param {number} a.responseMs  server-measured time from question open to answer
 * @param {number} a.timerMs     length of the question timer
 * @param {number} [a.basePoints]   1000 normally, 2000 for double, 0 for no points
 * @param {boolean} [a.accuracyMode] speed doesn't count (young kids)
 */
export function scoreChoice({ correct, responseMs, timerMs, basePoints = 1000, accuracyMode = false }) {
  if (!correct || basePoints <= 0) return 0;
  if (accuracyMode || responseMs <= FULL_POINTS_MS || timerMs <= FULL_POINTS_MS) return basePoints;
  // The 0.5 s grace after the timer would push this past 1, so clamp it.
  const slowness = Math.min(1, (responseMs - FULL_POINTS_MS) / (timerMs - FULL_POINTS_MS));
  return Math.round(basePoints * (1 - (1 - FLOOR_RATIO) * slowness));
}
