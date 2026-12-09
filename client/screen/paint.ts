// Hand-painted canvas textures for the cinema, in the same manner as the film's paint.ts (jittered tiles, ink lines,
// Be Vietnam Pro / Baloo 2 text). Everything is drawn once and cached by key (kit.ctex).
import * as THREE from "three";
import { ctex, jit } from "../engine/kit";
import { UI_FONT, TITLE_FONT } from "../common/net";

const INK = "#241726";

/** cinema carpet: rich dark obsidian-wine weave with Art-Deco crimson diamonds and warm gold thread flecks */
export const carpetTex = () => ctex("cine_carpet_v2", 512, 512, (g, r) => {
  g.fillStyle = "#221b20"; g.fillRect(0, 0, 512, 512);
  // subtle woven horizontal warp
  for (let y = 0; y < 512; y += 4) {
    g.fillStyle = y % 8 ? "rgba(255,220,200,0.025)" : "rgba(0,0,0,0.12)";
    g.fillRect(0, y, 512, 2);
  }
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    const cx = i * 64 + (j % 2) * 32, cy = j * 64;
    // outer muted burgundy diamond
    g.fillStyle = jit(r, "#3f1c28", 0.07, 3, 0.08);
    g.beginPath(); g.moveTo(cx, cy - 24); g.lineTo(cx + 24, cy); g.lineTo(cx, cy + 24); g.lineTo(cx - 24, cy); g.closePath(); g.fill();
    // fine gold inner diamond stitch
    g.strokeStyle = "rgba(226,178,90,0.34)"; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(cx, cy - 14); g.lineTo(cx + 14, cy); g.lineTo(cx, cy + 14); g.lineTo(cx - 14, cy); g.closePath(); g.stroke();
    // gold center fleck
    g.fillStyle = "rgba(242,198,108,0.58)"; g.beginPath(); g.arc(cx, cy, 3.0, 0, Math.PI * 2); g.fill();
  }
  for (let n = 0; n < 2000; n++) {
    g.fillStyle = r() < 0.5 ? "rgba(12,6,12,0.24)" : "rgba(255,225,205,0.055)";
    g.fillRect(r() * 512, r() * 512, 2, 2);
  }
});

/** red velvet for the main curtain and seats: rich vertical pile ribs, warm sheen, micro-grain */
export const velvetTex = (key: string, base: string) => ctex(`${key}_v2`, 512, 512, (g, r) => {
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 4) {
    g.fillStyle = jit(r, base, 0.08, 2, 0.07);
    g.globalAlpha = 0.6; g.fillRect(x, 0, 3 + r() * 3, 512);
  }
  // soft theatrical sheen waves across folds
  g.globalAlpha = 1;
  for (let i = 0; i < 6; i++) {
    const x = i * (512 / 6) + 28;
    const gr = g.createLinearGradient(x - 24, 0, x + 24, 0);
    gr.addColorStop(0, "rgba(0,0,0,0)");
    gr.addColorStop(0.5, "rgba(255,215,205,0.08)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(x - 24, 0, 48, 512);
  }
  const sh = g.createLinearGradient(0, 0, 0, 512);
  sh.addColorStop(0, "rgba(255,235,215,0.07)"); sh.addColorStop(0.55, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,0,0,0.22)");
  g.fillStyle = sh; g.fillRect(0, 0, 512, 512);
  for (let n = 0; n < 1600; n++) { g.fillStyle = "rgba(0,0,0,0.12)"; g.fillRect(r() * 512, r() * 512, 1, 3); }
});

