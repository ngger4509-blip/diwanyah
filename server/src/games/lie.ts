import { normalizeArabic, type GameAction, type GameView, type LieOption, type LieState } from "@lamma/shared";
import { PACKS, shuffle } from "../packs";
import { cleanText, Game } from "./base";

export class Lie extends Game<LieState> {
  readonly id = "lie" as const;

  start() {
    this.state = {
      kind: "lie", phase: "write", round: 0, totalRounds: this.rounds(6), participants: [], gains: {},
      prompt: { q: "", a: "", decoys: [] }, fakes: {}, options: [], votes: {},
    };
    this.next();
  }

  private next() {
    const s = this.state;
    if (s.round >= s.totalRounds) return this.go("end", 0);
    s.round++;
    s.participants = this.everyone().slice(0, 16);
    s.prompt = this.ctx.deck.draw("lie", PACKS.lie);
    Object.assign(s, { fakes: {}, options: [], votes: {}, gains: {} });
    this.go("write", 60);
  }

  private startVote() {
    const s = this.state;
    const merged = new Map<string, LieOption>();
    const add = (text: string, author: string | null, truth = false) => {
      const key = normalizeArabic(text);
      const found = merged.get(key);
      if (found) { if (author) found.authors.push(author); return; }
      merged.set(key, { id: "", text, authors: author ? [author] : [], truth });
    };
    add(s.prompt.a, null, true);
    for (const [pid, text] of Object.entries(s.fakes)) add(text, pid);
    for (const d of s.prompt.decoys) if (merged.size < 4) add(d, null);
    s.options = shuffle([...merged.values()]).map((o, i) => ({ ...o, id: `o${i}` }));
    this.go("vote", 40);
  }

  private finishVote() {
    const s = this.state;
    for (const [voter, oid] of Object.entries(s.votes)) {
      const o = s.options.find((x) => x.id === oid);
      if (!o) continue;
      if (o.truth) this.award(voter, 200);
      else for (const author of o.authors) this.award(author, 100);
    }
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
      const text = cleanText(a.value, 40);
      if (!text) return "اكتب جذبة!";
      if (normalizeArabic(text) === normalizeArabic(s.prompt.a)) return "هاي الحقيقة! 😳 ألّف جذبة غيرها";
      s.fakes[pid] = text;
      if (this.allIn(Object.keys(s.fakes), this.present().filter((i) => !this.isMuted(i)))) this.startVote();
    } else if (s.phase === "vote" && a.type === "choice") {
      const o = s.options.find((x) => x.id === a.id);
      if (!o || o.authors.includes(pid)) return "ما تگدر تصوت على جذبتك";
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
        headline: "ألّف جذبة تنصدگ 🤥", prompt: s.prompt.q,
        input: playing ? { kind: "text", placeholder: "جذبتك هنا…", maxLength: 40, button: "دز الجذبة", value: s.fakes[pid!] } : undefined,
        waitingFor: this.pending(Object.keys(s.fakes)),
      });
    if (s.phase === "vote")
      return this.base({
        headline: "وين الحقيقة؟ 🧐", prompt: s.prompt.q, sfx: "drumroll",
        reveal: s.options.map((o) => ({ id: o.id, title: o.text })),
        input: playing ? { kind: "choice", options: s.options.filter((o) => !o.authors.includes(pid!)).map((o) => ({ id: o.id, label: o.text })), selected: s.votes[pid!] } : undefined,
        waitingFor: this.pending(Object.keys(s.votes)),
      });
    // lies first, truth last
    const ordered = [...s.options].sort((a, b) => Number(a.truth) - Number(b.truth));
    return this.base({
      headline: `الحقيقة: ${s.prompt.a} ✅`, prompt: s.prompt.q, showScores: true, gains: s.gains, sfx: "applause",
      reveal: ordered.map((o) => ({
        id: o.id, title: o.text,
        text: o.truth ? "الحقيقة ✅" : o.authors.length ? `خوش جذبة من ${o.authors.map((i) => this.name(i)).join(" و ")}` : "جذبة من اللعبة 🤖",
        tags: Object.keys(s.votes).filter((v) => s.votes[v] === o.id).map((v) => this.name(v)),
        tone: o.truth ? "good" : "bad",
      })),
    });
  }
}
