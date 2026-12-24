"use client";
import { AnimatePresence } from "framer-motion";
import { useParams } from "next/navigation";
import { GameStage } from "@/components/GameStage";
import { Overlays, PlayerChip, QR, Scoreboard, SoundToggle } from "@/components/ui";
import { Waking } from "@/components/Waking";
import { BRAND, TAGLINE } from "@/lib/brand";
import { useRoom } from "@/lib/useRoom";

export default function ScreenPage() {
  const code = String(useParams().code).toUpperCase();
  const { view, status, toast, online, session, emotes, socket } = useRoom(code, "screen");

  if (status === "no-room" || status === "expired")
    return <main className="p-10 text-center text-3xl font-black">ماكو غرفة بالكود <span dir="ltr">{code}</span> 🤷</main>;
  if (!view || !socket) return <main className="mx-auto max-w-lg p-10"><Waking text="دنشغّل الشاشة…" /></main>;

  const link = `${location.origin}/room/${view.code}`;
  return (
    <main className="min-h-dvh p-6">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-4xl font-black text-amber">{BRAND}</h1>
        <div className="flex items-center gap-3">
          {view.game && <span className="text-2xl font-black">كود: <span className="text-amber" dir="ltr">{view.code}</span></span>}
          <SoundToggle />
          <button className="btn-ghost !px-3 !py-2" onClick={() => document.documentElement.requestFullscreen?.()}>⛶</button>
        </div>
      </header>

      {view.game ? (
        <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
          <GameStage view={view} socket={socket} session={session} tv />
          <aside className="space-y-4">
            <div className="card text-center">
              <QR text={link} className="mx-auto w-40" />
              <p className="mt-1 text-sm text-mute">امسح وادخل</p>
            </div>
            {!view.game.showScores && <Scoreboard players={view.players} teams={view.settings.teams} limit={10} />}
          </aside>
        </div>
      ) : (
        <div className="grid items-start gap-8 lg:grid-cols-2">
          <div className="card text-center">
            <p className="text-2xl text-mute">{TAGLINE}</p>
            <QR text={link} className="mx-auto my-4 w-72" />
            <div className="text-8xl font-black tracking-[0.3em] text-amber" dir="ltr">{view.code}</div>
            <p className="mt-2 text-lg" dir="ltr">{location.host}</p>
          </div>
          <div>
            <h2 className="mb-3 text-3xl font-black">
              {view.players.length ? `وصلوا ${view.players.length} 🔥` : "ننتظر الربع…"}
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xl xl:grid-cols-3">
              <AnimatePresence>
                {view.players.map((p) => <PlayerChip key={p.id} player={p} host={p.id === view.hostId} teams={view.settings.teams} />)}
              </AnimatePresence>
            </div>
          </div>
        </div>
      )}
      <Overlays toast={toast} online={online} emotes={emotes} />
    </main>
  );
}