/** acoustic fabric wall panels with recessed framing and Art-Deco brushed brass pin-stripes */
export const wallPanelTex = () => ctex("cine_wall_v2", 512, 512, (g, r) => {
  g.fillStyle = "#1a181e"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++) {
    const x0 = i * 128;
    const panelCol = jit(r, i % 2 ? "#25222a" : "#1f1d24", 0.04, 2, 0.06);
    g.fillStyle = panelCol;
    g.fillRect(x0 + 8, 8, 112, 496);
    // subtle recessed highlight + dark molding shadow
    g.strokeStyle = "rgba(0,0,0,0.68)"; g.lineWidth = 4; g.strokeRect(x0 + 8, 8, 112, 496);
    g.strokeStyle = "rgba(255,230,200,0.045)"; g.lineWidth = 2; g.strokeRect(x0 + 13, 13, 102, 486);
    // vertical acoustic fabric pleating
    for (let k = 0; k < 16; k++) {
      g.strokeStyle = k % 2 ? "rgba(255,245,235,0.032)" : "rgba(0,0,0,0.16)";
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(x0 + 16 + k * 6.2, 16); g.lineTo(x0 + 16 + k * 6.2, 496); g.stroke();
    }
  }
  // brushed brass divider strips
  for (let i = 0; i <= 4; i++) {
    g.fillStyle = "rgba(218,174,88,0.62)"; g.fillRect(i * 128 - 1.5, 0, 3, 512);
    g.fillStyle = "rgba(255,236,184,0.28)"; g.fillRect(i * 128 - 0.5, 0, 1, 512);
  }
  // horizontal brass chair-rail accent
  g.fillStyle = "rgba(214,170,84,0.28)"; g.fillRect(0, 382, 512, 4);
  g.fillStyle = "rgba(0,0,0,0.5)"; g.fillRect(0, 386, 512, 4);
});

/** dark mahogany acoustic wing doors (fixes bleached-white door issue; textured so tinting preserves wood hue) */
export const wingDoorTex = () => ctex("cine_wingdoor_v2", 512, 1024, (g, r) => {
  // rich dark walnut-mahogany base
  g.fillStyle = "#482b20"; g.fillRect(0, 0, 512, 1024);
  // wood grain streaks
  for (let x = 0; x < 512; x += 6) {
    g.fillStyle = jit(r, "#482b20", 0.08, 3, 0.08);
    g.globalAlpha = 0.5; g.fillRect(x, 0, 4 + r() * 4, 1024);
  }
  g.globalAlpha = 1;
  // subtle vertical sheen gradient
  const gr = g.createLinearGradient(0, 0, 512, 0);
  gr.addColorStop(0, "rgba(0,0,0,0.25)"); gr.addColorStop(0.5, "rgba(255,220,185,0.06)"); gr.addColorStop(1, "rgba(0,0,0,0.25)");
  g.fillStyle = gr; g.fillRect(0, 0, 512, 1024);

  // two sculpted inset theatrical panels (upper & lower)
  const panel = (y: number, h: number) => {
    g.fillStyle = "#392017"; g.fillRect(58, y, 396, h);
    g.fillStyle = "#533225"; g.fillRect(72, y + 14, 368, h - 28);
    g.strokeStyle = INK; g.lineWidth = 6; g.strokeRect(58, y, 396, h);
    g.strokeStyle = "rgba(226,178,90,0.55)"; g.lineWidth = 4; g.strokeRect(72, y + 14, 368, h - 28);
  };
  panel(68, 430);
  panel(548, 330);

  // brushed brass kickplate along bottom
  const brass = g.createLinearGradient(0, 916, 512, 1024);
  brass.addColorStop(0, "#a87d36"); brass.addColorStop(0.5, "#dfc074"); brass.addColorStop(1, "#9a702d");
  g.fillStyle = brass; g.fillRect(24, 922, 464, 88);
  g.strokeStyle = INK; g.lineWidth = 5; g.strokeRect(24, 922, 464, 88);

  // outer ink border & brass trim
  g.strokeStyle = INK; g.lineWidth = 10; g.strokeRect(5, 5, 502, 1014);
  g.strokeStyle = "rgba(218,174,88,0.4)"; g.lineWidth = 3; g.strokeRect(20, 20, 472, 984);
}, false);

