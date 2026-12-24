// Types and constants shared by the server and the web app.

export type GameId = "barra" | "trap" | "lie" | "mafia" | "wave" | "draw";

export interface GameMeta {
  id: GameId;
  name: string;
  emoji: string;
  blurb: string;
  min: number;
  max: number;
}

export const GAMES: GameMeta[] = [
  { id: "barra", name: "برّه السالفة", emoji: "🕵️", blurb: "الكل يعرف السالفة إلا واحد.. چكّوه!", min: 3, max: 16 },
  { id: "trap", name: "سؤال ملغوم", emoji: "💣", blurb: "واحد وصله سؤال غير.. منو جوابه مشبوه؟", min: 3, max: 16 },
  { id: "lie", name: "جذبة بيضة", emoji: "🤥", blurb: "ألّف جذبة مقنعة وقشمر الربع", min: 2, max: 16 },
  { id: "mafia", name: "المافيا", emoji: "🔪", blurb: "ليل ونهار، والراوي أوتوماتيكي", min: 5, max: 16 },
  { id: "wave", name: "على نفس الموجة", emoji: "📡", blurb: "تلميح صغير وشوف منو يقرا أفكارك", min: 3, max: 16 },
  { id: "draw", name: "ارسمها وگول", emoji: "🎨", blurb: "خربش بسرعة والباقين يحزرون", min: 2, max: 16 },
];

export const AVATARS = ["🦅", "🐺", "🦁", "🐸", "🐙", "🦊", "🐼", "👽", "🤖", "👻", "🔥", "⚡", "🎮", "⚽", "🍔", "🛵", "😎", "🤠", "🥷", "🧃", "🌶️", "🐢", "🦖", "🍕"];
export const REACTIONS = ["😂", "🔥", "💀", "👏", "🤨", "🫡"];
export const TEAMS = ["الكهرب 🟠", "الثلج 🔵"] as const;
export const MAX_PLAYERS = 32;

export interface Player {
  id: string;
  name: string;
  avatar: string;
  score: number;
  connected: boolean;
  muted: boolean;
  team: 0 | 1;
  joinedAt: number;
}

export interface RoomSettings {
  teams: boolean;
  locked: boolean;
  /** 0 = automatic */
  rounds: number;
  drawMode: "race" | "chain";
  pace: "fast" | "normal" | "chill";
}

export interface TimerState {
  /** server epoch ms, null when paused or untimed */
  endsAt: number | null;
  remainingMs: number | null;
  durationMs: number;
}

/** Server-side room record (never sent to clients as-is). */
export interface Room {
  code: string;
  hostId: string;
  players: Map<string, Player>;
  settings: RoomSettings;
  paused: boolean;
  timer: TimerState;
  state: GameState | null;
  lastActivity: number;
}

export interface Stroke {
  id: string;
  color: string;
  size: number;
  /** flat [x0,y0,x1,y1,...] in a 0..1000 square */
  points: number[];
}

export type DrawOp =
  | { t: "begin"; stroke: Stroke }
  | { t: "add"; id: string; points: number[] }
  | { t: "undo" }
  | { t: "clear" };

// ---------------- prompt packs ----------------

export interface BarraPack { categories: { name: string; words: string[] }[] }
export interface TrapPrompt { real: string; trap: string }
export interface LiePrompt { q: string; a: string; decoys: string[] }
export interface MafiaPack { deaths: string[]; saved: string[]; guilty: string[]; innocent: string[] }
export interface WaveCard { left: string; right: string }
export interface DrawPack { words: { w: string; alt?: string[] }[]; sentences: string[] }

export interface PromptPack {
  barra: BarraPack;
  trap: TrapPrompt[];
  lie: LiePrompt[];
  mafia: MafiaPack;
  wave: WaveCard[];
  draw: DrawPack;
}

// ---------------- per-game server state ----------------

interface BaseState {
  phase: string;
  round: number;
  totalRounds: number;
  participants: string[];
  gains: Record<string, number>;
}

export interface BarraState extends BaseState {
  kind: "barra";
  category: string;
  word: string;
  options: string[];
  outsiders: string[];
  ready: string[];
  order: string[];
  turn: number;
  votes: Record<string, string>;
  guesses: Record<string, string>;
  caught: boolean;
}

export interface TrapState extends BaseState {
  kind: "trap";
  prompt: TrapPrompt;
  impostor: string;
  answers: Record<string, string>;
  votes: Record<string, string>;
}

export interface LieOption { id: string; text: string; authors: string[]; truth: boolean }
export interface LieState extends BaseState {
  kind: "lie";
  prompt: LiePrompt;
  fakes: Record<string, string>;
  options: LieOption[];
  votes: Record<string, string>;
}

