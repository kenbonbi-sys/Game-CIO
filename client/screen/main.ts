// The projector: the cinema in 3D, the MC, the film and the live vote. No controls (the moderator drives it), except
// the one click a browser needs before it may play sound.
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
import { connect, post, serverNow, fontsReady, esc } from "../common/net";
import { SEGMENTS, CHOICES, TIMING, CARD_W, CARD_H, COLS, SEAT_COUNT, REACTIONS } from "../../shared/show.js";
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
const anim = new Map<string, { seat: number | null; appearAt: number; blinkAt: number; tiltAt: number; tilt: number; reactAt: number; reactExpr: Expr | null }>();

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
const bloom = new BloomEffect({ blendFunction: BlendFunction.ADD, intensity: 0.55, luminanceThreshold: 1.0, luminanceSmoothing: 0.2, mipmapBlur: true, levels: 6, radius: 0.6 });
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

// ---------------------------------------------------------------- film: one <video>, also the texture on the 3D screen
const video = $<HTMLVideoElement>("film");
video.muted = PREVIEW;
const videoTex = new THREE.VideoTexture(video);
videoTex.colorSpace = THREE.SRGBColorSpace;
const films = new Map<string, string>(); // seg -> blob url (preloaded) ; falls back to /film/<file>
const filmUrl = (seg: string) => films.get(seg) ?? `/film/${SEGMENTS[seg as keyof typeof SEGMENTS].file}`;
let loaded = ""; // what the <video> holds: "<token>" for a playing segment, "end:<seg>" for a frozen last frame
let reportedEnd = 0;
let armed = PREVIEW; // a click unlocked sound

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
  const once = () => { video.removeEventListener("loadedmetadata", once); video.currentTime = Math.max(0, video.duration - 0.04); video.pause(); };
  video.addEventListener("loadedmetadata", once);
}

