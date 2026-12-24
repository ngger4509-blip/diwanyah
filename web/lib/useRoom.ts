"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { RoomView } from "@lamma/shared";
import { getSocket, store, type Sock } from "./socket";

export type Status = "connecting" | "need-name" | "ok" | "no-room" | "kicked" | "replaced" | "expired" | "error";

export function useRoom(code: string, mode: "player" | "screen") {
  const [view, setView] = useState<(RoomView & { offset: number }) | null>(null);
  const [status, setStatus] = useState<Status>("connecting");
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [online, setOnline] = useState(true);
  const [session, setSession] = useState(0); // bumps on every successful (re)join
  const [emotes, setEmotes] = useState<{ key: number; emoji: string; name: string }[]>([]);
  const socketRef = useRef<Sock | null>(null);
  const blocked = useRef(false);

  const join = useCallback((name?: string, avatar?: string) => {
    const socket = socketRef.current;
    if (!socket) return;
    blocked.current = false;
    const fail = (e: string) => {
      if (e === "NEED_NAME") setStatus("need-name");
      else if (e === "NO_ROOM") setStatus("no-room");
      else { setError(e); setStatus("error"); }
    };
    if (mode === "screen") {
      socket.emit("watch", { code }, (r) => {
        if (!r.ok) return fail(r.error ?? "NO_ROOM");
        setStatus("ok");
        setSession((n) => n + 1);
      });
      return;
    }
    socket.emit("join", { code, name, avatar, token: store.get(`t:${code}`) }, (r) => {
      if (!r.ok) return fail(r.error);
      store.set(`t:${code}`, r.token);
      setStatus("ok");
      setSession((n) => n + 1);
    });
  }, [code, mode]);

  useEffect(() => {
    const socket = getSocket();
    socketRef.current = socket;
    let toastTimer: ReturnType<typeof setTimeout>;
    let emoteKey = 0;
    const names = new Map<string, string>();

    const onConnect = () => { setOnline(true); if (!blocked.current) join(); };
    const onDisconnect = () => setOnline(false);
    const onState = (v: RoomView) => {
      v.players.forEach((p) => names.set(p.id, p.name));
      setView({ ...v, offset: v.serverNow - Date.now() });
    };
    const onSlider = (value: number) =>
      setView((v) => (v?.game?.dial ? { ...v, game: { ...v.game, dial: { ...v.game.dial, value } } } : v));
    const onOops = (m: string) => {
      setToast(m);
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => setToast(""), 2500);
    };
    const onGone = (reason: "kicked" | "replaced" | "expired") => {
      blocked.current = true;
      if (reason !== "replaced") store.del(`t:${code}`);
      setStatus(reason);
    };
    const onEmote = ({ playerId, emoji }: { playerId: string; emoji: string }) => {
      const key = ++emoteKey;
      setEmotes((list) => [...list.slice(-12), { key, emoji, name: names.get(playerId) ?? "" }]);
      setTimeout(() => setEmotes((list) => list.filter((e) => e.key !== key)), 2200);
    };
    // phones freeze sockets in the background: reconnect as soon as the tab is back
    const wake = () => { if (document.visibilityState === "visible" && !socket.connected) socket.connect(); };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("state", onState);
    socket.on("slider", onSlider);
    socket.on("oops", onOops);
    socket.on("gone", onGone);
    socket.on("emote", onEmote);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    if (socket.connected) onConnect();
    else socket.connect();

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("state", onState);
      socket.off("slider", onSlider);
      socket.off("oops", onOops);
      socket.off("gone", onGone);
      socket.off("emote", onEmote);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
    };
  }, [code, join]);

  return { view, status, error, toast, online, session, emotes, join, socket: socketRef.current };
}
