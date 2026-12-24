"use client";
import { useEffect, useState } from "react";

/** Free servers sleep when idle, so explain a slow first connection. */
export function Waking({ text = "دنتصل…" }: { text?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(id);
  }, []);
  return (
    <div className="card my-8 text-center">
      <div className="animate-bounce text-5xl">🎲</div>
      <p className="font-black">{text}</p>
      {slow && <p className="text-sm text-mute">السيرفر دا يصحى من النوم.. ممكن ياخذ دقيقة أول مرة ☕</p>}
    </div>
  );
}