/** keep the <video> in step with the state, once per frame */
function driveFilm(el: number) {
  if (!S) return;
  const ph = S.phase;
  if (ph === "curtain" || ph === "mc" || ph === "mcExit") {
    // warm the first segment up while the MC talks, so the push into the screen lands on a ready frame
    if (loaded !== "pre:common") { loadSegment("common", "pre:common"); }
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
  } else if (ph === "vote" || ph === "result") {
    if (loaded !== `end:${S.seg}` && !(loaded === String(S.segToken) && (video.ended || video.currentTime > video.duration - 0.3))) loadLastFrame(S.seg);
    if (!video.paused) video.pause();
  } else if (ph === "end") {
    if (loaded !== `end:${S.ending}` && !(loaded === String(S.segToken) && video.ended)) loadLastFrame(S.ending);
  } else if (!video.paused) video.pause();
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

// ---------------------------------------------------------------- MC voice
const mcAudio = new Audio();
mcAudio.preload = "auto";
let actx: AudioContext | null = null, analyser: AnalyserNode | null = null;
const abuf = new Float32Array(1024);
let lineKey = "", lineStart = 0, lineSpokenSent = "", lineSynth = false, lineEnds = 0;
mcAudio.addEventListener("ended", () => spoken());
function spoken() {
  if (PREVIEW || !S || S.phase !== "mc" || lineSpokenSent === lineKey) return;
  lineSpokenSent = lineKey;
  post(`/api/screen/spoken?key=${KEY}`, { i: S.mcLine });
}
const readSecs = (t: string) => Math.max(2.5, t.length / 14 + 0.8);

/** start / follow the current MC line; returns mouth openness 0..1 */
function driveMc(): number {
  if (!S || S.phase !== "mc") { if (!mcAudio.paused) mcAudio.pause(); lineKey = ""; return 0; }
  const line = S.mc[S.mcLine];
  if (!line) return 0;
  const startAt = Math.max(S.lineAt, S.phaseAt + TIMING.mcIn * 1000);
  const key = `${S.mcLine}|${S.lineAt}|${line.text}`;
  const now = serverNow();
  if (now < startAt) return 0;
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
  if (lineSynth) {
    if (now > lineEnds) { spoken(); return 0; }
    const t = (now - lineStart) / 1000;
    return Math.max(0, Math.min(1, 0.45 + 0.3 * Math.sin(t * 19) + 0.25 * Math.sin(t * 7.3 + 1)));
  }
  if (analyser && !mcAudio.paused) {
    analyser.getFloatTimeDomainData(abuf);
    let s = 0; for (let i = 0; i < abuf.length; i++) s += abuf[i] * abuf[i];
    return Math.min(1, Math.sqrt(s / abuf.length) * 5.5);
  }
  return mcAudio.paused ? 0 : 0.5 + 0.4 * Math.sin(performance.now() / 55);
}

// ---------------------------------------------------------------- camera, lights, curtain as functions of the phase
const smooth = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
const easeIO = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const SCREEN_D = SCREEN.h / 2 / Math.tan((40 / 2) * Math.PI / 180);
const CAM: Record<string, CamPose> = {
  lobby: { pos: [1.1, 3.8, -8.6], look: [2.35, 1.55, -0.6], fov: 50 },
  stage: { pos: [0, 3.75, 4.55], look: [0, 3.05, -9], fov: 40 },
  stageIn: { pos: [0, 3.55, 3.7], look: [0, 3.05, -9], fov: 40 }, // where the curtain phase's slow dolly ends
  door: { pos: [1.4, 2.9, -2.4], look: [-4.6, 2.15, -8.2], fov: 36 }, // on the left wing door the MC uses
  mc: { pos: [0.55, 2.8, -1.6], look: [-0.15, 2.15, -8.1], fov: 27 },
  screen: { pos: [0, SCREEN.cy, SCREEN.z + SCREEN_D], look: [0, SCREEN.cy, SCREEN.z], fov: 40 },
};
const REST: Record<string, string> = { lobby: "lobby", curtain: "stageIn", mc: "mc", mcExit: "door", film: "screen", vote: "screen", result: "screen", end: "stage" };
const mixCam = (a: CamPose, b: CamPose, t: number): CamPose => ({ pos: lerp3(a.pos, b.pos, t), look: lerp3(a.look, b.look, t), fov: lerp(a.fov, b.fov, t) });
const bez = (a: V3, m: V3, b: V3, t: number): V3 => lerp3(lerp3(a, m, t), lerp3(m, b, t), t);

function camAt(ph: string, el: number, prev: string | null, t: number, mcX: number): CamPose {
  const from = CAM[REST[prev ?? "lobby"] ?? "lobby"];
  switch (ph) {
    case "lobby": {
      const c = CAM.lobby;
      return { ...c, pos: [c.pos[0] + Math.sin(t * 0.21) * 0.18, c.pos[1] + Math.sin(t * 0.17) * 0.06, c.pos[2]], look: [c.look[0] + Math.sin(t * 0.13) * 0.25, c.look[1], c.look[2]] };
    }
    case "curtain": {
      if (el < TIMING.swing) {
        const k = easeIO(el / TIMING.swing);
        if (prev === "lobby" || prev == null) {
          return { pos: bez(CAM.lobby.pos, [4.8, 7.4, -1.6], CAM.stage.pos, k), look: bez(CAM.lobby.look, [0.5, 2.0, -2.5], CAM.stage.look, k), fov: lerp(CAM.lobby.fov, CAM.stage.fov, k) };
        }
        return mixCam(from, CAM.stage, k);
      }
      const k = smooth((el - TIMING.swing) / (TIMING.curtain + 2));
      return mixCam(CAM.stage, CAM.stageIn, k);
    }
    case "mc": {
      // turn to the wing door, watch the MC come through it, then move in on them at their mark
      const start = prev === "curtain" ? CAM.stageIn : CAM.stage;
      if (el < TIMING.mcIn - 0.4) return mixCam(start, CAM.door, easeIO(el / DOOR_T0));
      const k = easeIO((el - TIMING.mcIn + 0.4) / 2.2);
      const base = mixCam(CAM.door, CAM.mc, k);
      return { ...base, pos: [base.pos[0] + mcX * 0.12 * k, base.pos[1], base.pos[2]], look: [lerp(base.look[0], mcX * 0.55, k), base.look[1], base.look[2]] };
    }
    case "mcExit": return mixCam(CAM.mc, CAM.door, easeIO(el / 1.4));
    case "film": {
      if (!pushing()) return CAM.screen;
      const k = easeIO(el / TIMING.push);
      return mixCam(from, CAM.screen, k);
    }
    case "vote": case "result": return CAM.screen;
    case "end": return mixCam(CAM.screen, CAM.stage, easeIO((el - 0.9) / 4.2));
  }
  return CAM.lobby;
}
function houseAt(ph: string, el: number, prev: string | null) {
  switch (ph) {
    case "lobby": return 1;
    case "curtain": return el < TIMING.swing ? 1 : lerp(1, 0.13, smooth((el - TIMING.swing) / 1.6));
    case "mc": case "mcExit": return 0.13;
    case "film": return pushing() ? lerp(prev === "lobby" ? 1 : 0.13, 0.05, smooth(el / TIMING.push)) : 0.05;
    case "vote": case "result": return 0.05;
    case "end": return lerp(0.05, 0.92, smooth((el - 1.2) / 3));
  }
  return 1;
}
function curtainAt(ph: string, el: number, prev: string | null) {
  switch (ph) {
    case "lobby": return 0;
    case "curtain": return smooth((el - TIMING.swing - 0.4) / 3.6);
    case "mc": case "mcExit": return 1;
    case "film": return pushing() && (prev === "lobby" || prev === "end") ? smooth(el / 1.6) : 1;
    case "vote": case "result": return 1;
    case "end": return 1 - smooth((el - 4.6) / 4.5);
  }
  return 0;
}
/** the MC presents from beside the screen, so the poster stays readable behind them */
const MC_X = -2.6;
const MC_BACKSTAGE = -6.3; // inside the dark room behind the left wing door
const DOOR_T0 = 1.0; // the camera has turned to the door
const DOOR_OPEN = 1.7; // the door is open; the MC steps out
const STEP_T0 = 1.6;
/** [left, right] wing door: opens for the MC, shuts behind them */
function doorsAt(ph: string, el: number): [number, number] {
  if (ph === "mc") return [smooth((el - DOOR_T0) / (DOOR_OPEN - DOOR_T0)) * (1 - smooth((el - TIMING.mcIn + 0.8) / 0.6)), 0];
  if (ph === "mcExit") return [smooth((el - 0.25) / 0.6) * (1 - smooth((el - TIMING.mcOut + 0.65) / 0.6)), 0];
  return [0, 0];
}
function mcAt(ph: string, el: number, talk: number, t: number): McPose {
  const off: McPose = { visible: false, x: 0, walking: false, dir: 1, walkPhase: 0, talk: 0, expr: "smile", arms: "hang", blink: 0, tilt: 0 };
  const blink = (t % 3.7) < 0.12 ? 1 : 0;
  if (ph === "mc") {
    const line = S.mc[S.mcLine] ?? {};
    // the door swings open first (0 .. 0.7 s), then the MC steps out of the dark doorway
    if (el < STEP_T0) return { ...off, visible: el > DOOR_T0, x: MC_BACKSTAGE, expr: "grin", arms: "hang", blink };
    if (el < TIMING.mcIn) { const k = (el - STEP_T0) / (TIMING.mcIn - STEP_T0); return { ...off, visible: true, x: lerp(MC_BACKSTAGE, MC_X, k), walking: true, dir: 1, walkPhase: el * 1.2, expr: "grin", blink }; }
    const idle = Math.sin(t * 1.3) * 2;
    return { ...off, visible: true, x: MC_X, talk, expr: (line.expr ?? "smile") as Expr, arms: (line.arms ?? "present") as ArmPose, blink, tilt: idle };
  }
  if (ph === "mcExit") {
    if (el < 0.5) return { ...off, visible: true, x: MC_X, expr: "grin", arms: "present", blink };
    // back through the left wing door; they stay in the doorway until it has shut in front of them
    const k = Math.min(1, (el - 0.5) / (TIMING.mcOut - 1.2));
    return { ...off, visible: true, x: lerp(MC_X, MC_BACKSTAGE, k), walking: k < 1, dir: -1, walkPhase: el * 1.6, expr: "grin", blink };
  }
  return off;
}

// ---------------------------------------------------------------- people
function peopleNow(t: number): Person[] {
  const now = performance.now() / 1000;
  const out: Person[] = [];
  let stand = 0;
  for (const p of roster) {
    let a = anim.get(p.id);
    if (!a) { a = { seat: p.seat, appearAt: now - (S && S.phase === "lobby" ? 0 : 5), blinkAt: now + 1 + Math.random() * 4, tiltAt: now + 3 + Math.random() * 8, tilt: 0, reactAt: -99, reactExpr: null }; anim.set(p.id, a); }
    if (a.seat !== p.seat) { a.seat = p.seat; a.appearAt = now; }
    if (now > a.blinkAt + 0.14) a.blinkAt = now + 2.2 + Math.random() * 4.5;
    if (now > a.tiltAt + 1.6) { a.tiltAt = now + 4 + Math.random() * 9; a.tilt = (Math.random() < 0.5 ? -1 : 1) * (2 + Math.round(Math.random() * 3)); }
    const blink = now > a.blinkAt && now < a.blinkAt + 0.14 ? 1 : 0;
    const tilt = now > a.tiltAt && now < a.tiltAt + 1.6 ? a.tilt : 0;
    const rt = now - a.reactAt;
    const reacting = rt >= 0 && rt < 2.4;
    const pe = Math.min(1, (now - a.appearAt) / 0.5);
    const pop = pe >= 1 ? 1 : 1 + 2.70158 * Math.pow(pe - 1, 3) + 1.70158 * Math.pow(pe - 1, 2); // ease-out-back
    const person: Person = {
      id: p.id, look: p.look, seat: p.seat, pop: Math.max(0, pop), blink, tilt,
      expr: reacting ? a.reactExpr : null, hop: reacting && rt < 0.45 ? Math.sin((rt / 0.45) * Math.PI) : 0,
    };
    if (p.seat == null) { if (!p.online) continue; person.stand = stand++; }
    out.push(person);
  }
  return out;
}

// ---------------------------------------------------------------- overlays
const tagsEl = $("tags"), fxEl = $("fx");
const tagEls = new Map<string, HTMLDivElement>();
function placeTags(people: Person[], show: boolean) {
  const seen = new Set<string>();
  if (show) for (const p of people) {
    if (p.seat == null) continue; // people still dressing are not drawn in the hall
    const head = theater.headOf(p);
    if (!head || p.pop < 0.5) continue;
    const v = head.clone().project(camera);
    if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) continue;
    let el = tagEls.get(p.id);
    if (!el) { el = document.createElement("div"); el.className = "tag"; tagsEl.appendChild(el); tagEls.set(p.id, el); }
    const name = roster.find((r) => r.id === p.id)?.name ?? "";
    if (el.textContent !== name) el.textContent = name;
    el.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H}px) translate(-50%, -100%)`;
    el.classList.toggle("off", false);
    seen.add(p.id);
  }
  for (const [id, el] of tagEls) if (!seen.has(id)) el.classList.add("off");
}
function floatEmoji(r: any) {
  if (!S) return;
  const inFilm = ["film", "vote", "result"].includes(S.phase);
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
}

// vote / result overlay on top of the film's own choice frame
let voteBuilt = "";
function voteUi(el: number) {
  const box = $("vote");
  const v = S.phase === "vote" ? S.vote : null, r = S.phase === "result" ? S.result : null;
  const cid = v?.id ?? r?.choice;
  box.classList.toggle("on", !!cid);
  if (!cid) { voteBuilt = ""; return; }
  const c = (CHOICES as any)[cid];
  if (voteBuilt !== cid) {
    voteBuilt = cid;
    const rot = c.options.length === 3 ? [-1.5, 0.8, 1.6] : [-1.5, 0.8];
    box.innerHTML = `
      <div class="vhead"><span class="phone">📱</span> Chọn trên điện thoại <b id="vcount"></b></div>
      <div class="timer" id="vtimer"><svg viewBox="0 0 86 86"><circle cx="43" cy="43" r="34" fill="#fff8ea" stroke="#241726" stroke-width="7"/><circle id="vring" cx="43" cy="43" r="22" fill="none" stroke="#E0533D" stroke-width="14" pathLength="1" stroke-dasharray="1" stroke-dashoffset="0" transform="rotate(-90 43 43)"/></svg><span id="vsecs"></span></div>
      <div class="banner" id="vbanner"></div>
      ${c.options.map((o: any, i: number) => {
        const [x, y] = c.cards[i];
        return `<div class="vcard" data-k="${o.key}" style="left:${x}px;top:${y}px;width:${CARD_W}px;height:${CARD_H}px;transform:rotate(${rot[i]}deg)"></div>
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
    const left = Math.max(0, (v.endsAt - serverNow()) / 1000);
    $("vsecs").textContent = left > 0 ? String(Math.ceil(left)) : "Hết giờ!";
    $("vring").setAttribute("stroke-dashoffset", String(1 - left / Math.max(1, v.secs)));
    $("vcount").textContent = `· ${v.count}/${Math.max(v.online, v.count)} đã chọn`;
    $("vtimer").style.display = ""; $("vbanner").classList.remove("on");
    box.querySelectorAll(".vcard").forEach((e) => e.classList.remove("win", "lose", "spin"));
  } else if (r) {
    $("vtimer").style.display = "none";
    $("vcount").textContent = `· ${total} phiếu`;
    // a tie spins the highlight between the leaders before it lands
    const spinning = r.tie && el < 1.8;
    const lit = spinning ? r.leaders[Math.floor(el * 9) % r.leaders.length] : r.winner;
    box.querySelectorAll<HTMLElement>(".vcard").forEach((e) => {
      const k = e.dataset.k!;
      e.classList.toggle("spin", spinning && k === lit);
      e.classList.toggle("win", !spinning && k === lit);
      e.classList.toggle("lose", !spinning && k !== lit);
    });
    const b = $("vbanner");
    b.classList.add("on");
    const col = c.options.find((o: any) => o.key === r.winner)?.color ?? "#F2C14E";
    b.style.setProperty("--win", col);
    b.innerHTML = spinning ? "HOÀ PHIẾU! Số phận đang chọn…"
      : r.forced ? `MC chốt: <em>${r.winner}</em>`
      : r.noVotes ? `Chưa ai chọn · số phận chọn <em>${r.winner}</em>`
      : r.tie ? `Số phận chọn <em>${r.winner}</em>`
      : `Cả rạp chọn <em>${r.winner}</em>`;
  }
}

function endUi(el: number) {
  const box = $("endcard");
  const on = S.phase === "end" && el > 5.5;
  box.classList.toggle("on", on);
  if (!on || box.dataset.for === `${S.ending}|${S.history.length}`) return;
  box.dataset.for = `${S.ending}|${S.history.length}`;
  const seg = (SEGMENTS as any)[S.ending];
  const hist = S.history.map((h: any) => {
    const c = (CHOICES as any)[h.choice], tot = Object.values(h.tally as Record<string, number>).reduce((a, b) => a + b, 0);
    return `<li><b>${esc(c.question)}</b> → <em>${h.winner}</em> <span>${h.tally[h.winner] ?? 0}/${tot} phiếu${h.forced ? " · MC chốt" : h.tie ? " · hoà" : ""}</span></li>`;
  }).join("");
  box.innerHTML = `<div class="kicker">KẾT THÚC</div><div class="etitle">${esc(seg?.label ?? "")}</div>
    <div class="path">${S.path.map((k: string) => `<span>${esc((SEGMENTS as any)[k].short)}</span>`).join("<i>›</i>")}</div>
    ${hist ? `<ul>${hist}</ul>` : ""}<div class="thanks">Cảm ơn cả nhà đã cùng xem!</div>`;
}

let subKey = "";
function subtitleUi(el: number) {
  const sub = $("sub");
  const on = S.phase === "mc" && el >= TIMING.mcIn && !!S.mc[S.mcLine] && serverNow() >= S.lineAt;
  sub.classList.toggle("on", on);
  if (on) {
    const k = `${S.mcLine}|${S.mc[S.mcLine].text}`;
    if (k !== subKey) { subKey = k; sub.innerHTML = `<span class="who">MC</span><span class="line">${esc(S.mc[S.mcLine].text)}</span>`; }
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
  const talk = driveMc();
  const mc = S ? mcAt(ph, el, talk, t) : mcAt("lobby", 0, 0, t);
  const kind = ph === "lobby" ? "soon" : "title";
  if (kind !== posterKind) { posterKind = kind; posterTexCur = posterTex(kind as "soon" | "title"); }
  const useVideo = ["film", "vote", "result", "end"].includes(ph) && video.readyState >= 2;
  const people = peopleNow(t);
  const f: Frame = {
    cam: camAt(ph, el, prev, t, mc.x), house: houseAt(ph, el, prev), spot: ph === "mc" ? smooth(el / 0.8) : ph === "mcExit" ? 1 - smooth((el - TIMING.mcOut * 0.55) / (TIMING.mcOut * 0.45)) : 0,
    curtain: curtainAt(ph, el, prev), screenTex: useVideo ? videoTex : posterTexCur, screenK: useVideo ? 1.0 : 0.95, mc,
    doors: S ? doorsAt(ph, el) : [0, 0],
    people, showStanding: false, // people still dressing are listed in the lobby ticker instead
  };
  const ov = (window as any).__cam as CamPose | undefined; // rehearsal aid: window.__cam = { pos, look, fov }
  if (ov) f.cam = ov;
  if (DEBUG) (window as any).__dbg = { ph, el, prev, cam: f.cam, house: f.house, curtain: f.curtain, talk, audio: { src: mcAudio.src.split("/").pop(), paused: mcAudio.paused, t: mcAudio.currentTime }, video: { tag: loaded, t: video.currentTime, ready: video.readyState, op: video.style.opacity } };
  // the HTML film sits exactly over the 3D screen once the camera has arrived
  let filmOpacity = 0;
  // once a segment has been on screen, a seek (readyState dips) must not flash the theatre through it
  const ready = video.readyState >= 2 || shownTag === loaded;
  if (ph === "film" && video.readyState >= 2 && (!pushing() || el >= TIMING.push)) shownTag = loaded;
  if (ph === "film") filmOpacity = !ready ? 0 : pushing() ? smooth((el - TIMING.push + 0.35) / 0.35) : 1;
  else if (ph === "vote" || ph === "result") filmOpacity = 1;
  else if (ph === "end") filmOpacity = 1 - smooth(el / 0.8);
  video.style.opacity = String(filmOpacity);
  const hide3d = filmOpacity >= 0.999;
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
    subtitleUi(el);
    endUi(el);
  }
}

// Some browsers stop calling rAF while only a <video> changes on screen (occluded windows, embedded panes): keep the
// show logic (film ends, MC lines, vote countdown) ticking anyway.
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
  } catch { /* plain <audio> still plays */ }
  video.muted = false;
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
    // a restarted server has forgotten what this projector told it
    if (up && !PREVIEW) post(`/api/screen/preload?key=${KEY}`, { done: films.size, total: Object.keys(SEGMENTS).length, bytes: 0, local: false, armed });
  });
  preload();
  requestAnimationFrame(frame);
}
boot();
export { connected, seatPos, standPos, STAND_MAX, REACTIONS };
