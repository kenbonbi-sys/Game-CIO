// The ticket check at the door of screen 01 (about 6.2 s), drawn with the film's toon cast on a 2D canvas:
// the player hands over the ticket, the usher inspects & stamps it with a punchy impact shake, waves them in,
// golden cinema light spills out through the opening double doors, and the guest walks smoothly inside.
import { Pen, bodyFront, bodySide, type Outfit, type FrontOpts, type SideOpts, type Expr, type ArmPose } from "../engine/toon";
import { lookToOutfit, lookSeed, lookExpr, type Look } from "../common/avatar";

const W = 720, H = 860, FEET = 800, K = 0.6;
const INK = "#241726";
const USHER: Outfit = { jacket: "#b3243a", under: "#fbf5e8", tie: "#f2c14e", pants: "#1f1f24", boots: "#1f1f24", hat: "cap", cap: "#b3243a", hair: "#241d1d", skin: "#f5c9a0" };
const USHER_SEED = 11;
const TITLE = '"Baloo 2", "Be Vietnam Pro", sans-serif', UI = '"Be Vietnam Pro", system-ui, sans-serif';

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const easeIO = (x: number) => { const t = clamp01(x); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const back = (x: number) => { const t = clamp01(x) - 1; return 1 + 2.70158 * t * t * t + 1.70158 * t * t; };

/** the foyer room, drawn once: paneled dark wall, sconce glow, rich diamond carpet, poster, gilded door frame */
function room(): HTMLCanvasElement {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#19171d"; g.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 90) {
    g.fillStyle = x % 180 ? "#211e26" : "#1c1a21";
    g.fillRect(x + 4, 0, 82, 700);
    g.fillStyle = "rgba(218,174,88,.45)"; g.fillRect(x, 0, 2, 700);
  }
  // warm sconce wall glow
  for (const sx of [290, 488]) {
    const sg = g.createRadialGradient(sx, 270, 6, sx, 270, 145);
    sg.addColorStop(0, "rgba(255,216,138,.28)"); sg.addColorStop(1, "rgba(255,216,138,0)");
    g.fillStyle = sg; g.fillRect(sx - 145, 120, 290, 300);
    g.fillStyle = "#d8a547"; g.strokeStyle = INK; g.lineWidth = 4;
    g.fillRect(sx - 14, 246, 28, 48); g.strokeRect(sx - 14, 246, 28, 48);
    g.fillStyle = "#ffe9ad"; g.fillRect(sx - 8, 252, 16, 36);
  }
  // carpet with burgundy diamonds + gold flecks
  g.fillStyle = "#1e171c"; g.fillRect(0, 700, W, H - 700);
  for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) {
    const x = i * 48 + (j % 2) * 24, y = 720 + j * 38;
    g.fillStyle = "#3c1a25"; g.beginPath(); g.moveTo(x, y - 13); g.lineTo(x + 13, y); g.lineTo(x, y + 13); g.lineTo(x - 13, y); g.fill();
    g.fillStyle = "rgba(242,193,78,.42)"; g.beginPath(); g.arc(x, y, 2.2, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = "#d8a547"; g.fillRect(0, 694, W, 5);
  g.fillStyle = INK; g.fillRect(0, 699, W, 5);
  // warm floor pool
  const pool = g.createRadialGradient(350, 792, 20, 350, 792, 340);
  pool.addColorStop(0, "rgba(255,222,162,.28)"); pool.addColorStop(1, "rgba(255,222,162,0)");
  g.fillStyle = pool; g.fillRect(0, 600, W, 260);
  // framed poster with little warm spotlights
  g.fillStyle = "#e2b25a"; g.strokeStyle = INK; g.lineWidth = 5;
  g.fillRect(34, 150, 154, 224); g.strokeRect(34, 150, 154, 224);
  const pbg = g.createRadialGradient(111, 248, 12, 111, 262, 115);
  pbg.addColorStop(0, "#3b2030"); pbg.addColorStop(1, "#18101c");
  g.fillStyle = pbg; g.fillRect(46, 162, 130, 200);
  g.fillStyle = "#fff8ea"; g.font = `800 64px ${TITLE}`; g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 10; g.strokeStyle = INK; g.strokeText("38%", 111, 248); g.fillText("38%", 111, 248);
  g.font = `800 14px ${UI}`; g.fillStyle = "#f2c14e"; g.fillText("ĐANG CHIẾU", 111, 322);
  // door frame + sign
  g.fillStyle = "#e2b25a"; g.fillRect(548, 250, 172, 452); g.strokeStyle = INK; g.lineWidth = 5; g.strokeRect(548, 250, 172, 452);
  g.fillStyle = "#e2b25a"; g.fillRect(536, 168, 184, 58); g.strokeRect(536, 168, 184, 58);
  g.fillStyle = INK; g.font = `800 21px ${TITLE}`; g.fillText("PHÒNG CHIẾU 01", 628, 199);
  return c;
}

function shadow(g: CanvasRenderingContext2D, cx: number, rx = 46, alpha = 0.42) {
  g.save();
  g.globalAlpha = alpha;
  g.fillStyle = "#0e0a12";
  g.beginPath(); g.ellipse(cx, FEET + 2, rx, 11, 0, 0, Math.PI * 2); g.fill();
  g.restore();
}

function drawChar(g: CanvasRenderingContext2D, draw: (p: Pen) => void, cx: number, cy = FEET, k = K, alpha = 1) {
  g.save(); g.globalAlpha = alpha; g.translate(cx, cy); g.scale(k, k); g.translate(-300, -975);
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
  if (stamp > 0) {
    const s = 1 + (1 - back(stamp)) * 0.9;
    g.save(); g.rotate(-0.35); g.scale(s, s); g.globalAlpha = clamp01(stamp * 3);
    g.strokeStyle = "#d13b2f"; g.lineWidth = 5; g.beginPath(); g.arc(0, -8, 38, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "#d13b2f"; g.font = `800 15px ${UI}`; g.fillText("ĐÃ SOÁT", 0, -8);
    g.restore();
  }
  g.restore();
}

function bubble(g: CanvasRenderingContext2D, x: number, y: number, text: string, a: number) {
  if (a <= 0) return;
  g.save(); g.globalAlpha = clamp01(a); g.translate(x, y); g.scale(0.82 + 0.18 * back(a), 0.82 + 0.18 * back(a));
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
export const gateCaption = (t: number) => (t < 2.6 ? "Người soát vé đang kiểm tra vé của bạn…" : t < 5.5 ? "Vé hợp lệ! Mời bạn vào rạp 🎬" : "Chọn chỗ ngồi thôi!");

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
    g.save();
    // Subtle cinematic zoom-in as doors open + crisp stamp impact micro-shake
    const zoom = 1 + 0.065 * smooth((t - 2.8) / 2.8);
    const stampShake = t > 2.15 && t < 2.38 ? (1 - (t - 2.15) / 0.23) * 7 : 0;
    const sx = (Math.random() - 0.5) * stampShake, sy = (Math.random() - 0.5) * stampShake;
    g.translate(W * 0.55 + sx, H * 0.52 + sy);
    g.scale(zoom, zoom);
    g.translate(-W * 0.55, -H * 0.52);

    g.drawImage(bg, 0, 0);

    // Double doors swing open revealing warm glowing hall + golden light rays spilling onto carpet!
    const open = smooth((t - 2.95) / 0.75);
    const inside = g.createLinearGradient(0, 260, 0, 700);
    inside.addColorStop(0, "#4c2c20"); inside.addColorStop(0.65, "#d89a56"); inside.addColorStop(1, "#ffe4a8");
    g.fillStyle = inside; g.fillRect(560, 262, 148, 438);
    if (open > 0.02) {
      // dramatic golden corridor light beam across the foyer floor
      g.save();
      const ray = g.createLinearGradient(634, 620, 220, 820);
      ray.addColorStop(0, `rgba(255, 224, 152, ${(0.42 * open).toFixed(3)})`);
      ray.addColorStop(1, "rgba(255, 210, 128, 0)");
      g.fillStyle = ray;
      g.beginPath();
      g.moveTo(562, 700); g.lineTo(706, 700); g.lineTo(520, H + 10); g.lineTo(140, H + 10);
      g.closePath(); g.fill();
      g.restore();
    }

    // Mahogany door leaves
    g.fillStyle = "#4a2c21"; g.strokeStyle = INK; g.lineWidth = 4;
    const leaf = 74 * (1 - open * 0.84);
    g.fillRect(560, 262, leaf, 438); g.strokeRect(560, 262, leaf, 438);
    g.fillRect(708 - leaf, 262, leaf, 438); g.strokeRect(708 - leaf, 262, leaf, 438);
    // little gold handles on leaves
    g.fillStyle = "#e2b25a";
    if (leaf > 16) {
      g.fillRect(560 + leaf - 12, 478, 6, 34);
      g.fillRect(708 - leaf + 6, 478, 6, 34);
    }

    // Usher with contact shadow and subtle welcoming bounce
    const checking = t > 1.35 && t < 2.65, waving = t >= 2.65;
    const usherHop = waving && t < 3.1 ? Math.sin(clamp01((t - 2.65) / 0.45) * Math.PI) * 10 : 0;
    shadow(g, 455, 44, 0.44);
    const uo: FrontOpts = {
      mode: "stand", facing: -1, look: -0.8, seed: USHER_SEED, blink: (t % 3.1) < 0.12 ? 1 : 0,
      expr: (checking ? "focused" : waving ? "grin" : "smile") as Expr,
      arms: (waving ? "present" : checking ? "phone" : "hang") as ArmPose,
      headTilt: checking ? 6 : Math.sin(t * 2.1) * 1.8,
      talk: waving && t < 4.2 ? 0.48 + 0.48 * Math.sin(t * 17) : 0,
    };
    drawChar(g, (p) => bodyFront(p, USHER, uo), 455, FEET - usherHop);

    // Guest: stands, hands over ticket, then walks smoothly with eased stride & footstep bounce through the doors
    const walkRaw = clamp01((t - 3.6) / 1.7);
    const walk = easeIO(walkRaw);
    if (walkRaw <= 0) {
      shadow(g, 185, 44, 0.44);
      const bob = t > 2.65 && t < 3.1 ? Math.sin(clamp01((t - 2.65) / 0.45) * Math.PI) * 8 : 0;
      const mo: FrontOpts = {
        mode: "stand", facing: 1, look: 0.8, seed, expr: t > 2.65 ? "grin" : face,
        arms: (t > 0.5 && t < 1.5 ? "present" : "hang") as ArmPose, blink: (t % 2.7) < 0.12 ? 1 : 0,
        headTilt: Math.sin(t * 1.9 + 1) * 1.5,
      };
      drawChar(g, (p) => bodyFront(p, me, mo), 185, FEET - bob);
    } else if (walkRaw < 1) {
      const x = lerp(185, 646, walk);
      const alpha = 1 - smooth((walkRaw - 0.72) / 0.28);
      const stepBob = Math.abs(Math.sin(walkRaw * Math.PI * 6)) * 10;
      shadow(g, x, 42 * lerp(1, 0.85, walk), 0.42 * alpha);
      const so: SideOpts = { mode: "march", phase: t * 1.75, seed, expr: "grin", stride: 0.82, stomp: 0.34 };
      drawChar(g, (p) => bodySide(p, me, so), x, FEET - stepBob, K * lerp(1, 0.88, walk), alpha);
    }

    // Ticket arc
    const tName = name || "Khán giả";
    if (t > 0.4 && t < 3.55) {
      const give = smooth((t - 0.55) / 0.78), ret = smooth((t - 2.72) / 0.58);
      const x = lerp(lerp(262, 372, give), 262, ret);
      const y = lerp(lerp(500, 418, give), 520, ret) - Math.sin(give * Math.PI) * 24;
      const a = 1 - smooth((t - 3.15) / 0.4);
      g.save(); g.globalAlpha = a; ticket(g, x, y, lerp(-0.14, 0.1, give), tName, clamp01((t - 2.15) / 0.32)); g.restore();
    }
    bubble(g, 470, 206, "Mời vào!", smooth((t - 2.75) / 0.28) * (1 - smooth((t - 4.55) / 0.3)));

    // Floating golden dust sparkles near open doorway
    if (open > 0.15) {
      g.save();
      for (let i = 0; i < 12; i++) {
        const px = 420 + ((i * 67) % 240) + Math.sin(t * 1.8 + i) * 14;
        const py = 740 - ((t * 48 + i * 37) % 340);
        g.fillStyle = `rgba(255, 240, 195, ${(0.55 * open * (0.5 + 0.5 * Math.sin(t * 4 + i))).toFixed(3)})`;
        g.beginPath(); g.arc(px, py, 2 + (i % 3), 0, Math.PI * 2); g.fill();
      }
      g.restore();
    }
    g.restore();

    // Fade in / out
    const fade = Math.max(1 - smooth(t / 0.45), smooth((t - 5.6) / 0.6));
    if (fade > 0) { g.fillStyle = `rgba(10,10,11,${fade})`; g.fillRect(0, 0, W, H); }
    if (t >= GATE_SECS || done) { done = true; resolveFn(); return; }
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return { finished, skip() { done = true; cancelAnimationFrame(raf); resolveFn(); }, elapsed: () => (performance.now() - t0) / 1000 };
}
