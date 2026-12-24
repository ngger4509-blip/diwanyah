/**
 * End-to-end test: boots the real server and plays every game with bot clients.
 * Run with `npm test`.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { io, type Socket } from "socket.io-client";
import type { Ack, ClientToServer, GameId, RoomView, ServerToClient } from "@lamma/shared";

const PORT = 4555;
const URL = `http://localhost:${PORT}`;
type S = Socket<ServerToClient, ClientToServer>;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Bot { socket: S; view?: RoomView; token: string; id: string; errors: string[]; gone?: string }

async function connect(): Promise<Bot> {
  const socket: S = io(URL, { transports: ["websocket"], forceNew: true });
  const bot: Bot = { socket, token: "", id: "", errors: [] };
  socket.on("state", (v) => (bot.view = v));
  socket.on("oops", (m) => bot.errors.push(m));
  socket.on("gone", (r) => (bot.gone = r));
  await new Promise<void>((r) => socket.on("connect", () => r()));
  return bot;
}
const ask = (b: Bot, ev: "create" | "join", p: any) =>
  new Promise<Ack>((r) => (b.socket.emit as any)(ev, p, (a: Ack) => r(a)));

async function setup(n: number) {
  const bots = [await connect()];
  const first = await ask(bots[0]!, "create", { name: "هوست", avatar: "🦁" });
  assert(first.ok);
  Object.assign(bots[0]!, { token: first.token, id: first.playerId });
  for (let i = 1; i < n; i++) {
    const b = await connect();
    const a = await ask(b, "join", { code: first.code, name: `بوت${i}`, avatar: "🐸" });
    assert(a.ok);
    Object.assign(b, { token: a.token, id: a.playerId });
    bots.push(b);
  }
  await sleep(60);
  return { bots, code: first.code };
}

/** Each bot responds to whatever its own screen asks for. */
function play(b: Bot, round: number, word?: string) {
  const g = b.view?.game;
  if (!g) return;
  const input = g.input;
  if (input?.kind === "button" && !input.done) b.socket.emit("act", { type: "button" });
  if (input?.kind === "choice" && !input.selected) {
    const o = input.options[Math.floor(Math.random() * input.options.length)]!;
    b.socket.emit("act", { type: "choice", id: o.id });
  }
  if (input?.kind === "text" && !input.value) b.socket.emit("act", { type: "text", value: g.gameId === "wave" ? "شاي مهيّل" : g.gameId === "draw" && word ? word : `جواب ${round} ${b.id.slice(0, 3)}` });
  if (input?.kind === "react") {
    const item = input.items.find((i) => !i.done);
    if (item) b.socket.emit("act", { type: "react", id: item.id });
  }
  if (g.board?.editable && Math.random() < 0.5)
    b.socket.emit("draw", { boardId: g.board.id, op: { t: "begin", stroke: { id: `s${Math.random()}`, color: "#ffffff", size: 10, points: [1, 1, 500, 500] } } });
  if (g.dial?.canMove && !g.dial.locked) {
    b.socket.emit("act", { type: "slider", value: 40 });
    b.socket.emit("act", { type: "lock" });
  }
}

async function runGame(game: GameId, n: number, extra: object = {}) {
  const { bots } = await setup(n);
  const host = bots[0]!;
  host.socket.emit("host", { type: "settings", settings: { rounds: 2, ...extra } });
  host.socket.emit("host", { type: "start", game });
  await sleep(100);
  assert(host.view?.game, `${game}: did not start ${host.errors}`);
  const phases = new Set<string>();
  let same = 0;
  let last = "";
  for (let tick = 0; tick < 260 && !host.view!.game?.over; tick++) {
    phases.add(host.view!.game!.phase);
    if (game === "mafia" && !host.view!.game!.over) assert(host.view!.players.every((p) => p.score === 0), "mafia scores must stay hidden until the end");
    const key = `${host.view!.game!.phase}${host.view!.game!.round}`;
    same = key === last ? same + 1 : 0;
    last = key;
    const word = bots.map((b) => b.view?.game?.headline.match(/^ارسم: (.+)$/)?.[1]).find(Boolean);
    if (same < 3) bots.forEach((b) => play(b, tick, word));
    // fast-forward timed phases that bots can't finish on their own
    else host.socket.emit("host", { type: "skip" });
    await sleep(75);
  }
  assert(host.view!.game?.over, `${game}: never finished, stuck in ${host.view!.game?.phase} (${[...phases]})`);
  const total = host.view!.players.reduce((s, p) => s + p.score, 0);
  assert(game === "mafia" || game === "wave" || total > 0, `${game}: nobody scored`);
  console.log(`✓ ${game.padEnd(6)} ${n} players ${JSON.stringify(extra)} phases=${[...phases].join(">")} points=${total}`);
  bots.forEach((b) => b.socket.close());
}

