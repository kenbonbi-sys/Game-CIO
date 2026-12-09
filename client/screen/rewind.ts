// Grayscale Flashback / Time-Rewind visual + procedural audio engine for the projector.
// Captures real frames from played segments (and harvests frames from preloaded MP4s on demand if a segment was
// skipped), then plays them backwards at 60 FPS with silver-halide monochrome grading, backward motion ghosting,
// VHS/35mm tracking distortion bands, analog film grain, reverse timeline HUD, and synthesized Web Audio rewind SFX.
import { SEGMENTS, CHOICES } from "../../shared/show.js";
import { UI_FONT, TITLE_FONT } from "../common/net";

const W = 1920, H = 1080;
const SNAP_W = 640, SNAP_H = 360;
const INK = "#241726";

export type FlashbackInfo = {
  toChoice: string;
  toSeg: string;
  fromSeg: string;
  chain: string[];
  dur: number;
};

type Snap = { t: number; cv: HTMLCanvasElement };

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Fast pre-rendered tileable analog film grain + scanline textures so 60fps rendering costs near-zero CPU. */
function makeGrainTile(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const g = c.getContext("2d")!;
  const img = g.createImageData(256, 256);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.random() * 255;
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = Math.random() < 0.35 ? 42 : 16;
  }
  g.putImageData(img, 0, 0);
  return c;
}

function makeScanlines(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 16; c.height = 6;
  const g = c.getContext("2d")!;
  g.fillStyle = "rgba(0,0,0,0.28)";
  g.fillRect(0, 0, 16, 2);
  g.fillStyle = "rgba(255,255,255,0.035)";
  g.fillRect(0, 3, 16, 1);
  return c;
}

/** Captures and caches real decoded frames of each film segment for instant 60fps backward scrubbing. */
export class MemoryStrip {
  private strips = new Map<string, Snap[]>();
  private lastCap = new Map<string, number>();
  private harvesting = new Set<string>();
  private targetFrame = new Map<string, HTMLCanvasElement>();

  /** Opportunistically grab a snapshot while the segment plays normally (~every 2.2 s, negligible cost). */
  capture(seg: string, video: HTMLVideoElement) {
    if (!seg || video.readyState < 2 || !video.videoWidth || !video.duration) return;
    const t = video.currentTime;
    // Skip the last ~5.2s of endings (black endCard / fade-out) so rewind frames stay vivid
    const isEnding = !(SEGMENTS as any)[seg]?.choice;
    if (isEnding && t > Math.max(2, video.duration - 5.2)) return;
    const prev = this.lastCap.get(seg) ?? -99;
    if (Math.abs(t - prev) < 2.1) return;
    this.lastCap.set(seg, t);
    this.pushSnap(seg, t, video);
  }

  private pushSnap(seg: string, t: number, src: HTMLVideoElement) {
    let arr = this.strips.get(seg);
    if (!arr) { arr = []; this.strips.set(seg, arr); }
    // Avoid duplicates near the same timestamp
    if (arr.some((s) => Math.abs(s.t - t) < 1.2)) return;
    const cv = document.createElement("canvas");
    cv.width = SNAP_W; cv.height = SNAP_H;
    cv.getContext("2d")!.drawImage(src, 0, 0, SNAP_W, SNAP_H);
    arr.push({ t, cv });
    arr.sort((a, b) => a.t - b.t);
    if (arr.length > 26) {
      // Thin evenly if a segment is very long
      const keep: Snap[] = [];
      for (let i = 0; i < arr.length; i += 2) keep.push(arr[i]);
      this.strips.set(seg, keep);
    }
  }

  /** Capture the frozen choice screen frame of a parent segment (common / A) so the rewind lands right on it. */
  captureChoiceFrame(seg: string, video: HTMLVideoElement) {
    if (!seg || video.readyState < 2 || !video.videoWidth) return;
    const cv = document.createElement("canvas");
    cv.width = SNAP_W; cv.height = SNAP_H;
    cv.getContext("2d")!.drawImage(video, 0, 0, SNAP_W, SNAP_H);
    this.targetFrame.set(seg, cv);
  }

