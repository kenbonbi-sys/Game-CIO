// Procedural Web Audio Foley SFX for the 3D theater:
// - Mahogany wing door latch click + warm wooden swing open
// - Door close wood thud + brass latch click
// - Wooden stage-board footsteps ("cộp cộp") synced to MC walk cycle
// - Soft comic card pop chime when MC presentation illustrations appear

function makeNoiseBuf(actx: AudioContext, dur: number): AudioBuffer {
  const len = Math.max(1, Math.floor(actx.sampleRate * dur));
  const buf = actx.createBuffer(1, len, actx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

/** Crisp brass latch click + gentle wooden theater-door creak & swing */
export function playDoorOpen(actx: AudioContext | null) {
  if (!actx) return;
  try {
    if (actx.state === "suspended") actx.resume().catch(() => {});
    const t0 = actx.currentTime + 0.01;

    // 1. Metallic brass latch click
    const latchN = actx.createBufferSource();
    latchN.buffer = makeNoiseBuf(actx, 0.06);
    const latchF = actx.createBiquadFilter();
    latchF.type = "bandpass"; latchF.frequency.value = 2600; latchF.Q.value = 3.5;
    const latchG = actx.createGain();
    latchG.gain.setValueAtTime(0.32, t0);
    latchG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.05);
    latchN.connect(latchF); latchF.connect(latchG); latchG.connect(actx.destination);
    latchN.start(t0); latchN.stop(t0 + 0.055);

    // Metallic latch body clink
    const clink = actx.createOscillator();
    const clinkG = actx.createGain();
    clink.type = "triangle";
    clink.frequency.setValueAtTime(1180, t0);
    clink.frequency.exponentialRampToValueAtTime(640, t0 + 0.045);
    clinkG.gain.setValueAtTime(0.14, t0);
    clinkG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.05);
    clink.connect(clinkG); clinkG.connect(actx.destination);
    clink.start(t0); clink.stop(t0 + 0.055);

    // 2. Warm wooden hinge creak (subtle, charming animated-film creak)
    const creak = actx.createOscillator();
    const creakF = actx.createBiquadFilter();
    const creakG = actx.createGain();
    creak.type = "sawtooth";
    creak.frequency.setValueAtTime(220, t0 + 0.07);
    creak.frequency.linearRampToValueAtTime(315, t0 + 0.24);
    creak.frequency.linearRampToValueAtTime(255, t0 + 0.42);
    creak.frequency.linearRampToValueAtTime(290, t0 + 0.56);
    creakF.type = "bandpass"; creakF.frequency.value = 620; creakF.Q.value = 6.0;
    creakG.gain.setValueAtTime(0.001, t0 + 0.06);
    creakG.gain.linearRampToValueAtTime(0.065, t0 + 0.14);
    creakG.gain.linearRampToValueAtTime(0.04, t0 + 0.36);
    creakG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.58);
    creak.connect(creakF); creakF.connect(creakG); creakG.connect(actx.destination);
    creak.start(t0 + 0.06); creak.stop(t0 + 0.6);

    // 3. Soft air swing whoosh of the heavy acoustic door
    const air = actx.createBufferSource();
    air.buffer = makeNoiseBuf(actx, 0.52);
    const airF = actx.createBiquadFilter();
    airF.type = "lowpass";
    airF.frequency.setValueAtTime(320, t0 + 0.06);
    airF.frequency.linearRampToValueAtTime(520, t0 + 0.28);
    airF.frequency.exponentialRampToValueAtTime(180, t0 + 0.55);
    const airG = actx.createGain();
    airG.gain.setValueAtTime(0.001, t0 + 0.05);
    airG.gain.linearRampToValueAtTime(0.14, t0 + 0.2);
    airG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.55);
    air.connect(airF); airF.connect(airG); airG.connect(actx.destination);
    air.start(t0 + 0.05); air.stop(t0 + 0.56);
  } catch { /* audio optional */ }
}

