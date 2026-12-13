// The projector: the cinema in 3D, the MC, the film, live vote, lesson card and grayscale flashback rewind.
// No controls (the moderator drives it), except the one click a browser needs before it may play sound.
//
// Everything on screen is a pure function of the server state + the server clock (phase, when it started, which
// phase came before), so a projector that reloads mid-show lands on exactly the right moment.
import * as THREE from "three";
import { EffectComposer, RenderPass, EffectPass, BloomEffect, ToneMappingEffect, ToneMappingMode, BlendFunction } from "postprocessing";
import qrcode from "qrcode-generator";
import { InkPass, noInkFallback } from "../engine/ink";
import { GradeEffect, GRADES } from "../engine/grade";
import { Theater, SCREEN, seatPos, standPos, STAND_MAX, type CamPose, type Frame, type Person, type V3, type McPose } from "./theater";
import { posterTex, loadPoster } from "./paint";
import { MemoryStrip, RewindRenderer, type FlashbackInfo } from "./rewind";
import { LobbyMusicPlayer } from "./music";
import { playDoorOpen, playDoorClose, playFootstep, playCardPop, playVoteTing, playChoiceWinTingTing, playWheelTick, ShowAudio } from "./sfx";
import { mcIllustrationFor } from "./mcVisuals";
import { connect, post, serverNow, fontsReady, esc } from "../common/net";
import { SEGMENTS, ENDING_KEYS, CHOICES, TIMING, CARD_W, CARD_H, COLS, REACTIONS } from "../../shared/show.js";
import type { Expr, ArmPose } from "../engine/toon";

const W = 1920, H = 1080;
const qs = new URLSearchParams(location.search);
const KEY = qs.get("key") ?? "";
const PREVIEW = qs.get("preview") === "1";
const LOW = PREVIEW || qs.get("q") === "low";
const DEBUG = qs.get("debug") === "1"; // window.__dbg = phase, camera, media state each frame
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------------------------------------------------------------- state from the server
let S: any = null; // public state
let roster: any[] = [];
let connected = false;
const anim = new Map<string, { seat: number | null; appearAt: number; blinkAt: number; tiltAt: number; tilt: number; reactAt: number; reactExpr: Expr | null; sway: number }>();

// ---------------------------------------------------------------- render setup
const canvas = $<HTMLCanvasElement>("gl");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, powerPreference: "high-performance" });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color("#0a0a0b");
const camera = new THREE.PerspectiveCamera(40, W / H, 0.05, 200);
const theater = new Theater();
scene.add(theater.root);
const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: LOW ? 0 : 4 });
composer.addPass(new RenderPass(scene, camera));
const ink = new InkPass(scene, camera, { widthNear: 3.2, widthFar: 2.2, distNear: 2, distFar: 25, fadeNear: 60, fadeFar: 200, depthLo: 0.012, depthHi: 0.035 });
composer.addPass(ink);
const bloom = new BloomEffect({ blendFunction: BlendFunction.ADD, intensity: 0.52, luminanceThreshold: 1.0, luminanceSmoothing: 0.22, mipmapBlur: true, levels: 6, radius: 0.62 });
const grade = new GradeEffect(GRADES.golden, 1);
composer.addPass(new EffectPass(camera, bloom, new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }), grade));

let scale = 1;
function fit() {
  scale = Math.min(innerWidth / W, innerHeight / H);
  $("stage").style.transform = `translate(-50%, -50%) scale(${scale})`;
  const k = LOW ? 0.5 : Math.min(1.25, devicePixelRatio || 1);
  const bw = Math.round(W * scale * k), bh = Math.round(H * scale * k);
  renderer.setPixelRatio(1);
  renderer.setSize(Math.max(320, bw), Math.max(180, bh), false);
  composer.setSize(Math.max(320, bw), Math.max(180, bh), false);
}
addEventListener("resize", fit);
fit();

// ---------------------------------------------------------------- film + grayscale flashback rewind engine
const video = $<HTMLVideoElement>("film");
video.muted = PREVIEW;
const videoTex = new THREE.VideoTexture(video);
videoTex.colorSpace = THREE.SRGBColorSpace;
const films = new Map<string, string>(); // seg -> blob url (preloaded); falls back to /film/<file>
const filmUrl = (seg: string) => films.get(seg) ?? `/film/${SEGMENTS[seg as keyof typeof SEGMENTS].file}`;
const memoryStrip = new MemoryStrip();
const rewindCv = $<HTMLCanvasElement>("rewind");
const rewindFx = new RewindRenderer(rewindCv);
const musicPlayer = new LobbyMusicPlayer(
  $("ytwrap"),
  PREVIEW,
  (error) => { if (!PREVIEW) post(`/api/screen/musicError?key=${KEY}`, { error }); },
  (videoId, title) => { if (!PREVIEW) post(`/api/screen/musicTitle?key=${KEY}`, { videoId, title }); },
);

let loaded = ""; // "<token>" for a playing segment, "end:<seg>" for a frozen last frame
let reportedEnd = 0;
let armed = PREVIEW;

video.addEventListener("ended", () => {
  if (!S || S.phase !== "film" || PREVIEW) return;
  const token = Number(loaded);
  if (token && reportedEnd !== token) { reportedEnd = token; post(`/api/screen/ended?key=${KEY}`, { token }); }
});

function loadSegment(seg: string, tag: string, at = 0) {
  loaded = tag;
  video.src = filmUrl(seg);
  video.load();
  const seek = () => { video.removeEventListener("loadedmetadata", seek); if (at > 0) video.currentTime = Math.min(at, Math.max(0, video.duration - 0.1)); };
  video.addEventListener("loadedmetadata", seek);
}
/** the frozen last frame of a segment (the choice screen drawn by the film) */
function loadLastFrame(seg: string) {
  loaded = `end:${seg}`;
  video.src = filmUrl(seg);
  video.load();
  const once = () => {
    video.removeEventListener("loadedmetadata", once);
    video.currentTime = Math.max(0, video.duration - 0.04);
    video.pause();
  };
  video.addEventListener("loadedmetadata", once);
}

