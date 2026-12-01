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
  if (l.glasses) o.glasses = INK;
  return o;
}

export const lookSeed = (l: Partial<Look> | null | undefined) => cleanLook(l).head * 3 + 1;
export const lookExpr = (l: Partial<Look> | null | undefined) => cleanLook(l).face as Expr;

/**
 * Draw a character into a 2D canvas, feet at the bottom. `crop` "full" fits the whole body, "bust" frames head and
 * shoulders (seat map thumbnails). The canvas keeps its own size; the drawing is scaled into it.
 */
export function drawAvatar(cv: HTMLCanvasElement, look: Partial<Look> | null | undefined, opts: FrontOpts = {}, crop: "full" | "bust" = "full") {
  const g = cv.getContext("2d")!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, cv.width, cv.height);
  // design space is 600 x 1000 with soles at y = 975
  const box = crop === "full" ? { x: 40, y: 120, w: 520, h: 870 } : { x: 120, y: 90, w: 360, h: 430 };
  const k = Math.min(cv.width / box.w, cv.height / box.h);
  const ox = (cv.width - box.w * k) / 2 - box.x * k, oy = (cv.height - box.h * k) / 2 - box.y * k;
  g.setTransform(k, 0, 0, k, ox, oy);
  bodyFront(new Pen(g), lookToOutfit(look), { mode: "stand", expr: lookExpr(look), seed: lookSeed(look), ...opts });
  g.setTransform(1, 0, 0, 1, 0, 0);
}
