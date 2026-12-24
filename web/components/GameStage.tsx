"use client";
import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { GAMES, type InputSpec, type RoomView } from "@lamma/shared";
import { play } from "@/lib/sound";
import type { Sock } from "@/lib/socket";
import { Board } from "./Board";
import { Dial } from "./Dial";
import { Scoreboard, Timer } from "./ui";

function TextInput({ spec, socket }: { spec: Extract<InputSpec, { kind: "text" }>; socket: Sock }) {
  const [text, setText] = useState(spec.value ?? "");
  const draftTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(draftTimer.current), []);
  return (
    <form className="space-y-2" onSubmit={(e) => {
      e.preventDefault();
      if (!text.trim()) return;
      clearTimeout(draftTimer.current);
      socket.emit("act", { type: "text", value: text });
      if (spec.button === "گول") setText("");
    }}>
      <input className="field" value={text} maxLength={spec.maxLength} placeholder={spec.placeholder} enterKeyHint="send"
        onChange={(e) => {
          const value = e.target.value;
          setText(value);
          if (!spec.draft) return;
          // keep what was typed in case the timer runs out
          clearTimeout(draftTimer.current);
          draftTimer.current = setTimeout(() => socket.emit("act", { type: "draft", value }), 400);
        }} />
      <button className="btn-amber w-full">{spec.button}</button>
      {spec.value && <p className="text-center text-sm text-lime">وصل ✅ تگدر تعدله قبل ما يخلص الوقت</p>}
    </form>
  );
}

function Inputs({ spec, socket }: { spec: InputSpec; socket: Sock }) {
  if (spec.kind === "text") return <TextInput spec={spec} socket={socket} />;
  if (spec.kind === "button")
    return (
      <button className="btn-amber w-full !py-4 text-lg" disabled={spec.done} onClick={() => socket.emit("act", { type: "button" })}>
        {spec.done ? "ننتظر الباقين… ⏳" : spec.label}
      </button>
    );
  if (spec.kind === "react")
    return (
      <div className="flex flex-wrap justify-center gap-2">
        {spec.items.map((i) => (
          <button key={i.id} className="btn-ghost" disabled={i.done} onClick={() => socket.emit("act", { type: "react", id: i.id })}>
            😂 {i.label}
          </button>
        ))}
      </div>
    );
  return (
    <div className={`grid gap-2 ${spec.options.length > 4 ? "grid-cols-2" : "grid-cols-1"}`}>
      {spec.options.map((o) => (
        <motion.button whileTap={{ scale: 0.95 }} key={o.id} onClick={() => socket.emit("act", { type: "choice", id: o.id })}
          className={`btn border text-right ${spec.selected === o.id ? "border-amber bg-amber text-ink" : "border-line bg-card"}`}>
          {o.avatar && <span className="ml-2 text-xl">{o.avatar}</span>}
          {o.label}
        </motion.button>
      ))}
    </div>
  );
}