/** keep the <video> and rewind memory strip in step with the state, once per frame */
function driveFilm(el: number) {
  if (!S) return;
  const ph = S.phase;
  if (ph === "curtain" || ph === "mc" || ph === "mcExit") {
    if (loaded !== "pre:common") loadSegment("common", "pre:common");
    if (!video.paused) video.pause();
    return;
  }
  if (ph === "film") {
    const tag = String(S.segToken);
    if (loaded === `pre:${S.seg}` && !(S.resume && S.resume.token === S.segToken)) { loaded = tag; video.currentTime = 0; }
    if (loaded !== tag) {
      const r = S.resume && S.resume.token === S.segToken ? S.resume : null;
      const at = r ? r.t + (serverNow() - r.at) / 1000 : 0;
      loadSegment(S.seg, tag, at > 1 ? at : 0);
    }
    const startAfter = pushing() ? TIMING.push : 0;
    const shouldPlay = el >= startAfter && !S.paused;
    if (shouldPlay && video.paused && !video.ended && video.readyState >= 2) video.play().catch(() => { video.muted = true; video.play().catch(() => {}); });
    if (!shouldPlay && !video.paused) video.pause();
    // Opportunistically capture real played frames for smooth 60fps flashback rewind later
    if (loaded === tag && video.readyState >= 2 && !video.paused) {
      memoryStrip.capture(S.seg, video);
      // Also capture the choice screen frame near the end of choice-bearing segments (common / A)
      if ((SEGMENTS as any)[S.seg]?.choice && video.duration && video.currentTime > video.duration - 1.5) {
        memoryStrip.captureChoiceFrame(S.seg, video);
      }
    }
  } else if (ph === "vote" || ph === "result") {
    if (loaded !== `end:${S.seg}` && !(loaded === String(S.segToken) && (video.ended || video.currentTime > video.duration - 0.3))) loadLastFrame(S.seg);
    if (!video.paused) video.pause();
    if (video.readyState >= 2) memoryStrip.captureChoiceFrame(S.seg, video);
  } else if (ph === "lesson") {
    if (!video.paused) video.pause();
    // Pre-harvest frames of the finished ending (and parent branch) while the lesson card is on screen!
    if (S.ending) {
      memoryStrip.harvest(S.ending, filmUrl(S.ending), false);
      const pc = (SEGMENTS as any)[S.ending]?.parentChoice;
      const pSeg = pc && (CHOICES as any)[pc]?.seg;
      if (pSeg) {
        memoryStrip.harvest(pSeg, filmUrl(pSeg), true);
        if (pSeg !== "common") {
          memoryStrip.harvest(pSeg, filmUrl(pSeg), false);
          memoryStrip.harvest("common", filmUrl("common"), true);
        }
      }
    }
  } else if (ph === "flashback" && S.flashback) {
    const fb: FlashbackInfo = S.flashback;
    // Pre-warm the destination choice frame on the hidden <video> so landing on `vote` is instant & flicker-free!
    if (loaded !== `end:${fb.toSeg}`) loadLastFrame(fb.toSeg);
    if (!video.paused) video.pause();
    for (const seg of fb.chain) memoryStrip.harvest(seg, filmUrl(seg), false);
    memoryStrip.harvest(fb.toSeg, filmUrl(fb.toSeg), true);
  } else if (!video.paused) {
    video.pause();
  }
}
const THEATER_PHASES = ["lobby", "curtain", "mc", "mcExit", "end"];
const pushing = () => !!S && S.phase === "film" && (S.prevPhase == null || THEATER_PHASES.includes(S.prevPhase));

// progress for the moderator (and for a projector that reloads mid-film)
setInterval(() => {
  if (PREVIEW || !S || S.phase !== "film" || loaded !== String(S.segToken)) return;
  post(`/api/screen/progress?key=${KEY}`, { token: S.segToken, t: video.currentTime, dur: video.duration || 0, paused: video.paused });
}, 1000);

// ---------------------------------------------------------------- preloading the six films into memory
async function preload() {
  if (PREVIEW) return;
  const segs = Object.keys(SEGMENTS) as (keyof typeof SEGMENTS)[];
  let done = 0, bytes = 0;
  const report = () => post(`/api/screen/preload?key=${KEY}`, { done, total: segs.length, bytes, local: false, armed });
  for (const seg of segs) {
    if (films.has(seg)) { done++; continue; }
    try {
      const r = await fetch(`/film/${SEGMENTS[seg].file}`);
      if (!r.ok || !r.body) throw new Error(String(r.status));
      const reader = r.body.getReader(), parts: Uint8Array[] = [];
      let last = 0;
      for (;;) {
        const { done: fin, value } = await reader.read();
        if (fin) break;
        parts.push(value); bytes += value.length;
        if (performance.now() - last > 700) { last = performance.now(); report(); }
      }
      if (!films.has(seg)) films.set(seg, URL.createObjectURL(new Blob(parts as BlobPart[], { type: "video/mp4" })));
      done++;
      report();
    } catch { /* streaming from the server still works */ }
  }
  report();
}
function useLocalFolder(files: FileList) {
  let n = 0;
  for (const f of Array.from(files)) {
    const seg = Object.entries(SEGMENTS).find(([, s]) => s.file.toLowerCase() === f.name.toLowerCase())?.[0];
    if (seg) { films.set(seg, URL.createObjectURL(f)); n++; }
  }
  post(`/api/screen/preload?key=${KEY}`, { done: films.size, total: Object.keys(SEGMENTS).length, bytes: 0, local: true, armed });
  return n;
}

// ---------------------------------------------------------------- MC voice (smoothed lip-sync)
const mcAudio = new Audio();
mcAudio.preload = "auto";
const showAudio = new ShowAudio();
let actx: AudioContext | null = null, analyser: AnalyserNode | null = null;
const abuf = new Float32Array(1024);
let lineKey = "", lineStart = 0, lineSpokenSent = "", lineSynth = false, lineEnds = 0;
let smoothTalk = 0;
mcAudio.addEventListener("ended", () => spoken());
function spoken() {
  if (PREVIEW || !S || S.phase !== "mc" || lineSpokenSent === lineKey) return;
  lineSpokenSent = lineKey;
  post(`/api/screen/spoken?key=${KEY}`, { i: S.mcLine });
}
const readSecs = (t: string) => Math.max(2.5, t.length / 14 + 0.8);

/** start / follow the current MC line; returns smoothed mouth openness 0..1 */
function driveMc(): number {
  if (!S || S.phase !== "mc") { if (!mcAudio.paused) mcAudio.pause(); lineKey = ""; smoothTalk *= 0.7; return smoothTalk; }
  const line = S.mc[S.mcLine];
  if (!line) { smoothTalk *= 0.7; return smoothTalk; }
  const startAt = Math.max(S.lineAt, S.phaseAt + TIMING.mcIn * 1000);
  const key = `${S.mcLine}|${S.lineAt}|${line.text}`;
  const now = serverNow();
  if (now < startAt) { smoothTalk *= 0.7; return smoothTalk; }
  if (key !== lineKey) {
    lineKey = key; lineStart = startAt;
    mcAudio.pause();
    lineSynth = !(line.audio && armed && !PREVIEW);
    lineEnds = startAt + readSecs(line.text) * 1000;
    if (!lineSynth) {
      mcAudio.src = line.audio;
      const off = (now - startAt) / 1000;
      mcAudio.currentTime = off > 0.4 ? off : 0;
      mcAudio.play().catch(() => { lineSynth = true; });
    }
  }
  let raw = 0;
  if (lineSynth) {
    if (now > lineEnds) { spoken(); smoothTalk *= 0.7; return smoothTalk; }
    const t = (now - lineStart) / 1000;
    raw = Math.max(0, Math.min(1, 0.46 + 0.28 * Math.sin(t * 17.5) + 0.24 * Math.sin(t * 7.1 + 1.1)));
  } else if (analyser && !mcAudio.paused) {
    analyser.getFloatTimeDomainData(abuf);
    let s = 0; for (let i = 0; i < abuf.length; i++) s += abuf[i] * abuf[i];
    raw = Math.min(1, Math.sqrt(s / abuf.length) * 5.8);
  } else {
    raw = mcAudio.paused ? 0 : 0.5 + 0.38 * Math.sin(performance.now() / 58);
  }
  smoothTalk = smoothTalk * 0.48 + raw * 0.52;
  return smoothTalk;
}

