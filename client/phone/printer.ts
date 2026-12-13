// Slow physical cinema ticket printer animation + gentle Web Audio mechanical printer SFX.
// Feeds the real letterpress ticket smoothly out of a recessed metallic dispenser slot with stepper micro-pulses,
// live status readout, thermal print-head glow, crisp cutter snap, and golden finish sheen.

export type PrinterElements = {
  machine: HTMLElement;
  ticket: HTMLElement;
  status: HTMLElement;
  pct: HTMLElement;
  bar: HTMLElement;
  led: HTMLElement;
  cutFlash: HTMLElement;
  chute: HTMLElement;
};

class PrinterAudio {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;

  constructor() {
    try {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      // Short white noise buffer for paper-feed & cutter textures
      const len = Math.floor(this.ctx.sampleRate * 0.2);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.6;
      this.noiseBuf = buf;
    } catch {
      this.ctx = null;
    }
  }

  /** soft mechanical thermal-printer stepper tick + paper friction */
  tick(progress: number) {
    if (!this.ctx || this.ctx.state !== "running") return;
    try {
      const now = this.ctx.currentTime;
      // Subtle stepper click
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(165 + (progress * 35) + (Math.random() * 14), now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.045);
      gain.gain.setValueAtTime(0.032, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.05);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.055);

      // Quiet paper-feed whisper
      if (this.noiseBuf) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const flt = this.ctx.createBiquadFilter();
        flt.type = "bandpass";
        flt.frequency.value = 1900;
        flt.Q.value = 1.8;
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(0.022, now);
        ng.gain.exponentialRampToValueAtTime(0.0005, now + 0.075);
        src.connect(flt).connect(ng).connect(this.ctx.destination);
        src.start(now);
        src.stop(now + 0.08);
      }
    } catch { /* ignore audio errors */ }
  }

  /** crisp paper-cutter snip */
  snip() {
    if (!this.ctx || this.ctx.state !== "running") return;
    try {
      const now = this.ctx.currentTime;
      if (this.noiseBuf) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const flt = this.ctx.createBiquadFilter();
        flt.type = "highpass";
        flt.frequency.value = 2600;
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(0.09, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        src.connect(flt).connect(ng).connect(this.ctx.destination);
        src.start(now);
        src.stop(now + 0.1);
      }
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.06);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    } catch { /* ignore */ }
  }

  /** warm two-note cinema ready chime */
  chime() {
    if (!this.ctx || this.ctx.state !== "running") return;
    try {
      const now = this.ctx.currentTime;
      const notes = [587.33, 880]; // D5 -> A5
      notes.forEach((freq, i) => {
        const t = now + i * 0.11;
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.065, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.36);
        osc.connect(gain).connect(this.ctx!.destination);
        osc.start(t);
        osc.stop(t + 0.38);
      });
    } catch { /* ignore */ }
  }

  close() {
    try { this.ctx?.close(); } catch { /* ignore */ }
    this.ctx = null;
  }
}

const FEED_SECS = 3.25;
const CUT_SECS = 0.45;
const TOTAL_SECS = FEED_SECS + CUT_SECS;
const STEPS = 15; // distinct subtle mechanical paper-feed pulses

function statusFor(p: number): string {
  if (p < 0.20) return "Đang nạp giấy & dập mã vạch…";
  if (p < 0.50) return "Đang in tên & chân dung của bạn…";
  if (p < 0.80) return "Đang in tiêu đề phim 38%…";
  if (p < 0.95) return "Đang in viền vàng & hoàn thiện…";
  return "Đang cắt vé…";
}

/**
 * Play the slow ticket printing animation. Call synchronously inside a click/submit gesture so audio unlocks.
 * Returns `{ finished, skip, cancel }`.
 */
export function playTicketPrint(el: PrinterElements) {
  const audio = new PrinterAudio();
  let raf = 0;
  let stopped = false;
  let cutPlayed = false;
  let lastStep = -1;
  let resolveFn: () => void = () => {};
  const finished = new Promise<void>((r) => (resolveFn = r));

  // Initial state: ticket tucked completely inside dispenser slot
  el.machine.classList.remove("done", "cutting");
  el.machine.classList.add("printing");
  el.chute.classList.remove("released");
  el.ticket.classList.remove("printed");
  el.ticket.style.transform = "translateY(-102%)";
  el.ticket.style.opacity = "1";
  el.bar.style.width = "0%";
  el.pct.textContent = "0%";
  el.status.textContent = "Khởi động máy in vé…";
  el.led.className = "pm-led busy";
  el.cutFlash.classList.remove("flash");

  const t0 = performance.now();

  const finishNow = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    el.machine.classList.remove("printing", "cutting");
    el.machine.classList.add("done");
    el.chute.classList.add("released");
    el.ticket.style.transform = "";
    el.ticket.classList.add("printed");
    el.bar.style.width = "100%";
    el.pct.textContent = "100%";
    el.status.textContent = "Đã in vé xong! Mời nhận vé";
    el.led.className = "pm-led ok";
    audio.chime();
    navigator.vibrate?.([25, 45, 55]);
    setTimeout(() => audio.close(), 500);
    resolveFn();
  };

  const frame = () => {
    if (stopped) return;
    const elapsed = (performance.now() - t0) / 1000;

    if (elapsed < FEED_SECS) {
      const raw = Math.max(0, Math.min(1, elapsed / FEED_SECS));
      // Combine smooth progression with gentle mechanical paper-feed stepping pulses
      const stepFloat = raw * STEPS;
      const stepIdx = Math.floor(stepFloat);
      const stepFrac = stepFloat - stepIdx;
      // Within each mechanical step, the roller advances quickly in first 65%, then holds briefly for the print line
      const pulsedFrac = stepFrac < 0.65 ? (stepFrac / 0.65) : 1;
      const pulsed = (stepIdx + pulsedFrac) / STEPS;
      // Blend 60% pulsed + 40% linear so it feels visibly mechanical yet never jerky
      const prog = raw * 0.42 + pulsed * 0.58;

      if (stepIdx !== lastStep && stepIdx < STEPS) {
        lastStep = stepIdx;
        audio.tick(raw);
        if (stepIdx % 3 === 0) navigator.vibrate?.(10);
      }

      // Slight horizontal micro-vibration while roller advances
      const microX = stepFrac < 0.6 ? Math.sin(elapsed * 90) * 0.55 : 0;
      const yPct = -102 + prog * 102;
      el.ticket.style.transform = `translate3d(${microX.toFixed(2)}px, ${yPct.toFixed(2)}%, 0)`;

      const pctInt = Math.min(99, Math.round(prog * 100));
      el.bar.style.width = `${pctInt}%`;
      el.pct.textContent = `${pctInt}%`;
      el.status.textContent = statusFor(raw);
    } else if (elapsed < TOTAL_SECS) {
      if (!cutPlayed) {
        cutPlayed = true;
        el.machine.classList.add("cutting");
        el.cutFlash.classList.add("flash");
        el.ticket.style.transform = "translate3d(0, 0%, 0)";
        el.bar.style.width = "100%";
        el.pct.textContent = "100%";
        el.status.textContent = "Cắt vé…";
        audio.snip();
        navigator.vibrate?.(35);
      }
    } else {
      finishNow();
      return;
    }

    raf = requestAnimationFrame(frame);
  };

  raf = requestAnimationFrame(frame);

  return {
    finished,
    skip() {
      finishNow();
    },
    cancel() {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(raf);
      audio.close();
      resolveFn();
    },
  };
}
