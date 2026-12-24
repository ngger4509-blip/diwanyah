import type { GameAction, GameView, MafiaRole, MafiaState } from "@lamma/shared";
import { PACKS, pick, shuffle } from "../packs";
import { Game, tally, topOf } from "./base";

const ROLE: Record<MafiaRole, { label: string; hint: string }> = {
  mafia: { label: "مافيا 🔪", hint: "بالليل اختاروا ضحية، وبالنهار مثّل البراءة" },
  detective: { label: "محقق 🕵️", hint: "كل ليلة تفحص واحد وتعرف إذا مافيا" },
  doctor: { label: "دكتور 🩺", hint: "كل ليلة تحمي واحد (مو نفسه ليلتين ورا بعض)" },
  citizen: { label: "مواطن 🙂", hint: "ركّز بالحچي وچك المافيا" },
};

export class Mafia extends Game<MafiaState> {
  readonly id = "mafia" as const;
  // paid out at the end: a score moving mid-game would reveal the detective or doctor
  private bonus: [string, number][] = [];

  start() {
    const participants = shuffle(this.everyone().slice(0, 16));
    const n = participants.length;
    const mafiaCount = Math.max(1, Math.floor(n / 4));
    const roles: Record<string, MafiaRole> = {};
    participants.forEach((id, i) => {
      roles[id] = i < mafiaCount ? "mafia" : i === mafiaCount ? "detective" : i === mafiaCount + 1 ? "doctor" : "citizen";
    });
    this.state = {
      kind: "mafia", phase: "roles", round: 1, totalRounds: 0, participants: shuffle(participants), gains: {},
      roles, alive: [...participants], ready: [], night: {}, lastProtected: null, intel: {}, votes: {}, narration: "", winner: null,
    };
    this.go("roles", 20);
  }

  private living() { return this.state.alive.filter((id) => this.player(id)); }

  private startNight() {
    this.state.night = {};
    this.state.ready = [];
    this.state.narration = "المدينة نامت.. الكل يسكت ويباوع بموبايله 🌙";
    this.go("night", 35);
  }

  private resolveNight() {
    const s = this.state;
    const alive = this.living();
    const picks = Object.fromEntries(Object.entries(s.night).filter(([p]) => s.roles[p] === "mafia" && alive.includes(p)));
    let target: string | undefined = topOf(tally(picks))[0];
    const tied = topOf(tally(picks));
    if (tied.length > 1) target = pick(tied);
    const doctor = alive.find((p) => s.roles[p] === "doctor");
    const saved = doctor ? s.night[doctor] : undefined;
    s.lastProtected = saved ?? null;
    if (!target) s.narration = "المافيا ناموا وما سووا شي.. ليلة هادئة 😴";
    else if (target === saved) {
      s.narration = pick(PACKS.mafia.saved).replace("{name}", this.name(target));
      this.bonus.push([doctor!, 100]);
    } else {
      s.alive = s.alive.filter((p) => p !== target);
      s.narration = pick(PACKS.mafia.deaths).replace("{name}", this.name(target)) + `\nدوره چان: ${ROLE[s.roles[target]!].label}`;
    }
    this.go("morning", 12);
  }

  private resolveVote() {
    const s = this.state;
    const counts = tally(s.votes);
    const top = topOf(counts);
    const out = top.length === 1 && top[0] !== "skip" ? top[0]! : null;
    if (!out) s.narration = "ما اتفقتوا على أحد.. المافيا تشكركم 🙃";
    else {
      s.alive = s.alive.filter((p) => p !== out);
      const guilty = s.roles[out] === "mafia";
      s.narration = pick(guilty ? PACKS.mafia.guilty : PACKS.mafia.innocent).replace("{name}", this.name(out));
    }
    this.go("verdict", 10);
  }

  private checkWin(): boolean {
    const s = this.state;
    const alive = this.living();
    const bad = alive.filter((p) => s.roles[p] === "mafia").length;
    s.winner = bad === 0 ? "town" : bad >= alive.length - bad ? "mafia" : null;
    if (!s.winner) return false;
    for (const [id, points] of this.bonus) this.award(id, points);
    for (const id of this.present()) {
      if ((s.roles[id] === "mafia") !== (s.winner === "mafia")) continue;
      this.award(id, 300 + (s.alive.includes(id) ? 100 : 0));
    }
    this.go("end", 0);
    return true;
  }

  private startVote() {
    this.state.votes = {};
    this.go("vote", 45);
  }

  timeout() {
    switch (this.state.phase) {
      case "roles": return this.startNight();
      case "night": return this.resolveNight();
      case "morning":
        if (!this.checkWin()) { this.state.ready = []; this.go("day", Math.max(90, this.living().length * 18)); }
        return;
      case "day": return this.startVote();
      case "vote": return this.resolveVote();
      case "verdict":
        if (!this.checkWin()) { this.state.round++; this.startNight(); }
        return;
    }
  }