  /**
   * Ensure a segment has enough frames for a rich rewind montage (used if the host jumped straight to an ending
   * or skipped through a segment before enough live snapshots were taken). Runs silently in background on a
   * detached muted <video> reading from the preloaded Blob URL.
   */
  harvest(seg: string, url: string, wantTargetChoice = false) {
    const have = this.strips.get(seg)?.length ?? 0;
    const needStrip = !wantTargetChoice && have < 10;
    const needTarget = wantTargetChoice && !this.targetFrame.has(seg);
    if (!needStrip && !needTarget) return;
    const key = `${seg}|${wantTargetChoice ? "t" : "s"}`;
    if (this.harvesting.has(key)) return;
    this.harvesting.add(key);

    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = url;
    const cleanup = () => { v.removeAttribute("src"); v.load(); this.harvesting.delete(key); };
    const seekTo = (time: number) => new Promise<void>((res) => {
      let done = false;
      const fin = () => { if (done) return; done = true; v.removeEventListener("seeked", fin); res(); };
      v.addEventListener("seeked", fin, { once: true });
      setTimeout(fin, 450);
      try { v.currentTime = Math.max(0, Math.min(v.duration - 0.05, time)); } catch { fin(); }
    });

    v.addEventListener("loadedmetadata", async () => {
      try {
        const dur = v.duration || 0;
        if (!dur || !v.videoWidth) { cleanup(); return; }
        if (wantTargetChoice) {
          await seekTo(Math.max(0, dur - 0.12));
          if (v.readyState >= 2) this.captureChoiceFrame(seg, v);
          cleanup();
          return;
        }
        const isEnding = !(SEGMENTS as any)[seg]?.choice;
        const endT = isEnding ? Math.max(2, dur - 5.4) : Math.max(2, dur - 10.5);
        const startT = Math.min(1.5, endT * 0.1);
        const count = 12;
        // Harvest in reverse order so the very first frames needed at flashback start arrive first!
        for (let i = count - 1; i >= 0; i--) {
          const tt = lerp(startT, endT, i / Math.max(1, count - 1));
          await seekTo(tt);
          if (v.readyState >= 2) this.pushSnap(seg, tt, v);
        }
      } finally {
        cleanup();
      }
    }, { once: true });
    v.addEventListener("error", cleanup, { once: true });
    v.load();
  }

  /** Ordered list of frames from LATEST to EARLIEST across `chain`, ending with the target choice frame if cached. */
  buildReel(chain: string[], toSeg: string): { cv: HTMLCanvasElement; seg: string; label: string }[] {
    const reel: { cv: HTMLCanvasElement; seg: string; label: string }[] = [];
    for (const seg of chain) {
      const snaps = this.strips.get(seg);
      const tl: string[] = (SEGMENTS as any)[seg]?.timeline ?? [(SEGMENTS as any)[seg]?.short ?? seg];
      if (snaps && snaps.length) {
        // Reverse order: latest moment back to earliest moment of this segment
        for (let i = snaps.length - 1; i >= 0; i--) {
          const frac = snaps.length > 1 ? i / (snaps.length - 1) : 0;
          const label = tl[Math.min(tl.length - 1, Math.floor(frac * tl.length))];
          reel.push({ cv: snaps[i].cv, seg, label });
        }
      }
    }
    const tgt = this.targetFrame.get(toSeg);
    if (tgt) {
      const tl: string[] = (SEGMENTS as any)[toSeg]?.timeline ?? [];
      reel.push({ cv: tgt, seg: toSeg, label: tl[tl.length - 1] ?? "KHOẢNH KHẮC QUYẾT ĐỊNH" });
    }
    return reel;
  }
}

/** Synthesize a cinema/VHS magnetic tape-rewind audio swoosh using the projector's AudioContext. */
class RewindAudio {
  private nodes: AudioNode[] = [];
  private stopTimer = 0;

