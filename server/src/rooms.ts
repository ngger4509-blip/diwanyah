import { randomBytes, randomUUID } from "node:crypto";
import type { Server, Socket } from "socket.io";
import {
  AVATARS, GAMES, MAX_PLAYERS, REACTIONS,
  type ClientToServer, type GameId, type HostCommand, type Player, type Room, type RoomSettings, type RoomView, type ServerToClient,
} from "@lamma/shared";
import { Deck } from "./packs";
import { cleanText, Game, type Ctx } from "./games/base";
import { Barra } from "./games/barra";
import { Trap } from "./games/trap";
import { Lie } from "./games/lie";
import { Mafia } from "./games/mafia";
import { Wave } from "./games/wave";
import { Draw } from "./games/draw";

export interface SocketData { code?: string; playerId?: string }
export type IO = Server<ClientToServer, ServerToClient, Record<string, never>, SocketData>;
export type Sock = Socket<ClientToServer, ServerToClient, Record<string, never>, SocketData>;

const FACTORY: Record<GameId, new (ctx: Ctx) => Game<any>> = { barra: Barra, trap: Trap, lie: Lie, mafia: Mafia, wave: Wave, draw: Draw };
const PACE = { fast: 0.7, normal: 1, chill: 1.5 } as const;
const ROOM_TTL = 2 * 60 * 60 * 1000;
const HOST_GRACE = Number(process.env.HOST_GRACE_MS ?? 15_000);
const MAX_ROOMS = Number(process.env.MAX_ROOMS ?? 500);
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

export class LiveRoom {
  data: Room;
  game: Game<any> | null = null;
  private tokens = new Map<string, string>(); // secret token -> playerId
  private banned = new Set<string>();
  private deck = new Deck();
  private timeoutHandle?: NodeJS.Timeout;
  private hostHandle?: NodeJS.Timeout;

  constructor(private io: IO, code: string) {
    this.data = {
      code, hostId: "", players: new Map(), state: null, paused: false,
      settings: { teams: false, locked: false, rounds: 0, drawMode: "race", pace: "normal" },
      timer: { endsAt: null, remainingMs: null, durationMs: 0 }, lastActivity: Date.now(),
    };
  }

  private get channel() { return `room:${this.data.code}`; }
  touch() { this.data.lastActivity = Date.now(); }
  expired(now = Date.now()) { return now - this.data.lastActivity > ROOM_TTL; }

  // ---------------- membership ----------------
  join(socket: Sock, p: { name?: string; avatar?: string; token?: string }): { playerId: string; token: string } | string {
    let token = typeof p.token === "string" ? p.token : "";
    if (token && this.banned.has(token)) return "المضيف طردك من هاي الغرفة 🚪";
    let player = this.data.players.get(this.tokens.get(token) ?? "");
    if (!player) {
      const name = cleanText(p.name, 16);
      if (!name) return "NEED_NAME";
      if (this.data.settings.locked) return "الغرفة مقفولة 🔒";
      if (this.data.players.size >= MAX_PLAYERS) return "الغرفة مليانة (٣٢)";
      const taken = new Set([...this.data.players.values()].map((x) => x.name));
      let unique = name;
      for (let i = 2; taken.has(unique); i++) unique = `${name} ${i}`;
      const counts = [0, 0];
      for (const x of this.data.players.values()) counts[x.team]!++;
      player = {
        id: randomUUID().slice(0, 8), name: unique, score: 0, connected: true, muted: false,
        avatar: AVATARS.includes(p.avatar ?? "") ? p.avatar! : AVATARS[0]!,
        team: counts[0]! <= counts[1]! ? 0 : 1, joinedAt: Date.now(),
      };
      token = randomBytes(18).toString("base64url");
      this.tokens.set(token, player.id);
      this.data.players.set(player.id, player);
    }
    // one live socket per player: a newer tab replaces the old one
    for (const s of this.sockets()) {
      if (s.id !== socket.id && s.data.playerId === player.id) {
        s.data.playerId = undefined;
        s.data.code = undefined;
        s.leave(this.channel);
        s.emit("gone", "replaced");
      }
    }
    player.connected = true;
    socket.data.code = this.data.code;
    socket.data.playerId = player.id;
    socket.join(this.channel);
    if (!this.data.players.has(this.data.hostId)) this.data.hostId = player.id;
    if (player.id === this.data.hostId) clearTimeout(this.hostHandle);
    else if (!this.data.players.get(this.data.hostId)?.connected) this.scheduleHostTransfer();
    this.touch();
    this.broadcast();
    return { playerId: player.id, token };
  }

  watch(socket: Sock) {
    socket.data.code = this.data.code;
    socket.data.playerId = undefined;
    socket.join(this.channel);
    socket.emit("state", this.view(null));
  }