/** Heavy theater door closing: hollow wooden thud + crisp latch lock */
export function playDoorClose(actx: AudioContext | null) {
  if (!actx) return;
  try {
    if (actx.state === "suspended") actx.resume().catch(() => {});
    const t0 = actx.currentTime + 0.01;

    // Warm low wooden thud
    const thud = actx.createOscillator();
    const thudG = actx.createGain();
    thud.type = "sine";
    thud.frequency.setValueAtTime(128, t0);
    thud.frequency.exponentialRampToValueAtTime(42, t0 + 0.14);
    thudG.gain.setValueAtTime(0.38, t0);
    thudG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.17);
    thud.connect(thudG); thudG.connect(actx.destination);
    thud.start(t0); thud.stop(t0 + 0.19);

    // Wood impact body burst
    const impact = actx.createBufferSource();
    impact.buffer = makeNoiseBuf(actx, 0.1);
    const impF = actx.createBiquadFilter();
    impF.type = "bandpass"; impF.frequency.value = 380; impF.Q.value = 1.6;
    const impG = actx.createGain();
    impG.gain.setValueAtTime(0.28, t0);
    impG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.09);
    impact.connect(impF); impF.connect(impG); impG.connect(actx.destination);
    impact.start(t0); impact.stop(t0 + 0.1);

    // Final latch click
    const click = actx.createBufferSource();
    click.buffer = makeNoiseBuf(actx, 0.04);
    const clickF = actx.createBiquadFilter();
    clickF.type = "bandpass"; clickF.frequency.value = 2800; clickF.Q.value = 3.2;
    const clickG = actx.createGain();
    clickG.gain.setValueAtTime(0.2, t0 + 0.045);
    clickG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.085);
    click.connect(clickF); clickF.connect(clickG); clickG.connect(actx.destination);
    click.start(t0 + 0.045); click.stop(t0 + 0.09);
  } catch { /* audio optional */ }
}

/** Wooden stage-board shoe footstep ("cộp cộp"), alternating subtle pitch/tone left vs right foot */
export function playFootstep(actx: AudioContext | null, stepIdx: number) {
  if (!actx) return;
  try {
    if (actx.state === "suspended") actx.resume().catch(() => {});
    const t0 = actx.currentTime + 0.005;
    const alt = stepIdx % 2 === 0 ? 1 : 0.91;
    const jit = 0.96 + Math.random() * 0.08;

    // 1. Hollow oak stage-board "cộp" knock
    const knock = actx.createOscillator();
    const knockG = actx.createGain();
    knock.type = "triangle";
    knock.frequency.setValueAtTime(215 * alt * jit, t0);
    knock.frequency.exponentialRampToValueAtTime(78 * alt, t0 + 0.055);
    knockG.gain.setValueAtTime(0.3, t0);
    knockG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.075);
    knock.connect(knockG); knockG.connect(actx.destination);
    knock.start(t0); knock.stop(t0 + 0.085);

    // 2. Crisp wooden shoe heel tap transient
    const tap = actx.createBufferSource();
    tap.buffer = makeNoiseBuf(actx, 0.05);
    const tapF = actx.createBiquadFilter();
    tapF.type = "bandpass";
    tapF.frequency.value = 980 * alt * jit;
    tapF.Q.value = 2.4;
    const tapG = actx.createGain();
    tapG.gain.setValueAtTime(0.28, t0);
    tapG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.045);
    tap.connect(tapF); tapF.connect(tapG); tapG.connect(actx.destination);
    tap.start(t0); tap.stop(t0 + 0.05);

    // 3. Tiny bright click of heel contact
    const heel = actx.createBufferSource();
    heel.buffer = makeNoiseBuf(actx, 0.025);
    const heelF = actx.createBiquadFilter();
    heelF.type = "highpass"; heelF.frequency.value = 1850;
    const heelG = actx.createGain();
    heelG.gain.setValueAtTime(0.11, t0);
    heelG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.022);
    heel.connect(heelF); heelF.connect(heelG); heelG.connect(actx.destination);
    heel.start(t0); heel.stop(t0 + 0.025);
  } catch { /* audio optional */ }
}

