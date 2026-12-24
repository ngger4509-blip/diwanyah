import type { PromptPack } from "@lamma/shared";
import barra from "../packs/barra.json";
import trap from "../packs/trap.json";
import lie from "../packs/lie.json";
import mafia from "../packs/mafia.json";
import wave from "../packs/wave.json";
import draw from "../packs/draw.json";

export const PACKS: PromptPack = { barra, trap, lie, mafia, wave, draw };

export function shuffle<T>(list: readonly T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;

/** Draws items without repeating until the whole list has been used (per room). */
export class Deck {
  private piles = new Map<string, unknown[]>();
  draw<T>(key: string, all: readonly T[]): T {
    let pile = this.piles.get(key) as T[] | undefined;
    if (!pile?.length) {
      pile = shuffle(all);
      this.piles.set(key, pile);
    }
    return pile.pop()!;
  }
}
