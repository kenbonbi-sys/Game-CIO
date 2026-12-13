// The show as a state machine, with no HTTP in it (server.js wires it to the network, tests drive it directly).
//
//   lobby ─start─▶ curtain ─(timer)─▶ mc ─(lines…)─▶ mcExit ─(timer)─▶ film ─(projector: ended)─▶ vote ─(timer)─▶
//   result ─(timer)─▶ film ─(ending)─▶ lesson ─(flashback)─▶ flashback ─(timer)─▶ vote ─▶ … ─(finish)─▶ end
//
// The moderator can push any step forward, jump anywhere, trigger a flashback and override a vote. The projector reports
// when a piece of media finished (film ended, MC line spoken); everything else is timed here, so every screen agrees.
import { randomBytes, randomUUID } from "node:crypto";
import { SEGMENTS, ENDING_KEYS, CHOICES, FIRST_SEGMENT, SEAT_COUNT, seatLabel, TIMING, MC_LINES, REACTIONS, NAME_MAX, parseYoutubeId } from "../shared/show.js";
import { cleanLook, randomLook } from "../shared/looks.js";

const LOG_LIMIT = 120;
const REACT_GAP_MS = 650;
const VOTE_SECS_MIN = 5, VOTE_SECS_MAX = 600;

export const cleanName = (s) => String(s ?? "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX);

/** reading time for a line nobody recorded: what the projector waits before it calls the line done */
export const readSecs = (text) => Math.max(2.5, String(text).length / 14 + 0.8);

const defaultSettings = () => ({
  voteSecs: Object.fromEntries(Object.entries(CHOICES).map(([k, c]) => [k, c.secs])),
  autoMc: true, // MC lines follow each other by themselves
  autoResult: true, // the winning branch starts by itself after TIMING.result
  autoFlashback: false, // automatically rewind after showing a lesson card (off so moderator can discuss first)
  earlyClose: true, // when everyone online has voted, the countdown drops to a few seconds
  reactInFilm: false, // emoji reactions float over the film too
});
const defaultMusic = () => ({ url: "", videoId: "", title: "", playing: false, muted: false, volume: 65, error: "" });

export class Show {
  /**
   * @param {object} o
   * @param {() => number} [o.now]
   * @param {(fn: () => void, ms: number) => any} [o.setTimer]
   * @param {(t: any) => void} [o.clearTimer]
   * @param {(what: "state" | "roster" | "host") => void} [o.onChange]  something changed; server batches broadcasts
   * @param {(cmd: object) => void} [o.onCmd]       one-off command for the projector (seek, pause…)
   * @param {(r: object) => void} [o.onReact]       a reaction to float over a seat
   * @param {(id: string, wipe?: boolean) => void} [o.onKick]  a phone was removed by the moderator (wipe: forget it too)
   * @param {(id: string) => boolean} [o.audioFor]  does a recording exist for this default MC line id
   */
  constructor(o = {}) {
    this.now = o.now ?? Date.now;
    this.setTimer = o.setTimer ?? setTimeout;
    this.clearTimer = o.clearTimer ?? clearTimeout;
    this.onChange = o.onChange ?? (() => {});
    this.onCmd = o.onCmd ?? (() => {});
    this.onReact = o.onReact ?? (() => {});
    this.onKick = o.onKick ?? (() => {});
    this.audioFor = o.audioFor ?? (() => false);
    /** @type {Map<string, any>} */
    this.players = new Map();
    this.seats = Array(SEAT_COUNT).fill(null);
    this.settings = defaultSettings();
    /** extra recordings made live (ElevenLabs) for rewritten lines: text -> url */
    this.liveAudio = new Map();
    this.mc = MC_LINES.map((l) => ({ ...l }));
    this.music = defaultMusic();
    this.log = [];
    this.screen = { online: 0, progress: null, preload: null };
    this.timer = null;
    this.resetShow(true);
  }

  // ---------------------------------------------------------------- helpers
  changed(...what) { for (const w of what.length ? what : ["state"]) this.onChange(w); }
  note(text) {
    this.log.push({ at: this.now(), text });
    if (this.log.length > LOG_LIMIT) this.log.splice(0, this.log.length - LOG_LIMIT);
    this.onChange("host");
  }
  arm(ms, fn) {
    if (this.timer) this.clearTimer(this.timer);
    this.timer = ms == null ? null : this.setTimer(() => { this.timer = null; fn(); }, Math.max(0, ms));
  }
  onlinePlayers() { return [...this.players.values()].filter((p) => p.conns > 0); }

  /** the recording to play for MC line i: the shipped file while the text is the default one, else a live one */
  lineAudio(i) {
    const l = this.mc[i];
    if (!l) return null;
    const def = MC_LINES.find((d) => d.id === l.id);
    if (def && def.text === l.text && this.audioFor(l.id)) return `/audio/mc-${l.id}.mp3`;
    return this.liveAudio.get(l.text) ?? null;
  }

  // ---------------------------------------------------------------- phases
  enter(phase, extra = {}) {
    this.prevPhase = this.phase;
    this.phase = phase;
    this.phaseAt = this.now();
    Object.assign(this, extra);
    this.arm(null);
    this.changed("state", "host");
  }

  resetShow(silent = false) {
    if (this.timer) this.clearTimer(this.timer);
    this.timer = null;
    this.phase = "lobby";
    this.prevPhase = null;
    this.phaseAt = this.now();
    this.mcLine = 0;
    this.lineAt = 0;
    this.seg = null;
    this.segToken = 0;
    this.path = [];
    this.vote = null;
    this.result = null;
    this.ending = null;
    this.flashbackState = null;
    this.visitedEndings = []; // unique endings watched in this session, in order
    this.runs = []; // completed runs: { ending, path, at }
    this.paused = false;
    this.history = []; // finished votes: { choice, winner, tally, tie, noVotes }
    for (const p of this.players.values()) p.ballots = {};
    if (!silent) { this.note("Đưa buổi chiếu về sảnh chờ"); this.changed("state", "roster", "host"); }
  }

  start() {
    if (this.phase !== "lobby") return false;
    this.enter("curtain");
    this.note("Bắt đầu: kéo màn");
    this.arm((TIMING.swing + TIMING.curtain) * 1000, () => this.enterMc());
    return true;
  }

  enterMc() {
    this.enter("mc", { mcLine: 0, lineAt: this.now() + TIMING.mcIn * 1000 });
    this.armLineFallback();
  }

  /** if the projector never reports a line as spoken (audio blocked, no projector), still move on */
  armLineFallback() {
    if (this.phase !== "mc" || !this.settings.autoMc) return;
    const l = this.mc[this.mcLine];
    if (!l) return;
    const wait = this.lineAt - this.now() + (readSecs(l.text) + 6) * 1000;
    this.arm(wait, () => this.nextLine());
  }

  gotoLine(i) {
    if (this.phase !== "mc") this.enter("mc");
    if (i >= this.mc.length) return this.mcExit();
    this.mcLine = Math.max(0, i);
    this.lineAt = this.now();
    this.arm(null);
    this.armLineFallback();
    this.changed("state", "host");
  }
  nextLine() { return this.phase === "mc" ? this.gotoLine(this.mcLine + 1) : undefined; }
  prevLine() { return this.phase === "mc" ? this.gotoLine(Math.max(0, this.mcLine - 1)) : undefined; }

  mcExit() {
    this.enter("mcExit");
    this.note("MC rời sân khấu");
    this.arm(TIMING.mcOut * 1000, () => this.playSegment(FIRST_SEGMENT));
  }

  playSegment(seg) {
    if (!SEGMENTS[seg]) return false;
    // starting over from the top forgets the earlier path
    if (seg === FIRST_SEGMENT) this.path = [];
    else {
      const parent = SEGMENTS[seg].parentChoice;
      if (parent && CHOICES[parent]) {
        const base = this.pathTo(CHOICES[parent].seg);
        if (!this.path.length || this.path[this.path.length - 1] !== CHOICES[parent].seg) this.path = base;
      }
    }
    this.enter("film", { seg, segToken: this.segToken + 1, paused: false, vote: null, result: null, ending: null, flashbackState: null });
    this.path.push(seg);
    this.screen.progress = null;
    this.note(`Chiếu: ${SEGMENTS[seg].label}`);
    return true;
  }

  /** the projector says the film segment finished */
  segmentEnded(token) {
    if (this.phase !== "film" || token !== this.segToken) return false;
    const s = SEGMENTS[this.seg];
    if (s.choice) {
      this.openVote(s.choice);
    } else {
      if (!this.visitedEndings.includes(this.seg)) this.visitedEndings.push(this.seg);
      this.runs.push({ ending: this.seg, path: [...this.path], at: this.now() });
      this.enter("lesson", { ending: this.seg, flashbackState: null });
      this.note(`Bài học (${s.short}): ${s.lesson ?? s.label}`);
      this.armLesson();
    }
    return true;
  }

  /** which choice options have already been fully or partially explored */
  optionStatus() {
    const has = (k) => this.visitedEndings.includes(k);
    const out = {};
    for (const [cid, c] of Object.entries(CHOICES)) {
      out[cid] = {};
      for (const o of c.options) {
        const target = SEGMENTS[o.next];
        if (!target.choice) {
          out[cid][o.key] = has(o.next) ? "done" : null;
        } else {
          // branch leads to another choice (e.g. A -> c2 -> A1, A2)
          const sub = CHOICES[target.choice].options.map((x) => x.next);
          const n = sub.filter(has).length;
          out[cid][o.key] = n === sub.length ? "done" : n > 0 ? "partial" : null;
        }
      }
    }
    return out;
  }

  /** smartest next choice to flashback to: nearest choice with an unexplored ending, else null when all are done */
  recommendedFlashback(fromSeg = this.ending || this.seg) {
    const st = this.optionStatus();
    const hasOpen = (cid) => Object.values(st[cid] ?? {}).some((v) => v !== "done");
    const parent = fromSeg && SEGMENTS[fromSeg]?.parentChoice;
    if (parent && hasOpen(parent)) return parent;
    for (const cid of Object.keys(CHOICES)) if (hasOpen(cid)) return cid;
    return null;
  }

  /** ordered list of segments being rewound from `fromSeg` back to `toSeg` (exclusive of `toSeg` unless equal) */
  rewindChain(fromSeg, toSeg) {
    const out = [];
    let cur = fromSeg;
    for (let guard = 0; guard < 8; guard++) {
      if (!cur || !SEGMENTS[cur]) break;
      out.push(cur);
      if (cur === toSeg) break;
      const pc = SEGMENTS[cur].parentChoice;
      const parentSeg = pc && CHOICES[pc]?.seg;
      if (!parentSeg || parentSeg === toSeg) break;
      cur = parentSeg;
    }
    return out.length ? out : [toSeg];
  }

  armLesson() {
    if (this.phase !== "lesson") return;
    if (!this.settings.autoFlashback) { this.arm(null); return; }
    const nextChoice = this.recommendedFlashback();
    if (nextChoice) this.arm(TIMING.lessonHold * 1000, () => this.flashback(nextChoice));
    else this.arm(TIMING.lessonHold * 1000, () => this.finish());
  }

  /** trigger the grayscale rewind flashback back to a choice point */
  flashback(choiceId) {
    const target = choiceId && CHOICES[choiceId] ? choiceId : (this.recommendedFlashback() ?? "c1");
    const c = CHOICES[target];
    if (!c) return false;
    const fromSeg = this.ending || this.seg || FIRST_SEGMENT;
    const chain = this.rewindChain(fromSeg, c.seg);
    this.enter("flashback", {
      flashbackState: { toChoice: target, toSeg: c.seg, fromSeg, chain, dur: TIMING.flashback },
      vote: null, result: null,
    });
    this.note(`⏪ Flashback: tua ngược về ${c.question}`);
    this.arm(TIMING.flashback * 1000, () => this.openVote(target));
    return true;
  }

  /** formally wrap up the screening and close the curtains */
  finish() {
    const ending = this.ending || (this.seg && !SEGMENTS[this.seg]?.choice ? this.seg : this.visitedEndings[this.visitedEndings.length - 1] ?? null);
    this.enter("end", { ending, vote: null, result: null, flashbackState: null });
    this.note(`Kết thúc buổi chiếu (${this.visitedEndings.length}/${ENDING_KEYS.length} kết thúc đã xem)`);
    return true;
  }

  openVote(choiceId) {
    const c = CHOICES[choiceId];
    if (!c) return false;
    // jumping straight to a vote (to watch another ending) puts its segment back on the path
    const at = this.path.lastIndexOf(c.seg);
    if (at >= 0) this.path = this.path.slice(0, at + 1); else this.path = this.pathTo(c.seg);
    for (const p of this.players.values()) delete p.ballots[choiceId];
    const secs = this.settings.voteSecs[choiceId] ?? c.secs;
    this.enter("vote", {
      seg: c.seg,
      vote: { id: choiceId, endsAt: this.now() + secs * 1000, secs, closed: false, tally: Object.fromEntries(c.options.map((o) => [o.key, 0])) },
      result: null, ending: null, flashbackState: null,
    });
    this.note(`Mở bình chọn: ${c.question} (${secs}s)`);
    this.armVoteEnd();
    return true;
  }

  /** shortest path from the start to a segment (the story graph is a small tree) */
  pathTo(seg) {
    const out = [seg];
    let cur = seg;
    for (let guard = 0; guard < 8; guard++) {
      const parent = Object.values(CHOICES).find((c) => c.options.some((o) => o.next === cur));
      if (!parent) break;
      out.unshift(parent.seg);
      cur = parent.seg;
    }
    return out;
  }

  armVoteEnd() { if (this.vote && !this.vote.closed) this.arm(this.vote.endsAt - this.now(), () => this.closeVote()); }

  extendVote(secs) {
    if (this.phase !== "vote" || !this.vote || this.vote.closed) return false;
    this.vote.endsAt = Math.max(this.now(), this.vote.endsAt) + secs * 1000;
    this.vote.secs += secs;
    this.armVoteEnd();
    this.note(`Thêm ${secs}s bình chọn`);
    this.changed("state", "host");
    return true;
  }

  castVote(p, key) {
    const v = this.vote;
    if (this.phase !== "vote" || !v || v.closed) return { error: "Bình chọn đã đóng" };
    const c = CHOICES[v.id];
    if (!c.options.some((o) => o.key === key)) return { error: "Lựa chọn không hợp lệ" };
    const before = p.ballots[v.id];
    if (before === key) return { ok: true };
    if (before) v.tally[before]--;
    v.tally[key]++;
    p.ballots[v.id] = key;
    // everyone online has voted: no need to wait out the whole minute
    if (this.settings.earlyClose) {
      const online = this.onlinePlayers();
      const all = online.length > 0 && online.every((q) => q.ballots[v.id]);
      const grace = this.now() + TIMING.allVotedGrace * 1000;
      if (all && v.endsAt > grace) { v.endsAt = grace; this.armVoteEnd(); }
    }
    this.changed("state", "host");
    return { ok: true };
  }

  tallyNow(choiceId) {
    const c = CHOICES[choiceId], tally = Object.fromEntries(c.options.map((o) => [o.key, 0]));
    for (const p of this.players.values()) { const k = p.ballots[choiceId]; if (k in tally) tally[k]++; }
    return tally;
  }

  /** close the vote; `forced` = the moderator picked the winner */
  closeVote(forced) {
    if (this.phase !== "vote" || !this.vote) return false;
    const c = CHOICES[this.vote.id];
    const tally = this.tallyNow(this.vote.id);
    const top = Math.max(...Object.values(tally));
    const leaders = c.options.filter((o) => tally[o.key] === top).map((o) => o.key);
    const noVotes = top === 0;
    let winner = forced && tally[forced] !== undefined ? forced : leaders[Math.floor(Math.random() * leaders.length)];
    const tie = !forced && leaders.length > 1;
    this.vote.closed = true;
    const result = { choice: this.vote.id, winner, tally, tie, noVotes, forced: !!forced, leaders };
    this.history = this.history.filter((h) => h.choice !== result.choice).concat([result]);
    this.enter("result", { result });
    this.note(`Chốt ${c.question}: ${winner}${forced ? " (MC chọn)" : tie ? " (hoà, bốc thăm)" : ""} · ${c.options.map((o) => `${o.key} ${tally[o.key]}`).join(" · ")}`);
    this.armResult();
    return true;
  }

  armResult() {
    if (this.phase !== "result") return;
    if (this.settings.autoResult) this.arm(TIMING.result * 1000, () => this.playWinner());
    else this.arm(null);
  }

  /** moderator override after the count: a different branch wins */
  setWinner(key) {
    if (this.phase === "vote") return this.closeVote(key);
    if (this.phase !== "result" || !this.result) return false;
    const c = CHOICES[this.result.choice];
    if (!c.options.some((o) => o.key === key)) return false;
    this.result = { ...this.result, winner: key, forced: true, tie: false };
    this.history = this.history.filter((h) => h.choice !== this.result.choice).concat([this.result]);
    this.phaseAt = this.now();
    this.note(`MC đổi kết quả thành ${key}`);
    this.armResult();
    this.changed("state", "host");
    return true;
  }

  playWinner() {
    if (this.phase !== "result" || !this.result) return false;
    const c = CHOICES[this.result.choice];
    const o = c.options.find((x) => x.key === this.result.winner);
    return this.playSegment(o.next);
  }

  /** the moderator's one big button: whatever "go on" means right now */
  next() {
    switch (this.phase) {
      case "lobby": return this.start();
      case "curtain": return this.enterMc();
      case "mc": return this.nextLine();
      case "mcExit": return this.playSegment(FIRST_SEGMENT);
      case "film": return this.segmentEnded(this.segToken);
      case "vote": return this.closeVote();
      case "result": return this.playWinner();
      case "lesson": {
        const rec = this.recommendedFlashback();
        return rec ? this.flashback(rec) : this.finish();
      }
      case "flashback": return this.flashbackState ? this.openVote(this.flashbackState.toChoice) : false;
      default: return false;
    }
  }

  setPaused(on) {
    if (this.phase !== "film") return false;
    this.paused = !!on;
    this.changed("state", "host");
    return true;
  }

  // ---------------------------------------------------------------- MC script
  setLineText(i, text) {
    const l = this.mc[i];
    const t = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
    if (!l || !t) return false;
    l.text = t;
    if (this.phase === "mc" && i === this.mcLine) this.lineAt = this.now();
    this.changed("state", "host");
    return true;
  }
  addLine(after, text) {
    const t = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 400) || "…";
    const at = Math.min(this.mc.length, Math.max(0, (after ?? this.mc.length - 1) + 1));
    this.mc.splice(at, 0, { id: "x" + randomBytes(3).toString("hex"), expr: "smile", arms: "present", text: t });
    if (this.phase === "mc" && at <= this.mcLine) this.mcLine++;
    this.changed("state", "host");
    return true;
  }
  removeLine(i) {
    if (!this.mc[i] || this.mc.length <= 1) return false;
    this.mc.splice(i, 1);
    if (this.phase === "mc" && i < this.mcLine) this.mcLine--;
    if (this.phase === "mc" && this.mcLine >= this.mc.length) this.mcLine = this.mc.length - 1;
    this.changed("state", "host");
    return true;
  }
  resetLines() { this.mc = MC_LINES.map((l) => ({ ...l })); this.changed("state", "host"); }

  // ---------------------------------------------------------------- lobby music (YouTube)
  setMusic(patch = {}) {
    if (patch.clear) {
      this.music = { url: "", videoId: "", title: "", playing: false, muted: false, volume: this.music.volume, error: "" };
      this.note("Đã tắt & xoá nhạc sảnh chờ");
      this.changed("state", "host");
      return { ok: true };
    }
    if (typeof patch.url === "string") {
      const url = patch.url.trim();
      if (!url) return this.setMusic({ clear: true });
      const id = parseYoutubeId(url);
      if (!id) return { error: "Link YouTube không hợp lệ" };
      const changed = id !== this.music.videoId;
      this.music.url = url;
      this.music.videoId = id;
      if (changed) this.music.title = typeof patch.title === "string" ? patch.title.trim().slice(0, 120) : "";
      this.music.playing = patch.playing !== undefined ? !!patch.playing : true;
      if (patch.muted !== undefined) this.music.muted = !!patch.muted;
      this.music.error = "";
      this.note(`Nhạc sảnh chờ: YouTube (${id})`);
    }
    if (typeof patch.title === "string" && (!patch.videoId || patch.videoId === this.music.videoId)) {
      this.music.title = patch.title.replace(/\s+/g, " ").trim().slice(0, 120);
    }
    if (typeof patch.playing === "boolean" && typeof patch.url !== "string") {
      if (!this.music.videoId) return { error: "Chưa có link nhạc YouTube" };
      this.music.playing = patch.playing;
      this.note(patch.playing ? "Phát tiếp nhạc sảnh chờ" : "Tạm dừng nhạc sảnh chờ");
    }
    if (typeof patch.muted === "boolean" && typeof patch.url !== "string") {
      this.music.muted = patch.muted;
      this.note(patch.muted ? "Tắt tiếng nhạc sảnh chờ (Mute)" : "Bật tiếng nhạc sảnh chờ (Unmute)");
    }
    if (patch.volume !== undefined) {
      const vol = Math.max(0, Math.min(100, Math.round(Number(patch.volume))));
      if (Number.isFinite(vol)) this.music.volume = vol;
    }
    if (typeof patch.error === "string") {
      this.music.error = patch.error.slice(0, 160);
    }
    this.changed("state", "host");
    return { ok: true, videoId: this.music.videoId };
  }

  // ---------------------------------------------------------------- projector reports
  lineSpoken(i) {
    if (this.phase !== "mc" || i !== this.mcLine || !this.settings.autoMc) return false;
    this.arm(TIMING.lineGap * 1000, () => this.nextLine());
    return true;
  }

  // ---------------------------------------------------------------- players
  join(name, look, seatWish) {
    const n = cleanName(name);
    if (!n) return { error: "Bạn chưa nhập tên" };
    const p = {
      id: randomUUID().slice(0, 8), token: randomBytes(12).toString("hex"), name: n,
      look: look ? cleanLook(look) : randomLook(), seat: null, conns: 0, joinedAt: this.now(), ballots: {}, lastReact: 0,
    };
    this.players.set(p.id, p);
    this.note(`${n} vào rạp`);
    if (Number.isInteger(seatWish)) this.takeSeat(p, seatWish, true);
    this.changed("roster", "host");
    return { id: p.id, token: p.token };
  }

  auth(id, token) {
    const p = this.players.get(String(id ?? ""));
    return p && p.token === token ? p : null;
  }

  setName(p, name) {
    const n = cleanName(name);
    if (!n) return { error: "Tên trống" };
    p.name = n;
    this.changed("roster", "host");
    return { ok: true };
  }

  setLook(p, look) {
    p.look = cleanLook(look);
    this.changed("roster");
    return { ok: true };
  }

  takeSeat(p, seat, quiet = false) {
    if (!Number.isInteger(seat) || seat < 0 || seat >= SEAT_COUNT) return { error: "Ghế không hợp lệ" };
    if (this.seats[seat] && this.seats[seat] !== p.id) return { error: "Ghế này vừa có người ngồi" };
    if (p.seat != null) this.seats[p.seat] = null;
    this.seats[seat] = p.id;
    p.seat = seat;
    if (!quiet) this.note(`${p.name} ngồi ghế ${seatLabel(seat)}`);
    this.changed("roster", "host");
    return { ok: true };
  }

  leaveSeat(p) {
    if (p.seat != null) this.seats[p.seat] = null;
    p.seat = null;
    this.changed("roster", "host");
    return { ok: true };
  }

  react(p, emoji) {
    const r = REACTIONS.find((x) => x.emoji === emoji);
    if (!r) return { error: "?" };
    const t = this.now();
    if (t - p.lastReact < REACT_GAP_MS) return { ok: true, throttled: true };
    p.lastReact = t;
    if ((this.phase === "film" || this.phase === "vote") && !this.settings.reactInFilm) return { ok: true, muted: true };
    this.onReact({ id: p.id, seat: p.seat, emoji, expr: r.expr, at: t });
    return { ok: true };
  }

  kick(id) {
    const p = this.players.get(id);
    if (!p) return false;
    if (p.seat != null) this.seats[p.seat] = null;
    this.players.delete(id);
    this.note(`Đã mời ${p.name} ra khỏi rạp`);
    this.onKick(id);
    this.changed("roster", "host", "state");
    return true;
  }

  moveSeat(id, seat) {
    const p = this.players.get(id);
    if (!p) return false;
    if (seat == null || seat < 0) return this.leaveSeat(p).ok;
    const other = this.seats[seat];
    if (other && other !== id) {
      // swap the two people
      const q = this.players.get(other), from = p.seat;
      this.seats[seat] = null;
      if (from != null) { this.seats[from] = q.id; q.seat = from; } else q.seat = null;
    }
    return !!this.takeSeat(p, seat).ok;
  }

  rename(id, name) { const p = this.players.get(id); return p ? !!this.setName(p, name).ok : false; }

  resetAll() {
    for (const id of [...this.players.keys()]) this.onKick(id);
    this.players.clear();
    this.seats.fill(null);
    this.resetShow(true);
    this.note("Xoá hết người chơi, về sảnh chờ");
    this.changed("state", "roster", "host");
  }

  /** like a freshly started server: players, seats, votes, log, MC script, settings, music and live recordings all go */
  wipeAll() {
    for (const id of [...this.players.keys()]) this.onKick(id, true);
    this.players.clear();
    this.seats.fill(null);
    this.settings = defaultSettings();
    this.liveAudio.clear();
    this.mc = MC_LINES.map((l) => ({ ...l }));
    this.music = defaultMusic();
    this.log = [];
    this.resetShow(true);
    this.note("Xoá sạch dữ liệu: người chơi, bình chọn, nhật ký, lời MC, cài đặt, nhạc");
    this.changed("state", "roster", "host");
  }

  setSetting(key, value) {
    if (key === "voteSecs") {
      for (const [k, v] of Object.entries(value ?? {})) {
        const n = Math.round(Number(v));
        if (CHOICES[k] && n >= VOTE_SECS_MIN && n <= VOTE_SECS_MAX) this.settings.voteSecs[k] = n;
      }
    } else if (key in this.settings && typeof this.settings[key] === "boolean") {
      this.settings[key] = !!value;
      if (key === "autoResult") this.armResult();
      if (key === "autoFlashback") this.armLesson();
      if (key === "autoMc") { if (value) this.armLineFallback(); else if (this.phase === "mc") this.arm(null); }
    } else return false;
    this.changed("state", "host");
    return true;
  }

  // ---------------------------------------------------------------- snapshots
  publicState() {
    const v = this.vote;
    return {
      now: this.now(),
      phase: this.phase, prevPhase: this.prevPhase, phaseAt: this.phaseAt,
      mcLine: this.mcLine, lineAt: this.lineAt,
      mc: this.mc.map((l, i) => ({ id: l.id, text: l.text, expr: l.expr, arms: l.arms, audio: this.lineAudio(i) })),
      seg: this.seg, segToken: this.segToken, path: this.path, paused: this.paused,
      vote: v ? { id: v.id, endsAt: v.endsAt, secs: v.secs, closed: v.closed, tally: v.tally, count: Object.values(v.tally).reduce((a, b) => a + b, 0), online: this.onlinePlayers().length } : null,
      result: this.result, ending: this.ending, history: this.history,
      flashback: this.flashbackState,
      visitedEndings: this.visitedEndings,
      runs: this.runs,
      recommendedFlashback: this.recommendedFlashback(),
      optionStatus: this.optionStatus(),
      settings: { reactInFilm: this.settings.reactInFilm, autoMc: this.settings.autoMc, autoResult: this.settings.autoResult, autoFlashback: this.settings.autoFlashback },
      music: { ...this.music },
      seatsTaken: this.seats.filter(Boolean).length,
      // where the film was, for a projector that reloads mid-segment
      resume: this.phase === "film" && this.screen.progress ? { token: this.segToken, t: this.screen.progress.t, at: this.screen.progress.at } : null,
    };
  }

  roster() {
    return [...this.players.values()].map((p) => ({ id: p.id, name: p.name, look: p.look, seat: p.seat, online: p.conns > 0 }));
  }

  me(p) {
    return { id: p.id, name: p.name, look: p.look, seat: p.seat, ballots: p.ballots };
  }

  hostState() {
    return {
      settings: this.settings,
      log: this.log.slice(-60),
      screen: this.screen,
      ballots: Object.fromEntries([...this.players.values()].map((p) => [p.id, p.ballots])),
      liveAudio: [...this.liveAudio.keys()],
    };
  }
}
