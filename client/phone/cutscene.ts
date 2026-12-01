// The ticket check at the door of screen 01 (about 6 s), drawn with the film's toon cast on a 2D canvas:
// the player hands over the ticket, the usher reads it, stamps it, waves them in, the door opens, they walk in.
import { Pen, bodyFront, bodySide, type Outfit, type FrontOpts, type SideOpts, type Expr, type ArmPose } from "../engine/toon";
import { lookToOutfit, lookSeed, lookExpr, type Look } from "../common/avatar";

const W = 720, H = 860, FEET = 800, K = 0.6;
const INK = "#241726";
const USHER: Outfit = { jacket: "#b3243a", under: "#fbf5e8", tie: "#f2c14e", pants: "#1f1f24", boots: "#1f1f24", hat: "cap", cap: "#b3243a", hair: "#241d1d", skin: "#f5c9a0" };
const USHER_SEED = 11;
const TITLE = '"Baloo 2", "Be Vietnam Pro", sans-serif', UI = '"Be Vietnam Pro", system-ui, sans-serif';

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const back = (x: number) => { const t = clamp01(x) - 1; return 1 + 2.70158 * t * t * t + 1.70158 * t * t; };

/** the room, drawn once: dark panelled wall, carpet, a 38% poster, the gold door frame of screen 01 */
function room(): HTMLCanvasElement {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#1b1b1e"; g.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 90) { g.fillStyle = x % 180 ? "#1e1e21" : "#19191c"; g.fillRect(x + 4, 0, 82, 700); g.fillStyle = "rgba(214,170,84,.5)"; g.fillRect(x, 0, 2, 700); }
  // carpet
  g.fillStyle = "#151416"; g.fillRect(0, 700, W, H - 700);
  for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) {
    const x = i * 48 + (j % 2) * 24, y = 720 + j * 38;
    g.fillStyle = "#2a1a1e"; g.beginPath(); g.moveTo(x, y - 12); g.lineTo(x + 12, y); g.lineTo(x, y + 12); g.lineTo(x - 12, y); g.fill();
  }
  g.fillStyle = INK; g.fillRect(0, 696, W, 6);
  // warm pool of light on the floor
  const pool = g.createRadialGradient(360, 790, 20, 360, 790, 330);
  pool.addColorStop(0, "rgba(255,220,160,.22)"); pool.addColorStop(1, "rgba(255,220,160,0)");
  g.fillStyle = pool; g.fillRect(0, 600, W, 260);
  // poster
  g.fillStyle = "#e2b25a"; g.fillRect(34, 150, 150, 220); g.fillStyle = INK; g.fillRect(44, 160, 130, 200);
  g.fillStyle = "#fff8ea"; g.font = `800 64px ${TITLE}`; g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 10; g.strokeStyle = "#000"; g.strokeText("38%", 109, 250); g.fillText("38%", 109, 250);
  g.font = `700 13px ${UI}`; g.fillStyle = "rgba(255,248,234,.8)"; g.fillText("ĐANG CHIẾU", 109, 320);
  // door frame + sign
  g.fillStyle = "#e2b25a"; g.fillRect(548, 250, 172, 452); g.strokeStyle = INK; g.lineWidth = 5; g.strokeRect(548, 250, 172, 452);
  g.fillStyle = "#e2b25a"; g.fillRect(540, 168, 180, 58); g.strokeRect(540, 168, 180, 58);
  g.fillStyle = INK; g.font = `800 21px ${TITLE}`; g.fillText("PHÒNG CHIẾU 01", 630, 200);
  return c;
}

function drawChar(g: CanvasRenderingContext2D, draw: (p: Pen) => void, cx: number, k = K, alpha = 1) {
  g.save(); g.globalAlpha = alpha; g.translate(cx, FEET); g.scale(k, k); g.translate(-300, -975);
  draw(new Pen(g)); g.restore();
}

function ticket(g: CanvasRenderingContext2D, x: number, y: number, rot: number, name: string, stamp: number) {
  g.save(); g.translate(x, y); g.rotate(rot);
  g.fillStyle = "#fff8ea"; g.strokeStyle = INK; g.lineWidth = 5;
  g.beginPath(); g.roundRect(-46, -70, 92, 140, 10); g.fill(); g.stroke();
  g.setLineDash([7, 6]); g.beginPath(); g.moveTo(-40, 34); g.lineTo(40, 34); g.stroke(); g.setLineDash([]);
  g.fillStyle = "#fff8ea"; g.font = `800 34px ${TITLE}`; g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 6; g.strokeText("38%", 0, -38); g.fillText("38%", 0, -38);
  g.fillStyle = INK; g.font = `800 14px ${UI}`;
  g.fillText(name.length > 10 ? name.slice(0, 9) + "…" : name, 0, 2);
  for (let i = 0; i < 9; i++) g.fillRect(-32 + i * 7, 44, i % 3 ? 3 : 5, 18);
  if (stamp > 0) { // red "checked" stamp slams on
    const s = 1 + (1 - back(stamp)) * 0.8;
    g.save(); g.rotate(-0.35); g.scale(s, s); g.globalAlpha = clamp01(stamp * 3);
    g.strokeStyle = "#d13b2f"; g.lineWidth = 5; g.beginPath(); g.arc(0, -8, 38, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "#d13b2f"; g.font = `800 15px ${UI}`; g.fillText("ĐÃ SOÁT", 0, -8);
    g.restore();
  }
  g.restore();
}

function bubble(g: CanvasRenderingContext2D, x: number, y: number, text: string, a: number) {
  if (a <= 0) return;
  g.save(); g.globalAlpha = clamp01(a); g.translate(x, y); g.scale(0.85 + 0.15 * back(a), 0.85 + 0.15 * back(a));
  g.font = `800 30px ${TITLE}`;
  const w = g.measureText(text).width + 44;
  g.fillStyle = "#fff8ea"; g.strokeStyle = INK; g.lineWidth = 5;
  g.beginPath(); g.roundRect(-w / 2, -40, w, 64, 20); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(10, 22); g.lineTo(28, 50); g.lineTo(36, 22); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#fff8ea"; g.fillRect(8, 16, 30, 9);
  g.fillStyle = INK; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, 0, -8);
  g.restore();
}