// ---------------------------------------------------------------- cinematography: camera, lights, curtain, MC choreography
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const smoother = (x: number) => { const t = clamp01(x); return t * t * t * (t * (6 * t - 15) + 10); };
const easeIO = (x: number) => { const t = clamp01(x); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const easeOut = (x: number) => { const t = 1 - clamp01(x); return 1 - t * t * t; };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const SCREEN_D = SCREEN.h / 2 / Math.tan((40 / 2) * Math.PI / 180);

// Balanced, uncropped camera setups for every beat of the show
const CAM: Record<string, CamPose> = {
  // Positioned cleanly in front of the closed curtain (z = -8.52 > curtainZ = -9.58) with wide framing so all 25 seats clear both the QR panel and right border
  lobby: { pos: [0.85, 4.02, -8.52], look: [1.56, 1.48, -0.45], fov: 53, roll: 0 },
  // Elevated master shot behind Row E: proscenium + crest + mahogany doors cleanly framed, back-row heads form an intentional low silhouette
  stage: { pos: [0, 4.18, 4.68], look: [0, 3.28, -9.2], fov: 41, roll: 0 },
  stageIn: { pos: [0, 3.92, 3.78], look: [0, 3.38, -9.2], fov: 39, roll: 0 },
  // Left mahogany wing door & glowing LỐI RA sign framed with stage apron and velvet curtain edge
  door: { pos: [1.15, 3.05, -1.15], look: [-3.95, 2.35, -8.35], fov: 34, roll: 0 },
  // Hero Two-Shot: MC on left third, ENTIRE "38%" poster + both red curtains cleanly framed without cropping!
  mcHero: { pos: [-0.2, 3.24, 1.55], look: [-0.22, 3.22, -9.8], fov: 37, roll: 0 },
  // Expressive medium push-in for punchy MC lines (frames MC warmly while keeping "38%" logo and characters readable)
  mcClose: { pos: [-0.65, 2.94, -0.55], look: [-0.88, 2.86, -9.6], fov: 33, roll: 0 },
  // Centered pre-push staging pose so the dolly into the film is majestic and centered
  prePush: { pos: [0, 3.75, 1.85], look: [0, SCREEN.cy, SCREEN.z], fov: 40, roll: 0 },
  screen: { pos: [0, SCREEN.cy, SCREEN.z + SCREEN_D], look: [0, SCREEN.cy, SCREEN.z], fov: 40, roll: 0 },
};
const REST: Record<string, string> = {
  lobby: "lobby", curtain: "stageIn", mc: "mcHero", mcExit: "prePush",
  film: "screen", vote: "screen", result: "screen", lesson: "screen", flashback: "screen", end: "stage",
};
const mixCam = (a: CamPose, b: CamPose, t: number): CamPose => ({
  pos: lerp3(a.pos, b.pos, t), look: lerp3(a.look, b.look, t),
  fov: lerp(a.fov, b.fov, t), roll: lerp(a.roll ?? 0, b.roll ?? 0, t),
});
const bez = (a: V3, m: V3, b: V3, t: number): V3 => lerp3(lerp3(a, m, t), lerp3(m, b, t), t);

// Smooth persistent camera target during dynamic MC multi-shot coverage
let mcShotWeight = 0;

function camAt(ph: string, el: number, prev: string | null, t: number, mcX: number): CamPose {
  const from = CAM[REST[prev ?? "lobby"] ?? "lobby"];
  switch (ph) {
    case "lobby": {
      const c = CAM.lobby;
      // Gentle figure-8 crane breathing
      return {
        ...c,
        pos: [c.pos[0] + Math.sin(t * 0.22) * 0.2, c.pos[1] + Math.sin(t * 0.16) * 0.07, c.pos[2] + Math.cos(t * 0.14) * 0.08],
        look: [c.look[0] + Math.sin(t * 0.15) * 0.16, c.look[1] + Math.cos(t * 0.19) * 0.04, c.look[2]],
      };
    }
    case "curtain": {
      if (el < TIMING.swing) {
        const k = smoother(el / TIMING.swing);
        if (prev === "lobby" || prev == null) {
          return {
            pos: bez(CAM.lobby.pos, [4.35, 6.85, -1.75], CAM.stage.pos, k),
            look: bez(CAM.lobby.look, [0.4, 2.25, -2.8], CAM.stage.look, k),
            fov: lerp(CAM.lobby.fov, CAM.stage.fov, k),
            roll: -Math.sin(Math.PI * k) * 0.028, // subtle cinematic crane bank!
          };
        }
        return mixCam(from, CAM.stage, k);
      }
      const k = smoother((el - TIMING.swing) / (TIMING.curtain + 1.8));
      return mixCam(CAM.stage, CAM.stageIn, k);
    }
    case "mc": {
      const start = prev === "curtain" ? CAM.stageIn : CAM.stage;
      // Phase 1: turn cleanly to left wing door as backstage spill opens
      if (el < TIMING.mcIn - 0.5) {
        const k = smoother(el / DOOR_T0);
        const c = mixCam(start, CAM.door, k);
        // Subtle pan following the MC once they step out of the doorway
        const stepFollow = smooth((el - STEP_T0) / (TIMING.mcIn - STEP_T0));
        return { ...c, look: [lerp(c.look[0], mcX * 0.72, stepFollow * 0.55), c.look[1], c.look[2]] };
      }
      // Phase 2: truck smoothly from door into the balanced Hero Two-Shot (MC + full "38%" poster!)
      const kIn = smoother((el - (TIMING.mcIn - 0.5)) / 2.0);
      // Phase 3: subtle multi-shot breathing between Hero Two-Shot and Medium Close-Up on punchy lines (1, 4, 5)
      const wantClose = el >= TIMING.mcIn + 0.6 && [1, 4, 5].includes(S?.mcLine ?? 0) ? 1 : 0;
      mcShotWeight += (wantClose - mcShotWeight) * 0.032;
      const talkPose = mixCam(CAM.mcHero, CAM.mcClose, smoother(mcShotWeight));
      const base = mixCam(CAM.door, talkPose, kIn);
      // Gentle living handheld / dolly drift while MC speaks
      const drift = kIn;
      return {
        ...base,
        pos: [
          base.pos[0] + Math.sin(t * 0.31) * 0.09 * drift,
          base.pos[1] + Math.sin(t * 0.24) * 0.045 * drift,
          base.pos[2] + Math.cos(t * 0.19) * 0.08 * drift,
        ],
        look: [
          base.look[0] + Math.sin(t * 0.21) * 0.06 * drift,
          base.look[1] + Math.cos(t * 0.27) * 0.025 * drift,
          base.look[2],
        ],
      };
    }
    case "mcExit": {
      // Follow the MC back to the mahogany door, then glide cleanly to center stage (`prePush`) before film dolly-in!
      if (el < 2.2) return mixCam(mixCam(CAM.mcHero, CAM.mcClose, smoother(mcShotWeight)), CAM.door, smoother(el / 1.35));
      return mixCam(CAM.door, CAM.prePush, smoother((el - 2.2) / (TIMING.mcOut - 2.2)));
    }
    case "film": {
      if (!pushing()) return CAM.screen;
      const k = smoother(el / TIMING.push);
      return mixCam(from, CAM.screen, k);
    }
    case "vote": case "result": case "lesson": case "flashback":
      return CAM.screen;
    case "end": {
      const k = smoother((el - 0.6) / 3.8);
      const base = mixCam(CAM.screen, CAM.stage, k);
      return {
        ...base,
        pos: [base.pos[0] + Math.sin(t * 0.18) * 0.12 * k, base.pos[1] + Math.sin(t * 0.14) * 0.04 * k, base.pos[2]],
      };
    }
  }
  return CAM.lobby;
}

function houseAt(ph: string, el: number, prev: string | null) {
  switch (ph) {
    case "lobby": return 1;
    // Two-stage cozy theatrical dim: gently softens toward end of crane swing, then drops cleanly as curtains part
    case "curtain": {
      if (el < TIMING.swing - 0.6) return 1;
      const d1 = smooth((el - (TIMING.swing - 0.6)) / 1.2);
      const d2 = smooth((el - TIMING.swing - 0.2) / 1.7);
      return lerp(lerp(1, 0.48, d1), 0.15, d2);
    }
    case "mc": case "mcExit": return 0.15;
    case "film": return pushing() ? lerp(prev === "lobby" ? 1 : 0.15, 0.04, smooth(el / TIMING.push)) : 0.04;
    case "vote": case "result": case "lesson": case "flashback": return 0.04;
    case "end": return lerp(0.06, 0.94, smooth((el - 0.9) / 2.8));
  }
  return 1;
}

function projBeamAt(ph: string, el: number) {
  if (ph === "curtain") return smooth((el - TIMING.swing - 0.8) / 2.2) * 0.55;
  if (ph === "mc") return 0.35;
  if (ph === "mcExit") return lerp(0.35, 0.9, smooth((el - 2.0) / 1.4));
  if (ph === "film" && pushing()) return lerp(0.95, 0.2, smooth(el / TIMING.push));
  if (ph === "end") return (1 - smooth((el - 1.4) / 2.2)) * 0.6;
  return 0;
}

function curtainAt(ph: string, el: number, prev: string | null) {
  switch (ph) {
    case "lobby": return 0;
    case "curtain": return smoother((el - TIMING.swing - 0.3) / 3.5);
    case "mc": case "mcExit": return 1;
    case "film": return pushing() && (prev === "lobby" || prev === "end") ? smoother(el / 1.6) : 1;
    case "vote": case "result": case "lesson": case "flashback": return 1;
    // Smoothly close curtains earlier so they gracefully frame the end card instead of leaving a black gap!
    case "end": return 1 - smoother((el - 1.8) / 3.6);
  }
  return 0;
}

/** MC stands cleanly beside the full "38%" poster */
const MC_X = -2.85;
const MC_BACKSTAGE = -6.35;
const DOOR_T0 = 0.95;
const DOOR_OPEN = 1.65;
const STEP_T0 = 1.5;

/** [left, right] wing door: swings open with inertia, shuts cleanly behind the MC */
function doorsAt(ph: string, el: number): [number, number] {
  if (ph === "mc") return [smoother((el - DOOR_T0) / (DOOR_OPEN - DOOR_T0)) * (1 - smoother((el - TIMING.mcIn + 0.75) / 0.65)), 0];
  if (ph === "mcExit") return [smoother((el - 0.35) / 0.55) * (1 - smoother((el - 2.55) / 0.55)), 0];
  return [0, 0];
}

// Door open/close & wooden stage footsteps ("cộp cộp") synced to MC entrance and exit
let sfxPhaseKey = "";
let sfxDoorOpen = false;
let sfxDoorClose = false;
let sfxLastStep = -1;
function driveMcFoley(ph: string, el: number) {
  if (PREVIEW || !armed || !actx) return;
  if (ph !== "mc" && ph !== "mcExit") { sfxPhaseKey = ""; return; }
  const key = `${ph}|${S?.phaseAt ?? 0}`;
  if (key !== sfxPhaseKey) {
    sfxPhaseKey = key;
    // If projector just loaded mid-animation, skip cues already in the past so nothing bursts at once
    if (ph === "mc") {
      sfxDoorOpen = el > DOOR_T0 + 0.35;
      sfxDoorClose = el > TIMING.mcIn - 0.1;
      sfxLastStep = el > STEP_T0 ? Math.floor((el - STEP_T0) / 0.36) : -1;
    } else {
      sfxDoorOpen = el > 0.65;
      sfxDoorClose = el > 3.1;
      sfxLastStep = el > 0.65 ? Math.floor((el - 0.65) / 0.32) : -1;
    }
  }
  if (ph === "mc") {
    if (!sfxDoorOpen && el >= DOOR_T0) { sfxDoorOpen = true; playDoorOpen(actx); }
    if (el >= STEP_T0 && el < TIMING.mcIn - 0.12) {
      const step = Math.floor((el - STEP_T0) / 0.36);
      if (step > sfxLastStep) { sfxLastStep = step; playFootstep(actx, step); }
    }
    if (!sfxDoorClose && el >= TIMING.mcIn - 0.28) { sfxDoorClose = true; playDoorClose(actx); }
  } else if (ph === "mcExit") {
    if (!sfxDoorOpen && el >= 0.35) { sfxDoorOpen = true; playDoorOpen(actx); }
    if (el >= 0.65 && el < 2.45) {
      const step = Math.floor((el - 0.65) / 0.32);
      if (step > sfxLastStep) { sfxLastStep = step; playFootstep(actx, step); }
    }
    if (!sfxDoorClose && el >= 2.9) { sfxDoorClose = true; playDoorClose(actx); }
  }
}

// Per-line subtle gaze direction so MC looks toward poster when talking about screen, and warmly scans the room
const LINE_LOOK = [0.15, 0.0, 0.55, -0.1, 0.2, -0.25, 0.05];
function mcAt(ph: string, el: number, talk: number, t: number): McPose {
  const off: McPose = { visible: false, x: 0, walking: false, dir: 1, walkPhase: 0, talk: 0, expr: "smile", arms: "hang", blink: 0, tilt: 0, bounce: 0, lookBias: 0 };
  const blink = (t % 3.6) < 0.13 ? 1 : 0;
  if (ph === "mc") {
    const line = S.mc[S.mcLine] ?? {};
    if (el < STEP_T0) return { ...off, visible: el > DOOR_T0, x: MC_BACKSTAGE, expr: "grin", arms: "hang", blink };
    if (el < TIMING.mcIn) {
      const k = easeOut((el - STEP_T0) / (TIMING.mcIn - STEP_T0));
      const x = lerp(MC_BACKSTAGE, MC_X, k);
      const stepBounce = Math.abs(Math.sin((el - STEP_T0) * 6.2)) * (1 - k * 0.35);
      return { ...off, visible: true, x, walking: true, dir: 1, walkPhase: (el - STEP_T0) * 1.45, expr: "grin", blink, bounce: stepBounce * 0.7 };
    }
    // Expressive arrival & line-change micro-bounce + conversational head sway
    const sinceLine = Math.max(0, (serverNow() - S.lineAt) / 1000);
    const arrivePop = el < TIMING.mcIn + 0.45 ? Math.sin(clamp01((el - TIMING.mcIn) / 0.45) * Math.PI) : 0;
    const linePop = sinceLine < 0.38 ? Math.sin((sinceLine / 0.38) * Math.PI) * 0.8 : 0;
    const talkBounce = talk > 0.22 ? Math.sin(t * 7.5) * 0.22 * talk : 0;
    const idleTilt = Math.sin(t * 1.45) * 2.8 + (talk > 0.2 ? Math.sin(t * 3.8) * 1.6 : 0);
    const lookBias = (LINE_LOOK[S.mcLine % LINE_LOOK.length] ?? 0) + Math.sin(t * 0.7) * 0.15;
    return {
      ...off, visible: true, x: MC_X, talk, expr: (line.expr ?? "smile") as Expr, arms: (line.arms ?? "present") as ArmPose,
      blink, tilt: idleTilt, bounce: Math.max(0, arrivePop, linePop, talkBounce), lookBias,
    };
  }
  if (ph === "mcExit") {
    if (el < 0.65) {
      const wave = Math.sin(clamp01(el / 0.65) * Math.PI);
      return { ...off, visible: true, x: MC_X, expr: "relief_open", arms: "present", blink, tilt: -3 + wave * 6, bounce: wave * 0.6 };
    }
    const k = easeIO((el - 0.65) / 1.85);
    const x = lerp(MC_X, MC_BACKSTAGE, k);
    return { ...off, visible: el < 2.95, x, walking: k < 0.99, dir: -1, walkPhase: (el - 0.65) * 1.7, expr: "grin", blink, bounce: k < 0.99 ? Math.abs(Math.sin(el * 7)) * 0.5 : 0 };
  }
  return off;
}

// ---------------------------------------------------------------- people (subtle breathing, reactions, ending cheers)
function peopleNow(t: number, ph: string): Person[] {
  const now = performance.now() / 1000;
  const out: Person[] = [];
  let stand = 0;
  for (const p of roster) {
    let a = anim.get(p.id);
    if (!a) {
      a = {
        seat: p.seat, appearAt: now - (S && S.phase === "lobby" ? 0 : 5),
        blinkAt: now + 1 + Math.random() * 4, tiltAt: now + 3 + Math.random() * 8,
        tilt: 0, reactAt: -99, reactExpr: null, sway: Math.random() * Math.PI * 2,
      };
      anim.set(p.id, a);
    }
    if (a.seat !== p.seat) { a.seat = p.seat; a.appearAt = now; }
    if (now > a.blinkAt + 0.14) a.blinkAt = now + 2.2 + Math.random() * 4.5;
    if (now > a.tiltAt + 1.6) { a.tiltAt = now + 4 + Math.random() * 9; a.tilt = (Math.random() < 0.5 ? -1 : 1) * (2 + Math.round(Math.random() * 3)); }
    const blink = now > a.blinkAt && now < a.blinkAt + 0.14 ? 1 : 0;
    const tilt = now > a.tiltAt && now < a.tiltAt + 1.6 ? a.tilt : 0;
    const rt = now - a.reactAt;
    const reacting = rt >= 0 && rt < 2.4;
    const pe = Math.min(1, (now - a.appearAt) / 0.55);
    const pop = pe >= 1 ? 1 : 1 + 2.70158 * Math.pow(pe - 1, 3) + 1.70158 * Math.pow(pe - 1, 2); // spring pop-in
    // Gentle celebratory rhythmic bob during the final ending!
    const cheerHop = ph === "end" ? Math.max(0, Math.sin(t * 4.5 + a.sway)) * 0.35 : 0;
    const reactHop = reacting && rt < 0.45 ? Math.sin((rt / 0.45) * Math.PI) : 0;
    const person: Person = {
      id: p.id, look: p.look, seat: p.seat, pop: Math.max(0, pop), blink, tilt, sway: a.sway,
      expr: reacting ? a.reactExpr : ph === "end" ? "grin" : null,
      hop: Math.max(reactHop, cheerHop),
    };
    if (p.seat == null) { if (!p.online) continue; person.stand = stand++; }
    out.push(person);
  }
  return out;
}

// ---------------------------------------------------------------- overlays (tags, emojis, winner confetti, vote, lesson, end)
const tagsEl = $("tags"), fxEl = $("fx");
const tagEls = new Map<string, HTMLDivElement>();
function placeTags(people: Person[], show: boolean) {
  const seen = new Set<string>();
  if (show) for (const p of people) {
    if (p.seat == null) continue;
    const head = theater.headOf(p);
    if (!head || p.pop < 0.5) continue;
    const dist = camera.position.distanceTo(head);
    const v = head.clone().project(camera);
    if (v.z > 1 || Math.abs(v.x) > 1.08 || Math.abs(v.y) > 1.08) continue;
    let el = tagEls.get(p.id);
    if (!el) { el = document.createElement("div"); el.className = "tag"; tagsEl.appendChild(el); tagEls.set(p.id, el); }
    const name = roster.find((r) => r.id === p.id)?.name ?? "";
    if (el.textContent !== name) el.textContent = name;
    // Scale tags cleanly by distance so far-row pills stay sleek and never overlap front rows
    const tagScale = Math.max(0.74, Math.min(1.06, 9.6 / Math.max(5.5, dist)));
    el.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H - 6}px) translate(-50%, -100%) scale(${tagScale.toFixed(2)})`;
    el.style.zIndex = String(Math.round(100 - dist * 4));
    el.classList.toggle("off", false);
    seen.add(p.id);
  }
  for (const [id, el] of tagEls) if (!seen.has(id)) el.classList.add("off");
}

function floatEmoji(r: any) {
  if (!S) return;
  const inFilm = ["film", "vote", "result", "lesson", "flashback"].includes(S.phase);
  let x: number, y: number;
  const a = anim.get(r.id);
  if (a && !inFilm) { a.reactAt = performance.now() / 1000; a.reactExpr = r.expr; }
  const p = roster.find((q) => q.id === r.id);
  const head = p && !inFilm ? theater.headOf({ ...p, pop: 1, hop: 0, blink: 0, tilt: 0, stand: undefined } as Person) : null;
  if (head) {
    const v = head.project(camera);
    x = ((v.x + 1) / 2) * W; y = ((1 - v.y) / 2) * H - 40;
  } else {
    const col = r.seat != null ? r.seat % COLS : Math.floor(Math.random() * COLS);
    x = 160 + (col + 0.5) * ((W - 320) / COLS) + (Math.random() - 0.5) * 120; y = H - 40;
  }
  const el = document.createElement("div");
  el.className = "emoji" + (inFilm ? " small" : "");
  el.textContent = r.emoji;
  el.style.left = `${x}px`; el.style.top = `${y}px`;
  el.style.setProperty("--dx", `${(Math.random() - 0.5) * 80}px`);
  fxEl.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

/** Crisp comic-styled confetti spark burst around the winning choice card */
function burstWinSparks(cx: number, cy: number, color: string) {
  const palette = [color, "#F2C14E", "#fff8ea"];
  for (let i = 0; i < 24; i++) {
    const sp = document.createElement("div");
    sp.className = "spark";
    const angle = (Math.PI * 2 * i) / 24 + (Math.random() - 0.5) * 0.25;
    const dist = 140 + Math.random() * 210;
    sp.style.left = `${cx}px`;
    sp.style.top = `${cy}px`;
    sp.style.background = palette[i % palette.length];
    sp.style.setProperty("--sx", `${Math.cos(angle) * dist}px`);
    sp.style.setProperty("--sy", `${Math.sin(angle) * dist - 90}px`);
    fxEl.appendChild(sp);
    setTimeout(() => sp.remove(), 1200);
  }
}

function drawQr(url: string) {
  const qr = qrcode(0, "M");
  qr.addData(url); qr.make();
  const n = qr.getModuleCount(), cv = $<HTMLCanvasElement>("qr"), px = cv.width, cell = px / (n + 2);
  const g = cv.getContext("2d")!;
  g.fillStyle = "#fff8ea"; g.fillRect(0, 0, px, px);
  g.fillStyle = "#241726";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect(Math.floor((c + 1) * cell), Math.floor((r + 1) * cell), Math.ceil(cell), Math.ceil(cell));
}
let qrFor = "";

function lobbyUi() {
  const dressing = roster.filter((p) => p.seat == null && p.online);
  $("dressing").innerHTML = dressing.length
    ? `Đang thay đồ: <b>${dressing.slice(0, 5).map((p) => esc(p.name)).join(", ")}</b>${dressing.length > 5 ? ` +${dressing.length - 5}` : ""}`
    : "";
  musicUi();
}

let musicUiKey = "";
function musicUi() {
  const bar = $("musicbar");
  const m = S?.music;
  const has = !!m?.videoId;
  bar.classList.toggle("on", has);
  if (!has) { musicUiKey = ""; return; }
  const isPlaying = !!m.playing && !m.muted;
  bar.classList.toggle("playing", isPlaying);
  bar.classList.toggle("muted", !!m.muted);
  const k = `${m.videoId}|${m.title}|${m.playing}|${m.muted}|${m.error}`;
  if (k === musicUiKey) return;
  musicUiKey = k;
  const stateLabel = m.error ? "Không phát được video này" : m.muted ? "Đã tắt tiếng (Mute)" : m.playing ? "Nhạc sảnh chờ" : "Đang tạm dừng";
  const title = m.title || "Nhạc nền YouTube";
  bar.innerHTML = `<div class="disc" aria-hidden="true"></div>
    <div class="minfo">
      <div class="mkick"><span class="eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span>${esc(stateLabel)}</span></div>
      <div class="mtitle">${esc(title)}</div>
    </div>
    <button type="button" class="mmute" id="mmute" title="${m.muted ? "Bật tiếng nhạc" : "Tắt tiếng nhạc"}" aria-label="${m.muted ? "Bật tiếng" : "Tắt tiếng"}">${m.muted ? "🔇" : "🔊"}</button>`;
}
$("musicbar").addEventListener("click", (e) => {
  if (!(e.target as HTMLElement).closest(".mmute") || !S?.music?.videoId) return;
  post(`/api/host/music?key=${encodeURIComponent(KEY)}`, { muted: !S.music.muted });
});

// vote / result overlay on top of the film's own choice frame
let voteBuilt = "";
let sparkedFor = "";
let voteTallyKey = "";
let prevTally: Record<string, number> = {};
let voteTingStep = 0;
let lastVoteTingAt = 0;
let lastSpinLit = "";
function voteUi(el: number) {
  const box = $("vote");
  const v = S.phase === "vote" ? S.vote : null, r = S.phase === "result" ? S.result : null;
  const cid = v?.id ?? r?.choice;
  box.classList.toggle("on", !!cid);
  if (!cid) { voteBuilt = ""; sparkedFor = ""; voteTallyKey = ""; prevTally = {}; lastSpinLit = ""; return; }
  const c = (CHOICES as any)[cid];
  const optSt = S.optionStatus?.[cid] ?? {};
  const tagKey = `${cid}|${JSON.stringify(optSt)}`;
  if (voteBuilt !== tagKey) {
    voteBuilt = tagKey;
    const rot = c.options.length === 3 ? [-1.5, 0.8, 1.6] : [-1.5, 0.8];
    box.innerHTML = `
      <div class="vhead"><span class="phone">📱</span> Chọn trên điện thoại <b id="vcount"></b></div>
      <div class="timer" id="vtimer"><svg viewBox="0 0 86 86"><circle cx="43" cy="43" r="34" fill="#fff8ea" stroke="#241726" stroke-width="7"/><circle id="vring" cx="43" cy="43" r="22" fill="none" stroke="#E0533D" stroke-width="14" pathLength="1" stroke-dasharray="1" stroke-dashoffset="0" transform="rotate(-90 43 43)"/></svg><span id="vsecs"></span></div>
      <div class="banner" id="vbanner"></div>
      ${c.options.map((o: any, i: number) => {
        const [x, y] = c.cards[i];
        const st = optSt[o.key];
        const badge = st === "done" ? `<span class="seen-tag">✓ Đã xem</span>`
          : st === "partial" ? `<span class="seen-tag partial">◐ 1/2 kết thúc</span>` : "";
        return `<div class="vcard${st === "done" ? " seen" : ""}" data-k="${o.key}" style="left:${x}px;top:${y}px;width:${CARD_W}px;height:${CARD_H}px;transform:rotate(${rot[i]}deg)">${badge}</div>
          <div class="vbar" data-k="${o.key}" style="left:${x + 10}px;top:${y + CARD_H + 34}px;width:${CARD_W - 20}px"><i style="background:${o.color}"></i><span></span></div>`;
      }).join("")}`;
  }
  const tally = (v ?? r).tally as Record<string, number>;
  const total = Object.values(tally).reduce((a, b) => a + b, 0);
  for (const o of c.options) {
    const bar = box.querySelector<HTMLElement>(`.vbar[data-k="${o.key}"]`)!;
    const n = tally[o.key] ?? 0;
    (bar.firstElementChild as HTMLElement).style.width = `${total ? (n / total) * 100 : 0}%`;
    bar.lastElementChild!.textContent = `${n} phiếu`;
  }
  if (v) {
    // Play crisp "ting!" chime whenever any option's vote bar jumps up (new vote or switched vote)
    const vk = `${v.id}|${S.phaseAt}`;
    if (voteTallyKey !== vk) {
      voteTallyKey = vk;
      prevTally = { ...tally };
      voteTingStep = 0;
    } else {
      const bumped = c.options.some((o: any) => (tally[o.key] ?? 0) > (prevTally[o.key] ?? 0));
      prevTally = { ...tally };
      if (bumped) {
        const nowMs = performance.now();
        if (armed && !PREVIEW && actx && nowMs - lastVoteTingAt > 75) {
          lastVoteTingAt = nowMs;
          playVoteTing(actx, voteTingStep++);
        }
      }
    }
    lastSpinLit = "";
    const left = Math.max(0, (v.endsAt - serverNow()) / 1000);
    $("vsecs").textContent = left > 0 ? String(Math.ceil(left)) : "Hết giờ!";
    $("vring").setAttribute("stroke-dashoffset", String(1 - left / Math.max(1, v.secs)));
    $("vcount").textContent = `· ${v.count}/${Math.max(v.online, v.count)} đã chọn`;
    $("vtimer").style.display = ""; $("vbanner").classList.remove("on");
    box.querySelectorAll(".vcard").forEach((e) => e.classList.remove("win", "lose", "spin"));
  } else if (r) {
    $("vtimer").style.display = "none";
    $("vcount").textContent = `· ${total} phiếu`;
    const spinning = r.tie && el < 1.8;
    const lit = spinning ? r.leaders[Math.floor(el * 9) % r.leaders.length] : r.winner;
    if (spinning && lit !== lastSpinLit) {
      lastSpinLit = lit;
      if (armed && !PREVIEW && actx) playWheelTick(actx);
    }
    box.querySelectorAll<HTMLElement>(".vcard").forEach((e) => {
      const k = e.dataset.k!;
      e.classList.toggle("spin", spinning && k === lit);
      e.classList.toggle("win", !spinning && k === lit);
      e.classList.toggle("lose", !spinning && k !== lit);
    });
    const b = $("vbanner");
    b.classList.add("on");
    const wi = c.options.findIndex((o: any) => o.key === r.winner);
    const col = c.options[wi]?.color ?? "#F2C14E";
    b.style.setProperty("--win", col);
    b.innerHTML = spinning ? "HOÀ PHIẾU! Số phận đang chọn…"
      : r.forced ? `MC chốt: <em>${r.winner}</em>`
      : r.noVotes ? `Chưa ai chọn · số phận chọn <em>${r.winner}</em>`
      : r.tie ? `Số phận chọn <em>${r.winner}</em>`
      : `Cả rạp chọn <em>${r.winner}</em>`;
    // Fire celebration sparks + celebratory "TING-TING!" once when the winner locks in
    const sparkKey = `${r.choice}|${r.winner}|${S.phaseAt}`;
    if (!spinning && sparkedFor !== sparkKey && wi >= 0) {
      sparkedFor = sparkKey;
      const [cx, cy] = c.cards[wi];
      burstWinSparks(cx + CARD_W / 2, cy + CARD_H / 2, col);
      if (armed && !PREVIEW && actx) playChoiceWinTingTing(actx);
    }
  }
}

// lesson card shown right after each ending's lesson before flashback rewind
let lessonKey = "";
function lessonUi(el: number) {
  const box = $("lesson");
  const on = S.phase === "lesson" && !!S.ending;
  box.classList.toggle("on", on);
  if (!on) { lessonKey = ""; return; }
  const visited: string[] = S.visitedEndings ?? [];
  const rec: string | null = S.recommendedFlashback ?? null;
  const autoSec = S.settings?.autoFlashback ? Math.max(0, Math.ceil(TIMING.lessonHold - el)) : null;
  const k = `${S.ending}|${visited.join(",")}|${rec}|${autoSec}`;
  if (k === lessonKey) return;
  lessonKey = k;
  const seg = (SEGMENTS as any)[S.ending];
  const chips = ENDING_KEYS.map((ek) => {
    const cls = ek === S.ending ? "lchip cur" : visited.includes(ek) ? "lchip done" : "lchip";
    return `<span class="${cls}">${visited.includes(ek) ? "✓ " : ""}${esc(ek)}</span>`;
  }).join("");
  const prompt = rec
    ? (autoSec != null ? `Tua ngược lại (${autoSec}s)` : "Tua ngược lại")
    : "Kết thúc buổi chiếu";
  box.innerHTML = `<div class="lcard">
    <div class="lquote">“${esc(seg?.lesson ?? "")}”</div>
    <div class="lprogress">${chips}</div>
    <div class="lprompt">${prompt}</div>
  </div>`;
}

const QUOTE_META: Record<string, { color: string; name: string }> = {
  A1: { color: "#E0533D", name: "Chiến tranh lạnh" },
  A2: { color: "#2B8A8F", name: "Hạ nhiệt đúng lúc" },
  B: { color: "#D99B26", name: "Lời nói sau lưng" },
  C: { color: "#7a2f4a", name: "Mở lòng trước khi mở lời" },
};

function endUi(el: number) {
  const box = $("endcard");
  const on = S.phase === "end" && el > 3.2;
  box.classList.toggle("on", on);
  if (!on || box.dataset.for === "quotes4") return;
  box.dataset.for = "quotes4";
  const cards = ENDING_KEYS.map((ek, idx) => {
    const s = (SEGMENTS as any)[ek];
    const meta = QUOTE_META[ek] ?? { color: "#2B8A8F", name: s?.short ?? ek };
    return `<figure class="qcard" style="--qc:${meta.color};--qi:${idx}">
      <span class="qmark" aria-hidden="true">“</span>
      <blockquote>${esc(s?.lesson ?? "")}</blockquote>
      <figcaption><i aria-hidden="true"></i>${esc(meta.name)}</figcaption>
    </figure>`;
  }).join("");
  box.innerHTML = `<div class="kicker">★ KẾT THÚC BUỔI CHIẾU · 38% ★</div>
    <div class="qgrid">${cards}</div>
    <div class="thanks">Cảm ơn cả nhà đã cùng xem “38%”!</div>`;
}

let subKey = "";
let mcPopKey = "";
function subtitleUi(el: number) {
  const sub = $("sub");
  const pop = $("mcpop");
  const line = S.phase === "mc" ? S.mc[S.mcLine] : null;
  const on = S.phase === "mc" && el >= TIMING.mcIn && !!line && serverNow() >= S.lineAt;
  sub.classList.toggle("on", on);
  if (on) {
    const k = `${S.mcLine}|${line.text}`;
    if (k !== subKey) { subKey = k; sub.innerHTML = `<span class="who">MC</span><span class="line">${esc(line.text)}</span>`; }
  }
  const illust = on ? mcIllustrationFor(line) : null;
  pop.classList.toggle("on", !!illust);
  if (illust) {
    const pk = `${S.mcLine}|${illust.kind}`;
    if (pk !== mcPopKey) {
      mcPopKey = pk;
      pop.innerHTML = illust.html;
      if (armed && !PREVIEW && actx) playCardPop(actx);
    }
  } else {
    mcPopKey = "";
  }
}

// ---------------------------------------------------------------- frame loop
const clock0 = performance.now();
let posterKind = "";
let posterTexCur: THREE.Texture = posterTex("soon");
let lastFrame = 0;
let shownTag = "";

/** draw = false: keep media and overlays in step without rendering 3D (used when the browser stops calling rAF) */
function frame(draw: boolean | number = true) {
  if (draw !== false) { requestAnimationFrame(frame); lastFrame = performance.now(); }
  const t = (performance.now() - clock0) / 1000;
  const ph = S?.phase ?? "lobby";
  const el = S ? Math.max(0, (serverNow() - S.phaseAt) / 1000) : 0;
  const prev = S?.prevPhase ?? null;
  driveFilm(el);
  musicPlayer.tick();
  driveMcFoley(ph, el);
  if (armed && !PREVIEW && S) {
    const voteLeft = ph === "vote" && S.vote ? Math.max(0, (S.vote.endsAt - serverNow()) / 1000) : null;
    showAudio.sync(ph, el, S.phaseAt, voteLeft);
  }
  const talk = driveMc();
  const mc = S ? mcAt(ph, el, talk, t) : mcAt("lobby", 0, 0, t);

  // Use warm styled "end" poster on the 3D screen during `end` so there is never a pitch-black void behind the curtains!
  const kind = ph === "lobby" ? "soon" : ph === "end" ? "end" : "title";
  if (kind !== posterKind) { posterKind = kind; posterTexCur = posterTex(kind as "soon" | "title" | "end"); }
  const useVideo = ["film", "vote", "result"].includes(ph) && video.readyState >= 2;
  const people = peopleNow(t, ph);

  const f: Frame = {
    cam: camAt(ph, el, prev, t, mc.x),
    house: houseAt(ph, el, prev),
    spot: ph === "mc" ? smooth(el / 0.85) : ph === "mcExit" ? 1 - smooth((el - 1.85) / 1.0) : 0,
    projBeam: projBeamAt(ph, el),
    curtain: curtainAt(ph, el, prev),
    time: t,
    screenTex: useVideo ? videoTex : posterTexCur,
    screenK: useVideo ? 1.0 : ph === "end" ? 0.92 : 0.96,
    mc,
    doors: S ? doorsAt(ph, el) : [0, 0],
    people,
    showStanding: false,
  };
  const ov = (window as any).__cam as CamPose | undefined;
  if (ov) f.cam = ov;
  if (DEBUG) {
    (window as any).__dbg = {
      ph, el, prev, cam: f.cam, house: f.house, curtain: f.curtain, talk,
      audio: { src: mcAudio.src.split("/").pop(), paused: mcAudio.paused, t: mcAudio.currentTime },
      video: { tag: loaded, t: video.currentTime, ready: video.readyState, op: video.style.opacity },
    };
  }

  // Grayscale Flashback Rewind canvas
  const inFlashback = ph === "flashback" && !!S?.flashback;
  rewindCv.classList.toggle("on", inFlashback);
  if (inFlashback && draw !== false) {
    rewindFx.render(S.flashback, el, memoryStrip, actx, armed && !PREVIEW);
  } else if (!inFlashback) {
    rewindFx.stop();
  }

  // HTML <video> sits seamlessly over the 3D screen once the camera arrives
  let filmOpacity = 0;
  const ready = video.readyState >= 2 || shownTag === loaded;
  if (ph === "film" && video.readyState >= 2 && (!pushing() || el >= TIMING.push)) shownTag = loaded;
  if (ph === "film") filmOpacity = !ready ? 0 : pushing() ? smooth((el - TIMING.push + 0.4) / 0.4) : 1;
  else if (ph === "vote" || ph === "result") filmOpacity = 1;
  else if (ph === "lesson" || ph === "flashback") filmOpacity = 0;
  else if (ph === "end") filmOpacity = 0;
  video.style.opacity = String(filmOpacity);

  const hide3d = filmOpacity >= 0.999 || ph === "lesson" || inFlashback;
  if (!hide3d && draw !== false) {
    theater.update(f, camera);
    noInkFallback(theater.root);
    composer.render();
  }
  if (S) {
    placeTags(people, ph === "lobby" || (ph === "curtain" && el < 0.6));
    document.body.dataset.phase = ph;
    $("lobby").classList.toggle("on", ph === "lobby");
    voteUi(el);
    lessonUi(el);
    subtitleUi(el);
    endUi(el);
  }
}

setInterval(() => { if (performance.now() - lastFrame > 400) frame(false); }, 200);

// ---------------------------------------------------------------- start gate + connection
function arm() {
  armed = true;
  $("gate").classList.remove("on");
  try {
    actx = new AudioContext();
    const src = actx.createMediaElementSource(mcAudio);
    analyser = actx.createAnalyser(); analyser.fftSize = 2048;
    src.connect(analyser); analyser.connect(actx.destination);
    actx.resume();
    showAudio.preload(actx);
  } catch { /* plain <audio> still plays */ }
  video.muted = false;
  musicPlayer.setArmed(true);
  document.documentElement.requestFullscreen?.().catch(() => {});
  post(`/api/screen/preload?key=${KEY}`, { done: films.size, total: Object.keys(SEGMENTS).length, bytes: 0, local: false, armed: true });
}

async function boot() {
  if (!KEY) { $("gate").innerHTML = `<div class="gatebox"><h1>Thiếu mã điều khiển</h1><p>Mở trang này bằng đường dẫn có <code>?key=…</code> (in ra khi chạy server).</p></div>`; return; }
  await Promise.all([fontsReady(), loadPoster()]);
  posterKind = "";
  posterTexCur = posterTex("soon");
  if (PREVIEW) { $("gate").classList.remove("on"); document.body.classList.add("preview"); }
  else {
    $("go").addEventListener("click", arm);
    $<HTMLInputElement>("folder").addEventListener("change", (e) => {
      const n = useLocalFolder((e.target as HTMLInputElement).files!);
      $("folderinfo").textContent = n ? `Đã nhận ${n}/6 phim từ máy này` : "Không thấy file F38-*.mp4 trong thư mục";
    });
  }
  connect({ role: "screen", key: KEY, ...(PREVIEW ? { preview: "1" } : {}) }, {
    state: (s) => {
      S = s;
      if (s.joinUrl && s.joinUrl !== qrFor) { qrFor = s.joinUrl; drawQr(s.joinUrl); }
      musicPlayer.sync(s.music, s.phase);
      lobbyUi();
    },
    roster: (r) => { roster = r; for (const id of [...anim.keys()]) if (!r.some((p: any) => p.id === id)) anim.delete(id); lobbyUi(); },
    react: floatEmoji,
    cmd: (c) => {
      if (c.cmd === "reload") location.reload();
      if (c.cmd === "seek" && S && c.token === S.segToken && loaded === String(S.segToken)) {
        if (c.to === "restart") video.currentTime = 0;
        else if (c.to === "end") video.currentTime = Math.max(0, (video.duration || 1) - 0.4);
        else video.currentTime = Math.max(0, Math.min((video.duration || 0) - 0.2, video.currentTime + Number(c.to)));
      }
    },
    __denied: () => { $("gate").classList.add("on"); $("gate").innerHTML = `<div class="gatebox"><h1>Sai mã điều khiển</h1><p>Kiểm tra lại <code>?key=…</code> trong đường dẫn.</p></div>`; },
  }, (up) => {
    connected = up;
    $("status").classList.toggle("on", !up);
    if (up && !PREVIEW) post(`/api/screen/preload?key=${KEY}`, { done: films.size, total: Object.keys(SEGMENTS).length, bytes: 0, local: false, armed });
  });
  preload();
  requestAnimationFrame(frame);
}
boot();
export { connected, seatPos, standPos, STAND_MAX, REACTIONS };