  disconnect(socket: Sock) {
    const player = this.data.players.get(socket.data.playerId ?? "");
    if (!player) return;
    player.connected = false;
    if (player.id === this.data.hostId) this.scheduleHostTransfer();
    this.broadcast();
  }

  private scheduleHostTransfer() {
    clearTimeout(this.hostHandle);
    this.hostHandle = setTimeout(() => {
      if (this.data.players.get(this.data.hostId)?.connected) return;
      const next = [...this.data.players.values()].filter((p) => p.connected).sort((a, b) => a.joinedAt - b.joinedAt)[0];
      if (next) { this.data.hostId = next.id; this.broadcast(); }
    }, HOST_GRACE);
  }

  remove(playerId: string, ban: boolean) {
    for (const [token, id] of this.tokens) {
      if (id !== playerId) continue;
      if (ban) this.banned.add(token);
      this.tokens.delete(token);
    }
    for (const s of this.sockets()) {
      if (s.data.playerId !== playerId) continue;
      if (ban) s.emit("gone", "kicked");
      s.leave(this.channel);
      s.data.playerId = undefined;
      s.data.code = undefined;
    }
    this.data.players.delete(playerId);
    if (playerId === this.data.hostId)
      this.data.hostId = [...this.data.players.values()].find((p) => p.connected)?.id ?? [...this.data.players.keys()][0] ?? "";
    // a game that no longer has enough people goes back to the lobby
    if (this.game) {
      const meta = GAMES.find((g) => g.id === this.game!.id)!;
      if (this.game.present().length < meta.min) this.toLobby();
    }
    this.broadcast();
  }

  // ---------------- timer ----------------
  private setTimer = (seconds: number) => {
    const ms = Math.round(seconds * 1000 * PACE[this.data.settings.pace]);
    this.data.timer = { endsAt: Date.now() + ms, remainingMs: null, durationMs: ms };
    this.arm(ms);
  };
  private clearTimer = () => {
    clearTimeout(this.timeoutHandle);
    this.data.timer = { endsAt: null, remainingMs: null, durationMs: 0 };
  };
  private arm(ms: number) {
    clearTimeout(this.timeoutHandle);
    this.timeoutHandle = setTimeout(() => this.expire(), ms);
  }
  private expire() {
    this.safely(() => this.game?.timeout());
    this.broadcast();
  }
  private safely<T>(fn: () => T): T | undefined {
    try { return fn(); } catch (err) {
      console.error("game error", err);
      this.toLobby();
      this.io.to(this.channel).emit("oops", "صار خلل باللعبة ورجعناكم للوبي");
    }
  }

  private toLobby() {
    this.clearTimer();
    this.game = null;
    this.data.state = null;
    this.data.paused = false;
  }

  // ---------------- host ----------------
  host(playerId: string, c: HostCommand): string | void {
    if (playerId !== this.data.hostId) return "بس المضيف يگدر";
    const t = this.data.timer;
    switch (c.type) {
      case "start": {
        const meta = GAMES.find((g) => g.id === c.game);
        if (!meta) return "لعبة مو موجودة";
        if (this.data.players.size < meta.min) return `تحتاجون على الأقل ${meta.min} لاعبين`;
        if (this.data.players.size > meta.max) return `هاي اللعبة أقصاها ${meta.max}`;
        this.toLobby();
        const game = new FACTORY[meta.id]({ room: this.data, deck: this.deck, setTimer: this.setTimer, clearTimer: this.clearTimer });
        this.game = game;
        this.safely(() => { game.start(); this.data.state = game.state; });
        break;
      }
      case "pause":
        if (!this.game || this.data.paused) return;
        this.data.paused = true;
        if (t.endsAt) { t.remainingMs = Math.max(0, t.endsAt - Date.now()); t.endsAt = null; clearTimeout(this.timeoutHandle); }
        break;
      case "resume":
        if (!this.data.paused) return;
        this.data.paused = false;
        if (t.remainingMs !== null) { t.endsAt = Date.now() + t.remainingMs; this.arm(t.remainingMs); t.remainingMs = null; }
        break;
      case "skip":
        if (!this.game) return;
        this.data.paused = false;
        this.clearTimer();
        this.expire();
        return;
      case "addTime":
        if (t.endsAt) { t.endsAt += 15_000; t.durationMs += 15_000; this.arm(t.endsAt - Date.now()); }
        else if (t.remainingMs !== null) { t.remainingMs += 15_000; t.durationMs += 15_000; }
        break;
      case "kick":
        if (c.playerId !== playerId) this.remove(c.playerId, true);
        return;
      case "mute": {
        const p = this.data.players.get(c.playerId);
        if (p && p.id !== playerId) p.muted = !p.muted;
        break;
      }
      case "makeHost":
        if (this.data.players.get(c.playerId)?.connected) this.data.hostId = c.playerId;
        break;
      case "swapTeam": {
        const p = this.data.players.get(c.playerId);
        if (p) p.team = p.team === 0 ? 1 : 0;
        break;
      }
      case "settings": {
        const n: Partial<RoomSettings> = c.settings ?? {};
        const s = this.data.settings;
        if (typeof n.teams === "boolean") s.teams = n.teams;
        if (typeof n.locked === "boolean") s.locked = n.locked;
        if (typeof n.rounds === "number") s.rounds = Math.max(0, Math.min(15, Math.round(n.rounds)));
        if (n.drawMode === "race" || n.drawMode === "chain") s.drawMode = n.drawMode;
        if (n.pace === "fast" || n.pace === "normal" || n.pace === "chill") s.pace = n.pace;
        break;
      }
      case "lobby": this.toLobby(); break;
      case "resetScores": for (const p of this.data.players.values()) p.score = 0; break;
    }
    this.broadcast();
  }