  action(pid: string, a: GameAction) {
    const s = this.state;
    const alive = this.living();
    if (s.phase === "roles" && a.type === "button" && s.participants.includes(pid)) {
      if (!s.ready.includes(pid)) s.ready.push(pid);
      if (this.allIn(s.ready)) this.startNight();
      return;
    }
    if (!alive.includes(pid)) return "الأموات ما يحچون 💀";
    if (s.phase === "night" && a.type === "choice") {
      const role = s.roles[pid]!;
      if (!alive.includes(a.id)) return "اختيار غلط";
      if (role === "mafia" && s.roles[a.id] === "mafia") return "هذا ربعك!";
      if (role === "doctor" && a.id === s.lastProtected) return "حميته البارحة، اختار غيره";
      if (role === "detective") {
        if (s.night[pid]) return "فحصت واحد هالليلة";
        const bad = s.roles[a.id] === "mafia";
        s.intel[pid] = `${this.name(a.id)}: ${bad ? "مافيا 🔪" : "بريء ✅"}`;
        if (bad) this.bonus.push([pid, 50]);
      }
      s.night[pid] = a.id;
      // mafia may change their mind, so give them a moment only when everyone has picked
      if (this.allIn(Object.keys(s.night), alive)) this.resolveNight();
    } else if (s.phase === "day" && a.type === "button") {
      if (!s.ready.includes(pid)) s.ready.push(pid);
      if (s.ready.filter((p) => alive.includes(p)).length > this.active(alive).length / 2) this.startVote();
    } else if (s.phase === "vote" && a.type === "choice") {
      if (a.id !== "skip" && (a.id === pid || !alive.includes(a.id))) return "اختيار غلط";
      s.votes[pid] = a.id;
      if (this.allIn(Object.keys(s.votes), alive)) this.resolveVote();
    }
  }

  view(pid: string | null): GameView {
    const s = this.state;
    const alive = this.living();
    const role = pid ? s.roles[pid] : undefined;
    const isAlive = !!pid && alive.includes(pid);
    const dead = s.participants.filter((p) => !s.alive.includes(p));
    let secret: GameView["secret"];
    if (role) {
      const mates = role === "mafia" ? s.participants.filter((p) => p !== pid && s.roles[p] === "mafia").map((p) => this.name(p)) : [];
      const extra = mates.length ? ` — ربعك: ${mates.join("، ")}` : role === "detective" && s.intel[pid!] ? ` — ${s.intel[pid!]}` : "";
      secret = { label: isAlive ? ROLE[role].hint : "أنت ميت 💀 تفرّج بصمت", value: ROLE[role].label + extra, danger: role === "mafia" };
    }
    const common = { secret, dead, narrator: s.narration || undefined };

    switch (s.phase) {
      case "roles":
        return this.base({
          headline: "كل واحد يشوف دوره بالسر 🤫", ...common,
          input: role ? { kind: "button", label: "شفته 👍", done: s.ready.includes(pid!) } : undefined,
          waitingFor: this.pending(s.ready),
        });
      case "night": {
        let input: GameView["input"];
        let sub = "";
        if (isAlive) {
          const targets = alive.filter((p) =>
            role === "mafia" ? s.roles[p] !== "mafia" : role === "doctor" ? p !== s.lastProtected : p !== pid);
          input = { kind: "choice", options: this.options(targets), selected: s.night[pid!] };
          sub = role === "mafia" ? "منو الضحية؟" : role === "doctor" ? "منو تحمي؟" : role === "detective" ? "منو تفحص؟" : "منو تشك بيه؟ (تمويه)";
          if (role === "mafia") {
            const others = alive.filter((p) => p !== pid && s.roles[p] === "mafia" && s.night[p]);
            if (others.length) sub += ` · ${others.map((p) => `${this.name(p)} اختار ${this.name(s.night[p]!)}`).join("، ")}`;
          }
        }
        return this.base({ headline: `الليلة ${s.round} 🌙`, sub, input, ...common });
      }
      case "morning":
        return this.base({ headline: "صبحكم الله بالخير ☀️", ...common, sfx: "drumroll" });
      case "day":
        return this.base({
          headline: "تناقشوا! منو المافيا؟ 🗣️", sub: "من الأكثرية تجهز نبدي التصويت", ...common,
          input: isAlive ? { kind: "button", label: "جاهز للتصويت 🗳️", done: s.ready.includes(pid!) } : undefined,
        });
      case "vote":
        return this.base({
          headline: "وقت الحساب ⚖️", ...common,
          input: isAlive ? { kind: "choice", options: [...this.options(alive.filter((p) => p !== pid)), { id: "skip", label: "ماحد 🤷" }], selected: s.votes[pid!] } : undefined,
          waitingFor: this.pending(Object.keys(s.votes), alive),
        });
      case "verdict": {
        const counts = tally(s.votes);
        return this.base({
          headline: "النتيجة 🥁", ...common, sfx: "buzzer",
          reveal: Object.keys(counts).sort((a, b) => counts[b]! - counts[a]!).map((id) => ({
            id, title: `${id === "skip" ? "ماحد" : this.name(id)} — ${counts[id]} صوت`,
            tags: Object.keys(s.votes).filter((v) => s.votes[v] === id).map((v) => this.name(v)),
          })),
        });
      }
      default:
        return {
          ...this.endView(),
          headline: s.winner === "mafia" ? "المافيا فازت 🔪" : "المدينة فازت! 🎉",
          narrator: s.narration, gains: s.gains,
          reveal: s.participants.map((id) => ({ id, title: this.name(id), text: ROLE[s.roles[id]!].label, tone: s.roles[id] === "mafia" ? "bad" : "good" })),
        };
    }
  }
}