  play(actx: AudioContext | null, dur: number) {
    this.stop();
    if (!actx) return;
    try {
      if (actx.state === "suspended") actx.resume().catch(() => {});
      const t0 = actx.currentTime + 0.01;
      const master = actx.createGain();
      master.gain.setValueAtTime(0.001, t0);
      master.gain.exponentialRampToValueAtTime(0.32, t0 + 0.06);
      master.gain.setValueAtTime(0.32, t0 + dur - 0.55);
      master.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      master.connect(actx.destination);
      this.nodes.push(master);

      // 1. Initial time-crack bass thump
      const thump = actx.createOscillator();
      const thumpG = actx.createGain();
      thump.type = "sine";
      thump.frequency.setValueAtTime(145, t0);
      thump.frequency.exponentialRampToValueAtTime(34, t0 + 0.28);
      thumpG.gain.setValueAtTime(0.95, t0);
      thumpG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34);
      thump.connect(thumpG); thumpG.connect(master);
      thump.start(t0); thump.stop(t0 + 0.36);

      // 2. High-speed tape rewind motor whir (pitch rises then slows down)
      const whir = actx.createOscillator();
      const whir2 = actx.createOscillator();
      const whirFilter = actx.createBiquadFilter();
      const whirG = actx.createGain();
      whir.type = "sawtooth";
      whir2.type = "triangle";
      whir.frequency.setValueAtTime(190, t0 + 0.08);
      whir.frequency.exponentialRampToValueAtTime(980, t0 + dur * 0.45);
      whir.frequency.exponentialRampToValueAtTime(1120, t0 + dur * 0.62);
      whir.frequency.exponentialRampToValueAtTime(170, t0 + dur * 0.88);
      whir2.frequency.setValueAtTime(385, t0 + 0.08);
      whir2.frequency.exponentialRampToValueAtTime(1920, t0 + dur * 0.52);
      whir2.frequency.exponentialRampToValueAtTime(320, t0 + dur * 0.88);

      // Rapid backward-scrubbing flutter LFO
      const lfo = actx.createOscillator();
      const lfoG = actx.createGain();
      lfo.frequency.setValueAtTime(16, t0 + 0.1);
      lfo.frequency.linearRampToValueAtTime(42, t0 + dur * 0.5);
      lfo.frequency.linearRampToValueAtTime(10, t0 + dur * 0.88);
      lfoG.gain.setValueAtTime(180, t0 + 0.1);
      lfo.connect(lfoG); lfoG.connect(whirFilter.frequency);

      whirFilter.type = "bandpass";
      whirFilter.frequency.setValueAtTime(620, t0 + 0.1);
      whirFilter.frequency.exponentialRampToValueAtTime(2200, t0 + dur * 0.5);
      whirFilter.frequency.exponentialRampToValueAtTime(480, t0 + dur * 0.88);
      whirFilter.Q.value = 3.2;

      whirG.gain.setValueAtTime(0.001, t0 + 0.05);
      whirG.gain.linearRampToValueAtTime(0.28, t0 + 0.35);
      whirG.gain.setValueAtTime(0.32, t0 + dur * 0.72);
      whirG.gain.exponentialRampToValueAtTime(0.001, t0 + dur * 0.89);

      whir.connect(whirFilter); whir2.connect(whirFilter);
      whirFilter.connect(whirG); whirG.connect(master);
      whir.start(t0 + 0.06); whir.stop(t0 + dur * 0.9);
      whir2.start(t0 + 0.06); whir2.stop(t0 + dur * 0.9);
      lfo.start(t0 + 0.06); lfo.stop(t0 + dur * 0.9);

      // 3. Analog tape hiss & flutter noise
      const nLen = Math.floor(actx.sampleRate * dur);
      const nBuf = actx.createBuffer(1, nLen, actx.sampleRate);
      const data = nBuf.getChannelData(0);
      for (let i = 0; i < nLen; i++) data[i] = (Math.random() * 2 - 1) * 0.5;
      const noise = actx.createBufferSource();
      noise.buffer = nBuf;
      const nFilter = actx.createBiquadFilter();
      nFilter.type = "bandpass";
      nFilter.frequency.setValueAtTime(1400, t0);
      nFilter.frequency.exponentialRampToValueAtTime(3600, t0 + dur * 0.55);
      nFilter.frequency.exponentialRampToValueAtTime(900, t0 + dur * 0.9);
      nFilter.Q.value = 1.6;
      const nG = actx.createGain();
      nG.gain.setValueAtTime(0.01, t0);
      nG.gain.linearRampToValueAtTime(0.22, t0 + 0.3);
      nG.gain.setValueAtTime(0.24, t0 + dur * 0.75);
      nG.gain.exponentialRampToValueAtTime(0.001, t0 + dur * 0.92);
      noise.connect(nFilter); nFilter.connect(nG); nG.connect(master);
      noise.start(t0); noise.stop(t0 + dur);

      // 4. Crisp lock-on shutter click + warm resonant chime right before landing on the choice screen
      const lockT = t0 + dur * 0.86;
      for (const freq of [523.25, 659.25, 783.99]) {
        const ch = actx.createOscillator();
        const chG = actx.createGain();
        ch.type = "triangle";
        ch.frequency.setValueAtTime(freq, lockT);
        chG.gain.setValueAtTime(0.001, lockT);
        chG.gain.linearRampToValueAtTime(0.14, lockT + 0.02);
        chG.gain.exponentialRampToValueAtTime(0.001, lockT + 0.52);
        ch.connect(chG); chG.connect(master);
        ch.start(lockT); ch.stop(lockT + 0.55);
      }

      this.stopTimer = window.setTimeout(() => this.stop(), (dur + 0.3) * 1000);
    } catch { /* audio optional */ }
  }

  stop() {
    clearTimeout(this.stopTimer);
    for (const n of this.nodes) { try { n.disconnect(); } catch { /* ok */ } }
    this.nodes = [];
  }
}

