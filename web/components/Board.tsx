"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DrawOp, Stroke } from "@lamma/shared";
import type { Sock } from "@/lib/socket";

const COLORS = ["#111827", "#ef4444", "#f59e0b", "#22c55e", "#06b6d4", "#3b82f6", "#a855f7", "#ec4899", "#92400e"];
const SIZES = [8, 18, 40];
const PAPER = "#ffffff";

function paint(g: CanvasRenderingContext2D, s: Stroke, from = 0) {
  const p = s.points;
  g.strokeStyle = g.fillStyle = s.color;
  g.lineWidth = s.size;
  g.lineCap = g.lineJoin = "round";
  if (p.length === 2) {
    g.beginPath();
    g.arc(p[0]!, p[1]!, s.size / 2, 0, Math.PI * 2);
    g.fill();
    return;
  }
  const start = Math.max(0, from - 2);
  g.beginPath();
  g.moveTo(p[start]!, p[start + 1]!);
  for (let i = start + 2; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!);
  g.stroke();
}

export function Board({ socket, boardId, editable, session }: { socket: Sock; boardId: string; editable: boolean; session: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Stroke[]>([]);
  const live = useRef<{ stroke: Stroke; sent: number; at: number } | null>(null);
  const [color, setColor] = useState(COLORS[0]!);
  const [size, setSize] = useState(SIZES[1]!);

  const redraw = useCallback(() => {
    const g = canvas.current?.getContext("2d");
    if (!g) return;
    g.fillStyle = PAPER;
    g.fillRect(0, 0, 1000, 1000);
    strokes.current.forEach((s) => paint(g, s));
  }, []);

  useEffect(() => {
    strokes.current = [];
    redraw();
    socket.emit("board", boardId, (list) => { strokes.current = list; redraw(); });
    const onOp = ({ boardId: id, op }: { boardId: string; op: DrawOp }) => {
      if (id !== boardId) return;
      const g = canvas.current?.getContext("2d");
      if (op.t === "begin") { strokes.current.push(op.stroke); if (g) paint(g, op.stroke); }
      else if (op.t === "add") {
        const s = strokes.current.find((x) => x.id === op.id);
        if (!s) return;
        const from = s.points.length;
        s.points.push(...op.points);
        if (g) paint(g, s, from);
      } else {
        if (op.t === "undo") strokes.current.pop();
        else strokes.current = [];
        redraw();
      }
    };
    socket.on("draw", onOp);
    return () => { socket.off("draw", onOp); };
  }, [socket, boardId, session, redraw]);

  const send = (op: DrawOp) => socket.emit("draw", { boardId, op });
  const point = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    const clamp = (n: number) => Math.max(0, Math.min(1000, Math.round(n)));
    return [clamp(((e.clientX - r.left) / r.width) * 1000), clamp(((e.clientY - r.top) / r.height) * 1000)];
  };
  const flush = () => {
    const l = live.current;
    if (!l || l.stroke.points.length <= l.sent) return;
    send({ t: "add", id: l.stroke.id, points: l.stroke.points.slice(l.sent, l.sent + 400) });
    l.sent = Math.min(l.stroke.points.length, l.sent + 400);
    l.at = Date.now();
  };
  const down = (e: React.PointerEvent) => {
    if (!editable || live.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const stroke: Stroke = { id: Math.random().toString(36).slice(2, 10), color, size, points: point(e) };
    strokes.current.push(stroke);
    paint(canvas.current!.getContext("2d")!, stroke);
    send({ t: "begin", stroke: { ...stroke, points: [...stroke.points] } });
    live.current = { stroke, sent: 2, at: Date.now() };
  };
  const move = (e: React.PointerEvent) => {
    const l = live.current;
    if (!l) return;
    const from = l.stroke.points.length;
    l.stroke.points.push(...point(e));
    paint(canvas.current!.getContext("2d")!, l.stroke, from);
    if (Date.now() - l.at > 90) flush();
  };
  const up = () => { flush(); live.current = null; };
  const edit = (t: "undo" | "clear") => {
    if (t === "undo") strokes.current.pop();
    else strokes.current = [];
    redraw();
    send({ t });
  };

  return (
    <div className="mx-auto w-full max-w-[min(100%,60vh)] space-y-2">
      <canvas ref={canvas} width={1000} height={1000} dir="ltr"
        className={`block aspect-square w-full rounded-2xl bg-white ${editable ? "touch-none" : ""}`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      {editable && (
        <div className="space-y-2">
          <div className="flex flex-wrap justify-center gap-2">
            {[...COLORS, PAPER].map((c) => (
              <button key={c} aria-label={c === PAPER ? "ممحاة" : `لون ${c}`} onClick={() => setColor(c)}
                className={`h-8 w-8 rounded-full border border-line text-sm ${color === c ? "ring-4 ring-amber" : ""}`} style={{ background: c }}>
                {c === PAPER ? "🧽" : ""}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-center gap-2">
            {SIZES.map((s) => (
              <button key={s} aria-label={`حجم ${s}`} onClick={() => setSize(s)}
                className={`btn-ghost flex h-11 w-11 items-center justify-center !p-0 ${size === s ? "!border-amber" : ""}`}>
                <span className="rounded-full bg-white" style={{ width: s / 2 + 3, height: s / 2 + 3 }} />
              </button>
            ))}
            <button className="btn-ghost !py-2" onClick={() => edit("undo")}>↩️ تراجع</button>
            <button className="btn-ghost !py-2" onClick={() => edit("clear")}>🗑️</button>
          </div>
        </div>
      )}
    </div>
  );
}