export const GATE_SECS = 6.2;
/** caption under the canvas at time t */
export const gateCaption = (t: number) => (t < 2.7 ? "Người soát vé đang kiểm tra vé của bạn…" : t < 5.6 ? "Vé hợp lệ! Mời bạn vào rạp 🎬" : "Chọn chỗ ngồi thôi!");

/** play the scene into `cv`; resolves when it ends (or when `skip()` is called) */
export function playGate(cv: HTMLCanvasElement, look: Look, name: string) {
  const g = cv.getContext("2d")!;
  const bg = room();
  const me = lookToOutfit(look), seed = lookSeed(look), face = lookExpr(look);
  let done = false, raf = 0, resolveFn: () => void = () => {};
  const finished = new Promise<void>((r) => (resolveFn = r));
  const t0 = performance.now();
  const step = () => {
    const t = (performance.now() - t0) / 1000;
    g.clearRect(0, 0, W, H);
    g.drawImage(bg, 0, 0);
    // the door: two leaves swing open onto the warm, dark hall
    const open = smooth((t - 3.0) / 0.7);
    const inside = g.createLinearGradient(0, 260, 0, 700);
    inside.addColorStop(0, "#3a2a20"); inside.addColorStop(1, "#ffcf8a");
    g.fillStyle = inside; g.fillRect(560, 262, 148, 438);
    g.fillStyle = "#3a2a24"; g.strokeStyle = INK; g.lineWidth = 4;
    const leaf = 74 * (1 - open * 0.82);
    g.fillRect(560, 262, leaf, 438); g.strokeRect(560, 262, leaf, 438);
    g.fillRect(708 - leaf, 262, leaf, 438); g.strokeRect(708 - leaf, 262, leaf, 438);

    // the usher by the door, turned toward the guest
    const checking = t > 1.4 && t < 2.7, waving = t >= 2.7;
    const uo: FrontOpts = {
      mode: "stand", facing: -1, look: -0.8, seed: USHER_SEED, blink: (t % 3.1) < 0.12 ? 1 : 0,
      expr: (checking ? "focused" : waving ? "grin" : "smile") as Expr, arms: (waving ? "present" : checking ? "phone" : "hang") as ArmPose,
      headTilt: checking ? 6 : 0, talk: waving && t < 4.2 ? 0.5 + 0.5 * Math.sin(t * 18) : 0,
    };
    drawChar(g, (p) => bodyFront(p, USHER, uo), 455);

    // the guest: stands, hands the ticket over, then walks through the door
    const walk = clamp01((t - 3.7) / 1.6);
    if (walk <= 0) {
      const mo: FrontOpts = { mode: "stand", facing: 1, look: 0.8, seed, expr: t > 2.7 ? "grin" : face, arms: (t > 0.5 && t < 1.5 ? "present" : "hang") as ArmPose, blink: (t % 2.7) < 0.12 ? 1 : 0 };
      drawChar(g, (p) => bodyFront(p, me, mo), 185);
    } else if (walk < 1) {
      const so: SideOpts = { mode: "march", phase: t * 1.7, seed, expr: "grin", stride: 0.8, stomp: 0.3 };
      const x = lerp(185, 640, walk);
      drawChar(g, (p) => bodySide(p, me, so), x, K * lerp(1, 0.9, walk), 1 - smooth((walk - 0.75) / 0.25));
    }

    // the ticket travels: guest's hand -> usher -> stamped -> back
    const tName = name || "Khán giả";
    if (t > 0.4 && t < 3.6) {
      const give = smooth((t - 0.6) / 0.8), ret = smooth((t - 2.75) / 0.6);
      const x = lerp(lerp(262, 372, give), 262, ret), y = lerp(lerp(500, 420, give), 520, ret);
      const a = 1 - smooth((t - 3.2) / 0.4);
      g.save(); g.globalAlpha = a; ticket(g, x, y, lerp(-0.12, 0.1, give), tName, clamp01((t - 2.15) / 0.35)); g.restore();
    }
    bubble(g, 470, 210, "Mời vào!", smooth((t - 2.8) / 0.3) * (1 - smooth((t - 4.6) / 0.3)));

    // fade in / out
    const fade = Math.max(1 - smooth(t / 0.5), smooth((t - 5.6) / 0.6));
    if (fade > 0) { g.fillStyle = `rgba(10,10,11,${fade})`; g.fillRect(0, 0, W, H); }
    if (t >= GATE_SECS || done) { done = true; resolveFn(); return; }
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return { finished, skip() { done = true; cancelAnimationFrame(raf); resolveFn(); }, elapsed: () => (performance.now() - t0) / 1000 };
}