  // ---------------- game traffic ----------------
  act(socket: Sock, a: Parameters<Game["action"]>[1]) {
    const pid = socket.data.playerId;
    const game = this.game;
    if (!pid || !game || !a || typeof a.type !== "string") return;
    if (this.data.paused) { socket.emit("oops", "اللعبة متوقفة ⏸️"); return; }
    this.touch();
    const phase = game.state.phase;
    const hadLocks = game.state.kind === "wave" && game.state.locked.length > 0;
    const error = this.safely(() => game.action(pid, a));
    if (error) { socket.emit("oops", error); return; }
    if (game !== this.game) return;
    // slider and draft traffic is frequent: don't resend the whole state for it
    if (a.type === "slider" && game.state.kind === "wave" && !hadLocks) {
      this.io.to(this.channel).emit("slider", game.state.value);
      return;
    }
    if (a.type === "draft" && phase === game.state.phase) return;
    this.broadcast();
  }

  draw(socket: Sock, boardId: string, op: Parameters<Game["applyDraw"]>[1]) {
    const pid = socket.data.playerId;
    if (!pid || !this.game || this.data.paused || !op || !this.game.canEditBoard(pid, boardId)) return;
    if (this.game.applyDraw(boardId, op) && this.game.isLiveBoard(boardId)) socket.to(this.channel).emit("draw", { boardId, op });
  }

  strokes(socket: Sock, boardId: string) {
    return this.game?.canSeeBoard(socket.data.playerId ?? null, boardId) ? this.game.boards.get(boardId) ?? [] : [];
  }

  emote(socket: Sock, emoji: string) {
    const p = this.data.players.get(socket.data.playerId ?? "");
    if (p && !p.muted && REACTIONS.includes(emoji)) this.io.to(this.channel).emit("emote", { playerId: p.id, emoji });
  }

  // ---------------- views ----------------
  private sockets(): Sock[] {
    const ids = this.io.sockets.adapter.rooms.get(this.channel) ?? new Set<string>();
    return [...ids].map((id) => this.io.sockets.sockets.get(id) as Sock).filter(Boolean);
  }

  private view(playerId: string | null): RoomView {
    const d = this.data;
    return {
      code: d.code, hostId: d.hostId, youId: playerId, players: [...d.players.values()], settings: d.settings,
      paused: d.paused, timer: d.timer, serverNow: Date.now(), game: this.gameView(playerId),
    };
  }

  private gameView(playerId: string | null) {
    if (!this.game) return null;
    const view = this.game.view(playerId);
    if (playerId && !view.over && !this.game.state.participants.includes(playerId))
      view.sub = "دخلت بنص اللعبة.. تلعب من الجولة الجاية 👀";
    return view;
  }

  broadcast() {
    if (this.game) this.data.state = this.game.state;
    // each socket gets its own filtered view so secrets never leave the server
    this.safely(() => { for (const s of this.sockets()) s.emit("state", this.view(s.data.playerId ?? null)); });
  }

  destroy() {
    clearTimeout(this.timeoutHandle);
    clearTimeout(this.hostHandle);
    this.io.to(this.channel).emit("gone", "expired");
    for (const s of this.sockets()) { s.leave(this.channel); s.data.code = undefined; s.data.playerId = undefined; }
  }
}

export class Rooms {
  private map = new Map<string, LiveRoom>();
  constructor(private io: IO) {
    setInterval(() => this.sweep(), 60_000).unref();
  }
  get size() { return this.map.size; }
  get(code: unknown) { return typeof code === "string" ? this.map.get(code.toUpperCase().trim()) : undefined; }
  create(): LiveRoom | null {
    if (this.map.size >= MAX_ROOMS) return null;
    let code = "";
    do code = Array.from({ length: 4 }, () => LETTERS[randomBytes(1)[0]! % LETTERS.length]).join("");
    while (this.map.has(code));
    const room = new LiveRoom(this.io, code);
    this.map.set(code, room);
    return room;
  }
  private sweep() {
    const now = Date.now();
    for (const [code, room] of this.map) if (room.expired(now)) { room.destroy(); this.map.delete(code); }
  }
}