/** Gentle comic pop chime when an MC illustration pop-up appears */
export function playCardPop(actx: AudioContext | null) {
  if (!actx) return;
  try {
    if (actx.state === "suspended") actx.resume().catch(() => {});
    const t0 = actx.currentTime + 0.005;
    const osc = actx.createOscillator();
    const g = actx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(380, t0);
    osc.frequency.exponentialRampToValueAtTime(760, t0 + 0.09);
    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(0.09, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
    osc.connect(g); g.connect(actx.destination);
    osc.start(t0); osc.stop(t0 + 0.15);
  } catch { /* audio optional */ }
}

const PENTATONIC = [1046.5, 1174.66, 1318.51, 1567.98, 1760.0, 2093.0];

/** Bright sparkly "ting!" bell ping whenever a viewer's vote lands and jumps a tally bar */
export function playVoteTing(actx: AudioContext | null, step = 0) {
  if (!actx) return;
  try {
    if (actx.state === "suspended") actx.resume().catch(() => {});
    const t0 = actx.currentTime + 0.004;
    const base = PENTATONIC[Math.abs(step) % PENTATONIC.length];

    // Primary crystalline bell tone + sparkling 2nd harmonic
    for (const [mult, amp, dur] of [[1, 0.14, 0.34], [2, 0.06, 0.18], [3.01, 0.025, 0.11]] as const) {
      const osc = actx.createOscillator();
      const g = actx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(base * mult, t0);
      g.gain.setValueAtTime(0.0008, t0);
      g.gain.linearRampToValueAtTime(amp, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
      osc.connect(g); g.connect(actx.destination);
      osc.start(t0); osc.stop(t0 + dur + 0.02);
    }
  } catch { /* audio optional */ }
}

/** Celebratory unmistakable "TING-TING!" double bell chime + bright chord when the winning answer locks in */
export function playChoiceWinTingTing(actx: AudioContext | null) {
  if (!actx) return;
  try {
    if (actx.state === "suspended") actx.resume().catch(() => {});
    const t0 = actx.currentTime + 0.008;

    // Double sparkly "TING! — TING!" bells (E6 -> C7)
    const dings: [number, number, number][] = [
      [0.0, 1318.51, 0.22],
      [0.145, 2093.0, 0.25],
    ];
    for (const [off, freq, amp] of dings) {
      for (const [mult, k, dur] of [[1, 1.0, 0.55], [2, 0.35, 0.28]] as const) {
        const osc = actx.createOscillator();
        const g = actx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq * mult, t0 + off);
        g.gain.setValueAtTime(0.0008, t0 + off);
        g.gain.linearRampToValueAtTime(amp * k, t0 + off + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + off + dur);
        osc.connect(g); g.connect(actx.destination);
        osc.start(t0 + off); osc.stop(t0 + off + dur + 0.02);
      }
    }

    // Warm victorious C-major triad bloom right behind the second TING
    for (const freq of [523.25, 659.25, 783.99, 1046.5]) {
      const osc = actx.createOscillator();
      const g = actx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t0 + 0.12);
      g.gain.setValueAtTime(0.0008, t0 + 0.12);
      g.gain.linearRampToValueAtTime(0.055, t0 + 0.18);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.95);
      osc.connect(g); g.connect(actx.destination);
      osc.start(t0 + 0.12); osc.stop(t0 + 0.98);
    }
  } catch { /* audio optional */ }
}

/** Snappy roulette tick during tie-breaker wheel spin */
export function playWheelTick(actx: AudioContext | null) {
  if (!actx) return;
  try {
    if (actx.state === "suspended") actx.resume().catch(() => {});
    const t0 = actx.currentTime + 0.003;
    const osc = actx.createOscillator();
    const g = actx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(880, t0);
    osc.frequency.exponentialRampToValueAtTime(420, t0 + 0.04);
    g.gain.setValueAtTime(0.14, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.045);
    osc.connect(g); g.connect(actx.destination);
    osc.start(t0); osc.stop(t0 + 0.05);
  } catch { /* audio optional */ }
}

/** Crisp subtle clock tick during the final 10 seconds of voting */
export function playCountdownTick(actx: AudioContext | null, urgent = false) {
  if (!actx) return;
  try {
    if (actx.state === "suspended") actx.resume().catch(() => {});
    const t0 = actx.currentTime + 0.003;
    const osc = actx.createOscillator();
    const g = actx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(urgent ? 1320 : 980, t0);
    osc.frequency.exponentialRampToValueAtTime(urgent ? 880 : 620, t0 + 0.045);
    g.gain.setValueAtTime(urgent ? 0.14 : 0.085, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.055);
    osc.connect(g); g.connect(actx.destination);
    osc.start(t0); osc.stop(t0 + 0.06);
  } catch { /* audio optional */ }
}

type CueName = "voteRead" | "voteWait" | "applause";
const CUE_URLS: Record<CueName, string> = {
  voteRead: "/audio/vote-read.mp3",
  voteWait: "/audio/vote-wait.mp3",
  applause: "/audio/sfx-applause.mp3",
};
const READ_STAGE_SECS = 6.85; // First ~7s plays question-reading music, then crossfades into waiting/voting groove

