import { createServer } from "node:http";
import { Server } from "socket.io";
import { Rooms, type IO, type Sock } from "./rooms";

const PORT = Number(process.env.PORT ?? 4000);
// comma separated; "*" (default) is for local development
const ORIGINS = (process.env.CORS_ORIGINS ?? "*").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
const allowed = (origin?: string) => !origin || ORIGINS.includes("*") || ORIGINS.includes(origin);

const http = createServer((req, res) => {
  if (req.url === "/health" || req.url === "/") {
    res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }
  res.writeHead(404).end();
});

const io: IO = new Server(http, {
  cors: { origin: (origin, cb) => cb(null, allowed(origin)) },
  allowRequest: (req, cb) => cb(null, allowed(req.headers.origin)),
  maxHttpBufferSize: 20_000,
  pingInterval: 10_000,
  pingTimeout: 12_000,
  cookie: false,
});
const rooms = new Rooms(io);

/** Small token bucket so one client cannot flood a room. */
function limiter(perSecond: number, burst: number) {
  let tokens = burst;
  let last = Date.now();
  return () => {
    const now = Date.now();
    tokens = Math.min(burst, tokens + ((now - last) / 1000) * perSecond);
    last = now;
    if (tokens < 1) return false;
    tokens--;
    return true;
  };
}

io.on("connection", (socket: Sock) => {
  const general = limiter(15, 30);
  const strokes = limiter(40, 80);
  const creating = limiter(0.1, 3);
  const current = () => rooms.get(socket.data.code);
  const detach = () => {
    const room = current();
    if (room) { socket.leave(`room:${room.data.code}`); room.disconnect(socket); }
    socket.data.code = undefined;
    socket.data.playerId = undefined;
  };

  socket.on("create", (p, ack) => {
    if (typeof ack !== "function") return;
    if (!creating()) return ack({ ok: false, error: "على كيفك! انتظر شوية" });
    const room = rooms.create();
    if (!room) return ack({ ok: false, error: "السيرفر مزدحم، جرب بعد شوية" });
    detach();
    const r = room.join(socket, { name: p?.name, avatar: p?.avatar });
    if (typeof r === "string") return ack({ ok: false, error: r === "NEED_NAME" ? "اكتب اسمك" : r });
    ack({ ok: true, code: room.data.code, ...r });
  });

  socket.on("join", (p, ack) => {
    if (typeof ack !== "function" || !general()) return;
    const room = rooms.get(p?.code);
    if (!room) return ack({ ok: false, error: "NO_ROOM" });
    if (socket.data.code && socket.data.code !== room.data.code) detach();
    const r = room.join(socket, p);
    if (typeof r === "string") return ack({ ok: false, error: r });
    ack({ ok: true, code: room.data.code, ...r });
  });

  socket.on("watch", (p, ack) => {
    if (typeof ack !== "function" || !general()) return;
    const room = rooms.get(p?.code);
    if (!room) return ack({ ok: false, error: "NO_ROOM" });
    detach();
    room.watch(socket);
    ack({ ok: true });
  });

  socket.on("act", (a) => { if (general()) current()?.act(socket, a); });
  socket.on("host", (c) => {
    if (!general() || !c) return;
    const error = current()?.host(socket.data.playerId ?? "", c);
    if (error) socket.emit("oops", error);
  });
  socket.on("emote", (e) => { if (general()) current()?.emote(socket, e); });
  socket.on("draw", (p) => { if (p && strokes()) current()?.draw(socket, p.boardId, p.op); });
  socket.on("board", (id, ack) => { if (typeof ack === "function" && general()) ack(current()?.strokes(socket, id) ?? []); });
  socket.on("leave", () => {
    const room = current();
    if (room && socket.data.playerId) room.remove(socket.data.playerId, false);
  });
  socket.on("disconnect", () => current()?.disconnect(socket));
});

http.listen(PORT, () => console.log(`lamma server on :${PORT}`));
process.on("SIGTERM", () => { io.close(); process.exit(0); });
