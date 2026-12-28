// The four answer tiles, marked with the basic strokes instead of shapes (DESIGN-SYSTEM.md sections 2 and 5).
const copy = {
  option: (letter, text) => `Option ${letter}: ${text}`,
  picked: (n) => `${n} 人`,
};

const MARKS = ['一', '丨', '丿', '丶'];
const LETTERS = ['A', 'B', 'C', 'D'];

/**
 * choices:  the 4 answer texts
 * picked:   index the player chose (phone), or null
 * correct:  index of the right answer once revealed, or null
 * counts:   how many picked each tile (TV, after reveal)
 * onPick:   called with the index (phone only; leave out on the TV)
 */
export function AnswerTiles({ choices, picked = null, correct = null, counts = null, onPick, className = '' }) {
  const revealed = correct !== null;
  return (
    <div className={`tiles ${className}`}>
      {choices.map((text, i) => {
        let state = '';
        if (revealed) state = i === correct ? 'right' : 'wrong';
        else if (picked !== null && picked !== i) state = 'faded';
        return (
          <button
            key={i}
            type="button"
            className={`tile tile-${i} ${state}`}
            disabled={!onPick || picked !== null || revealed}
            onClick={() => onPick?.(i)}
            aria-label={copy.option(LETTERS[i], text)}
          >
            <span className="mark" aria-hidden="true">{MARKS[i]}</span>
            {text}
            {counts && <span className="count num">{copy.picked(counts[i])}</span>}
          </button>
        );
      })}
    </div>
  );
}
