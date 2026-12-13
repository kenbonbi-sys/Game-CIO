// What a phone may choose for its character, and how the server cleans what it receives.
// The look is a small JSON object of choices; client/common/avatar.ts turns it into the film's toon Outfit.

export const GENDERS = [
  { id: "male", label: "Nam" },
  { id: "female", label: "Nữ" },
];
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
  { id: "bowtie", label: "Nơ cổ" },
  { id: "scarf", label: "Khăn quàng" },
  { id: "headphones", label: "Tai nghe" },
  { id: "bag", label: "Túi chéo" },
  { id: "camera", label: "Máy ảnh" },
  { id: "popcorn", label: "Hộp bắp" },
  { id: "medal", label: "Huy chương" },
];
export const GLASSES = [
  { id: "none", label: "Không" },
  { id: "round", label: "Kính cận" },
  { id: "3d", label: "Kính 3D" },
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

/** Where the two genders differ, the choices each one gets (the first is the fallback); other fields are open to both. */
export const BY_GENDER = {
  male: { hair: ["hair", "cap"], bottom: ["pants"], acc: ["none", "tie", "lanyard", "bowtie", "scarf", "headphones", "bag", "camera", "popcorn", "medal"], build: ["adult", "stout"] },
  female: { hair: ["long", "bun"], bottom: ["pants", "skirt"], acc: ["none", "lanyard", "bowtie", "scarf", "headphones", "bag", "camera", "popcorn", "medal"], build: ["slim", "adult"] },
};
/** The options of `list` that `gender` may pick for `field`. */
export const optionsFor = (gender, field, list) => {
  const ok = BY_GENDER[gender]?.[field];
  return ok ? list.filter((o) => ok.includes(o.id)) : list;
};

const pick = (list, v, fallback) => (list.includes(v) ? v : fallback);
const ids = (list) => list.map((x) => x.id);

/** A look the server can trust: every field one of the allowed values. */
export function cleanLook(raw) {
  const l = raw && typeof raw === "object" ? raw : {};
  const skin = Number.isInteger(l.skin) && l.skin >= 0 && l.skin < SKIN_TONES.length ? l.skin : 0;
  const head = Number.isInteger(l.head) && l.head >= 1 && l.head <= HEAD_SHAPES ? l.head : 1;
  const gender = pick(ids(GENDERS), l.gender, l.hair === "long" || l.hair === "bun" || l.bottom === "skirt" ? "female" : "male");
  const only = BY_GENDER[gender];
  return {
    gender,
    skin,
    head,
    hair: pick(only.hair, l.hair, only.hair[0]),
    hairColor: pick(HAIR_COLORS, l.hairColor, HAIR_COLORS[0]),
    top: pick(ids(TOPS), l.top, "shirt"),
    topColor: pick(TOP_COLORS, l.topColor, TOP_COLORS[0]),
    bottom: pick(only.bottom, l.bottom, only.bottom[0]),
    bottomColor: pick(BOTTOM_COLORS, l.bottomColor, BOTTOM_COLORS[0]),
    shoes: pick(SHOE_COLORS, l.shoes, SHOE_COLORS[0]),
    build: pick(only.build, l.build, only.build[0]),
    acc: pick(only.acc, l.acc, only.acc[0]),
    glasses: l.glasses === true ? "round" : pick(ids(GLASSES), l.glasses, "none"),
    face: pick(ids(FACES), l.face, "smile"),
  };
}

/** Picking a gender re-dresses the character: whatever the other gender alone could wear falls back to this one's default. */
export function genderDefaults(look, gender) {
  return cleanLook({ ...cleanLook(look), gender });
}

/** A random but tasteful starting look, so nobody walks in as the same default character. */
export function randomLook(rand = Math.random, gender) {
  const any = (list) => list[Math.floor(rand() * list.length)];
  const g = gender ?? (rand() < 0.5 ? "female" : "male");
  const female = g === "female";
  return cleanLook({
    gender: g,
    skin: Math.floor(rand() * 4),
    head: 1 + Math.floor(rand() * HEAD_SHAPES),
    hair: female ? any(["long", "long", "bun"]) : any(["hair", "hair", "hair", "cap"]),
    hairColor: any(HAIR_COLORS.slice(0, 5)),
    top: any(ids(TOPS)),
    topColor: any(TOP_COLORS),
    bottom: female ? any(["pants", "skirt"]) : "pants",
    bottomColor: any(BOTTOM_COLORS.slice(0, 7)),
    shoes: any(SHOE_COLORS.slice(0, 3)),
    build: female ? any(["slim", "slim", "adult"]) : any(["adult", "adult", "stout"]),
    acc: female
      ? any(["none", "none", "none", "lanyard", "scarf", "headphones", "bag", "camera", "popcorn", "bowtie", "medal"])
      : any(["none", "none", "none", "lanyard", "tie", "bowtie", "scarf", "headphones", "bag", "camera", "popcorn", "medal"]),
    glasses: (() => { const r = rand(); return r < 0.22 ? "round" : r < 0.34 ? "3d" : "none"; })(),
    face: any(["smile", "grin", "calm", "neutral"]),
  });
}
