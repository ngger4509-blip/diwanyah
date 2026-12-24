import { normalizeArabic, type ChainEntry, type DrawState, type GameAction, type GameView } from "@lamma/shared";
import { PACKS, pick, shuffle } from "../packs";
import { cleanText, Game } from "./base";

export class Draw extends Game<DrawState> {
  readonly id = "draw" as const;
  private queue: string[] = [];
  private turnMs = 75_000;

  start() {
    const players = this.everyone().slice(0, 16);
    const mode = this.ctx.room.settings.drawMode;
    this.state = {
      kind: "draw", mode, phase: "pick", round: 0, totalRounds: 0, participants: players, gains: {},
      drawer: "", choices: [], word: "", solved: [], log: [], books: [], step: 0, steps: 0, submitted: [], drafts: {}, showing: 0,
    };
    if (mode === "race") {
      this.queue = shuffle(players);
      this.state.totalRounds = this.rounds(Math.min(players.length * (players.length <= 4 ? 2 : 1), 12));
      this.nextTurn();
    } else {
      const s = this.state;
      s.participants = shuffle(players);
      // nobody ever gets their own chain back: at most one step per player
      s.steps = Math.max(2, Math.min(players.length, 7));
      s.books = s.participants.map(() => []);
      s.totalRounds = s.steps;
      this.startStep(0);
    }
  }

  // ---------------- race ----------------
  private nextTurn(): void {
    const s = this.state;
    if (s.round >= s.totalRounds) return this.go("end", 0);
    s.round++;
    s.participants = this.everyone().slice(0, 16);
    this.queue = this.queue.filter((id) => s.participants.includes(id));
    if (!this.queue.length) this.queue = shuffle(s.participants);
    s.drawer = this.queue.find((id) => this.player(id)?.connected) ?? this.queue[0]!;
    this.queue = this.queue.filter((id) => id !== s.drawer);
    s.choices = [0, 1, 2].map(() => this.ctx.deck.draw("draw-word", PACKS.draw.words).w);
    Object.assign(s, { word: "", solved: [], log: [], gains: {} });
    this.boards.clear();
    this.go("pick", 12);
  }

  private startDrawing(word: string) {
    this.state.word = word;
    this.turnMs = 75_000;
    this.go("draw", 75);
  }

  private guessers(): string[] {
    const s = this.state;
    const others = this.present().filter((id) => id !== s.drawer);
    if (!this.ctx.room.settings.teams) return others;
    const mates = others.filter((id) => this.player(id)!.team === this.player(s.drawer)?.team);
    return mates.length ? mates : others;
  }

  private raceBoard() { return `r${this.state.round}`; }

  // ---------------- chain ----------------
  private stepKind(step: number): "write" | "draw" | "guess" {
    // two players: no writing step, the game hands out sentences
    const offset = this.state.participants.length === 2 ? 1 : 0;
    const k = step + offset;
    return k === 0 ? "write" : k % 2 === 1 ? "draw" : "guess";
  }
  private bookFor(pid: string): number {
    const n = this.state.participants.length;
    return (this.state.participants.indexOf(pid) - this.state.step + n * 8) % n;
  }
  private draftBoard(pid: string) { return `c${this.state.step}-${this.state.participants.indexOf(pid)}`; }

  private startStep(step: number) {
    const s = this.state;
    Object.assign(s, { step, round: step + 1, submitted: [], drafts: {} });
    if (step === 0 && s.participants.length === 2)
      s.books.forEach((b) => b.push({ id: `e${Math.random().toString(36).slice(2, 8)}`, by: "", type: "text", text: this.ctx.deck.draw("sentence", PACKS.draw.sentences), reacts: [] }));
    const kind = this.stepKind(step);
    if (kind === "write") for (const id of s.participants) s.drafts[id] = "";
    this.go(kind, kind === "draw" ? 90 : kind === "guess" ? 45 : 50);
  }

  private endStep() {
    const s = this.state;
    const kind = this.stepKind(s.step);
    for (const pid of s.participants) {
      const book = s.books[this.bookFor(pid)]!;
      const entry: ChainEntry = { id: `e${s.step}-${s.participants.indexOf(pid)}`, by: pid, type: kind === "draw" ? "draw" : "text", reacts: [] };
      if (kind === "draw") entry.boardId = this.draftBoard(pid);
      else entry.text = s.drafts[pid] || (kind === "write" ? pick(PACKS.draw.sentences) : "ما لحگ 🐢");
      book.push(entry);
    }
    if (s.step + 1 < s.steps) this.startStep(s.step + 1);
    else { s.showing = 0; this.showBook(); }
  }

