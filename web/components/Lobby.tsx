"use client";
import { AnimatePresence } from "framer-motion";
import { useState } from "react";
import { GAMES, type GameId, type RoomSettings, type RoomView } from "@lamma/shared";
import type { Sock } from "@/lib/socket";
import { PlayerChip, QR, Scoreboard } from "./ui";

function Segmented<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: [T, string][]; onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-20 text-sm text-mute">{label}</span>
      {options.map(([v, text]) => (
        <button key={String(v)} onClick={() => onChange(v)} aria-pressed={v === value}
          className={`rounded-xl border px-3 py-1 text-sm font-bold ${v === value ? "border-cyan bg-cyan/15 text-cyan" : "border-line"}`}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function Lobby({ view, socket }: { view: RoomView; socket: Sock }) {
  const isHost = view.youId === view.hostId;
  const [selected, setSelected] = useState<GameId>("barra");
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}/room/${view.code}`;
  const count = view.players.length;
  const game = GAMES.find((g) => g.id === selected)!;
  const set = (settings: Partial<RoomSettings>) => socket.emit("host", { type: "settings", settings });
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: "تعال العب ويانا", url: link });
      else { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); }
    } catch {}
  };

  return (
    <div className="space-y-4">
      <div className="card text-center">
        <div className="text-sm text-mute">كود الغرفة</div>
        <div className="text-6xl font-black tracking-[0.3em] text-amber" dir="ltr">{view.code}</div>
        <QR text={link} className="mx-auto my-3 w-44" />
        <div className="flex justify-center gap-2">
          <button className="btn-cyan !py-2" onClick={share}>{copied ? "انتسخ ✅" : "دز الرابط للربع 📤"}</button>
          <a className="btn-ghost !py-2" href={`/screen/${view.code}`} target="_blank" rel="noreferrer">📺 شاشة</a>
        </div>
      </div>

      <div>
        <h2 className="mb-2 font-black">اللاعبين ({count}/32)</h2>
        <div className="grid grid-cols-2 gap-2">
          <AnimatePresence>
            {view.players.map((p) => (
              <PlayerChip key={p.id} player={p} host={p.id === view.hostId} teams={view.settings.teams} me={p.id === view.youId} />
            ))}
          </AnimatePresence>
        </div>
      </div>

      {isHost ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            {GAMES.map((g) => (
              <button key={g.id} onClick={() => setSelected(g.id)} aria-pressed={selected === g.id}
                className={`rounded-3xl border-2 p-3 text-right ${selected === g.id ? "border-amber bg-amber/10" : "border-line bg-card"}`}>
                <div className="text-3xl">{g.emoji}</div>
                <div className="font-black">{g.name}</div>
                <div className="text-xs text-mute">{g.blurb}</div>
                <div className="mt-1 text-xs text-cyan">{g.min}–{g.max} لاعب</div>
              </button>
            ))}
          </div>
          <div className="card space-y-2">
            {selected === "draw" && (
              <Segmented label="النمط" value={view.settings.drawMode} onChange={(drawMode) => set({ drawMode })}
                options={[["race", "سباق تخمين"], ["chain", "سلسلة خبال"]]} />
            )}
            {selected !== "mafia" && !(selected === "draw" && view.settings.drawMode === "chain") && (
              <Segmented label="الجولات" value={view.settings.rounds} onChange={(rounds) => set({ rounds })}
                options={[[0, "تلقائي"], [3, "٣"], [5, "٥"], [8, "٨"]]} />
            )}
            <Segmented label="السرعة" value={view.settings.pace} onChange={(pace) => set({ pace })}
              options={[["fast", "نار 🔥"], ["normal", "عادي"], ["chill", "على راحتنا"]]} />
            <Segmented label="الفرق" value={view.settings.teams ? 1 : 0} onChange={(v) => set({ teams: !!v })}
              options={[[0, "كلمن لنفسه"], [1, "فريقين"]]} />
            {view.settings.teams && <p className="text-xs text-mute">الفرق تأثر على «على نفس الموجة» و«ارسمها» وعلى مجموع النقاط.</p>}
          </div>
          <div className="sticky bottom-3">
            <button className="btn-amber w-full !py-4 text-xl" disabled={count < game.min || count > game.max}
              onClick={() => socket.emit("host", { type: "start", game: selected })}>
              {count < game.min ? `ناقصكم ${game.min - count} حتى تبدون` : count > game.max ? `أقصاها ${game.max}` : `يلا نبدي ${game.name} 🚀`}
            </button>
          </div>
        </>
      ) : (
        <div className="card text-center font-bold">المضيف ديختار اللعبة.. لا تفيّك 👀</div>
      )}

      {view.players.some((p) => p.score > 0) && <Scoreboard players={view.players} teams={view.settings.teams} />}
    </div>
  );
}
