// Hand-painted canvas textures for the cinema, in the same manner as the film's paint.ts (jittered tiles, ink lines,
// Be Vietnam Pro / Baloo 2 text). Everything is drawn once and cached by key (kit.ctex).
import * as THREE from "three";
import { ctex, jit } from "../engine/kit";
import { UI_FONT, TITLE_FONT } from "../common/net";

const INK = "#241726";

/** cinema carpet: deep wine with a small diamond repeat and gold flecks */
export const carpetTex = () => ctex("cine_carpet", 512, 512, (g, r) => {
  g.fillStyle = "#151416"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    const cx = i * 64 + (j % 2) * 32, cy = j * 64;
    g.fillStyle = jit(r, "#2a1a1e", 0.06, 3, 0.08);
    g.beginPath(); g.moveTo(cx, cy - 22); g.lineTo(cx + 22, cy); g.lineTo(cx, cy + 22); g.lineTo(cx - 22, cy); g.closePath(); g.fill();
    g.fillStyle = "rgba(226,178,90,0.4)"; g.beginPath(); g.arc(cx, cy, 3.2, 0, Math.PI * 2); g.fill();
  }
  for (let n = 0; n < 1800; n++) { g.fillStyle = r() < 0.5 ? "rgba(20,5,12,0.25)" : "rgba(255,220,200,0.06)"; g.fillRect(r() * 512, r() * 512, 2, 2); }
});

/** red velvet for the main curtain: vertical pile stripes, soft sheen */
export const velvetTex = (key: string, base: string) => ctex(key, 512, 512, (g, r) => {
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 4) {
    g.fillStyle = jit(r, base, 0.07, 2, 0.06);
    g.globalAlpha = 0.55; g.fillRect(x, 0, 3 + r() * 3, 512);
  }
  g.globalAlpha = 1;
  const sh = g.createLinearGradient(0, 0, 0, 512);
  sh.addColorStop(0, "rgba(255,255,255,0.05)"); sh.addColorStop(0.5, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,0,0,0.12)");
  g.fillStyle = sh; g.fillRect(0, 0, 512, 512);
  for (let n = 0; n < 1400; n++) { g.fillStyle = "rgba(0,0,0,0.12)"; g.fillRect(r() * 512, r() * 512, 1, 3); }
});

/** fabric wall panels with a gold pin-stripe (side walls) */
export const wallPanelTex = () => ctex("cine_wall", 512, 512, (g, r) => {
  g.fillStyle = "#1b1b1e"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++) {
    g.fillStyle = jit(r, i % 2 ? "#202023" : "#1a1a1d", 0.04, 2, 0.06);
    g.fillRect(i * 128 + 6, 6, 116, 500);
    g.strokeStyle = "rgba(0,0,0,0.6)"; g.lineWidth = 4; g.strokeRect(i * 128 + 6, 6, 116, 500);
    for (let k = 0; k < 18; k++) { g.strokeStyle = "rgba(255,255,255,0.03)"; g.lineWidth = 2; g.beginPath(); g.moveTo(i * 128 + 12 + k * 6, 10); g.lineTo(i * 128 + 12 + k * 6, 502); g.stroke(); }
  }
  g.fillStyle = "rgba(214,170,84,0.65)"; for (let i = 0; i <= 4; i++) g.fillRect(i * 128 - 1, 0, 2, 512);
});

/** stage boards: dark stained oak */
export const stageWoodTex = () => ctex("cine_stage", 1024, 512, (g, r) => {
  const cols = ["#5e3f2c", "#674630", "#573a28", "#6e4b33"];
  for (let row = 0; row < 8; row++) {
    let x = -r() * 300;
    while (x < 1024) {
      const w = 220 + r() * 260;
      g.fillStyle = jit(r, cols[Math.floor(r() * 4)], 0.04, 2, 0.06); g.fillRect(x, row * 64, w, 64);
      g.strokeStyle = "rgba(30,15,8,0.18)"; g.lineWidth = 1.5;
      for (let k = 0; k < 3; k++) { const y = row * 64 + 12 + k * 18 + r() * 6; g.beginPath(); g.moveTo(x + 6, y); g.bezierCurveTo(x + w * 0.3, y + 4, x + w * 0.6, y - 4, x + w - 6, y + 2); g.stroke(); }
      g.fillStyle = "rgba(20,10,5,0.45)"; g.fillRect(x, row * 64, 3, 64);
      x += w;
    }
    g.fillStyle = "rgba(20,10,5,0.45)"; g.fillRect(0, row * 64, 1024, 3);
  }
});

