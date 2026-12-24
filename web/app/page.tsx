"use client";
import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AVATARS, GAMES } from "@lamma/shared";
import { AvatarPicker } from "@/components/ui";
import { BRAND, TAGLINE } from "@/lib/brand";
import { getSocket, store } from "@/lib/socket";

export default function Home() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState(AVATARS[0]!);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setName(store.get("name"));
    setAvatar(store.get("avatar") || AVATARS[Math.floor(Math.random() * AVATARS.length)]!);
    getSocket(); // start waking the server early
  }, []);

  const remember = () => { store.set("name", name.trim()); store.set("avatar", avatar); };

  const create = () => {
    if (!name.trim()) return setError("اكتب اسمك أول");
    setBusy(true);
    setError("");
    remember();
    const socket = getSocket();
    if (!socket.connected) socket.connect();
    socket.timeout(90_000).emit("create", { name, avatar }, (err, r) => {
      setBusy(false);
      if (err) return setError("السيرفر ما رد.. جرب مرة ثانية");
      if (!r.ok) return setError(r.error);
      store.set(`t:${r.code}`, r.token);
      router.push(`/room/${r.code}`);
    });
  };

  const enter = (where: "room" | "screen") => {
    if (code.length !== 4) return setError("الكود ٤ حروف");
    remember();
    router.push(`/${where}/${code}`);
  };

  return (
    <main className="mx-auto max-w-md space-y-4 p-4 pb-10">
      <header className="py-4 text-center">
        <motion.h1 initial={{ scale: 0.5, rotate: -8 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring" }}
          className="text-6xl font-black text-amber drop-shadow-[0_0_24px_rgb(255_176_32/0.5)]">
          {BRAND}
        </motion.h1>
        <p className="text-mute">{TAGLINE}</p>
      </header>

      <section className="card space-y-3">
        <input className="field" placeholder="شنو اسمك؟" value={name} maxLength={16} onChange={(e) => setName(e.target.value)} />
        <AvatarPicker value={avatar} onChange={setAvatar} />
        <button className="btn-amber w-full !py-4 text-xl" disabled={busy} onClick={create}>
          {busy ? "دنسوي الغرفة… ☕" : "سوّي غرفة 🚀"}
        </button>
      </section>

      <section className="card space-y-3">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); enter("room"); }}>
          <input className="field text-center text-2xl font-black tracking-widest" dir="ltr" placeholder="ABCD" maxLength={4}
            autoCapitalize="characters" autoCorrect="off" value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))} />
          <button className="btn-cyan shrink-0">ادخل</button>
        </form>
        <button className="w-full text-sm text-mute underline" onClick={() => enter("screen")}>📺 هذا تلفزيون؟ افتح الكود كشاشة عرض</button>
      </section>

      {error && <p role="alert" className="text-center font-bold text-pink">{error}</p>}

      <section className="grid grid-cols-2 gap-2">
        {GAMES.map((g) => (
          <div key={g.id} className="card !p-3">
            <div className="text-2xl">{g.emoji}</div>
            <div className="font-black">{g.name}</div>
            <div className="text-xs text-mute">{g.blurb}</div>
          </div>
        ))}
      </section>
      <p className="text-center text-xs text-mute">بلا كوكيز تتبع وبلا حسابات. الغرفة تنمسح وحدها بعد ساعتين خمول.</p>
    </main>
  );
}
