// What a phone may choose for its character, and how the server cleans what it receives.
// The look is a small JSON object of choices; client/common/avatar.ts turns it into the film's toon Outfit.

export const SKIN_TONES = ["#ffe2c2", "#f5c9a0", "#ecd0b6", "#e8bf98", "#c99067", "#9a6644"];
export const HAIR_STYLES = [
  { id: "hair", label: "Ngắn" },
  { id: "long", label: "Dài" },
  { id: "bun", label: "Búi" },
  { id: "cap", label: "Mũ lưỡi trai" },
];
export const HAIR_COLORS = ["#241d1d", "#3a2722", "#6b4330", "#a0522d", "#d8b065", "#8a8a90", "#e07aa8", "#4a7fd0"];
export const TOPS = [
  { id: "shirt", label: "Sơ mi" },
  { id: "polo", label: "Polo" },
  { id: "tee", label: "Áo thun" },
  { id: "blazer", label: "Vest" },
];
export const TOP_COLORS = ["#86b6e6", "#e0a43a", "#2f6f73", "#5cb87a", "#5d6372", "#e0533d", "#c25a7a", "#7b5ac9", "#f4f1ea", "#2f3442", "#f08a2c", "#f2c14e"];
export const BOTTOMS = [
  { id: "pants", label: "Quần dài" },
  { id: "skirt", label: "Chân váy" },
];
export const BOTTOM_COLORS = ["#34405e", "#3a3f4c", "#1f1f24", "#4a4f63", "#3b5b9a", "#c9b28f", "#6b4a3a", "#c25a7a", "#2f6f73", "#f4f1ea"];
export const SHOE_COLORS = ["#2b2b30", "#5b3b2e", "#f2efe8", "#e0533d", "#86b6e6"];
export const BUILDS = [
  { id: "slim", label: "Mảnh" },
  { id: "adult", label: "Vừa" },
  { id: "stout", label: "Đậm" },
];
export const ACCESSORIES = [
  { id: "none", label: "Không" },
  { id: "tie", label: "Cà vạt" },
  { id: "lanyard", label: "Thẻ nhân viên" },
];
export const FACES = [
  { id: "smile", label: "Cười mỉm" },
  { id: "grin", label: "Cười tươi" },
  { id: "calm", label: "Hiền" },
  { id: "neutral", label: "Tỉnh bơ" },
  { id: "cold", label: "Lạnh lùng" },
  { id: "nervous", label: "Hồi hộp" },
];
export const HEAD_SHAPES = 9;

const pick = (list, v, fallback) => (list.includes(v) ? v : fallback);
const ids = (list) => list.map((x) => x.id);

/** A look the server can trust: every field one of the allowed values. */
export function cleanLook(raw) {
  const l = raw && typeof raw === "object" ? raw : {};
  const skin = Number.isInteger(l.skin) && l.skin >= 0 && l.skin < SKIN_TONES.length ? l.skin : 0;
  const head = Number.isInteger(l.head) && l.head >= 1 && l.head <= HEAD_SHAPES ? l.head : 1;
  return {
    skin,
    head,
    hair: pick(ids(HAIR_STYLES), l.hair, "hair"),
    hairColor: pick(HAIR_COLORS, l.hairColor, HAIR_COLORS[0]),
    top: pick(ids(TOPS), l.top, "shirt"),
    topColor: pick(TOP_COLORS, l.topColor, TOP_COLORS[0]),
    bottom: pick(ids(BOTTOMS), l.bottom, "pants"),
    bottomColor: pick(BOTTOM_COLORS, l.bottomColor, BOTTOM_COLORS[0]),
    shoes: pick(SHOE_COLORS, l.shoes, SHOE_COLORS[0]),
    build: pick(ids(BUILDS), l.build, "adult"),
    acc: pick(ids(ACCESSORIES), l.acc, "none"),
    glasses: l.glasses === true,
    face: pick(ids(FACES), l.face, "smile"),
  };
}

/** A random but tasteful starting look, so nobody walks in as the same default character. */
export function randomLook(rand = Math.random) {
  const any = (list) => list[Math.floor(rand() * list.length)];
  const hair = any(["hair", "hair", "long", "long", "bun", "cap"]);
  return cleanLook({
    skin: Math.floor(rand() * 4),
    head: 1 + Math.floor(rand() * HEAD_SHAPES),
    hair,
    hairColor: any(HAIR_COLORS.slice(0, 5)),
    top: any(ids(TOPS)),
    topColor: any(TOP_COLORS),
    bottom: hair === "long" || hair === "bun" ? any(["pants", "skirt"]) : "pants",
    bottomColor: any(BOTTOM_COLORS.slice(0, 7)),
    shoes: any(SHOE_COLORS.slice(0, 3)),
    build: any(["slim", "adult", "adult", "stout"]),
    acc: any(["none", "none", "lanyard", "tie"]),
    glasses: rand() < 0.3,
    face: any(["smile", "grin", "calm", "neutral"]),
  });
}