  private showBook() {
    const s = this.state;
    s.round = s.showing + 1;
    s.totalRounds = s.books.length;
    this.go("show", 10 + s.books[s.showing]!.length * 7);
  }

  private nextBook() {
    const s = this.state;
    const book = s.books[s.showing]!;
    const texts = book.filter((e) => e.type === "text");
    if (texts.length > 1 && normalizeArabic(texts[0]!.text!) === normalizeArabic(texts.at(-1)!.text!))
      for (const e of book) if (e.by) this.award(e.by, 100);
    s.showing++;
    if (s.showing < s.books.length) this.showBook();
    else this.go("end", 0);
  }

  timeout() {
    const s = this.state;
    if (s.mode === "race") {
      if (s.phase === "pick") this.startDrawing(pick(s.choices));
      else if (s.phase === "draw") this.go("result", 9);
      else if (s.phase === "result") this.nextTurn();
    } else if (s.phase === "show") this.nextBook();
    else if (s.phase !== "end") this.endStep();
  }

  action(pid: string, a: GameAction) {
    const s = this.state;
    if (!s.participants.includes(pid)) return "انتظر اللعبة الجاية";
    if (s.mode === "race") {
      if (s.phase === "pick" && a.type === "choice") {
        if (pid !== s.drawer || !s.choices.includes(a.id)) return "مو دورك";
        this.startDrawing(a.id);
      } else if (s.phase === "draw" && a.type === "text") {
        if (!this.guessers().includes(pid) || s.solved.includes(pid)) return;
        if (this.isMuted(pid)) return "المضيف ساكتك 🤐";
        const text = cleanText(a.value, 30);
        if (!text) return;
        const entry = PACKS.draw.words.find((w) => w.w === s.word)!;
        const ok = [entry.w, ...(entry.alt ?? [])].some((w) => normalizeArabic(w) === normalizeArabic(text));
        s.log.push({ by: this.name(pid), text: ok ? "چكيته! ✅" : text, ok });
        s.log = s.log.slice(-30);
        if (!ok) return;
        s.solved.push(pid);
        const left = Math.max(0, (this.ctx.room.timer.endsAt ?? Date.now()) - Date.now());
        const points = 50 + Math.round(150 * Math.min(1, left / this.turnMs));
        const teams = this.ctx.room.settings.teams;
        if (teams) {
          for (const id of [s.drawer, ...this.guessers()]) this.award(id, points);
          this.go("result", 9);
        } else {
          this.award(pid, points);
          this.award(s.drawer, 50);
          if (this.allIn(s.solved, this.guessers())) this.go("result", 9);
        }
      }
      return;
    }
    // chain
    if ((s.phase === "write" || s.phase === "guess") && (a.type === "text" || a.type === "draft")) {
      if (this.isMuted(pid)) return "المضيف ساكتك 🤐";
      s.drafts[pid] = cleanText(a.value);
      if (a.type === "text" && s.drafts[pid] && !s.submitted.includes(pid)) s.submitted.push(pid);
      if (this.allIn(s.submitted)) this.endStep();
    } else if (s.phase === "draw" && a.type === "button") {
      if (!s.submitted.includes(pid)) s.submitted.push(pid);
      if (this.allIn(s.submitted)) this.endStep();
    } else if (s.phase === "show") {
      if (a.type === "react") {
        const e = s.books[s.showing]!.find((x) => x.id === a.id);
        if (!e || !e.by || e.by === pid || e.reacts.includes(pid)) return;
        e.reacts.push(pid);
        this.award(e.by, 30);
      } else if (a.type === "button" && pid === this.ctx.room.hostId) this.nextBook();
    }
  }

  override canSeeBoard(pid: string | null, id: string): boolean {
    const s = this.state;
    if (s.mode === "race") return id === this.raceBoard();
    if (s.phase === "show") return s.books[s.showing]!.some((e) => e.boardId === id);
    if (!pid || !s.participants.includes(pid)) return false;
    if (s.phase === "draw") return id === this.draftBoard(pid);
    if (s.phase === "guess") return s.books[this.bookFor(pid)]!.at(-1)?.boardId === id;
    return false;
  }
  override canEditBoard(pid: string, id: string): boolean {
    const s = this.state;
    if (s.phase !== "draw" || this.isMuted(pid)) return false;
    return s.mode === "race" ? pid === s.drawer && id === this.raceBoard()
      : s.participants.includes(pid) && id === this.draftBoard(pid) && !s.submitted.includes(pid);
  }
  override isLiveBoard(id: string) { return this.state.mode === "race" && id === this.raceBoard(); }