async function testSecretsAndScreen() {
  const { bots, code } = await setup(4);
  const tv = await connect();
  await new Promise((r) => tv.socket.emit("watch", { code }, r));
  bots[0]!.socket.emit("host", { type: "start", game: "barra" });
  await sleep(150);
  const secrets = bots.map((b) => b.view!.game!.secret!);
  assert.equal(secrets.filter((s) => s.danger).length, 1, "exactly one outsider");
  const word = secrets.find((s) => !s.danger)!.value;
  const outsider = bots[secrets.findIndex((s) => s.danger)]!;
  assert(!JSON.stringify(outsider.view).includes(word), "outsider must not receive the word");
  assert(!JSON.stringify(tv.view).includes(word), "TV must not receive the word");
  assert.equal(tv.view!.youId, null);
  console.log("✓ secrets stay on the right screens");
  [...bots, tv].forEach((b) => b.socket.close());
}

async function testReconnectAndHost() {
  const { bots, code } = await setup(4);
  const [host, p1, p2] = bots as [Bot, Bot, Bot, Bot];
  host.socket.emit("host", { type: "start", game: "lie" });
  await sleep(100);
  host.socket.emit("host", { type: "skip" }); // vote
  await sleep(100);
  p1.socket.emit("act", { type: "choice", id: p1.view!.game!.input!.kind === "choice" ? (p1.view!.game!.input as any).options[0].id : "" });
  await sleep(100);
  const before = { score: p1.view!.players.find((p) => p.id === p1.id)!.score, phase: p1.view!.game!.phase };
  p1.socket.close();
  await sleep(100);
  const again = await connect();
  const a = await ask(again, "join", { code, token: p1.token });
  assert(a.ok && a.playerId === p1.id, "token restores the same player");
  await sleep(100);
  assert.equal(again.view!.game!.phase, before.phase);
  assert.equal(again.view!.players.find((p) => p.id === p1.id)!.score, before.score);
  assert((again.view!.game!.input as any).selected, "vote survives reconnect");
  console.log("✓ reconnect restores player, round, vote and score");

  p2.socket.emit("host", { type: "pause" });
  await sleep(80);
  assert(p2.errors.length, "non-host is refused");
  host.socket.emit("host", { type: "pause" });
  await sleep(80);
  assert(p2.view!.paused && p2.view!.timer.remainingMs! > 0);
  host.socket.emit("host", { type: "addTime" });
  host.socket.emit("host", { type: "resume" });
  host.socket.emit("host", { type: "mute", playerId: p2.id });
  await sleep(80);
  assert(!p2.view!.paused && p2.view!.players.find((p) => p.id === p2.id)!.muted);
  host.socket.emit("host", { type: "kick", playerId: p2.id });
  await sleep(100);
  assert.equal(p2.gone, "kicked");
  const back = await ask(await connect(), "join", { code, token: p2.token, name: "رجعت" });
  assert(!back.ok, "kicked token is banned");
  console.log("✓ pause / +15s / mute / kick");

  host.socket.close();
  await sleep(700);
  assert.equal(again.view!.hostId, p1.id, "host moves to the next connected player");
  console.log("✓ host auto-transfer");
  [...bots, again].forEach((b) => b.socket.close());
}

const server = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], { env: { ...process.env, PORT: String(PORT), HOST_GRACE_MS: "300" }, stdio: ["ignore", "pipe", "inherit"] });
let failed = false;
try {
  await new Promise<void>((r) => server.stdout!.once("data", () => r()));
  await testSecretsAndScreen();
  await testReconnectAndHost();
  await runGame("barra", 4);
  await runGame("barra", 11);
  await runGame("trap", 4);
  await runGame("lie", 2);
  await runGame("lie", 6);
  await runGame("mafia", 5);
  await runGame("mafia", 12);
  await runGame("wave", 3);
  await runGame("wave", 6, { teams: true });
  await runGame("draw", 2);
  await runGame("draw", 5, { teams: true });
  await runGame("draw", 2, { drawMode: "chain" });
  await runGame("draw", 5, { drawMode: "chain" });
  console.log("\nALL TESTS PASSED");
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  server.kill();
  process.exit(failed ? 1 : 0);
}