/**
 * Manages projector background cues via Web Audio:
 *  - `vote-read.mp3` during the question-reading opening of `phase === "vote"`
 *  - `vote-wait.mp3` (seamless loop) while waiting for audience answers + final-10s clock ticks
 *  - `sfx-applause.mp3` (crowd applause & cheering) on `phase === "end"` closing out
 */
export class ShowAudio {
  private ctx: AudioContext | null = null;
  private buffers = new Map<CueName, AudioBuffer>();
  private loading = false;
  private activeVote: { kind: "read" | "wait"; src: AudioBufferSourceNode; gain: GainNode; key: string } | null = null;
  private activeEnd: { src: AudioBufferSourceNode; gain: GainNode; key: string } | null = null;
  private lastEndKey = "";
  private lastTickSec = -1;

  preload(actx: AudioContext | null) {
    if (!actx) return;
    this.ctx = actx;
    if (this.loading) return;
    this.loading = true;
    for (const [name, url] of Object.entries(CUE_URLS) as [CueName, string][]) {
      fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((ab) => (ab && this.ctx ? this.ctx.decodeAudioData(ab) : null))
        .then((buf) => { if (buf) this.buffers.set(name, buf); })
        .catch(() => {});
    }
  }

  private fadeStop(slot: { src: AudioBufferSourceNode; gain: GainNode } | null, fadeSec = 0.28) {
    if (!slot || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      slot.gain.gain.cancelScheduledValues(now);
      slot.gain.gain.setValueAtTime(Math.max(0.0001, slot.gain.gain.value), now);
      slot.gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      slot.src.stop(now + fadeSec + 0.03);
    } catch { /* already stopped */ }
  }

  private startBuffer(name: CueName, loop: boolean, volume: number, fadeIn = 0.16, offset = 0) {
    if (!this.ctx) return null;
    const buf = this.buffers.get(name);
    if (!buf) return null;
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = loop;
    const gain = this.ctx.createGain();
    const now = this.ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + fadeIn);
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now, Math.max(0, offset % buf.duration));
    return { src, gain };
  }

  /** Call once per frame on the armed non-preview projector */
  sync(phase: string, el: number, phaseAt: number, voteLeftSecs: number | null) {
    if (!this.ctx) return;

    // ---- 1. Vote screen music: Question Reading (0..6.85s) -> Waiting Groove (6.85s+) ----
    if (phase === "vote") {
      const voteKey = String(phaseAt);
      const wantKind: "read" | "wait" = el < READ_STAGE_SECS ? "read" : "wait";

      if (!this.activeVote || this.activeVote.key !== voteKey || this.activeVote.kind !== wantKind) {
        const cue: CueName = wantKind === "read" ? "voteRead" : "voteWait";
        if (this.buffers.has(cue)) {
          this.fadeStop(this.activeVote, 0.24);
          const off = wantKind === "read" && el > 0.35 ? el : 0;
          const started = this.startBuffer(cue, wantKind === "wait", wantKind === "read" ? 0.56 : 0.52, 0.18, off);
          this.activeVote = started ? { ...started, kind: wantKind, key: voteKey } : null;
        }
      }

      // Final 10 seconds countdown clock tick
      if (voteLeftSecs != null && voteLeftSecs > 0 && voteLeftSecs <= 10) {
        const sec = Math.ceil(voteLeftSecs);
        if (sec !== this.lastTickSec) {
          this.lastTickSec = sec;
          playCountdownTick(this.ctx, sec <= 3);
        }
      } else {
        this.lastTickSec = -1;
      }
    } else {
      this.lastTickSec = -1;
      if (this.activeVote) {
        this.fadeStop(this.activeVote, 0.25);
        this.activeVote = null;
      }
    }

    // ---- 2. Closing out applause & crowd cheers on `phase === "end"` ----
    if (phase === "end") {
      const endKey = String(phaseAt);
      if (this.lastEndKey !== endKey && this.buffers.has("applause")) {
        this.fadeStop(this.activeEnd, 0.3);
        const started = this.startBuffer("applause", false, 0.78, 0.22, 0);
        if (started) {
          this.lastEndKey = endKey;
          this.activeEnd = { ...started, key: endKey };
          started.src.onended = () => { if (this.activeEnd?.src === started.src) this.activeEnd = null; };
        }
      }
    } else {
      if (this.activeEnd) {
        this.fadeStop(this.activeEnd, 0.35);
        this.activeEnd = null;
      }
      if (phase === "lobby") this.lastEndKey = "";
    }
  }
}
