// Every socket message as a zod schema. The server checks what comes in (rule 7);
// the web app checks what comes back. Add the schema here before writing any handler.
import { z } from 'zod';

// ---------- small pieces ----------
export const RoomCode = z.string().regex(/^\d{6}$/);
const Token = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);
const Id = z.string().regex(/^[A-Za-z0-9_-]{4,32}$/);
// Loose on purpose: checkNickname() gives the friendly message. This only caps the size.
const RawNickname = z.string().max(100);
const ChoiceIndex = z.int().min(0).max(3);
const Choices = z.array(z.string().max(200)).length(4);
const Count = z.int().min(0);

export const Phase = z.enum(['lobby', 'intro', 'answering', 'reveal', 'leaderboard', 'podium', 'ended']);
export const Settings = z.object({
  accuracyMode: z.boolean().default(false),
  allowLateJoin: z.boolean().default(false),
});

const Player = z.object({ id: Id, nickname: z.string() });
const ScoreRow = z.object({ nickname: z.string(), score: z.number() });
const Empty = z.object({});

// ---------- client → server ----------
export const HostCreate = z.object({
  deckId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  mode: z.enum(['learner', 'challenge']),
  settings: Settings.prefault({}),
});
export const HostAuth = z.object({ roomCode: RoomCode, hostToken: Token });
export const HostKick = z.object({ playerId: Id });
export const PlayerJoin = z.object({ roomCode: RoomCode, nickname: RawNickname });
export const PlayerRejoin = z.object({ roomCode: RoomCode, playerToken: Token });
// Either a tap or a writing result, never both.
export const PlayerAnswer = z.union([
  z.strictObject({ questionId: Id, choice: ChoiceIndex }),
  z.strictObject({
    questionId: Id,
    write: z.strictObject({ finished: z.boolean(), mistakes: Count.max(99), hints: Count.max(99) }),
  }),
]);

export const ClientMessages = {
  'host:create': HostCreate,
  'host:rejoin': HostAuth,
  'display:join': HostAuth,
  'host:start': Empty,
  'host:next': Empty,
  'host:end': Empty,
  'host:kick': HostKick,
  'player:join': PlayerJoin,
  'player:rejoin': PlayerRejoin,
  'player:answer': PlayerAnswer,
};

/** The one door for incoming messages. Never throws, whatever the client sends. */
export function checkClientMessage(event, payload) {
  // hasOwn, so an event called "constructor" or "__proto__" can't find a schema.
  if (!Object.hasOwn(ClientMessages, event)) return { ok: false, message: 'Unknown message.' };
  const parsed = ClientMessages[event].safeParse(payload ?? {});
  if (!parsed.success) return { ok: false, message: 'That didn’t work. Refresh the page and try again.' };
  return { ok: true, data: parsed.data };
}

// ---------- server → clients ----------
export const ScreenState = z.object({
  phase: Phase,
  roomCode: RoomCode,
  deckTitle: z.string(),
  players: z.array(Player),
  index: z.int().min(-1),
  total: Count,
});

export const RoomLobby = z.object({ roomCode: RoomCode, players: z.array(Player) });
export const QuestionIntro = z.object({ questionId: Id, index: Count, total: Count, round: z.string() });
export const QuestionProgress = z.object({ answered: Count, total: Count });
export const PlayerStatus = z.object({ phase: Phase, score: z.number() });

export const QuestionOpenScreens = z.object({
  questionId: Id, round: z.string(), char: z.string(), ask: z.string(),
  choices: Choices, endsAt: z.number(), serverNow: z.number(),
});
// Strict, so a phone message that ever carries the answer (or the character) fails the check. Rule 6.
export const QuestionOpenPhone = z.strictObject({
  questionId: Id, round: z.string(), choices: Choices, endsAt: z.number(), serverNow: z.number(),
});

export const QuestionRevealScreens = z.object({
  correct: ChoiceIndex, distribution: z.array(Count).length(4), isLast: z.boolean(),
});
export const QuestionRevealPhone = z.object({
  correct: ChoiceIndex,
  you: z.object({ points: Count, wasCorrect: z.boolean(), total: Count }),
});

export const LeaderboardScreens = z.object({ top: z.array(ScoreRow).max(5) });
export const PodiumScreens = z.object({ top: z.array(ScoreRow).max(3) });
// Same shape for the leaderboard and the podium on a phone.
export const RankPhone = z.object({ you: z.object({ rank: z.int().min(1), score: z.number() }) });

// Screens and phones get different shapes under one event name, so these are unions.
export const ServerMessages = {
  'room:lobby': RoomLobby,
  'question:intro': QuestionIntro,
  'question:open': z.union([QuestionOpenScreens, QuestionOpenPhone]),
  'question:progress': QuestionProgress,
  'question:reveal': z.union([QuestionRevealScreens, QuestionRevealPhone]),
  'leaderboard': z.union([LeaderboardScreens, RankPhone]),
  'game:podium': z.union([PodiumScreens, RankPhone]),
  'player:status': PlayerStatus,
  'answer:received': Empty,
  'player:kicked': Empty,
  'game:ended': Empty,
};

// ---------- acknowledgements (the { ok, … } reply to a client event) ----------
const Done = z.object({ ok: z.literal(true) });
const Fail = z.object({ ok: z.literal(false), message: z.string() });

export const SimpleReply = z.union([Done, Fail]);
export const StateReply = z.union([Done.extend({ state: ScreenState }), Fail]);
export const HostCreateReply = z.union([
  Done.extend({ roomCode: RoomCode, hostToken: Token, state: ScreenState }),
  Fail,
]);
export const PlayerJoinReply = z.union([Done.extend({ playerId: Id, playerToken: Token }), Fail]);
// The nickname comes back so a reloaded phone can show who it is without storing the name (rule 10).
export const PlayerRejoinReply = z.union([Done.extend({ nickname: z.string() }), Fail]);

export const Replies = {
  'host:create': HostCreateReply,
  'host:rejoin': StateReply,
  'display:join': StateReply,
  'host:start': SimpleReply,
  'host:next': SimpleReply,
  'host:end': SimpleReply,
  'host:kick': SimpleReply,
  'player:join': PlayerJoinReply,
  'player:rejoin': PlayerRejoinReply,
  'player:answer': SimpleReply,
};
