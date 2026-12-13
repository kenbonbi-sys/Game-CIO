// A player's look (shared/looks.js) -> the film's toon Outfit, and a 2D drawing of it for phones and the dashboard.
import { Pen, bodyFront, mix, INK, type Outfit, type FrontOpts, type Expr, type Build } from "../engine/toon";
import { SKIN_TONES, cleanLook } from "../../shared/looks.js";

export type Look = ReturnType<typeof cleanLook>;

const lighter = (c: string, t = 0.42) => mix(c, "#ffffff", t);

export function lookToOutfit(raw: Partial<Look> | null | undefined): Outfit {
  const l = cleanLook(raw);
  const o: Outfit = {
    jacket: l.topColor,
    pants: l.bottom === "pants" ? l.bottomColor : mix(l.bottomColor, INK, 0.2),
    boots: l.shoes,
    skin: SKIN_TONES[l.skin],
    hat: l.hair,
    hair: l.hairColor,
    build: l.build as Build,
  };
  if (l.hair === "cap") o.cap = l.hairColor;
  if (l.top === "shirt") o.collar = lighter(l.topColor);
  if (l.top === "polo") { o.collar = lighter(l.topColor, 0.3); o.buttons = "none"; }
  if (l.top === "tee") o.buttons = "none";
  if (l.top === "blazer") o.under = l.topColor === "#f4f1ea" ? "#2f3442" : "#f6f4ef";
  if (l.bottom === "skirt") o.skirt = l.bottomColor;
  if (l.acc === "tie") { o.tie = l.topColor === "#e0533d" ? "#2f3442" : "#9b2f3a"; if (!o.collar && !o.under) o.collar = lighter(l.topColor); }
  if (l.acc === "lanyard") o.lanyard = "#e0533d";
  if (["bowtie", "scarf", "headphones", "bag", "camera", "popcorn", "medal"].includes(l.acc)) {
    o.acc = l.acc as Outfit["acc"];
  }
  if (l.glasses === "3d") o.glasses = "3d";
  else if (l.glasses === "round" || (l.glasses as unknown) === true) o.glasses = INK;
  return o;
}

export const lookSeed = (l: Partial<Look> | null | undefined) => cleanLook(l).head * 3 + 1;
export const lookExpr = (l: Partial<Look> | null | undefined) => cleanLook(l).face as Expr;

// Framing boxes in the design space (600 x 1000, soles at y = 975).
const CROPS = {
  full: { x: 40, y: 120, w: 520, h: 870 }, // whole body (wardrobe mirror, body build)
  bust: { x: 120, y: 90, w: 360, h: 430 }, // head and shoulders (seat map)
  portrait: { x: 135, y: 150, w: 330, h: 352 }, // head and shoulders, close (ticket)
  head: { x: 130, y: 140, w: 340, h: 340 }, // hair, glasses, head shape
  face: { x: 185, y: 195, w: 230, h: 230 }, // expression
  torso: { x: 150, y: 380, w: 300, h: 300 }, // tops, tie, lanyard
  legs: { x: 135, y: 640, w: 340, h: 340 }, // trousers, skirt, shoes
};
export type Crop = keyof typeof CROPS;

/**
 * Draw a character into a 2D canvas. `crop` picks which part of the body fills it: "full" the whole body, "bust" head
 * and shoulders, and closer frames for the wardrobe thumbnails. The canvas keeps its own size; the drawing is scaled into it.
 */
export function drawAvatar(cv: HTMLCanvasElement, look: Partial<Look> | null | undefined, opts: FrontOpts = {}, crop: Crop = "full") {
  const g = cv.getContext("2d")!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, cv.width, cv.height);
  const box = CROPS[crop];
  const k = Math.min(cv.width / box.w, cv.height / box.h);
  const ox = (cv.width - box.w * k) / 2 - box.x * k, oy = (cv.height - box.h * k) / 2 - box.y * k;
  g.setTransform(k, 0, 0, k, ox, oy);
  bodyFront(new Pen(g), lookToOutfit(look), { mode: "stand", expr: lookExpr(look), seed: lookSeed(look), ...opts });
  g.setTransform(1, 0, 0, 1, 0, 0);
}