export type MafiaRole = "mafia" | "detective" | "doctor" | "citizen";
export interface MafiaState extends BaseState {
  kind: "mafia";
  roles: Record<string, MafiaRole>;
  alive: string[];
  ready: string[];
  night: Record<string, string>;
  lastProtected: string | null;
  intel: Record<string, string>;
  votes: Record<string, string>;
  narration: string;
  winner: "mafia" | "town" | null;
}

export interface WaveState extends BaseState {
  kind: "wave";
  card: WaveCard;
  giver: string;
  target: number;
  clue: string;
  value: number;
  locked: string[];
}

export interface ChainEntry { id: string; by: string; type: "text" | "draw"; text?: string; boardId?: string; reacts: string[] }
export interface DrawState extends BaseState {
  kind: "draw";
  mode: "race" | "chain";
  // race
  drawer: string;
  choices: string[];
  word: string;
  solved: string[];
  log: { by: string; text: string; ok: boolean }[];
  // chain
  books: ChainEntry[][];
  step: number;
  steps: number;
  submitted: string[];
  drafts: Record<string, string>;
  showing: number;
}

export type GameState = BarraState | TrapState | LieState | MafiaState | WaveState | DrawState;

// ---------------- what clients receive ----------------

export interface Option { id: string; label: string; avatar?: string }

export type InputSpec =
  | { kind: "text"; placeholder: string; maxLength: number; button: string; value?: string; draft?: boolean }
  | { kind: "choice"; options: Option[]; selected?: string }
  | { kind: "button"; label: string; done?: boolean }
  | { kind: "react"; items: { id: string; label: string; done: boolean }[] };

export interface RevealItem {
  id: string;
  title: string;
  text?: string;
  tags?: string[];
  tone?: "good" | "bad" | "plain";
  boardId?: string;
}

export interface GameView {
  gameId: GameId;
  phase: string;
  round: number;
  totalRounds: number;
  headline: string;
  sub?: string;
  prompt?: string;
  narrator?: string;
  secret?: { label: string; value: string; danger?: boolean };
  input?: InputSpec;
  waitingFor?: string[];
  reveal?: RevealItem[];
  dial?: { left: string; right: string; value: number; target?: number; canMove: boolean; locked: boolean; lockCount: string };
  board?: { id: string; editable: boolean };
  feed?: { by: string; text: string; ok: boolean }[];
  gains?: Record<string, number>;
  dead?: string[];
  showScores?: boolean;
  over?: boolean;
  sfx?: "drumroll" | "applause" | "buzzer" | "pop";
}

export interface RoomView {
  code: string;
  hostId: string;
  youId: string | null;
  players: Player[];
  settings: RoomSettings;
  paused: boolean;
  timer: TimerState;
  serverNow: number;
  game: GameView | null;
}

export type GameAction =
  | { type: "text"; value: string }
  | { type: "draft"; value: string }
  | { type: "choice"; id: string }
  | { type: "button" }
  | { type: "react"; id: string }
  | { type: "slider"; value: number }
  | { type: "lock" };

export type HostCommand =
  | { type: "start"; game: GameId }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "skip" }
  | { type: "addTime" }
  | { type: "kick"; playerId: string }
  | { type: "mute"; playerId: string }
  | { type: "makeHost"; playerId: string }
  | { type: "swapTeam"; playerId: string }
  | { type: "settings"; settings: Partial<RoomSettings> }
  | { type: "lobby" }
  | { type: "resetScores" };

export type Ack = { ok: true; code: string; token: string; playerId: string } | { ok: false; error: string };

export interface ClientToServer {
  create: (p: { name: string; avatar: string }, ack: (r: Ack) => void) => void;
  join: (p: { code: string; name?: string; avatar?: string; token?: string }, ack: (r: Ack) => void) => void;
  watch: (p: { code: string }, ack: (r: { ok: boolean; error?: string }) => void) => void;
  act: (a: GameAction) => void;
  host: (c: HostCommand) => void;
  emote: (emoji: string) => void;
  draw: (p: { boardId: string; op: DrawOp }) => void;
  board: (boardId: string, ack: (strokes: Stroke[]) => void) => void;
  leave: () => void;
}

export interface ServerToClient {
  state: (v: RoomView) => void;
  draw: (p: { boardId: string; op: DrawOp }) => void;
  slider: (value: number) => void;
  emote: (p: { playerId: string; emoji: string }) => void;
  oops: (message: string) => void;
  gone: (reason: "kicked" | "replaced" | "expired") => void;
}

/** Loose Arabic matching so spelling variants of a guess still count. */
export function normalizeArabic(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/[ىئ]/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/[گک]/g, "ك")
    .replace(/چ/g, "ج")
    .replace(/پ/g, "ب")
    .replace(/ڤ/g, "ف")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .map((w) => (w.length > 3 && w.startsWith("ال") ? w.slice(2) : w))
    .join("");
}
