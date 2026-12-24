"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AVATARS, REACTIONS } from "@lamma/shared";
import { GameStage } from "@/components/GameStage";
import { HostDrawer } from "@/components/HostDrawer";
import { Lobby } from "@/components/Lobby";
import { AvatarPicker, Overlays, SoundToggle } from "@/components/ui";
import { Waking } from "@/components/Waking";
import { BRAND } from "@/lib/brand";
import { store } from "@/lib/socket";
import { useRoom, type Status } from "@/lib/useRoom";

const DEAD_ENDS: Partial<Record<Status, string>> = {
  "no-room": "ماكو هيچ غرفة.. يمكن انتهت أو الكود غلط 🤷",
  kicked: "المضيف طردك 🚪",
  replaced: "فتحت اللعبة بمكان ثاني، هاي الصفحة وگفت",
  expired: "الغرفة انمسحت بعد الخمول 🧹",
};

export default function RoomPage() {
  const code = String(useParams().code).toUpperCase();
  const router = useRouter();
  const { view, status, error, toast, online, session, emotes, join, socket } = useRoom(code, "player");
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState(AVATARS[0]!);
  useEffect(() => {
    setName(store.get("name"));
    setAvatar(store.get("avatar") || AVATARS[Math.floor(Math.random() * AVATARS.length)]!);
  }, []);

  const leave = () => {
    if (!confirm("تطلع من الغرفة؟ نقاطك تروح")) return;
    socket?.emit("leave");
    store.del(`t:${code}`);
    router.push("/");
  };

  let body;
  if (status === "need-name")
    body = (
      <form className="card space-y-3" onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        store.set("name", name.trim());
        store.set("avatar", avatar);
        join(name, avatar);
      }}>
        <h2 className="text-center text-xl font-black">داخل غرفة <span className="text-amber" dir="ltr">{code}</span></h2>
        <input className="field" placeholder="شنو اسمك؟" value={name} maxLength={16} onChange={(e) => setName(e.target.value)} />
        <AvatarPicker value={avatar} onChange={setAvatar} />
        <button className="btn-amber w-full text-lg">ادخل ويانا 🔥</button>
      </form>
    );
  else if (DEAD_ENDS[status] || status === "error")
    body = (
      <div className="card space-y-3 text-center">
        <p className="font-black">{DEAD_ENDS[status] ?? error}</p>
        <Link className="btn-amber inline-block" href="/">ارجع للبداية</Link>
      </div>
    );
  else if (!view || !socket || status !== "ok") body = <Waking />;
  else {
    const me = view.players.find((p) => p.id === view.youId);
    body = (
      <>
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="min-w-0 truncate font-bold">
            {me?.avatar} {me?.name} <span className="text-amber tabular-nums">· {me?.score}</span>
          </div>
          <div className="flex shrink-0 gap-2">
            {view.youId === view.hostId && <HostDrawer view={view} socket={socket} />}
            <SoundToggle />
            <button className="btn-ghost !px-3 !py-2" aria-label="اطلع" onClick={leave}>🚪</button>
          </div>
        </div>
        {view.game ? <GameStage view={view} socket={socket} session={session} /> : <Lobby view={view} socket={socket} />}
        <div className="mt-4 flex justify-center gap-1">
          {REACTIONS.map((r) => (
            <button key={r} className="rounded-xl bg-card px-2 py-1 text-2xl active:scale-90" onClick={() => socket.emit("emote", r)}>{r}</button>
          ))}
        </div>
        {view.game?.over && view.youId === view.hostId && (
          <button className="btn-amber mt-4 w-full" onClick={() => socket.emit("host", { type: "lobby" })}>رجعنا للوبي 🔁</button>
        )}
      </>
    );
  }

  return (
    <main className="mx-auto max-w-md p-4 pb-10">
      <Link href="/" className="mb-2 block text-center text-2xl font-black text-amber">{BRAND}</Link>
      {body}
      <Overlays toast={toast} online={online} emotes={emotes} />
    </main>
  );
}
