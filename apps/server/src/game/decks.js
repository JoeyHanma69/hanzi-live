import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const Question = z.object({
  round: z.string().min(1).max(32),
  char: z.string().min(1).max(8),
  ask: z.string().max(200),
  // Four different texts: two equal choices would make "the right one" unclear on screen.
  choices: z.array(z.string().min(1).max(200)).length(4)
    .refine((list) => new Set(list).size === 4, 'choices must all be different'),
  answer: z.int().min(0).max(3),
  timerS: z.int().min(5).max(120).optional(),
  points: z.int().min(0).max(5000).optional(),
});

const DeckFile = z.object({
  title: z.string().min(1).max(100),
  questions: z.array(Question).min(1).max(100),
});

const DECK_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Reads every `<id>.json` in a folder. The file name is the deck id.
 * A broken deck is skipped with an error in the log, so one bad file can't stop a class.
 */
export function loadDecks(dir) {
  const decks = new Map();
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const id = path.basename(file, '.json');
    if (!DECK_ID.test(id)) {
      console.error(`Deck skipped: "${file}" is not a usable name (letters, numbers, - and _ only).`);
      continue;
    }
    try {
      const parsed = DeckFile.parse(JSON.parse(readFileSync(path.join(dir, file), 'utf8')));
      decks.set(id, { id, ...parsed });
    } catch (err) {
      const why = err instanceof z.ZodError ? `${err.issues[0].path.join('.')}: ${err.issues[0].message}` : err.message;
      console.error(`Deck skipped: "${file}" (${why})`);
    }
  }
  return {
    get: (id) => decks.get(id),
    list: () => [...decks.values()].map((d) => ({ id: d.id, title: d.title, count: d.questions.length })),
  };
}