/** the scalloped border (valance) hanging in front of the curtain, with a gold fringe; alpha cut-out */
export const valanceTex = () => ctex("cine_valance", 1024, 256, (g, r) => {
  g.clearRect(0, 0, 1024, 256);
  const n = 7, w = 1024 / n;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(1024, 0); g.lineTo(1024, 120);
  for (let i = n - 1; i >= 0; i--) g.quadraticCurveTo(i * w + w / 2, 236, i * w, 120);
  g.closePath();
  g.fillStyle = "#8f1d30"; g.fill();
  g.save(); g.clip();
  for (let x = 0; x < 1024; x += 5) { g.fillStyle = jit(r, "#8f1d30", 0.08, 2, 0.06); g.globalAlpha = 0.6; g.fillRect(x, 0, 3, 256); }
  g.globalAlpha = 1;
  for (let i = 0; i < n; i++) { // folds into each swag
    const gr = g.createRadialGradient(i * w + w / 2, 40, 10, i * w + w / 2, 60, w * 0.75);
    gr.addColorStop(0, "rgba(255,255,255,0.08)"); gr.addColorStop(1, "rgba(0,0,0,0.25)");
    g.fillStyle = gr; g.fillRect(i * w, 0, w, 256);
  }
  g.restore();
  // gold fringe along the scallops
  g.strokeStyle = "#e2b25a"; g.lineWidth = 12; g.beginPath(); g.moveTo(1024, 120);
  for (let i = n - 1; i >= 0; i--) g.quadraticCurveTo(i * w + w / 2, 236, i * w, 120);
  g.stroke();
  g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
  g.fillStyle = "#e2b25a"; g.fillRect(0, 0, 1024, 18); g.fillStyle = INK; g.fillRect(0, 18, 1024, 3);
}, false);

/** gold-trimmed proscenium face */
export const prosceniumTex = () => ctex("cine_prosc", 512, 512, (g, r) => {
  g.fillStyle = "#161618"; g.fillRect(0, 0, 512, 512);
  for (let n = 0; n < 60; n++) { g.fillStyle = jit(r, "#161618", 0.05, 2, 0.06); g.globalAlpha = 0.4; g.beginPath(); g.ellipse(r() * 512, r() * 512, 40, 30, 0, 0, 7); g.fill(); }
  g.globalAlpha = 1;
});

