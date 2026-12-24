import { io, type Socket } from "socket.io-client";
import type { ClientToServer, ServerToClient } from "@lamma/shared";

export type Sock = Socket<ServerToClient, ClientToServer>;
let socket: Sock | null = null;

export function getSocket(): Sock {
  if (!socket) {
    const url = process.env.NEXT_PUBLIC_SERVER_URL || `${location.protocol}//${location.hostname}:4000`;
    socket = io(url, { transports: ["websocket", "polling"], reconnectionDelayMax: 3000 });
  }
  return socket;
}

/** localStorage can throw (private mode, blocked storage), so never let it break the game. */
export const store = {
  get(key: string): string {
    try { return localStorage.getItem(`lamma:${key}`) ?? ""; } catch { return ""; }
  },
  set(key: string, value: string) {
    try { localStorage.setItem(`lamma:${key}`, value); } catch {}
  },
  del(key: string) {
    try { localStorage.removeItem(`lamma:${key}`); } catch {}
  },
};