  view(pid: string | null): GameView {
    const s = this.state;
    if (s.phase === "end") return { ...this.endView(), gains: s.gains };
    const playing = !!pid && s.participants.includes(pid);

    if (s.mode === "race") {
      const drawing = pid === s.drawer;
      if (s.phase === "pick")
        return this.base({
          headline: drawing ? "اختار شنو ترسم ✏️" : `${this.name(s.drawer)} يختار كلمة…`,
          input: drawing ? { kind: "choice", options: s.choices.map((w) => ({ id: w, label: w })) } : undefined,
        });
      if (s.phase === "draw") {
        const guessing = !!pid && this.guessers().includes(pid);
        return this.base({
          headline: drawing ? `ارسم: ${s.word}` : `${this.name(s.drawer)} يرسم.. احزروا!`,
          sub: drawing ? "ممنوع تكتب حروف أو أرقام 🚫" : `${s.word.replace(/[^\s]/g, "ـ ")}  (${[...s.word.replace(/\s/g, "")].length} حرف)`,
          board: { id: this.raceBoard(), editable: drawing && !this.isMuted(pid!) },
          feed: s.log,
          input: guessing && !s.solved.includes(pid!) ? { kind: "text", placeholder: "شنو هاي؟", maxLength: 30, button: "گول" } : undefined,
        });
      }
      return this.base({
        headline: `الكلمة: ${s.word}`, sub: s.solved.length ? "خوش رسمة! 👏" : "محد چكها.. شبيكم 😂",
        board: { id: this.raceBoard(), editable: false }, feed: s.log, showScores: true, gains: s.gains, sfx: s.solved.length ? "applause" : "buzzer",
      });
    }

    const done = playing && s.submitted.includes(pid!);
    const waitingFor = this.pending(s.submitted);
    if (s.phase === "write")
      return this.base({
        headline: "اكتب جملة خبالية حتى غيرك يرسمها ✍️", sub: "مثلاً: بزونة تسوق تكتك", waitingFor,
        input: playing ? { kind: "text", placeholder: "جملتك…", maxLength: 60, button: "دز", value: done ? s.drafts[pid!] : undefined, draft: true } : undefined,
      });
    if (s.phase === "draw") {
      const prev = playing ? s.books[this.bookFor(pid!)]!.at(-1) : undefined;
      return this.base({
        headline: playing ? `ارسم: ${prev?.text ?? ""}` : "الكل يرسم… 🎨", waitingFor,
        board: playing ? { id: this.draftBoard(pid!), editable: !done && !this.isMuted(pid!) } : undefined,
        input: playing ? { kind: "button", label: "خلصت ✅", done } : undefined,
      });
    }
    if (s.phase === "guess") {
      const prev = playing ? s.books[this.bookFor(pid!)]!.at(-1) : undefined;
      return this.base({
        headline: "شنو هاي الرسمة؟ 🤔", waitingFor,
        board: prev?.boardId ? { id: prev.boardId, editable: false } : undefined,
        input: playing ? { kind: "text", placeholder: "تخمينك…", maxLength: 60, button: "دز", value: done ? s.drafts[pid!] : undefined, draft: true } : undefined,
      });
    }
    const book = s.books[s.showing]!;
    const items = book.map((e) => ({
      id: e.id, title: e.by ? this.name(e.by) : "اللعبة 🤖", text: e.text, boardId: e.boardId,
      tags: e.reacts.length ? [`😂 ×${e.reacts.length}`] : undefined,
    }));
    const reactable = book.filter((e) => e.by && e.by !== pid).map((e) => ({
      id: e.id, label: `${this.name(e.by)} ${e.type === "draw" ? "🎨" : "💬"}`, done: !!pid && e.reacts.includes(pid),
    }));
    return this.base({
      headline: `سلسلة ${s.showing + 1} من ${s.books.length} 📖`,
      sub: pid === this.ctx.room.hostId ? "تگدر تعبر للي بعدها من «تخطي» بلوحة المضيف" : "دوس 😂 على اللي ضحكك",
      reveal: items, sfx: "pop", input: playing ? { kind: "react", items: reactable } : undefined,
    });
  }
}
