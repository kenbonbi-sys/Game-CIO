// Geometry + material helpers (from claude-animated-shorts templates/bridge/build.ts + paint.ts, MIT):
// merged static batches, boxes with tiled UVs, cached two-tone Lambert materials, cached canvas textures.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { twoTone } from "./shade";

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const rng = (seed: number) => {
  let s = (seed * 9301 + 49297) % 233280 || 1;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
};
const texCache = new Map<string, THREE.CanvasTexture>();
export const ctex = (key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void, wrap = true) => {
  let t = texCache.get(key);
  if (!t) {
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    let hsh = 7; for (let i = 0; i < key.length; i++) hsh = (hsh * 31 + key.charCodeAt(i)) % 100003;
    draw(cv.getContext("2d")!, rng(hsh + 1));
    t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    texCache.set(key, t);
  }
  return t;
};
const _jc = new THREE.Color(), _hsl = { h: 0, s: 0, l: 0 };
/** per-tile colour jitter -> css hex */
export const jit = (r: () => number, hex: string, dv = 0.08, dh = 4, ds = 0.12) => {
  _jc.set(hex).getHSL(_hsl);
  const k = (a: number) => 1 + (r() * 2 - 1) * a;
  _jc.setHSL((_hsl.h + ((r() * 2 - 1) * dh) / 360 + 1) % 1, Math.min(1, _hsl.s * k(ds)), Math.min(0.97, _hsl.l * k(dv)));
  return "#" + _jc.getHexString();
};

// ---------------- materials ----------------
const mats = new Map<string, THREE.Material>();
/** cached two-tone Lambert (world lighting model, shade.ts) */
export const lam = (key: string, make: () => THREE.MeshLambertMaterialParameters, liftK = 1) => {
  let m = mats.get(key) as THREE.MeshLambertMaterial | undefined;
  if (!m) { m = twoTone(new THREE.MeshLambertMaterial(make()), liftK); mats.set(key, m); }
  return m;
};
/** cached two-tone Phong (soft highlight: glossy table tops, metal) */
export const phong = (key: string, make: () => THREE.MeshPhongMaterialParameters) => {
  let m = mats.get(key) as THREE.MeshPhongMaterial | undefined;
  if (!m) { m = twoTone(new THREE.MeshPhongMaterial(make()), 0.6); mats.set(key, m); }
  return m;
};
/** self-lit (screens, light panels, sky backdrop): colour is set by the caller (tone-map inverted where it matters) */
export const unlit = (key: string, make: () => THREE.MeshBasicMaterialParameters) => {
  let m = mats.get(key) as THREE.MeshBasicMaterial | undefined;
  if (!m) { m = new THREE.MeshBasicMaterial({ fog: false, ...make() }); mats.set(key, m); }
  return m;
};

// ---------------- geometry ----------------
const f32 = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
  const out = new Float32Array(a.count * a.itemSize);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
  return new THREE.Float32BufferAttribute(out, a.itemSize);
};
/** quad a,b,c,d counter-clockwise seen from its front; uv (u0,v0) at a, (u1,v1) at c */
export const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, u1 = 1, v1 = 1, u0 = 0, v0 = 0) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([a, b, c, a, c, d].flatMap((v) => [v.x, v.y, v.z]), 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1], 2));
  g.computeVertexNormals();
  return g;
};
/** axis box; tile = metres per texture repeat (0 = one repeat per face) */
export const boxGeo = (min: THREE.Vector3, max: THREE.Vector3, tile = 0, bottom = true) => {
  const [x0, y0, z0] = [min.x, min.y, min.z], [x1, y1, z1] = [max.x, max.y, max.z];
  const t = (a: number) => (tile ? a / tile : 1);
  const w = x1 - x0, h = y1 - y0, d = z1 - z0;
  const faces = [
    quad(V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1), t(w), t(h)),
    quad(V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0), t(w), t(h)),
    quad(V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0), t(d), t(h)),
    quad(V(x1, y0, z1), V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1), t(d), t(h)),
    quad(V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0), t(w), t(d)),
  ];
  if (bottom) faces.push(quad(V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1), t(w), t(d)));
  return mergeGeometries(faces, false);
};
/** box from centre + size */
export const box = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, tile = 0) =>
  boxGeo(V(cx - sx / 2, cy - sy / 2, cz - sz / 2), V(cx + sx / 2, cy + sy / 2, cz + sz / 2), tile);
/** horizontal quad facing up at height y */
export const quadUp = (x0: number, x1: number, z0: number, z1: number, y: number, tile = 0) => {
  const t = (a: number) => (tile ? a / tile : 1);
  return quad(V(x0, y, z1), V(x1, y, z1), V(x1, y, z0), V(x0, y, z0), t(x1 - x0), t(z1 - z0));
};
/** horizontal quad facing down at height y (ceilings) */
export const quadDown = (x0: number, x1: number, z0: number, z1: number, y: number, tile = 0) => {
  const t = (a: number) => (tile ? a / tile : 1);
  return quad(V(x0, y, z0), V(x1, y, z0), V(x1, y, z1), V(x0, y, z1), t(x1 - x0), t(z1 - z0));
};
export const cyl = (x: number, y0: number, z: number, r: number, h: number, seg = 16, rTop = r) => {
  const g = new THREE.CylinderGeometry(rTop, r, h, seg); g.translate(x, y0 + h / 2, z); return g;
};

export class Batch {
  private g = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(geo: THREE.BufferGeometry, mat: THREE.Material, m?: THREE.Matrix4) {
    const src = geo.index ? geo.toNonIndexed() : geo;
    const x = new THREE.BufferGeometry();
    x.setAttribute("position", f32(src.attributes.position));
    if (src.attributes.normal) x.setAttribute("normal", f32(src.attributes.normal)); else x.computeVertexNormals();
    x.setAttribute("uv", src.attributes.uv ? f32(src.attributes.uv) : new THREE.Float32BufferAttribute(new Float32Array(src.attributes.position.count * 2), 2));
    if (m) x.applyMatrix4(m);
    const l = this.g.get(mat);
    if (l) l.push(x); else this.g.set(mat, [x]);
  }
  build(parent: THREE.Object3D, cast = true) {
    const out: THREE.Mesh[] = [];
    for (const [mat, list] of this.g) {
      const mesh = new THREE.Mesh(mergeGeometries(list, false), mat);
      mesh.castShadow = cast && !(mat as THREE.MeshBasicMaterial).isMeshBasicMaterial; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      parent.add(mesh); out.push(mesh);
    }
    this.g.clear();
    return out;
  }
}
