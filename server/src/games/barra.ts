import type { BarraState, GameAction, GameView } from "@lamma/shared";
import { PACKS, shuffle } from "../packs";
import { Game, tally, topOf } from "./base";

export class Barra extends Game<BarraState> {
  readonly id = "barra" as const;

  start() {
    this.state = {
      kind: "barra", phase: "reveal", round: 0, totalRounds: this.rounds(3), participants: [], gains: {},
      category: "", word: "", options: [], outsiders: [], ready: [], order: [], turn: 0, votes: {}, guesses: {}, caught: false,
    };
    this.next();
  }

  private next() {
    const s = this.state;
    if (s.round >= s.totalRounds) return this.go("end", 0);
    s.round++;
    s.participants = this.everyone().slice(0, 16);
    const cat = this.ctx.deck.draw("barra-cat", PACKS.barra.categories);
    s.category = cat.name;
    s.word = this.ctx.deck.draw(`barra-${cat.name}`, cat.words);
    s.options = shuffle([s.word, ...shuffle(cat.words.filter((w) => w !== s.word)).slice(0, 7)]);
    s.outsiders = shuffle(s.participants).slice(0, s.participants.length >= 10 ? 2 : 1);
    s.order = shuffle(s.participants);
    Object.assign(s, { ready: [], turn: 0, votes: {}, guesses: {}, gains: {}, caught: false });
    this.go("reveal", 20);
  }

  private asker() {
    const o = this.state.order.filter((id) => this.player(id));
    return [o[this.state.turn % o.length]!, o[(this.state.turn + 1) % o.length]!] as const;
  }

  private startQuestions() { this.go("question", Math.max(120, this.present().length * 25)); }
  private startVote() { this.go("vote", 40); }

  private finishVote() {
    const s = this.state;
    const top = topOf(tally(s.votes));
    s.caught = top.length > 0 && top.every((id) => s.outsiders.includes(id));
    for (const [voter, target] of Object.entries(s.votes))
      if (!s.outsiders.includes(voter) && s.outsiders.includes(target)) this.award(voter, 100);
    if (!s.caught) for (const o of s.outsiders) this.award(o, 200);
    this.go("guess", 30);
  }

  private finishGuess() {
    const s = this.state;
    for (const o of s.outsiders) if (s.guesses[o] === s.word) this.award(o, 150);
    this.go("result", 20);
  }

  timeout() {
    switch (this.state.phase) {
      case "reveal": return this.startQuestions();
      case "question": return this.startVote();
      case "vote": return this.finishVote();
      case "guess": return this.finishGuess();
      case "result": return this.next();
    }
  }

  action(pid: string, a: GameAction) {
    const s = this.state;
    if (!s.participants.includes(pid)) return "انتظر الجولة الجاية";
    if (s.phase === "reveal" && a.type === "button") {
      if (!s.ready.includes(pid)) s.ready.push(pid);
      if (this.allIn(s.ready)) this.startQuestions();
    } else if (s.phase === "question" && a.type === "button") {
      if (pid !== this.asker()[0] && pid !== this.ctx.room.hostId) return "مو دورك";
      s.turn++;
    } else if (s.phase === "vote" && a.type === "choice") {
      if (a.id === pid || !this.present().includes(a.id)) return "اختيار غلط";
      s.votes[pid] = a.id;
      if (this.allIn(Object.keys(s.votes))) this.finishVote();
    } else if (s.phase === "guess" && a.type === "choice") {
      if (!s.outsiders.includes(pid) || !s.options.includes(a.id)) return "مو إلك";
      s.guesses[pid] = a.id;
      if (this.allIn(Object.keys(s.guesses), s.outsiders)) this.finishGuess();
    }
  }

  view(pid: string | null): GameView {
    const s = this.state;
    if (s.phase === "end") return this.endView();
    const playing = !!pid && s.participants.includes(pid);
    const out = !!pid && s.outsiders.includes(pid);
    const secret = !playing ? undefined : out
      ? { label: `الموضوع: ${s.category}`, value: "أنت برّه السالفة! 🤫", danger: true }
      : { label: `الموضوع: ${s.category}`, value: s.word };

    switch (s.phase) {
      case "reveal":
        return this.base({
          headline: "شوف موبايلك وخلي وجهك طبيعي 😐", sub: `الموضوع: ${s.category}`, secret,
          input: playing ? { kind: "button", label: "فهمت 👍", done: s.ready.includes(pid!) } : undefined,
          waitingFor: this.pending(s.ready),
        });
      case "question": {
        const [from, to] = this.asker();
        return this.base({
          headline: `${this.name(from)} يسأل ${this.name(to)}`,
          sub: "سؤال ذكي: لا تفضح السالفة ولا تبين ما تعرف", secret,
          input: pid && (pid === from || pid === this.ctx.room.hostId) ? { kind: "button", label: "خلص السؤال، اللي بعده ⬅" } : undefined,
        });
      }
      case "vote":
        return this.base({
          headline: "منو برّه السالفة؟ صوّتوا! 🗳️", secret, sfx: "drumroll",
          input: playing ? { kind: "choice", options: this.options(this.present().filter((i) => i !== pid)), selected: s.votes[pid!] } : undefined,
          waitingFor: this.pending(Object.keys(s.votes)),
        });
      case "guess":
        return this.base({
          headline: s.caught ? "چكيتوه! 🎯" : "فلت منكم! 😂",
          sub: `برّه السالفة: ${s.outsiders.map((i) => this.name(i)).join(" و ")} — هسه عنده فرصة يحزر الكلمة`,
          secret: out ? secret : undefined,
          input: out ? { kind: "choice", options: s.options.map((w) => ({ id: w, label: w })), selected: s.guesses[pid!] } : undefined,
          waitingFor: this.pending(Object.keys(s.guesses), s.outsiders),
        });
      default: {
        const counts = tally(s.votes);
        return this.base({
          headline: `السالفة چانت: ${s.word}`, showScores: true, gains: s.gains, sfx: "applause",
          reveal: this.present().sort((x, y) => (counts[y] ?? 0) - (counts[x] ?? 0)).map((id) => ({
            id, title: `${this.name(id)} — ${counts[id] ?? 0} صوت`,
            text: s.outsiders.includes(id) ? (s.guesses[id] === s.word ? "برّه السالفة.. بس حزرها! 🧠" : "برّه السالفة 🤡") : undefined,
            tags: Object.keys(s.votes).filter((v) => s.votes[v] === id).map((v) => this.name(v)),
            tone: s.outsiders.includes(id) ? "bad" : "plain",
          })),
        });
      }
    }
  }
}
