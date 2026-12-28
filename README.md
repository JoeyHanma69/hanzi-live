# Hanzi Live 汉字直播

A live classroom game for Quick & Easy Mandarin. Anna runs a game on the TV. Students join on their phones with a 6-digit code. They answer questions about Chinese characters. Some rounds are a tap. Others ask players to write the character with a finger, stroke by stroke.

Points go to correct and fast answers. A leaderboard keeps the room loud. Nothing about players is saved.

## How a game goes

1. Anna opens `/host`, picks a deck and a mode, and presses **Create game**.
2. The TV (`/tv`) shows a 6-digit code and a QR code.
3. Players scan or type the code on `/play` and pick a nickname.
4. Anna presses **Start**. Each question has an intro, an answering phase with a timer, then a reveal.
5. After the last question, the podium shows the top 3.

## The three screens

| Route | Who | What |
|---|---|---|
| `/host` | Anna | Controls the game |
| `/tv` | The room | Big screen, readable from the back |
| `/play` | Players | Phones: answer buttons or a writing pad |

## Project status

Early. Only the web app screens exist so far:

- `app/web`: React + Vite web app (`/tv`, `/host`, `/play`)
- `app/server`: game server (`GameRoom.js` only so far)

The planned layout (`apps/`, `packages/shared`, `content/decks`) is in `ARCHITECTURE.md`. The code has not been moved there yet.

## Tech

- Plain JavaScript (ES modules). No TypeScript.
- React 19 + Vite for the web app
- Node + Socket.IO for the game server
- zod to check every socket message
- Hanzi Writer for stroke animation and the writing check
- pnpm workspaces

## Run it

You need Node 22+ and pnpm.

```
pnpm install
pnpm dev:server                    # game server on :8080
pnpm --filter @hanzi-live/web dev  # web app on :5173
pnpm test                          # all unit tests
```

These commands need the root `package.json` and the `@hanzi-live/shared` package. Neither is in the repo yet.

If the game server isn't on your machine, copy `app/web/.env.example.md` to `.env.local` and set:

```
VITE_GAME_SERVER_URL=http://localhost:8080
```

## Rules the code follows

- The server owns the game. Phones and the TV only show what it sends.
- The correct answer is never sent to phones before the reveal in tap rounds.
- No player data is saved. No analytics.
- Every button label is Chinese + English, like 开始 Start.
- Accessibility is required: 48 px touch targets, a visible focus ring, reduced motion.

The full rules are in `AGENTS.md`.

## Docs

- `PRODUCT-REQUIREMENTS.md`: what to build
- `DESIGN-SYSTEM.md`: how it looks and sounds
- `ARCHITECTURE.md`: how the parts fit
- `AGENTS.md`: rules for AI coding tools

## Licence and data

Stroke data comes from hanzi-writer-data and Make Me a Hanzi (Arphic PL). Character data is built into the project. It is never loaded from a CDN.
