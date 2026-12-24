import type { DrawOp, GameAction, GameId, GameState, GameView, Option, Player, Room, Stroke } from "@lamma/shared";
import type { Deck } from "../packs";

export interface Ctx {
  room: Room;
  deck: Deck;
  /** (re)start the phase timer, in seconds; scaled by the room pace */
  setTimer(seconds: number): void;
  clearTimer(): void;
}

const MAX_POINTS_PER_BOARD = 24_000;

export abstract class Game<S extends GameState = GameState> {
  abstract readonly id: GameId;
  state!: S;
  boards = new Map<string, Stroke[]>();
  constructor(protected ctx: Ctx) {}

  abstract start(): void;
  /** returns an error message for the sender, or nothing */
  abstract action(pid: string, a: GameAction): string | void;
  abstract timeout(): void;
  abstract view(pid: string | null): GameView;
  canSeeBoard(_pid: string | null, _boardId: string): boolean { return false; }
  canEditBoard(_pid: string, _boardId: string): boolean { return false; }
  /** whether strokes on this board are relayed live to everyone */
  isLiveBoard(_boardId: string): boolean { return false; }

  // ---- helpers ----
  player(id: string): Player | undefined { return this.ctx.room.players.get(id); }
  name(id: string): string { return this.player(id)?.name ?? "؟"; }
  everyone(): string[] { return [...this.ctx.room.players.keys()]; }
  /** participants still in the room */
  present(): string[] { return this.state.participants.filter((id) => this.ctx.room.players.has(id)); }
  /** participants we should wait for */
  active(ids = this.present()): string[] { return ids.filter((id) => this.player(id)?.connected); }
  allIn(done: Iterable<string>, ids = this.present()): boolean {
    const set = new Set(done);
    const need = this.active(ids);
    return need.length > 0 && need.every((id) => set.has(id));
  }
  pending(done: Iterable<string>, ids = this.present()): string[] {
    const set = new Set(done);
    return ids.filter((id) => !set.has(id));
  }
  award(pid: string, points: number) {
    const p = this.player(pid);
    if (!p || !points) return;
    p.score += points;
    this.state.gains[pid] = (this.state.gains[pid] ?? 0) + points;
  }
  options(ids: string[]): Option[] {
    return ids.map((id) => ({ id, label: this.name(id), avatar: this.player(id)?.avatar }));
  }
  isMuted(pid: string) { return !!this.player(pid)?.muted; }
  go(phase: string, seconds: number) {
    this.state.phase = phase;
    if (seconds > 0) this.ctx.setTimer(seconds);
    else this.ctx.clearTimer();
  }
  base(extra: Partial<GameView> & { headline: string }): GameView {
    const s = this.state;
    return { gameId: this.id, phase: s.phase, round: s.round, totalRounds: s.totalRounds, ...extra };
  }
  endView(): GameView {
    return this.base({ headline: "خلصت اللعبة! 🏆", sub: "المضيف يگدر يرجعكم للوبي ويختار لعبة ثانية", showScores: true, over: true, sfx: "applause" });
  }
  rounds(auto: number): number {
    return this.ctx.room.settings.rounds || auto;
  }

  applyDraw(boardId: string, op: DrawOp): boolean {
    let strokes = this.boards.get(boardId);
    if (!strokes) this.boards.set(boardId, (strokes = []));
    const clean = (pts: unknown): number[] | null =>
      Array.isArray(pts) && pts.length <= 400 && pts.length % 2 === 0 && pts.every((n) => Number.isFinite(n))
        ? pts.map((n) => Math.max(0, Math.min(1000, Math.round(n as number))))
        : null;
    const total = () => strokes!.reduce((sum, s) => sum + s.points.length / 2, 0);
    switch (op.t) {
      case "begin": {
        const s = op.stroke;
        const points = clean(s?.points);
        if (!points || typeof s.id !== "string" || !/^#[0-9a-f]{6}$/i.test(s.color) || total() > MAX_POINTS_PER_BOARD || strokes.length > 1500) return false;
        strokes.push({ id: s.id.slice(0, 24), color: s.color, size: Math.max(2, Math.min(80, Number(s.size) || 8)), points });
        return true;
      }
      case "add": {
        const target = strokes.find((s) => s.id === op.id);
        const points = clean(op.points);
        if (!target || !points || total() > MAX_POINTS_PER_BOARD) return false;
        target.points.push(...points);
        return true;
      }
      case "undo": strokes.pop(); return true;
      case "clear": strokes.length = 0; return true;
      default: return false;
    }
  }
}

export function cleanText(value: unknown, max = 60): string {
  return typeof value === "string"
    ? value.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, max)
    : "";
}

export const tally = (votes: Record<string, string>): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const v of Object.values(votes)) counts[v] = (counts[v] ?? 0) + 1;
  return counts;
};

export const topOf = (counts: Record<string, number>): string[] => {
  const max = Math.max(0, ...Object.values(counts));
  return max ? Object.keys(counts).filter((k) => counts[k] === max) : [];
};