/** stylized projection booth window on the back wall (replaces flat pale-blue placeholder box) */
export const boothTex = () => ctex("cine_booth_v2", 512, 256, (g) => {
  // dark steel housing
  g.fillStyle = "#141418"; g.fillRect(0, 0, 512, 256);
  // smoked glass viewport with subtle diagonal glare
  const glass = g.createLinearGradient(0, 0, 512, 256);
  glass.addColorStop(0, "#1c2433"); glass.addColorStop(0.45, "#243045"); glass.addColorStop(1, "#121822");
  g.fillStyle = glass; g.fillRect(18, 18, 476, 220);
  g.fillStyle = "rgba(180, 215, 255, 0.08)";
  g.beginPath(); g.moveTo(60, 18); g.lineTo(155, 18); g.lineTo(80, 238); g.lineTo(18, 238); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(195, 18); g.lineTo(235, 18); g.lineTo(160, 238); g.lineTo(120, 238); g.closePath(); g.fill();

  // central cinema projector lens porthole
  g.fillStyle = "#0e1014"; g.strokeStyle = "#d6a64e"; g.lineWidth = 8;
  g.beginPath(); g.arc(256, 128, 66, 0, Math.PI * 2); g.fill(); g.stroke();
  const lens = g.createRadialGradient(246, 118, 6, 256, 128, 54);
  lens.addColorStop(0, "#fff8e8"); lens.addColorStop(0.32, "#cfe6ff"); lens.addColorStop(0.72, "#466899"); lens.addColorStop(1, "#121a28");
  g.fillStyle = lens; g.beginPath(); g.arc(256, 128, 52, 0, Math.PI * 2); g.fill();
  // lens aperture rings
  g.strokeStyle = "rgba(255,255,255,0.45)"; g.lineWidth = 3;
  g.beginPath(); g.arc(256, 128, 30, 0, Math.PI * 2); g.stroke();

  // secondary observation pane & warm console glow on left/right
  g.fillStyle = "rgba(255, 195, 110, 0.2)"; g.fillRect(42, 160, 110, 56);
  g.fillStyle = "#52d98a"; g.beginPath(); g.arc(430, 62, 7, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#f2c14e"; g.beginPath(); g.arc(454, 62, 7, 0, Math.PI * 2); g.fill();

  // ornate gold outer frame & ink outline
  g.strokeStyle = "#d6a64e"; g.lineWidth = 14; g.strokeRect(10, 10, 492, 236);
  g.strokeStyle = INK; g.lineWidth = 6; g.strokeRect(3, 3, 506, 250);
}, false);

/** stage boards: rich varnished oak planks with warm stage-light polish */
export const stageWoodTex = () => ctex("cine_stage_v2", 1024, 512, (g, r) => {
  const cols = ["#6a4731", "#734e35", "#603f2b", "#7a5338"];
  for (let row = 0; row < 8; row++) {
    let x = -r() * 300;
    while (x < 1024) {
      const w = 220 + r() * 260;
      g.fillStyle = jit(r, cols[Math.floor(r() * 4)], 0.045, 2, 0.06); g.fillRect(x, row * 64, w, 64);
      g.strokeStyle = "rgba(30,15,8,0.18)"; g.lineWidth = 1.5;
      for (let k = 0; k < 3; k++) {
        const y = row * 64 + 12 + k * 18 + r() * 6;
        g.beginPath(); g.moveTo(x + 6, y); g.bezierCurveTo(x + w * 0.3, y + 4, x + w * 0.6, y - 4, x + w - 6, y + 2); g.stroke();
      }
      g.fillStyle = "rgba(255,232,200,0.05)"; g.fillRect(x + 4, row * 64 + 4, w - 8, 8);
      g.fillStyle = "rgba(18,8,4,0.48)"; g.fillRect(x, row * 64, 3, 64);
      x += w;
    }
    g.fillStyle = "rgba(18,8,4,0.48)"; g.fillRect(0, row * 64, 1024, 3);
  }
});

/** high-res scalloped border (valance) hanging in front of the curtain, with braided gold fringe & tassels; smooth alpha */
export const valanceTex = () => ctex("cine_valance_v2", 2048, 512, (g, r) => {
  g.clearRect(0, 0, 2048, 512);
  const n = 7, w = 2048 / n;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(2048, 0); g.lineTo(2048, 224);
  for (let i = n - 1; i >= 0; i--) g.quadraticCurveTo(i * w + w / 2, 430, i * w, 224);
  g.closePath();
  g.fillStyle = "#941c31"; g.fill();
  g.save(); g.clip();
  for (let x = 0; x < 2048; x += 8) {
    g.fillStyle = jit(r, "#941c31", 0.08, 2, 0.06);
    g.globalAlpha = 0.58; g.fillRect(x, 0, 5, 512);
  }
  g.globalAlpha = 1;
  for (let i = 0; i < n; i++) {
    const gr = g.createRadialGradient(i * w + w / 2, 70, 20, i * w + w / 2, 110, w * 0.78);
    gr.addColorStop(0, "rgba(255,235,220,0.12)"); gr.addColorStop(0.6, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,0.34)");
    g.fillStyle = gr; g.fillRect(i * w, 0, w, 512);
    // radial pleat shadow ribs inside each swag
    for (let k = -3; k <= 3; k++) {
      g.strokeStyle = "rgba(40,6,14,0.22)"; g.lineWidth = 5;
      g.beginPath(); g.moveTo(i * w + w / 2 + k * 28, 24); g.quadraticCurveTo(i * w + w / 2 + k * 36, 200, i * w + w / 2 + k * 22, 340); g.stroke();
    }
  }
  g.restore();

  // double gold braided fringe along scallops
  g.lineJoin = "round"; g.lineCap = "round";
  g.strokeStyle = INK; g.lineWidth = 30;
  g.beginPath(); g.moveTo(2048, 224);
  for (let i = n - 1; i >= 0; i--) g.quadraticCurveTo(i * w + w / 2, 430, i * w, 224);
  g.stroke();

  g.strokeStyle = "#e6b85c"; g.lineWidth = 18; g.stroke();
  g.strokeStyle = "#fff0be"; g.lineWidth = 4; g.stroke();

  // gold tassels hanging between each swag
  for (let i = 1; i < n; i++) {
    const tx = i * w, ty = 236;
    g.fillStyle = "#e6b85c"; g.strokeStyle = INK; g.lineWidth = 5;
    g.beginPath(); g.arc(tx, ty, 14, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(tx - 10, ty + 14); g.lineTo(tx + 10, ty + 14); g.lineTo(tx + 17, ty + 62); g.lineTo(tx - 17, ty + 62); g.closePath(); g.fill(); g.stroke();
  }

  // top gold header rail
  g.fillStyle = "#e6b85c"; g.fillRect(0, 0, 2048, 32);
  g.fillStyle = "#fff0be"; g.fillRect(0, 6, 2048, 6);
  g.fillStyle = INK; g.fillRect(0, 32, 2048, 7);
}, false);

/** Art-Deco fluted proscenium surround */
export const prosceniumTex = () => ctex("cine_prosc_v2", 512, 512, (g, r) => {
  g.fillStyle = "#18161c"; g.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 32) {
    g.fillStyle = x % 64 ? "#211e26" : "#1a171f";
    g.fillRect(x + 2, 0, 28, 512);
    g.fillStyle = "rgba(255,232,190,0.035)"; g.fillRect(x + 4, 0, 4, 512);
    g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(x + 28, 0, 4, 512);
  }
  for (let n = 0; n < 70; n++) {
    g.fillStyle = jit(r, "#221e28", 0.06, 2, 0.06);
    g.globalAlpha = 0.25; g.beginPath(); g.ellipse(r() * 512, r() * 512, 36, 26, 0, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
});

/** gilded "38%" proscenium crest medallion centered above the stage opening */
export const crestTex = () => ctex("cine_crest_v1", 512, 256, (g) => {
  g.clearRect(0, 0, 512, 256);
  // Art-Deco winged plaque
  g.fillStyle = "#241726";
  g.beginPath(); g.roundRect(64, 34, 384, 188, 94); g.fill();
  const gold = g.createLinearGradient(0, 30, 0, 226);
  gold.addColorStop(0, "#fae09e"); gold.addColorStop(0.5, "#d8a547"); gold.addColorStop(1, "#9a6c24");
  g.fillStyle = gold;
  g.strokeStyle = INK; g.lineWidth = 10;
  g.beginPath(); g.roundRect(74, 44, 364, 168, 84); g.fill(); g.stroke();

  g.fillStyle = "#1c1520";
  g.beginPath(); g.roundRect(92, 62, 328, 132, 66); g.fill(); g.stroke();

  g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  g.font = `800 104px ${TITLE_FONT}`;
  g.lineWidth = 14; g.strokeStyle = "#0e0a10"; g.strokeText("38%", 256, 134);
  g.fillStyle = "#fff4d6"; g.fillText("38%", 256, 134);
}, false);

/** row letter plaques at the aisle end of each row */
export const rowPlateTex = (letter: string) => ctex(`cine_row_${letter}_v2`, 128, 128, (g) => {
  g.clearRect(0, 0, 128, 128);
  const gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, "#f5d482"); gr.addColorStop(1, "#c48f38");
  g.fillStyle = gr; g.beginPath(); g.arc(64, 64, 54, 0, Math.PI * 2); g.fill();
  g.lineWidth = 9; g.strokeStyle = INK; g.stroke();
  g.fillStyle = INK; g.font = `800 72px ${TITLE_FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(letter, 64, 69);
}, false);

/** the EXIT sign over the wing & back doors */
export const exitTex = () => ctex("cine_exit_v2", 256, 96, (g) => {
  g.fillStyle = "#177d4f"; g.fillRect(0, 0, 256, 96);
  g.strokeStyle = "#0a3622"; g.lineWidth = 8; g.strokeRect(4, 4, 248, 88);
  g.fillStyle = "#eafff4"; g.font = `800 48px ${TITLE_FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("LỐI RA", 128, 52);
}, false);

/** the film's key art (public/img/poster.jpg); loaded once at boot, the drawn title card is the fallback */
let posterImg: HTMLImageElement | null = null;
export const loadPoster = (src = "/img/poster.jpg") => new Promise<void>((resolve) => {
  const img = new Image();
  img.onload = () => { posterImg = img; resolve(); };
  img.onerror = () => resolve();
  img.src = src;
});

/** poster on the cinema screen before / after the film */
export type PosterKind = "soon" | "title" | "end";
export const posterTex = (kind: PosterKind, sub = "") => ctex(`cine_poster_${kind}_${sub}_${posterImg ? "art" : "card"}_v2`, 1920, 1080, (g, r) => {
  if (posterImg && kind !== "end") {
    g.drawImage(posterImg, 0, 0, 1920, 1080);
    if (kind === "soon") {
      g.save(); g.translate(1690, 120); g.rotate(0.06);
      g.fillStyle = "#e0533d"; g.strokeStyle = INK; g.lineWidth = 8;
      g.beginPath(); g.roundRect(-170, -52, 340, 104, 22); g.fill(); g.stroke();
      g.font = `800 58px ${TITLE_FONT}`; g.lineWidth = 9; g.strokeText("SẮP CHIẾU", 0, 4); g.fillStyle = "#fff8ea"; g.fillText("SẮP CHIẾU", 0, 4);
      g.restore();
    }
    return;
  }
  // Warm cinema end-slate / fallback poster (never a pure black void)
  const bg = g.createRadialGradient(960, 490, 90, 960, 540, 1180);
  bg.addColorStop(0, kind === "end" ? "#3c1a27" : "#2b2530");
  bg.addColorStop(0.6, "#1b141d");
  bg.addColorStop(1, "#0d0a10");
  g.fillStyle = bg; g.fillRect(0, 0, 1920, 1080);
  // golden cinema starburst rays for end screen
  if (kind === "end") {
    g.save(); g.translate(960, 520);
    for (let i = 0; i < 16; i++) {
      g.rotate(Math.PI / 8);
      g.fillStyle = "rgba(242, 193, 78, 0.045)";
      g.beginPath(); g.moveTo(0, 0); g.lineTo(-42, -1200); g.lineTo(42, -1200); g.closePath(); g.fill();
    }
    g.restore();
  }
  for (let n = 0; n < 180; n++) {
    g.fillStyle = `rgba(255,244,218,${0.03 + r() * 0.06})`;
    g.beginPath(); g.arc(r() * 1920, r() * 1080, 1.2 + r() * 3.2, 0, 7); g.fill();
  }
  g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  const outline = (text: string, x: number, y: number, size: number, fill: string, stroke = 0.12) => {
    g.font = `800 ${size}px ${TITLE_FONT}`;
    g.lineWidth = size * stroke; g.strokeStyle = INK; g.strokeText(text, x, y);
    g.fillStyle = fill; g.fillText(text, x, y);
  };
  if (kind === "end") {
    outline("38%", 960, 410, 290, "#fff8ea", 0.08);
    g.font = `800 58px ${UI_FONT}`; g.fillStyle = "#f2c14e";
    g.fillText(sub || "CẢM ƠN CẢ NHÀ ĐÃ CÙNG XEM", 960, 650);
    return;
  }
  g.font = `700 54px ${UI_FONT}`; g.fillStyle = "rgba(255,248,234,0.85)";
  g.fillText(kind === "soon" ? "SẮP CHIẾU" : "CIO TEAM DAY · PHIM TÌNH HUỐNG TƯƠNG TÁC", 960, 250);
  g.save(); g.translate(960, 540); g.rotate(-0.03);
  g.font = `800 420px ${TITLE_FONT}`; g.fillStyle = INK; g.fillText("38%", 26, 26);
  outline("38%", 0, 0, 420, "#fff8ea", 0.07);
  g.restore();
  g.font = `700 46px ${UI_FONT}`; g.fillStyle = "rgba(255,248,234,0.8)";
  g.fillText("Một con số khảo sát bị lộ sai lúc, sai chỗ.", 960, 840);
  [["#E0533D", 860], ["#F2C14E", 960], ["#2B8A8F", 1060]].forEach(([c, x]) => {
    g.fillStyle = c as string; g.beginPath(); g.arc(x as number, 940, 18, 0, 7); g.fill(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
  });
}, false);

/** soft round light pool (additive): warm spotlight pool on stage floor and subtle wall sconce halos */
export const poolTex = () => ctex("cine_pool_v2", 256, 256, (g) => {
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, "rgba(255,248,224,1)");
  gr.addColorStop(0.32, "rgba(255,238,196,0.78)");
  gr.addColorStop(0.62, "rgba(255,222,162,0.34)");
  gr.addColorStop(0.84, "rgba(255,208,136,0.09)");
  gr.addColorStop(1, "rgba(255,200,120,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
}, false);

/** vertical double-cone sconce light splash painted onto the theater wall behind each sconce (feathered to 0 inside quad) */
export const sconceHaloTex = () => ctex("cine_sconce_halo_v2", 256, 512, (g) => {
  g.clearRect(0, 0, 256, 512);
  // elliptical radial glow horizontally bounded well inside [0..256] so zero quad border ever appears
  const glow = (cy: number, rx: number, ry: number, a0: number) => {
    g.save();
    g.translate(128, cy);
    g.scale(rx / 100, ry / 100);
    const gr = g.createRadialGradient(0, 0, 4, 0, 0, 100);
    gr.addColorStop(0, `rgba(255, 224, 152, ${a0})`);
    gr.addColorStop(0.45, `rgba(255, 194, 108, ${(a0 * 0.36).toFixed(3)})`);
    gr.addColorStop(0.8, `rgba(255, 176, 88, ${(a0 * 0.08).toFixed(3)})`);
    gr.addColorStop(1, "rgba(255, 170, 80, 0)");
    g.fillStyle = gr;
    g.beginPath(); g.arc(0, 0, 100, 0, Math.PI * 2); g.fill();
    g.restore();
  };
  glow(155, 108, 145, 0.78);
  glow(355, 102, 140, 0.66);
}, false);

export const untoned = (t: THREE.Texture) => t;