/** 60fps Canvas2D grayscale flashback renderer. */
export class RewindRenderer {
  private cv: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private grain: HTMLCanvasElement;
  private scanPattern: CanvasPattern | null;
  private buf: HTMLCanvasElement;
  private bg: CanvasRenderingContext2D;
  private audio = new RewindAudio();
  private activeKey = "";

  constructor(cv: HTMLCanvasElement) {
    this.cv = cv;
    this.g = cv.getContext("2d")!;
    this.grain = makeGrainTile();
    this.scanPattern = this.g.createPattern(makeScanlines(), "repeat");
    this.buf = document.createElement("canvas");
    this.buf.width = SNAP_W; this.buf.height = SNAP_H;
    this.bg = this.buf.getContext("2d")!;
  }

  stop() {
    if (this.activeKey) {
      this.activeKey = "";
      this.audio.stop();
    }
  }

  /** Render one frame of the grayscale rewind at `el` seconds into the flashback. */
  render(fb: FlashbackInfo, el: number, strip: MemoryStrip, actx: AudioContext | null, allowAudio: boolean) {
    const key = `${fb.fromSeg}|${fb.toChoice}|${fb.dur}`;
    if (key !== this.activeKey) {
      this.activeKey = key;
      if (allowAudio) this.audio.play(actx, fb.dur);
    }

    const g = this.g;
    const dur = Math.max(1, fb.dur);
    const u = clamp01(el / dur);
    const reel = strip.buildReel(fb.chain, fb.toSeg);

    // Non-linear rewind progress: slow crack-in, furious middle rewind, smooth brake into target frame
    const prog = u < 0.1 ? 0.02 * (u / 0.1) : u < 0.84 ? 0.02 + 0.96 * smooth((u - 0.1) / 0.74) : 0.98 + 0.02 * smooth((u - 0.84) / 0.16);
    // Instantaneous speed multiplier (for HUD + motion smear)
    const speedBell = Math.sin(clamp01((u - 0.06) / 0.8) * Math.PI);
    const speedX = u > 0.88 ? 0 : Math.max(1, Math.round(2 + 30 * Math.pow(speedBell, 1.35)));
    const shake = u < 0.12 ? (1 - u / 0.12) * 14 : speedBell * 5.5;
    const jx = (Math.random() - 0.5) * shake;
    const jy = (Math.random() - 0.5) * shake * 0.7;

    g.save();
    g.fillStyle = "#0b0c0e";
    g.fillRect(0, 0, W, H);

    // ---- 1. Rewinding grayscale video frames + backward ghost trails ----
    const idxF = reel.length > 1 ? prog * (reel.length - 1) : 0;
    const idx = Math.min(Math.max(0, Math.floor(idxF)), Math.max(0, reel.length - 1));
    const curFrame = reel[idx];
    const prevFrame1 = reel[Math.max(0, idx - 1)];
    const prevFrame2 = reel[Math.max(0, idx - 2)];

    const zoom = 1 + 0.045 * speedBell + (u < 0.12 ? (1 - u / 0.12) * 0.05 : 0);
    const dw = W * zoom, dh = H * zoom;
    const dx = (W - dw) / 2 + jx, dy = (H - dh) / 2 + jy;

    // Color drains rapidly over the first 0.35s into crisp silver-halide monochrome grayscale
    const gray = clamp01(el / 0.32);
    const contrast = 1 + 0.24 * gray;
    const bright = 1 - 0.07 * gray + (speedBell > 0.65 && Math.random() < 0.18 ? 0.09 : 0);

    if (curFrame) {
      g.save();
      g.filter = `grayscale(${gray.toFixed(2)}) contrast(${contrast.toFixed(2)}) brightness(${bright.toFixed(2)})`;
      g.drawImage(curFrame.cv, dx, dy, dw, dh);

      // Backward horizontal ghost trails during high-speed scrub
      if (speedBell > 0.15) {
        if (prevFrame1 && prevFrame1 !== curFrame) {
          g.globalAlpha = 0.26 * speedBell;
          g.drawImage(prevFrame1.cv, dx + 26 * speedBell, dy, dw, dh);
        }
        if (prevFrame2 && prevFrame2 !== curFrame) {
          g.globalAlpha = 0.13 * speedBell;
          g.drawImage(prevFrame2.cv, dx + 56 * speedBell, dy - 4, dw, dh);
        }
      }
      g.restore();

      // Subtle monochrome split-channel glitch at impact and peak speed
      if (speedBell > 0.25 || u < 0.14) {
        const split = (u < 0.14 ? (1 - u / 0.14) * 20 : speedBell * 10);
        g.save();
        g.globalCompositeOperation = "screen";
        g.globalAlpha = 0.12 * Math.max(speedBell, u < 0.14 ? 1 : 0);
        g.filter = "grayscale(1) contrast(1.4)";
        g.drawImage(curFrame.cv, dx - split, dy, dw, dh);
        g.restore();
      }
    } else {
      // Fallback atmospheric silver film backdrop if frames are still decoding
      const gr = g.createRadialGradient(W / 2, H / 2, 80, W / 2, H / 2, 1100);
      gr.addColorStop(0, "#34373d"); gr.addColorStop(1, "#0d0e11");
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
    }

    // ---- 2. VHS / Cinema Horizontal Tracking Distortion Bands ----
    if (curFrame && speedBell > 0.08) {
      const bands = speedBell > 0.55 ? 3 : 2;
      this.bg.clearRect(0, 0, SNAP_W, SNAP_H);
      this.bg.filter = "grayscale(1) contrast(1.35) brightness(1.08)";
      this.bg.drawImage(curFrame.cv, 0, 0, SNAP_W, SNAP_H);
      this.bg.filter = "none";

      for (let b = 0; b < bands; b++) {
        // Bands travel upward during rewind
        const cy = ((1.2 - ((el * (0.55 + b * 0.31) + b * 0.37) % 1.25)) * H);
        const bh = 24 + b * 16 + speedBell * 26;
        const shift = Math.sin(el * 38 + b * 4.1) * (18 + 32 * speedBell);
        const sy = clamp01(cy / H) * SNAP_H;
        const sh = Math.min(SNAP_H - sy, (bh / H) * SNAP_H);
        if (sh > 2) {
          g.save();
          g.globalAlpha = 0.72 * speedBell;
          g.drawImage(this.buf, 0, sy, SNAP_W, sh, shift, cy, W, bh);
          // Thin bright tracking tear line + static snow
          g.fillStyle = `rgba(235, 240, 248, ${(0.22 + Math.random() * 0.25) * speedBell})`;
          g.fillRect(0, cy, W, 3);
          g.fillStyle = `rgba(255, 255, 255, ${0.14 * speedBell})`;
          for (let s = 0; s < 18; s++) g.fillRect(Math.random() * W, cy + Math.random() * bh, 18 + Math.random() * 70, 2);
          g.restore();
        }
      }
    }

    // ---- 3. Cool Silver-Slate Wash + Film Scanlines + Analog Grain + Deep Vignette ----
    g.fillStyle = `rgba(18, 21, 28, ${0.18 + 0.1 * gray})`;
    g.fillRect(0, 0, W, H);

    if (this.scanPattern) {
      g.save();
      g.globalAlpha = 0.45 + 0.3 * speedBell;
      g.fillStyle = this.scanPattern;
      g.fillRect(0, 0, W, H);
      g.restore();
    }

    // Drifting analog grain tile
    g.save();
    g.globalAlpha = 0.32 + 0.22 * speedBell;
    const gx = -(Math.floor(Math.random() * 256)), gy = -(Math.floor(Math.random() * 256));
    for (let x = gx; x < W; x += 256) for (let y = gy; y < H; y += 256) g.drawImage(this.grain, x, y);
    g.restore();

    // Film gate vertical scratches (occasional subtle hairlines)
    if (speedBell > 0.2) {
      g.save();
      g.strokeStyle = `rgba(255, 255, 255, ${0.16 * speedBell})`;
      g.lineWidth = 1.5;
      for (let i = 0; i < 2; i++) {
        const sx = ((Math.sin(Math.floor(el * 18) * 19.7 + i * 71) * 0.5 + 0.5) * W);
        g.beginPath(); g.moveTo(sx, 0); g.lineTo(sx + (Math.random() - 0.5) * 4, H); g.stroke();
      }
      g.restore();
    }

    // Deep cinema vignette
    const vig = g.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, W * 0.64);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(0.72, "rgba(8,9,12,0.34)");
    vig.addColorStop(1, "rgba(4,5,8,0.86)");
    g.fillStyle = vig;
    g.fillRect(0, 0, W, H);

