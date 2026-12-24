import type { GameAction, GameView, TrapState } from "@lamma/shared";
import { PACKS, pick, shuffle } from "../packs";
import { cleanText, Game, tally, topOf } from "./base";

export class Trap extends Game<TrapState> {
  readonly id = "trap" as const;
  private used: string[] = [];

  start() {
    this.state = {
      kind: "trap", phase: "write", round: 0, totalRounds: this.rounds(5), participants: [], gains: {},
      prompt: { real: "", trap: "" }, impostor: "", answers: {}, votes: {},
    };
    this.next();
  }

  private next() {
    const s = this.state;
    if (s.round >= s.totalRounds) return this.go("end", 0);
    s.round++;
    s.participants = this.everyone().slice(0, 16);
    s.prompt = this.ctx.deck.draw("trap", PACKS.trap);
    const fresh = s.participants.filter((id) => !this.used.includes(id));
    s.impostor = pick(fresh.length ? fresh : s.participants);
    this.used.push(s.impostor);
    Object.assign(s, { answers: {}, votes: {}, gains: {} });
    this.go("write", 60);
  }

  private order: string[] = [];
  private startVote() {
    this.order = shuffle(Object.keys(this.state.answers));
    if (this.order.length < 2) return this.next();
    this.go("vote", 75);
  }

  private finishVote() {
    const s = this.state;
    const counts = tally(s.votes);
    const caught = topOf(counts).includes(s.impostor);
    for (const [voter, target] of Object.entries(s.votes)) {
      if (voter === s.impostor) continue;
      if (target === s.impostor) this.award(voter, 100);
      else this.award(s.impostor, 50);
    }
    if (!caught) this.award(s.impostor, 150);
    this.go("result", 20);
  }

  timeout() {
    if (this.state.phase === "write") this.startVote();
    else if (this.state.phase === "vote") this.finishVote();
    else if (this.state.phase === "result") this.next();
  }

  action(pid: string, a: GameAction) {
    const s = this.state;
    if (!s.participants.includes(pid)) return "انتظر الجولة الجاية";
    if (s.phase === "write" && a.type === "text") {
      if (this.isMuted(pid)) return "المضيف ساكتك 🤐";
      const text = cleanText(a.value);
      if (!text) return "اكتب شي!";
      s.answers[pid] = text;
      if (this.allIn(Object.keys(s.answers), this.present().filter((i) => !this.isMuted(i)))) this.startVote();
    } else if (s.phase === "vote" && a.type === "choice") {
      if (a.id === pid || !(a.id in s.answers)) return "اختيار غلط";
      s.votes[pid] = a.id;
      if (this.allIn(Object.keys(s.votes))) this.finishVote();
    }
  }

  view(pid: string | null): GameView {
    const s = this.state;
    if (s.phase === "end") return this.endView();
    const playing = !!pid && s.participants.includes(pid);
    if (s.phase === "write")
      return this.base({
        headline: "جاوب على السؤال اللي بموبايلك 🤐",
        sub: "انتبه.. واحد بيكم وصله سؤال غير",
        prompt: playing ? (pid === s.impostor ? s.prompt.trap : s.prompt.real) : undefined,
        input: playing ? { kind: "text", placeholder: "جوابك هنا…", maxLength: 60, button: "دز الجواب", value: s.answers[pid!] } : undefined,
        waitingFor: this.pending(Object.keys(s.answers)),
      });
    const board = this.order.filter((id) => this.player(id)).map((id) => ({ id, title: this.name(id), text: s.answers[id] }));
    if (s.phase === "vote")
      return this.base({
        headline: "منو وصله السؤال الملغوم؟ 💣", sub: "هذا كان السؤال الحقيقي 👇", prompt: s.prompt.real, reveal: board, sfx: "drumroll",
        input: playing ? { kind: "choice", options: this.options(this.order.filter((i) => i !== pid && this.player(i))), selected: s.votes[pid!] } : undefined,
        waitingFor: this.pending(Object.keys(s.votes)),
      });
    const counts = tally(s.votes);
    return this.base({
      headline: `الملغوم چان عند ${this.name(s.impostor)} 💥`, sub: `سؤاله چان: ${s.prompt.trap}`,
      showScores: true, gains: s.gains, sfx: "applause",
      reveal: board.map((r) => ({
        ...r, title: `${r.title} — ${counts[r.id] ?? 0} صوت`,
        tags: Object.keys(s.votes).filter((v) => s.votes[v] === r.id).map((v) => this.name(v)),
        tone: r.id === s.impostor ? "bad" as const : "plain" as const,
      })),
    });
  }
}