/** row letter plaques at the aisle end of each row */
export const rowPlateTex = (letter: string) => ctex(`cine_row_${letter}`, 128, 128, (g) => {
  g.fillStyle = "#e2b25a"; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill();
  g.lineWidth = 8; g.strokeStyle = INK; g.stroke();
  g.fillStyle = INK; g.font = `800 76px ${TITLE_FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(letter, 64, 70);
}, false);

/** the EXIT sign over the back door */
export const exitTex = () => ctex("cine_exit", 256, 96, (g) => {
  g.fillStyle = "#1f8a5a"; g.fillRect(0, 0, 256, 96);
  g.fillStyle = "#e9fff3"; g.font = `800 52px ${TITLE_FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("LỐI RA", 128, 52);
}, false);

/** the film's key art (public/img/poster.jpg); loaded once at boot, the drawn title card is the fallback */
let posterImg: HTMLImageElement | null = null;
export const loadPoster = (src = "/img/poster.jpg") => new Promise<void>((resolve) => {
  const img = new Image();
  img.onload = () => { posterImg = img; resolve(); };
  img.onerror = () => resolve();
  img.src = src;
});

/** poster on the cinema screen before the film */
export type PosterKind = "soon" | "title" | "end";
export const posterTex = (kind: PosterKind, sub = "") => ctex(`cine_poster_${kind}_${sub}_${posterImg ? "art" : "card"}`, 1920, 1080, (g, r) => {
  if (posterImg && kind !== "end") {
    g.drawImage(posterImg, 0, 0, 1920, 1080);
    if (kind === "soon") { // a "coming soon" sticker in the corner
      g.save(); g.translate(1690, 120); g.rotate(0.06);
      g.fillStyle = "#e0533d"; g.strokeStyle = INK; g.lineWidth = 8;
      g.beginPath(); g.roundRect(-170, -52, 340, 104, 22); g.fill(); g.stroke();
      g.font = `800 58px ${TITLE_FONT}`; g.lineWidth = 9; g.strokeText("SẮP CHIẾU", 0, 4); g.fillStyle = "#fff8ea"; g.fillText("SẮP CHIẾU", 0, 4);
      g.restore();
    }
    return;
  }
  const bg = g.createRadialGradient(960, 540, 80, 960, 540, 1100);
  bg.addColorStop(0, "#262628"); bg.addColorStop(1, "#0c0c0d");
  g.fillStyle = bg; g.fillRect(0, 0, 1920, 1080);
  for (let n = 0; n < 160; n++) { g.fillStyle = `rgba(255,248,234,${0.03 + r() * 0.05})`; g.beginPath(); g.arc(r() * 1920, r() * 1080, 1 + r() * 3, 0, 7); g.fill(); }
  g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  const outline = (text: string, x: number, y: number, size: number, fill: string, stroke = 0.12) => {
    g.font = `800 ${size}px ${TITLE_FONT}`;
    g.lineWidth = size * stroke; g.strokeStyle = INK; g.strokeText(text, x, y);
    g.fillStyle = fill; g.fillText(text, x, y);
  };
  if (kind === "end") {
    outline("HẾT", 960, 430, 300, "#fff8ea");
    if (sub) { g.font = `700 64px ${UI_FONT}`; g.fillStyle = "#f2c14e"; g.fillText(sub, 960, 680); }
    return;
  }
  g.font = `700 54px ${UI_FONT}`; g.fillStyle = "rgba(255,248,234,0.85)";
  g.fillText(kind === "soon" ? "SẮP CHIẾU" : "CIO TEAM DAY · PHIM TÌNH HUỐNG TƯƠNG TÁC", 960, 250);
  g.save(); g.translate(960, 540); g.rotate(-0.03);
  g.font = `800 420px ${TITLE_FONT}`; g.fillStyle = INK; g.fillText("38%", 26, 26); // offset shadow like the film's titles
  outline("38%", 0, 0, 420, "#fff8ea", 0.07);
  g.restore();
  g.font = `700 46px ${UI_FONT}`; g.fillStyle = "rgba(255,248,234,0.8)";
  g.fillText("Một con số khảo sát bị lộ sai lúc, sai chỗ.", 960, 840);
  [["#E0533D", 860], ["#F2C14E", 960], ["#2B8A8F", 1060]].forEach(([c, x]) => {
    g.fillStyle = c as string; g.beginPath(); g.arc(x as number, 940, 18, 0, 7); g.fill(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
  });
}, false);

/** soft round light pool (additive): the spotlight on the stage floor and on the curtain behind the MC */
export const poolTex = () => ctex("cine_pool", 256, 256, (g) => {
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, "rgba(255,246,220,1)"); gr.addColorStop(0.55, "rgba(255,236,196,0.75)"); gr.addColorStop(0.8, "rgba(255,226,170,0.25)"); gr.addColorStop(1, "rgba(255,220,160,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
}, false);

/** the visible beam: bright in the middle, fading to the top and the edges */
export const beamTex = () => ctex("cine_beam", 256, 256, (g) => {
  for (let x = 0; x < 256; x++) {
    const u = Math.abs(x / 255 - 0.5) * 2, a = Math.pow(1 - u, 1.6);
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, `rgba(255,244,214,${0.05 * a})`); gr.addColorStop(1, `rgba(255,244,214,${0.5 * a})`);
    g.fillStyle = gr; g.fillRect(x, 0, 1, 256);
  }
}, false);

export const untoned = (t: THREE.Texture) => t;
