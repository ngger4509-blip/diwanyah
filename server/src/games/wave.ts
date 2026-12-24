import type { GameAction, GameView, WaveState } from "@lamma/shared";
import { PACKS } from "../packs";
import { cleanText, Game } from "./base";

export class Wave extends Game<WaveState> {
  readonly id = "wave" as const;
  private order: string[] = [];

  start() {
    const n = this.ctx.room.players.size;
    this.state = {
      kind: "wave", phase: "clue", round: 0, totalRounds: this.rounds(Math.min(Math.max(n, 5), 10)), participants: [], gains: {},
      card: { left: "", right: "" }, giver: "", target: 50, clue: "", value: 50, locked: [],
    };
    this.next();
  }

  private next(): void {
    const s = this.state;
    if (s.round >= s.totalRounds) return this.go("end", 0);
    s.round++;
    s.participants = this.everyone().slice(0, 16);
    this.order = this.order.filter((id) => s.participants.includes(id));
    if (!this.order.length) this.order = [...s.participants];
    const connected = this.order.find((id) => this.player(id)?.connected) ?? this.order[0]!;
    this.order = this.order.filter((id) => id !== connected);
    Object.assign(s, { giver: connected, card: this.ctx.deck.draw("wave", PACKS.wave), target: 8 + Math.floor(Math.random() * 85), clue: "", value: 50, locked: [], gains: {} });
    this.go("clue", 60);
  }

  private guessers(): string[] {
    const s = this.state;
    const others = this.present().filter((id) => id !== s.giver);
    if (!this.ctx.room.settings.teams) return others;
    const mates = others.filter((id) => this.player(id)!.team === this.player(s.giver)?.team);
    return mates.length ? mates : others;
  }

  private finish() {
    const s = this.state;
    const d = Math.abs(s.value - s.target);
    const points = d <= 4 ? 400 : d <= 10 ? 300 : d <= 18 ? 150 : 0;
    for (const id of [s.giver, ...this.guessers()]) this.award(id, points);
    this.go("result", 15);
  }

  timeout() {
    if (this.state.phase === "clue") this.next();
    else if (this.state.phase === "guess") this.finish();
    else if (this.state.phase === "result") this.next();
  }

  action(pid: string, a: GameAction) {
    const s = this.state;
    if (s.phase === "clue" && a.type === "text") {
      if (pid !== s.giver) return "مو دورك";
      if (this.isMuted(pid)) return "المضيف ساكتك 🤐";
      const clue = cleanText(a.value, 30);
      if (!clue) return "اكتب تلميح";
      if (clue.split(" ").length > 3) return "من ١ إلى ٣ كلمات بس";
      if (/[0-9٠-٩%]/.test(clue)) return "بدون أرقام يا غشاش 😏";
      s.clue = clue;
      this.go("guess", 45);
    } else if (s.phase === "guess") {
      if (!this.guessers().includes(pid)) return "مو دورك";
      if (this.isMuted(pid)) return "المضيف ساكتك 🤐";
      if (a.type === "slider") {
        if (!Number.isFinite(a.value)) return;
        s.value = Math.max(0, Math.min(100, Math.round(a.value)));
        s.locked = [];
      } else if (a.type === "lock") {
        if (!s.locked.includes(pid)) s.locked.push(pid);
        if (this.allIn(s.locked, this.guessers())) this.finish();
      }
    }
  }

  view(pid: string | null): GameView {
    const s = this.state;
    if (s.phase === "end") return this.endView();
    const isGiver = pid === s.giver;
    const canMove = !!pid && s.phase === "guess" && this.guessers().includes(pid) && !this.isMuted(pid);
    const dial = (target?: number) => ({
      left: s.card.left, right: s.card.right, value: s.value, target, canMove,
      locked: !!pid && s.locked.includes(pid), lockCount: `${s.locked.length}/${this.guessers().length}`,
    });
    if (s.phase === "clue")
      return this.base({
        headline: isGiver ? "أنت صاحب التلميح 🎯" : `${this.name(s.giver)} يفكر بتلميح…`,
        sub: isGiver ? "گول ١–٣ كلمات توصلهم للهدف" : undefined,
        dial: dial(isGiver ? s.target : undefined),
        input: isGiver ? { kind: "text", placeholder: "تلميحك…", maxLength: 30, button: "دز التلميح" } : undefined,
      });
    if (s.phase === "guess")
      return this.base({
        headline: `«${s.clue}»`,
        sub: canMove ? "حرّكوا المؤشر سوة وبعدين اقفلوا" : isGiver ? "لا تأشر ولا تحچي! 🤐" : "الفريق يقرر…",
        dial: dial(isGiver ? s.target : undefined),
      });
    const d = Math.abs(s.value - s.target);
    return this.base({
      headline: d <= 4 ? "على نفس الموجة بالضبط! 🤯" : d <= 10 ? "قريبين كلش! 🔥" : d <= 18 ? "مو بعيد 👌" : "برا الموضوع تماماً 💀",
      sub: `التلميح: ${s.clue}`, dial: dial(s.target), showScores: true, gains: s.gains, sfx: d <= 10 ? "applause" : "buzzer",
    });
  }
}
