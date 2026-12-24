"use client";
import { AnimatePresence, motion } from "framer-motion";
import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import { AVATARS, TEAMS, type Player, type TimerState } from "@lamma/shared";
import { play, setSound, soundOn, unlockAudio } from "@/lib/sound";

export function AvatarPicker({ value, onChange }: { value: string; onChange: (a: string) => void }) {
  return (
    <div className="grid grid-cols-8 gap-1">
      {AVATARS.map((a) => (
        <button type="button" key={a} onClick={() => onChange(a)} aria-pressed={a === value}
          className={`aspect-square rounded-xl text-2xl ${a === value ? "bg-amber/25 ring-2 ring-amber" : "bg-ink"}`}>
          {a}
        </button>
      ))}
    </div>
  );
}

export function SoundToggle() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    setOn(soundOn());
    window.addEventListener("pointerdown", unlockAudio);
    return () => window.removeEventListener("pointerdown", unlockAudio);
  }, []);
  return (
    <button className="btn-ghost !px-3 !py-2" aria-label="الصوت"
      onClick={() => { unlockAudio(); setSound(!on); setOn(!on); }}>
      {on ? "🔊" : "🔇"}
    </button>
  );
}

export function Timer({ timer, offset, paused, big }: { timer: TimerState; offset: number; paused: boolean; big?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  const lastTick = useRef(0);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, []);
  const left = paused ? timer.remainingMs : timer.endsAt ? Math.max(0, timer.endsAt - (now + offset)) : null;
  const seconds = left === null ? null : Math.ceil(left / 1000);
  useEffect(() => {
    if (!paused && seconds !== null && seconds <= 5 && seconds > 0 && lastTick.current !== seconds) {
      lastTick.current = seconds;
      play("tick");
    }
  }, [seconds, paused]);
  if (left === null || seconds === null) return null;
  const urgent = seconds <= 5 && !paused;
  return (
    <div className={big ? "w-48" : "w-24"}>
      <motion.div key={urgent ? seconds : "calm"} initial={{ scale: urgent ? 1.35 : 1 }} animate={{ scale: 1 }}
        className={`text-center font-black tabular-nums ${big ? "text-6xl" : "text-2xl"} ${urgent ? "text-pink" : "text-cyan"}`}>
        {seconds}
      </motion.div>
      <div className="h-1.5 overflow-hidden rounded-full bg-line">
        <div className={`h-full transition-[width] duration-200 ${urgent ? "bg-pink" : "bg-cyan"}`}
          style={{ width: `${Math.min(100, (left / Math.max(1, timer.durationMs)) * 100)}%` }} />
      </div>
    </div>
  );
}

export function QR({ text, className = "" }: { text: string; className?: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    QRCode.toDataURL(text, { margin: 1, width: 640, color: { dark: "#0c0e13", light: "#ffffff" } }).then(setSrc);
  }, [text]);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="QR للدخول" className={`rounded-2xl ${className}`} /> : null;
}

export function PlayerChip({ player, host, teams, me }: { player: Player; host?: boolean; teams?: boolean; me?: boolean }) {
  return (
    <motion.div layout initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}
      className={`flex items-center gap-2 rounded-2xl border bg-card px-3 py-2 ${me ? "border-amber" : "border-line"} ${player.connected ? "" : "opacity-40"}`}>
      <span className="text-2xl">{player.avatar}</span>
      <span className="min-w-0 flex-1 truncate font-bold">{player.name}</span>
      {host && <span title="المضيف">👑</span>}
      {player.muted && <span title="مكتوم">🤐</span>}
      {!player.connected && <span title="طاير">📴</span>}
      {teams && <span>{TEAMS[player.team].split(" ")[1]}</span>}
    </motion.div>
  );
}

export function Scoreboard({ players, gains, teams, limit }: { players: Player[]; gains?: Record<string, number>; teams?: boolean; limit?: number }) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  return (
    <div className="card">
      <h3 className="mb-2 font-black text-amber">🏆 الترتيب</h3>
      {teams && (
        <div className="mb-3 grid grid-cols-2 gap-2 text-center">
          {TEAMS.map((t, i) => (
            <div key={t} className="rounded-2xl bg-ink p-2">
              <div className="text-sm text-mute">{t}</div>
              <div className="text-2xl font-black">{players.filter((p) => p.team === i).reduce((s, p) => s + p.score, 0)}</div>
            </div>
          ))}
        </div>
      )}
      <ol className="space-y-1">
        {sorted.slice(0, limit ?? sorted.length).map((p, i) => (
          <motion.li layout key={p.id} className="flex items-center gap-2 rounded-xl bg-ink px-3 py-1.5">
            <span className="w-6 text-mute">{["🥇", "🥈", "🥉"][i] ?? i + 1}</span>
            <span>{p.avatar}</span>
            <span className="flex-1 truncate">{p.name}</span>
            {gains?.[p.id] ? <span className="text-sm font-bold text-lime" dir="ltr">+{gains[p.id]}</span> : null}
            <span className="w-14 text-left font-black tabular-nums">{p.score}</span>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}

export function Overlays({ toast, online, emotes }: { toast: string; online: boolean; emotes: { key: number; emoji: string; name: string }[] }) {
  return (
    <>
      {!online && (
        <div className="fixed inset-x-0 top-0 z-50 bg-pink py-1 text-center text-sm font-bold text-ink">
          انقطع الاتصال.. دنرجعك 🔄
        </div>
      )}
      <AnimatePresence>
        {toast && (
          <motion.div role="status" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-x-4 bottom-24 z-50 mx-auto max-w-sm rounded-2xl bg-white px-4 py-3 text-center font-bold text-ink">
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
      <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
        {emotes.map((e) => (
          <motion.div key={e.key} className="absolute bottom-0 text-center" style={{ left: `${(e.key * 37) % 85 + 5}%` }}
            initial={{ y: 0, opacity: 1 }} animate={{ y: "-60vh", opacity: 0 }} transition={{ duration: 2.1 }}>
            <div className="text-5xl">{e.emoji}</div>
            <div className="text-xs font-bold">{e.name}</div>
          </motion.div>
        ))}
      </div>
    </>
  );
}
