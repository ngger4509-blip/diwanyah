"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { TEAMS, type HostCommand, type RoomView } from "@lamma/shared";
import type { Sock } from "@/lib/socket";

export function HostDrawer({ view, socket }: { view: RoomView; socket: Sock }) {
  const [open, setOpen] = useState(false);
  const send = (c: HostCommand) => socket.emit("host", c);
  const playing = !!view.game;
  return (
    <>
      <button className="btn-ghost !px-3 !py-2" onClick={() => setOpen(true)}>🎛️ المضيف</button>
      <AnimatePresence>
        {open && (
          <motion.div className="fixed inset-0 z-30 bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}>
            <motion.div role="dialog" aria-label="لوحة المضيف" initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
              className="absolute inset-x-0 bottom-0 mx-auto max-h-[85dvh] max-w-md space-y-3 overflow-y-auto rounded-t-3xl border border-line bg-card p-4"
              onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-black">لوحة المضيف 👑</h3>
                <button className="btn-ghost !px-3 !py-1" onClick={() => setOpen(false)}>✕</button>
              </div>
              {playing && (
                <div className="grid grid-cols-3 gap-2">
                  <button className="btn-cyan !px-2" onClick={() => send({ type: view.paused ? "resume" : "pause" })}>
                    {view.paused ? "▶️ كمّل" : "⏸️ وگّف"}
                  </button>
                  <button className="btn-ghost !px-2" onClick={() => send({ type: "addTime" })}>➕ ١٥ ثانية</button>
                  <button className="btn-ghost !px-2" onClick={() => send({ type: "skip" })}>⏭️ تخطي</button>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                {playing && <button className="btn-ghost" onClick={() => { send({ type: "lobby" }); setOpen(false); }}>🚪 رجعنا للوبي</button>}
                <button className="btn-ghost" onClick={() => send({ type: "settings", settings: { teams: !view.settings.teams } })}>
                  👥 الفرق: {view.settings.teams ? "شغالة" : "طافية"}
                </button>
                <button className="btn-ghost" onClick={() => send({ type: "settings", settings: { locked: !view.settings.locked } })}>
                  {view.settings.locked ? "🔒 الغرفة مقفولة" : "🔓 الغرفة مفتوحة"}
                </button>
                <button className="btn-ghost" onClick={() => send({ type: "resetScores" })}>🧹 صفّر النقاط</button>
              </div>
              <ul className="space-y-1">
                {view.players.filter((p) => p.id !== view.youId).map((p) => (
                  <li key={p.id} className="flex items-center gap-2 rounded-2xl bg-ink px-3 py-2">
                    <span className={`flex-1 truncate ${p.connected ? "" : "opacity-50"}`}>{p.avatar} {p.name}</span>
                    {view.settings.teams && (
                      <button title="بدّل الفريق" onClick={() => send({ type: "swapTeam", playerId: p.id })}>{TEAMS[p.team].split(" ")[1]}</button>
                    )}
                    <button className="px-1" title={p.muted ? "فك الكتم" : "اكتم"} onClick={() => send({ type: "mute", playerId: p.id })}>
                      {p.muted ? "🔊" : "🤐"}
                    </button>
                    <button className="px-1" title="سلّمه الإدارة" disabled={!p.connected} onClick={() => send({ type: "makeHost", playerId: p.id })}>👑</button>
                    <button className="px-1" title="اطرد" onClick={() => { if (confirm(`تطرد ${p.name}؟`)) send({ type: "kick", playerId: p.id }); }}>🚫</button>
                  </li>
                ))}
              </ul>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