    // Subtle cinema viewfinder frame brackets in corners
    g.save();
    g.strokeStyle = "rgba(245, 245, 248, 0.42)";
    g.lineWidth = 4;
    const m = 44, bl = 38;
    for (const [cx, cy, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
      g.beginPath(); g.moveTo(cx, cy + sy * bl); g.lineTo(cx, cy); g.lineTo(cx + sx * bl, cy); g.stroke();
    }
    g.restore();

    // ---- 4. Diegetic Rewind HUD (Top-Left REW + Rolling Backwards Timecode, Top-Right Target, Bottom Timeline) ----
    const hudA = smooth(el / 0.22) * (1 - smooth((u - 0.91) / 0.08));
    if (hudA > 0.01) {
      g.save();
      g.globalAlpha = hudA;

      // Top-left REW badge + spinning twin reel icon
      g.save();
      g.translate(82, 72);
      // Ink-bordered monochrome pill
      g.fillStyle = "rgba(18, 19, 24, 0.82)";
      g.strokeStyle = "#f2f3f6";
      g.lineWidth = 4;
      g.beginPath(); g.roundRect(0, 0, 412, 92, 18); g.fill(); g.stroke();

      // Blinking rewind chevrons (◀◀)
      const blink = Math.floor(el * 7) % 2 === 0 || u > 0.85;
      g.fillStyle = u > 0.86 ? "#f2c14e" : blink ? "#f5f6f8" : "rgba(245,246,248,0.45)";
      const chev = (x: number) => {
        g.beginPath(); g.moveTo(x + 24, 26); g.lineTo(x, 46); g.lineTo(x + 24, 66); g.closePath(); g.fill();
      };
      if (u > 0.86) {
        // Pause bars when locked
        g.fillRect(28, 28, 12, 36); g.fillRect(48, 28, 12, 36);
      } else {
        chev(24); chev(52);
      }

      // REW x32 label
      g.font = `800 44px ${TITLE_FONT}`;
      g.textAlign = "left"; g.textBaseline = "middle";
      g.fillStyle = "#ffffff";
      g.fillText(u > 0.86 ? "ĐÃ TỚI" : `REW  ×${speedX}`, 96, 48);

      // Spinning tape reel glyph on right side of pill
      g.save();
      g.translate(358, 46);
      g.rotate(-el * (2.5 + 14 * speedBell));
      g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = 3.5;
      g.beginPath(); g.arc(0, 0, 22, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(0, 0, 6, 0, Math.PI * 2); g.stroke();
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI * 2) / 3;
        g.beginPath(); g.moveTo(Math.cos(a) * 6, Math.sin(a) * 6); g.lineTo(Math.cos(a) * 21, Math.sin(a) * 21); g.stroke();
      }
      g.restore();

      // Live backwards timecode underneath pill
      const totalFakeSecs = fb.chain.length > 1 ? 142 : 78;
      const curSec = Math.max(0, totalFakeSecs * (1 - prog));
      const mm = String(Math.floor(curSec / 60)).padStart(2, "0");
      const ss = String(Math.floor(curSec % 60)).padStart(2, "0");
      const ff = String(Math.floor((curSec * 30) % 30)).padStart(2, "0");
      g.font = `700 30px ui-monospace, "Cascadia Mono", Consolas, monospace`;
      g.fillStyle = "rgba(240, 242, 248, 0.88)";
      g.fillText(`-${mm}:${ss}:${ff}  ·  TUA NGƯỢC THỜI GIAN`, 8, 126);
      g.restore();

      // Top-right FLASHBACK destination badge
      const targetChoice = (CHOICES as any)[fb.toChoice];
      const destText = targetChoice ? `QUAY VỀ: ${targetChoice.question}` : "FLASHBACK";
      g.save();
      g.font = `800 30px ${UI_FONT}`;
      const tw = Math.min(760, g.measureText(destText).width + 64);
      g.translate(W - 82 - tw, 72);
      g.fillStyle = "rgba(18, 19, 24, 0.82)";
      g.strokeStyle = "rgba(255,255,255,0.72)";
      g.lineWidth = 4;
      g.beginPath(); g.roundRect(0, 0, tw, 76, 18); g.fill(); g.stroke();
      g.fillStyle = "#e8eaef";
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(destText, tw / 2, 39);
      g.restore();

      // Bottom reverse scrubber bar + flying story timestamp label
      const curLabel = curFrame?.label ?? (SEGMENTS as any)[fb.fromSeg]?.short ?? "";
      g.save();
      g.translate(W / 2, H - 118);

      // Rewinding scene-time pill
      if (curLabel) {
        g.font = `800 34px ${TITLE_FONT}`;
        const lw = g.measureText(curLabel).width + 52;
        g.fillStyle = "rgba(245, 246, 250, 0.92)";
        g.strokeStyle = INK; g.lineWidth = 5;
        g.beginPath(); g.roundRect(-lw / 2, -74, lw, 54, 14); g.fill(); g.stroke();
        g.fillStyle = INK; g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText(curLabel, 0, -45);
      }

      // Scrubber track (moves from right to left!)
      const barW = 920;
      g.fillStyle = "rgba(255,255,255,0.18)";
      g.strokeStyle = "rgba(255,255,255,0.75)";
      g.lineWidth = 3;
      g.beginPath(); g.roundRect(-barW / 2, 0, barW, 16, 8); g.fill(); g.stroke();

      const headX = lerp(barW / 2, -barW / 2, prog);
      g.fillStyle = "#ffffff";
      g.beginPath(); g.roundRect(-barW / 2, 0, Math.max(8, headX + barW / 2), 16, 8); g.fill();

      // Glowing playhead diamond
      g.fillStyle = "#f2c14e";
      g.strokeStyle = INK; g.lineWidth = 4;
      g.beginPath(); g.arc(headX, 8, 14, 0, Math.PI * 2); g.fill(); g.stroke();

      g.font = `700 24px ${UI_FONT}`;
      g.fillStyle = "rgba(235, 238, 245, 0.85)";
      g.textAlign = "left"; g.fillText("KHOẢNH KHẮC QUYẾT ĐỊNH", -barW / 2, 42);
      g.textAlign = "right"; g.fillText((SEGMENTS as any)[fb.fromSeg]?.short ?? "", barW / 2, 42);
      g.restore();

      // Center kinetic lock-on caption when decelerating into the choice
      if (u > 0.72 && u < 0.96) {
        const lk = smooth((u - 0.72) / 0.1) * (1 - smooth((u - 0.89) / 0.07));
        const sc = 0.84 + 0.16 * smooth((u - 0.72) / 0.12);
        g.save();
        g.globalAlpha = lk;
        g.translate(W / 2, H / 2);
        g.scale(sc, sc);
        g.font = `800 84px ${TITLE_FONT}`;
        g.textAlign = "center"; g.textBaseline = "middle";
        g.lineJoin = "round"; g.lineWidth = 14; g.strokeStyle = INK;
        g.strokeText("QUAY LẠI LỰA CHỌN", 0, 0);
        g.fillStyle = "#fff8ea";
        g.fillText("QUAY LẠI LỰA CHỌN", 0, 0);
        g.restore();
      }
      g.restore();
    }

    // ---- 5. Opening Time-Crack Flash + Closing Shutter-Lock Flash ----
    const openFlash = u < 0.09 ? (1 - u / 0.09) * 0.75 : 0;
    const closeFlash = u > 0.88 ? Math.sin(clamp01((u - 0.88) / 0.12) * Math.PI) * 0.82 : 0;
    const flash = Math.max(openFlash, closeFlash);
    if (flash > 0.01) {
      g.fillStyle = `rgba(248, 246, 240, ${flash.toFixed(3)})`;
      g.fillRect(0, 0, W, H);
    }

    g.restore();
  }
}
