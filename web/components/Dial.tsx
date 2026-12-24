"use client";
import { motion } from "framer-motion";
import { useRef, useState } from "react";
import type { GameView } from "@lamma/shared";
import type { Sock } from "@/lib/socket";

const polar = (value: number, r: number) => {
  const a = Math.PI * (1 - value / 100);
  return [100 + r * Math.cos(a), 100 - r * Math.sin(a)];
};
const wedge = (from: number, to: number) => {
  const [x1, y1] = polar(Math.max(0, from), 90);
  const [x2, y2] = polar(Math.min(100, to), 90);
  return `M100 100 L${x1} ${y1} A90 90 0 0 1 ${x2} ${y2} Z`;
};

export function Dial({ dial, socket }: { dial: NonNullable<GameView["dial"]>; socket: Sock }) {
  const [drag, setDrag] = useState<number | null>(null);
  const sentAt = useRef(0);
  const value = drag ?? dial.value;
  const move = (v: number, force = false) => {
    setDrag(v);
    if (force || Date.now() - sentAt.current > 100) {
      sentAt.current = Date.now();
      socket.emit("act", { type: "slider", value: v });
    }
  };
  const release = () => {
    if (drag === null) return;
    move(drag, true);
    setTimeout(() => setDrag(null), 300);
  };
  const t = dial.target;
  return (
    <div className="card mx-auto w-full max-w-xl" dir="ltr">
      <svg viewBox="0 0 200 108" className="w-full" role="img" aria-label={`المؤشر على ${value} من ١٠٠`}>
        <path d={wedge(0, 100)} fill="#0c0e13" stroke="#272d3b" />
        {t !== undefined && (
          <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }}>
            <path d={wedge(t - 18, t + 18)} fill="#ff4d8d" opacity="0.55" />
            <path d={wedge(t - 10, t + 10)} fill="#ffb020" />
            <path d={wedge(t - 4, t + 4)} fill="#7cff6b" />
          </motion.g>
        )}
        <motion.g animate={{ rotate: value * 1.8 - 90 }} transition={{ type: "spring", stiffness: 160, damping: 18 }}
          style={{ originX: "50%", originY: "100%" }}>
          <line x1="100" y1="100" x2="100" y2="14" stroke="#22e4ff" strokeWidth="3" strokeLinecap="round" />
        </motion.g>
        <circle cx="100" cy="100" r="7" fill="#22e4ff" />
      </svg>
      <div className="flex justify-between gap-3 font-black" dir="rtl">
        <span className="text-left text-amber" style={{ order: 2 }}>{dial.left}</span>
        <span className="text-right text-cyan" style={{ order: 1 }}>{dial.right}</span>
      </div>
      {dial.canMove && (
        <div className="mt-3 space-y-3">
          <input type="range" min={0} max={100} value={value} aria-label="المؤشر" className="w-full"
            onChange={(e) => move(Number(e.target.value))} onPointerUp={release} onKeyUp={release} onBlur={release} />
          <button className="btn-cyan w-full" dir="rtl" disabled={dial.locked} onClick={() => socket.emit("act", { type: "lock" })}>
            {dial.locked ? `مقفول ✅ (${dial.lockCount})` : `اقفل الجواب 🔒 (${dial.lockCount})`}
          </button>
        </div>
      )}
    </div>
  );
}