export function GameStage({ view, socket, session, tv }: { view: RoomView & { offset: number }; socket: Sock; session: number; tv?: boolean }) {
  const g = view.game!;
  const meta = GAMES.find((m) => m.id === g.gameId)!;
  const phaseKey = `${g.gameId}:${g.round}:${g.phase}`;
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (g.sfx) play(g.sfx);
    if (!tv) navigator.vibrate?.(40);
  }, [phaseKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const names = (ids: string[]) => view.players.filter((p) => ids.includes(p.id));

  return (
    <div className={`mx-auto w-full space-y-4 ${tv ? "max-w-5xl" : "max-w-md"}`}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className={`font-black ${tv ? "text-3xl" : "text-lg"}`}>{meta.emoji} {meta.name}</div>
          {g.totalRounds > 0 && !g.over && <div className="text-sm text-mute">جولة {g.round} من {g.totalRounds}</div>}
        </div>
        <Timer timer={view.timer} offset={view.offset} paused={view.paused} big={tv} />
      </div>

      {view.paused && <div className="card border-amber text-center text-xl font-black text-amber">⏸️ متوقفة.. ردوا گعدوا</div>}

      <motion.div key={phaseKey} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
        {g.narrator && (
          <div className="card whitespace-pre-line border-cyan/50 text-center">
            <div className="text-sm text-cyan">📢 الراوي</div>
            <p className={`font-bold ${tv ? "text-3xl leading-relaxed" : ""}`}>{g.narrator}</p>
          </div>
        )}

        <div className="text-center">
          <h2 className={`font-black ${tv ? "text-5xl leading-snug" : "text-2xl"}`}>{g.headline}</h2>
          {g.sub && <p className={`text-mute ${tv ? "text-2xl" : ""}`}>{g.sub}</p>}
        </div>

        {g.secret && !tv && (
          <button onClick={() => setHidden(!hidden)}
            className={`w-full rounded-3xl border-2 p-4 text-center ${g.secret.danger ? "border-pink bg-pink/10" : "border-cyan bg-cyan/10"}`}>
            {hidden ? <span className="text-mute">🙈 مخفي — دوس حتى تشوف</span> : (
              <>
                <span className="block text-sm text-mute">{g.secret.label}</span>
                <span className="block text-2xl font-black">{g.secret.value}</span>
                <span className="block text-xs text-mute">دوس للإخفاء</span>
              </>
            )}
          </button>
        )}

        {g.prompt && <div className={`card border-amber/60 text-center font-black ${tv ? "text-4xl leading-relaxed" : "text-xl"}`}>{g.prompt}</div>}

        {g.dial && <Dial dial={g.dial} socket={socket} />}

        {g.board && <Board socket={socket} boardId={g.board.id} editable={!tv && g.board.editable} session={session} />}

        {g.reveal && (
          <div className={`grid gap-2 ${tv ? "grid-cols-2" : "grid-cols-1"}`}>
            {g.reveal.map((r, i) => (
              <motion.div key={r.id} initial={{ opacity: 0, rotateX: 90 }} animate={{ opacity: 1, rotateX: 0 }}
                transition={{ delay: i * (g.phase === "vote" ? 0.1 : 0.6) }}
                className={`card ${r.tone === "good" ? "!border-lime" : r.tone === "bad" ? "!border-pink" : ""}`}>
                <div className={`font-black ${tv ? "text-2xl" : ""}`}>{r.title}</div>
                {r.text && <div className={tv ? "text-xl" : ""}>{r.text}</div>}
                {r.boardId && <div className="mt-2"><Board socket={socket} boardId={r.boardId} editable={false} session={session} /></div>}
                {r.tags && r.tags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {r.tags.map((t) => <span key={t} className="rounded-full bg-ink px-2 py-0.5 text-sm text-amber">{t}</span>)}
                  </div>
                )}
              </motion.div>
            ))}
          </div>
        )}

        {g.input && !tv && <Inputs key={phaseKey} spec={g.input} socket={socket} />}

        {g.feed && g.feed.length > 0 && (
          <div className="card flex max-h-48 flex-col-reverse gap-1 overflow-y-auto">
            {[...g.feed].reverse().map((f, i) => (
              <div key={g.feed!.length - i} className={f.ok ? "font-black text-lime" : ""}>
                <span className="text-mute">{f.by}:</span> {f.text}
              </div>
            ))}
          </div>
        )}

        {g.waitingFor && g.waitingFor.length > 0 && (
          <div className="text-center text-sm text-mute">
            ننتظر: {names(g.waitingFor).map((p) => `${p.avatar} ${p.name}`).join(" · ")}
          </div>
        )}

        {g.dead && g.dead.length > 0 && (
          <div className="text-center text-sm text-mute">المقبرة ⚰️: {names(g.dead).map((p) => p.name).join("، ")}</div>
        )}

        {g.showScores && <Scoreboard players={view.players} gains={g.gains} teams={view.settings.teams} limit={g.over ? undefined : tv ? 8 : 5} />}
      </motion.div>
    </div>
  );
}
