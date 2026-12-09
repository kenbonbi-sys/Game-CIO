// The cinema as one three.js scene, built with the film's engine (two-tone world materials, ink pass, toon cards).
//
// Plan (metres, y up). The audience faces -z, toward the stage.
//   screen wall z = -11.8 (screen 7.6 x 4.275 at z -11.6)     stage  x ±5.2, top y 1.0, z -11.8 .. -7.2
//   main curtain z -9.25, proscenium arch z -9.0 (opening x ±4.4, y 1.0 .. 6.8)
//   wing doors on both sides of the apron: x ±5.2, z -9.0 .. -7.4 (the MC steps out from the left door and exits back)
//   house: rows A..E (A nearest the stage) at z = -3.0 + 1.25 r on tiers 0.34 m high; seats x = -2 .. 2
//   back wall z = 5.0 with the projection booth and the exit
import * as THREE from "three";
import { Batch, V, lam, unlit, box, boxGeo, quad, quadUp, quadDown, cyl } from "../engine/kit";
import { TONE, CHAR } from "../engine/shade";
import { NOINK } from "../engine/ink";
import { Pool, Actor, Fx, light2D, contactDraw } from "../engine/cards";
import { bodyFront, bodySide, type FrontOpts, type SideOpts, type Outfit, type Expr, type ArmPose } from "../engine/toon";
import {
  carpetTex, velvetTex, wallPanelTex, stageWoodTex, valanceTex, prosceniumTex, wingDoorTex,
  boothTex, crestTex, rowPlateTex, exitTex, poolTex, sconceHaloTex,
} from "./paint";
import { lookToOutfit, lookSeed, lookExpr, type Look } from "../common/avatar";
import { COLS, ROWS } from "../../shared/show.js";

export const HALL = { halfW: 5.2, back: 5.0, ceil: 9.0 };
export const STAGE = { top: 1.0, lip: -7.2, prosc: -9.0, curtainZ: -9.58, open: 4.4, openTop: 6.8, wall: -11.8 };
export const SCREEN = { z: -11.6, w: 7.6, h: 7.6 * 9 / 16, cy: 3.85 };
export const MC_Z = -8.1;
export const ROW_Z = (r: number) => -3.0 + r * 1.25;
export const ROW_Y = (r: number) => r * 0.34;
export const SEAT_X = (c: number) => (c - (COLS - 1) / 2) * 1.0;
const CUR_COLS = 88, CUR_ROWS = 26;
const ROOM_LIT = new THREE.Color("#a86a38");
const SIT_BASE = 0.33; // card base above the tier floor for a seated person (hips on the cushion)
const SEAT_FRONT = -0.3; // ... and how far in front of the row line it stands

export type V3 = [number, number, number];
export type CamPose = { pos: V3; look: V3; fov: number; roll?: number };
export type Person = {
  id: string; look: Look; seat: number | null; stand?: number;
  expr?: Expr | null; pop: number; hop: number; blink: number; tilt: number;
  sway?: number;
};
export type McPose = {
  visible: boolean; x: number; walking: boolean; dir: 1 | -1; walkPhase: number;
  talk: number; expr: Expr; arms: ArmPose; blink: number; tilt: number;
  bounce?: number; lookBias?: number;
};
export type Frame = {
  cam: CamPose; house: number; spot: number; projBeam: number; curtain: number; time: number;
  screenTex: THREE.Texture; screenK: number; mc: McPose; people: Person[]; showStanding: boolean;
  /** how far each wing door is open, 0..1: [left, right] */
  doors: [number, number];
};

const MC_OUTFIT: Outfit = { jacket: "#7a2f4a", under: "#fbf5e8", tie: "#f2c14e", pants: "#2f3342", boots: "#1f1f24", hat: "hair", hair: "#241d1d", skin: "#f5c9a0" };
const MC_SEED = 19;

const q = (v: number, n = 12) => Math.round(v * n) / n;
const fkey = (o: object) => JSON.stringify(o, (_k, v) => (typeof v === "number" ? q(v, 60) : v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** live drawing resolution by distance (smaller than the film's: this runs in real time) */
const tierLive = (d: number): [number, number, number] => (d < 3.2 ? [900, 1500, 1.5] : d < 7.8 ? [600, 1000, 1.0] : [420, 700, 0.7]);

/** where a seated person's card stands */
export const seatPos = (seat: number): V3 => {
  const r = Math.floor(seat / COLS), c = seat % COLS;
  return [SEAT_X(c), ROW_Y(r) + SIT_BASE, ROW_Z(r) + SEAT_FRONT];
};
/** people still choosing clothes stand in the right-hand aisle near the front */
export const standPos = (i: number): V3 => [3.45 + (i % 2) * 0.85, 0, -6.4 + Math.floor(i / 2) * 0.95];
export const STAND_MAX = 8;

// ---------------------------------------------------------------- volumetric light cone shader (soft Fresnel + smooth ends)
const BEAM_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewPos;
void main() {
  vUv = uv;
  vNormalV = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;
const BEAM_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;
uniform float uSoftPower;
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewPos;
void main() {
  vec3 N = normalize(vNormalV);
  vec3 V = normalize(-vViewPos);
  // Soft silhouette falloff -> zero razor-sharp cone edges
  float fresnel = pow(abs(dot(N, V)), uSoftPower);
  // Smooth fade at BOTH ends -> zero dark oval mouth cutout over the MC or poster
  float longitudinal = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.56, vUv.y);
  // Gentle atmospheric haze variation along the shaft
  float haze = 0.84 + 0.16 * sin(vUv.x * 18.8495 + uTime * 0.35) * cos(vUv.y * 8.0 - uTime * 0.55);
  float a = fresnel * longitudinal * haze * uOpacity;
  gl_FragColor = vec4(uColor * a, 1.0);
}`;

function makeVolumetricBeam(color: string, softPower = 2.4): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  // Narrow apex (0.09) at z=0 (booth), wide flare (1.0) at z=1 (stage/screen)
  const cone = new THREE.CylinderGeometry(1.0, 0.09, 1, 48, 1, true);
  cone.translate(0, 0.5, 0);
  cone.rotateX(Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    vertexShader: BEAM_VERT,
    fragmentShader: BEAM_FRAG,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uSoftPower: { value: softPower },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    fog: false,
  });
  const mesh = new THREE.Mesh(cone, mat);
  mesh.layers.set(NOINK);
  mesh.renderOrder = 6;
  return { mesh, mat };
}

// ---------------------------------------------------------------- floating auditorium dust motes
const DUST_VERT = /* glsl */ `
attribute float aSeed;
attribute float aSize;
uniform float uTime;
uniform float uSpotX;
uniform float uSpotOn;
uniform float uHouse;
varying float vAlpha;
void main() {
  vec3 p = position;
  p.y = mod(p.y + uTime * (0.045 + 0.03 * fract(aSeed * 13.7)) - 1.0, 6.2) + 1.0;
  p.x += sin(uTime * 0.38 + aSeed * 21.3) * 0.22;
  p.z += cos(uTime * 0.29 + aSeed * 17.1) * 0.18;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * (34.0 / max(1.0, -mv.z)), 1.5, 11.0);
  float twinkle = 0.55 + 0.45 * sin(uTime * (1.2 + fract(aSeed * 7.3)) + aSeed * 40.0);
  // Brighten specks drifting near the stage follow-spot or the screen
  float nearSpot = exp(-0.35 * dot(p.xz - vec2(uSpotX, -8.1), p.xz - vec2(uSpotX, -8.1)));
  float base = 0.08 + 0.14 * uHouse;
  vAlpha = (base + 0.55 * uSpotOn * nearSpot) * twinkle;
}`;
const DUST_FRAG = /* glsl */ `
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float soft = smoothstep(0.5, 0.06, d);
  gl_FragColor = vec4(vec3(1.0, 0.91, 0.72) * soft * vAlpha, 1.0);
}`;

function makeDustMotes(): { points: THREE.Points; mat: THREE.ShaderMaterial } {
  const N = 150;
  const pos = new Float32Array(N * 3);
  const seed = new Float32Array(N);
  const size = new Float32Array(N);
  let s = 4219;
  const rand = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  for (let i = 0; i < N; i++) {
    // Concentrate half the motes around the stage apron/curtain, half across the auditorium
    const stageBias = i < 75;
    pos[i * 3] = stageBias ? (rand() - 0.5) * 8.4 : (rand() - 0.5) * 9.2;
    pos[i * 3 + 1] = 1.1 + rand() * 5.8;
    pos[i * 3 + 2] = stageBias ? -10.0 + rand() * 4.2 : -6.2 + rand() * 10.0;
    seed[i] = rand();
    size[i] = 0.7 + rand() * 1.4;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    vertexShader: DUST_VERT,
    fragmentShader: DUST_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uSpotX: { value: -2.4 },
      uSpotOn: { value: 0 },
      uHouse: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const points = new THREE.Points(geo, mat);
  points.layers.set(NOINK);
  points.renderOrder = 7;
  return { points, mat };
}

export class Theater {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private sun = new THREE.DirectionalLight("#fff1dc", 2.6);
  private curtains: { mesh: THREE.Mesh; side: number; tie: THREE.Group }[] = [];
  private curtainMats: THREE.MeshLambertMaterial[] = [];
  private doorMats: THREE.MeshLambertMaterial[] = [];
  private doors: { pivot: THREE.Group; side: number; room: THREE.MeshBasicMaterial; spill: THREE.MeshBasicMaterial }[] = [];
  private screenMat: THREE.MeshBasicMaterial;
  private glow: { mat: THREE.MeshBasicMaterial; base: THREE.Color; floor?: number }[] = [];
  private sconceHalos: THREE.MeshBasicMaterial[] = [];
  private footPools: THREE.MeshBasicMaterial[] = [];
  private beam: THREE.Mesh; private beamMat: THREE.ShaderMaterial;
  private projBeam: THREE.Mesh; private projBeamMat: THREE.ShaderMaterial;
  private dustMat: THREE.ShaderMaterial;
  private floorPool: THREE.Mesh; private floorPoolOuter: THREE.Mesh; private poolMats: THREE.MeshBasicMaterial[] = [];
  private frustum = new THREE.Frustum(); private m4 = new THREE.Matrix4(); private sph = new THREE.Sphere();
  private lastCurtain = -1;
  private lastCurtainTime = -1;

  constructor() {
    const R = this.root;
    const b = new Batch();
    const m = {
      carpet: lam("c_carpet_v2", () => ({ map: carpetTex() })),
      riser: lam("c_riser_v2", () => ({ color: "#19171d" })),
      wall: lam("c_wall_v2", () => ({ map: wallPanelTex() })),
      dark: lam("c_dark_v2", () => ({ color: "#121116" })),
      ceiling: lam("c_ceil_v2", () => ({ color: "#0f0e13" })),
      stage: lam("c_stage_v2", () => ({ map: stageWoodTex() })),
      stageFace: lam("c_stageFace_v2", () => ({ color: "#2d1b22" })),
      prosc: lam("c_prosc_v2", () => ({ map: prosceniumTex() })),
      gold: lam("c_gold_v2", () => ({ color: "#dfb055" })),
      brassDark: lam("c_brassDark_v2", () => ({ color: "#9c722c" })),
      seat: lam("c_seat_v2", () => ({ map: velvetTex("c_seatVel", "#b6263d") })),
      seatBack: lam("c_seatBack_v2", () => ({ color: "#211e24" })),
      arm: lam("c_arm_v2", () => ({ color: "#1d1a20" })),
      curtain: lam("c_curtain_v2", () => ({ map: velvetTex("c_curtVel", "#bd233c"), side: THREE.DoubleSide })),
      door: lam("c_door_v2", () => ({ map: wingDoorTex() })),
      black: unlit("c_black_v2", () => ({ color: new THREE.Color("#060508") })),
      wingDoor: lam("c_wingDoor_v2", () => ({ map: wingDoorTex() })),
      jamb: lam("c_jamb_v2", () => ({ color: "#261815" })),
      velvetRope: lam("c_velvetRope_v2", () => ({ color: "#9e1c30" })),
    };
    const W = HALL.halfW, S = STAGE;

    // ---------------- house floor: front floor + 4 tiers + back walkway ----------------
    b.add(quadUp(-W, W, ROW_Z(0) + 0.62, S.lip, 0, 2.2), m.carpet);
    // front brass aisle trim & decorative stanchions framing the walkway
    for (const sx of [-1, 1]) {
      for (const zp of [-6.35, -4.45]) {
        b.add(cyl(sx * 3.7, 0, zp, 0.09, 0.05, 12), m.gold);
        b.add(cyl(sx * 3.7, 0.05, zp, 0.025, 0.78, 10), m.gold);
        b.add(cyl(sx * 3.7, 0.83, zp, 0.048, 0.06, 10), m.gold);
      }
      b.add(box(sx * 3.7, 0.68, -5.4, 0.032, 0.035, 1.9), m.velvetRope);
    }

    for (let r = 0; r < ROWS.length; r++) {
      const z0 = ROW_Z(r) - 0.63, z1 = ROW_Z(r) + 0.62, y = ROW_Y(r);
      if (r > 0) {
        b.add(quadUp(-W, W, z1, z0, y, 2.2), m.carpet);
        b.add(quad(V(-W, y - 0.34, z0), V(W, y - 0.34, z0), V(W, y, z0), V(-W, y, z0)), m.riser);
        // subtle recessed brass nosing + warm step LED strip
        b.add(box(0, y - 0.015, z0 - 0.008, 2 * W, 0.026, 0.024), m.brassDark);
        this.glowBox(R, box(0, y - 0.032, z0 - 0.018, 2 * W - 0.2, 0.02, 0.014), "#ffd478", 1.55, 0.25);
      }
      // row letter plaques mounted cleanly on the outer aisle carpet edge
      for (const sx of [-1, 1]) {
        const plaqueMat = new THREE.MeshBasicMaterial({ map: rowPlateTex(ROWS[r]), transparent: true, fog: false });
        const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), plaqueMat);
        plaque.position.set(sx * 2.86, y + 0.34, ROW_Z(r) - 0.22);
        plaque.rotation.y = sx > 0 ? -0.35 : 0.35;
        plaque.layers.set(NOINK);
        R.add(plaque);
      }
    }
    const yb = ROW_Y(ROWS.length - 1);
    b.add(quadUp(-W, W, HALL.back, ROW_Z(ROWS.length - 1) + 0.62, yb, 2.2), m.carpet);
    for (let r = 1; r < ROWS.length; r++) {
      for (const sx of [-1, 1]) {
        b.add(boxGeo(V(sx > 0 ? W - 0.02 : -W, 0, ROW_Z(r) - 0.63), V(sx > 0 ? W : -W + 0.02, ROW_Y(r), HALL.back)), m.riser);
      }
    }

    // ---------------- walls, ceiling, wing doors, sconces ----------------
    const haloTex = sconceHaloTex();
    for (const sx of [-1, 1]) {
      const x = sx * W;
      // house segment (z -7.4 .. back)
      b.add(sx < 0 ? quad(V(x, 0, HALL.back), V(x, 0, -7.4), V(x, HALL.ceil, -7.4), V(x, HALL.ceil, HALL.back), 12.4 / 2.6, HALL.ceil / 2.6)
        : quad(V(x, 0, -7.4), V(x, 0, HALL.back), V(x, HALL.ceil, HALL.back), V(x, HALL.ceil, -7.4), 12.4 / 2.6, HALL.ceil / 2.6), m.wall);
      // wing door segment: lintel above opening (z -9.0 .. -7.4, y 1.0 .. 3.6)
      const z0 = S.prosc, z1 = -7.4, yt = 3.6;
      b.add(sx < 0 ? quad(V(x, yt, z1), V(x, yt, z0), V(x, HALL.ceil, z0), V(x, HALL.ceil, z1))
        : quad(V(x, yt, z0), V(x, yt, z1), V(x, HALL.ceil, z1), V(x, HALL.ceil, z0)), m.wall);

      // molded dark mahogany door jambs + gold architrave (completely seals the doorway seams!)
      const jx0 = sx < 0 ? -W - 0.06 : W - 0.08, jx1 = sx < 0 ? -W + 0.08 : W + 0.06;
      b.add(boxGeo(V(jx0, S.top, z0 - 0.06), V(jx1, yt + 0.04, z0 + 0.05)), m.jamb);
      b.add(boxGeo(V(jx0, S.top, z1 - 0.05), V(jx1, yt + 0.04, z1 + 0.06)), m.jamb);
      b.add(boxGeo(V(jx0, yt - 0.04, z0 - 0.07), V(jx1, yt + 0.1, z1 + 0.07)), m.gold);

      // backstage corridor behind the wing door
      const xb = sx * (W + 2.1), xo = sx * W;
      const roomMat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#060508"), side: THREE.DoubleSide, fog: false });
      b.add(quad(V(xb, S.top, z0), V(xb, S.top, z1), V(xb, yt, z1), V(xb, yt, z0)), roomMat);
      b.add(quad(V(xo, S.top, z0), V(xb, S.top, z0), V(xb, S.top, z1), V(xo, S.top, z1)), roomMat);
      b.add(quad(V(xo, yt, z0), V(xb, yt, z0), V(xb, yt, z1), V(xo, yt, z1)), roomMat);
      b.add(quad(V(xo, S.top, z0), V(xb, S.top, z0), V(xb, yt, z0), V(xo, yt, z0)), roomMat);
      b.add(quad(V(xo, S.top, z1), V(xb, S.top, z1), V(xb, yt, z1), V(xo, yt, z1)), roomMat);

      // hinged dark mahogany acoustic door leaf (textured so tinting preserves wood hue)
      const pivot = new THREE.Group();
      pivot.position.set(xo, S.top, z1 - 0.02);
      const leafW = z1 - z0 - 0.06, leafH = yt - S.top - 0.04;
      const leaf = new THREE.Mesh(boxGeo(V(-0.036, 0, -leafW), V(0.036, leafH, 0)), m.wingDoor);
      leaf.castShadow = true; leaf.receiveShadow = true;
      const knobPlate = new THREE.Mesh(box(0, 1.08, -leafW + 0.2, 0.09, 0.26, 0.09), m.brassDark);
      const knob = new THREE.Mesh(box(0, 1.08, -leafW + 0.2, 0.17, 0.07, 0.07), m.gold);
      pivot.add(leaf, knobPlate, knob);
      R.add(pivot);

      // warm golden corridor light spilling across the oak stage boards when the door opens
      const spillMat = new THREE.MeshBasicMaterial({
        map: poolTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
        opacity: 0, color: new THREE.Color("#ffc67c"),
      });
      const spill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), spillMat);
      spill.rotation.x = -Math.PI / 2; spill.layers.set(NOINK);
      spill.position.set(xo - sx * 1.05, S.top + 0.008, (z0 + z1) / 2); spill.scale.set(2.6, 2.2, 1);
      R.add(spill);
      this.doors.push({ pivot, side: sx, room: roomMat, spill: spillMat });

      // glowing green EXIT sign above the wing door
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.32), new THREE.MeshBasicMaterial({ map: exitTex(), color: new THREE.Color(1.25, 1.25, 1.25), fog: false }));
      sign.rotation.y = -sx * Math.PI / 2; sign.position.set(xo - sx * 0.03, yt + 0.38, (z0 + z1) / 2);
      R.add(sign); this.glow.push({ mat: sign.material as THREE.MeshBasicMaterial, base: new THREE.Color(1.25, 1.25, 1.25), floor: 0.4 });

      // Art-Deco wall sconces + warm double-cone light halos painted onto the paneled walls
      for (const z of [-5.2, -1.2, 2.8]) {
        b.add(box(x - sx * 0.05, 4.15, z, 0.1, 0.56, 0.3), m.brassDark);
        b.add(box(x - sx * 0.09, 4.44, z, 0.14, 0.05, 0.34), m.gold);
        b.add(box(x - sx * 0.09, 3.86, z, 0.14, 0.05, 0.34), m.gold);
        this.glowQuad(R, x - sx * 0.115, 4.15, z, sx, 0.22, 0.44, "#ffd48a", 2.0, 0.16);
        // soft wall glow halo
        const hMat = new THREE.MeshBasicMaterial({
          map: haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0.55,
        });
        const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 3.4), hMat);
        halo.rotation.y = -sx * Math.PI / 2;
        halo.position.set(x - sx * 0.025, 4.15, z);
        halo.layers.set(NOINK);
        R.add(halo);
        this.sconceHalos.push(hMat);
      }
    }
    b.add(quadDown(-W, W, S.wall, HALL.back, HALL.ceil, 3), m.ceiling);

    // ---------------- back wall: stylized projection booth + back exit door ----------------
    b.add(quad(V(W, 0, HALL.back), V(-W, 0, HALL.back), V(-W, HALL.ceil, HALL.back), V(W, HALL.ceil, HALL.back), 4, 3.5), m.wall);
    // recessed stylized projection booth window (replaces flat blue box!)
    b.add(boxGeo(V(-1.02, 4.92, HALL.back - 0.1), V(1.02, 5.02, HALL.back)), m.gold);
    b.add(boxGeo(V(-1.02, 5.96, HALL.back - 0.1), V(1.02, 6.04, HALL.back)), m.brassDark);
    const boothMat = new THREE.MeshBasicMaterial({ map: boothTex(), color: new THREE.Color(1.05, 1.05, 1.05), fog: false });
    const boothMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.94), boothMat);
    boothMesh.rotation.y = Math.PI;
    boothMesh.position.set(0, 5.49, HALL.back - 0.04);
    boothMesh.layers.set(NOINK);
    R.add(boothMesh);
    this.glow.push({ mat: boothMat, base: new THREE.Color(1.05, 1.05, 1.05), floor: 0.55 });

    // back exit door (mahogany) + green sign
    b.add(boxGeo(V(3.0, yb, HALL.back - 0.06), V(4.4, yb + 2.25, HALL.back)), m.door);
    const backExit = new THREE.Mesh(
      quad(V(4.1, yb + 2.4, HALL.back - 0.03), V(3.3, yb + 2.4, HALL.back - 0.03), V(3.3, yb + 2.7, HALL.back - 0.03), V(4.1, yb + 2.7, HALL.back - 0.03)),
      new THREE.MeshBasicMaterial({ map: exitTex(), color: new THREE.Color(1.25, 1.25, 1.25), fog: false }),
    );
    R.add(backExit); this.glow.push({ mat: backExit.material as THREE.MeshBasicMaterial, base: new THREE.Color(1.25, 1.25, 1.25), floor: 0.4 });

    // ---------------- stage, footlights, proscenium, crest, screen ----------------
    b.add(boxGeo(V(-W, 0, S.wall), V(W, S.top, S.lip)), m.stageFace);
    b.add(quadUp(-W, W, S.lip, S.wall, S.top + 0.001, 2.4), m.stage);
    b.add(boxGeo(V(-W, S.top - 0.07, S.lip - 0.04), V(W, S.top + 0.015, S.lip + 0.03)), m.gold); // golden lip molding

    // sculpted brass footlight hoods along the apron + soft warm glow pools washing onto the stage boards
    for (let i = 0; i < 9; i++) {
      const fx = -4.0 + i;
      b.add(box(fx, S.top + 0.03, S.lip + 0.06, 0.22, 0.06, 0.12), m.brassDark);
      this.glowBox(R, box(fx, S.top + 0.028, S.lip - 0.005, 0.14, 0.035, 0.025), "#ffcf72", 1.85, 0.32);
      // decorative recessed warm marker studs in stage riser
      this.glowBox(R, box(fx, 0.5, S.lip + 0.016, 0.09, 0.045, 0.018), "#ffcf6b", 1.3, 0.22);
    }
    for (const fx of [-3.0, -1.0, 1.0, 3.0]) {
      const fpMat = new THREE.MeshBasicMaterial({
        map: poolTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
        opacity: 0.24, color: new THREE.Color("#ffbe6b"),
      });
      const fp = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.6), fpMat);
      fp.rotation.x = -Math.PI / 2;
      fp.position.set(fx, S.top + 0.005, S.lip - 0.85);
      fp.layers.set(NOINK);
      R.add(fp);
      this.footPools.push(fpMat);
    }

    // Art-Deco proscenium arch: fluted pillars + layered gold moldings + header + "38%" crest medallion
    for (const sx of [-1, 1]) {
      b.add(boxGeo(V(sx < 0 ? -W : S.open, S.top, S.prosc - 0.22), V(sx < 0 ? -S.open : W, HALL.ceil, S.prosc + 0.22)), m.prosc);
      b.add(boxGeo(V(sx * S.open - 0.11, S.top, S.prosc - 0.26), V(sx * S.open + 0.11, S.openTop + 0.12, S.prosc + 0.26)), m.gold);
      b.add(boxGeo(V(sx * (S.open + 0.22) - 0.04, S.top, S.prosc - 0.24), V(sx * (S.open + 0.22) + 0.04, S.openTop + 0.26, S.prosc + 0.24)), m.brassDark);
    }
    b.add(boxGeo(V(-S.open, S.openTop, S.prosc - 0.22), V(S.open, HALL.ceil, S.prosc + 0.22)), m.prosc);
    b.add(boxGeo(V(-S.open - 0.12, S.openTop - 0.1, S.prosc - 0.26), V(S.open + 0.12, S.openTop + 0.12, S.prosc + 0.26)), m.gold);
    b.add(boxGeo(V(-S.open - 0.28, S.openTop + 0.22, S.prosc - 0.24), V(S.open + 0.28, S.openTop + 0.3, S.prosc + 0.24)), m.brassDark);

    // "38%" gilded proscenium crest medallion centered above the opening
    const crestMat = new THREE.MeshBasicMaterial({ map: crestTex(), transparent: true, fog: false, color: new THREE.Color(0.95, 0.95, 0.95) });
    const crest = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 0.88), crestMat);
    crest.position.set(0, S.openTop + 0.66, S.prosc + 0.25);
    crest.layers.set(NOINK);
    R.add(crest);
    this.glow.push({ mat: crestMat, base: new THREE.Color(0.95, 0.95, 0.95), floor: 0.36 });

    // behind the arch: screen wall, black masking and the 16:9 cinema screen
    b.add(quad(V(-W, S.top, S.wall), V(W, S.top, S.wall), V(W, HALL.ceil, S.wall), V(-W, HALL.ceil, S.wall)), m.dark);
    b.add(boxGeo(V(-SCREEN.w / 2 - 0.2, SCREEN.cy - SCREEN.h / 2 - 0.2, SCREEN.z - 0.1), V(SCREEN.w / 2 + 0.2, SCREEN.cy + SCREEN.h / 2 + 0.2, SCREEN.z - 0.02)), m.black);
    this.screenMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1), fog: false, toneMapped: true });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), this.screenMat);
    screen.position.set(0, SCREEN.cy, SCREEN.z); screen.layers.set(NOINK);
    R.add(screen);

    // ---------------- seats: sculpted velvet cushions + headrests + gold trim armrests ----------------
    for (let r = 0; r < ROWS.length; r++) {
      const y = ROW_Y(r), z = ROW_Z(r);
      for (let c = 0; c < COLS; c++) {
        const x = SEAT_X(c);
        b.add(box(x, y + 0.4, z - 0.02, 0.56, 0.14, 0.5), m.seat); // cushion
        b.add(box(x, y + 0.77, z + 0.3, 0.6, 0.66, 0.1), m.seat); // backrest
        b.add(box(x, y + 1.11, z + 0.31, 0.56, 0.06, 0.11), m.seat); // rounded crown bolster
        b.add(box(x, y + 0.78, z + 0.365, 0.63, 0.72, 0.04), m.seatBack); // dark protective shell
        b.add(box(x, y + 0.17, z + 0.02, 0.38, 0.34, 0.28), m.arm); // pedestal
      }
      for (let c = 0; c <= COLS; c++) {
        const x = SEAT_X(c) - 0.5;
        b.add(box(x, y + 0.62, z + 0.02, 0.095, 0.065, 0.54), m.arm);
        if (c === 0 || c === COLS) b.add(box(x, y + 0.625, z - 0.25, 0.098, 0.055, 0.03), m.brassDark); // aisle gold end-cap
        b.add(box(x, y + 0.3, z + 0.2, 0.075, 0.6, 0.08), m.arm);
      }
    }
    b.build(R);

    // ---------------- curtain (animated cloth folds + braided gold tieback with hanging tassel) ----------------
    for (const side of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(1, 1, CUR_COLS, CUR_ROWS);
      const mesh = new THREE.Mesh(geo, m.curtain);
      mesh.castShadow = true; mesh.receiveShadow = true;
      R.add(mesh);

      const tie = new THREE.Group();
      const strap = new THREE.Mesh(box(0, 0, 0, 0.72, 0.095, 0.44), m.gold);
      strap.castShadow = true;
      const knot = new THREE.Mesh(cyl(0, -0.06, 0.22, 0.065, 0.12, 10), m.gold);
      const tassel = new THREE.Mesh(cyl(0, -0.34, 0.22, 0.07, 0.26, 10, 0.03), m.gold);
      tie.add(strap, knot, tassel);
      R.add(tie);
      this.curtains.push({ mesh, side, tie });
    }
    this.curtainMats = [m.curtain];
    this.doorMats = [m.wingDoor];

    // high-res silky alpha-blended scalloped valance (NOINK so smooth anti-aliased edge has zero pixel stair-stepping!)
    const valMat = lam("c_valance_v2", () => ({ map: valanceTex(), transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    const val = new THREE.Mesh(
      quad(V(-S.open - 0.06, S.openTop - 1.18, S.prosc - 0.26), V(S.open + 0.06, S.openTop - 1.18, S.prosc - 0.26), V(S.open + 0.06, S.openTop + 0.06, S.prosc - 0.26), V(-S.open - 0.06, S.openTop + 0.06, S.prosc - 0.26)),
      valMat,
    );
    val.layers.set(NOINK);
    val.renderOrder = 3;
    R.add(val);
    this.curtainMats.push(valMat);

    // ---------------- volumetric follow spot + cinema projector beam + floating dust motes ----------------
    const spotBeam = makeVolumetricBeam("#ffefc8", 2.35);
    this.beam = spotBeam.mesh; this.beamMat = spotBeam.mat;
    R.add(this.beam);

    const proj = makeVolumetricBeam("#d8eaff", 2.1);
    this.projBeam = proj.mesh; this.projBeamMat = proj.mat;
    R.add(this.projBeam);

    const dust = makeDustMotes();
    this.dustMat = dust.mat;
    R.add(dust.points);

    // two-layer soft golden floor pool (bright warm core + wide feathered amber penumbra)
    const pm = (col: string) => {
      const mm = new THREE.MeshBasicMaterial({ map: poolTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0, color: new THREE.Color(col) });
      this.poolMats.push(mm);
      return mm;
    };
    this.floorPool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), pm("#fff4d6"));
    this.floorPool.rotation.x = -Math.PI / 2; this.floorPool.layers.set(NOINK); this.floorPool.renderOrder = 2;
    this.floorPoolOuter = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), pm("#ffca74"));
    this.floorPoolOuter.rotation.x = -Math.PI / 2; this.floorPoolOuter.layers.set(NOINK); this.floorPoolOuter.renderOrder = 1.9;
    R.add(this.floorPoolOuter, this.floorPool);

    // ---------------- key light ----------------
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -14; sc.right = 14; sc.top = 14; sc.bottom = -14; sc.near = 1; sc.far = 80; sc.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.03;
    R.add(this.sun, this.sun.target);
    this.setCurtain(0, 0);
  }

  private glowQuad(R: THREE.Object3D, x: number, y: number, z: number, faceX: number, w: number, h: number, col: string, k: number, floor = 0.12) {
    const base = new THREE.Color(col).multiplyScalar(k);
    const mat = new THREE.MeshBasicMaterial({ color: base.clone(), fog: false });
    const g = new THREE.PlaneGeometry(w, h);
    if (faceX) g.rotateY(-faceX * Math.PI / 2); else g.rotateY(Math.PI);
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(x, y, z);
    R.add(mesh);
    this.glow.push({ mat, base, floor });
  }
  private glowBox(R: THREE.Object3D, geo: THREE.BufferGeometry, col: string, k: number, floor = 0.14) {
    const base = new THREE.Color(col).multiplyScalar(k);
    const mat = new THREE.MeshBasicMaterial({ color: base.clone(), fog: false });
    R.add(new THREE.Mesh(geo, mat));
    this.glow.push({ mat, base, floor });
  }

  /**
   * 0 = closed, 1 = gathered & tied back. Includes natural trailing hem inertia, multi-harmonic pleats, and
   * subtle continuous stage draft breeze so the velvet never looks like frozen plastic.
   */
  private setCurtain(open: number, time: number) {
    if (Math.abs(open - this.lastCurtain) < 1e-4 && Math.abs(time - this.lastCurtainTime) < 0.04) return;
    this.lastCurtain = open;
    this.lastCurtainTime = time;
    const S = STAGE, H = S.openTop + 0.22 - S.top, closedW = S.open + 0.14, folds = 12, TIE = 0.31;
    const smooth = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
    const openW = (yy: number) => yy > TIE ? lerp(0.52, 1.72, Math.pow((yy - TIE) / (1 - TIE), 1.38)) : lerp(0.52, 0.96, Math.pow((TIE - yy) / TIE, 1.55));
    const n = CUR_COLS + 1;
    for (const { mesh, side, tie } of this.curtains) {
      const pos = (mesh.geometry as THREE.PlaneGeometry).attributes.position as THREE.BufferAttribute;
      for (let j = 0; j <= CUR_ROWS; j++) {
        const yy = 1 - j / CUR_ROWS;
        const ey = smooth(open * 1.32 - (1 - yy) * 0.32); // rail leads, hem trails behind
        const w = lerp(closedW, openW(yy), ey);
        const gather = 1 - w / closedW;
        const amp = 0.055 + 0.21 * gather;
        const travel = Math.sin(Math.PI * smooth(open));
        const swing = travel * 0.28 * (1 - yy) + Math.sin(time * 1.15 + side * 1.7 - yy * 2.2) * 0.018 * (1 - yy);
        for (let i = 0; i < n; i++) {
          const s = i / (n - 1);
          const x = side * (S.open + 0.16 - w * (1 - s) + swing * (1 - s));
          const pleat = Math.sin(s * folds * Math.PI * 2 + (side > 0 ? 1.3 : 0))
            + 0.22 * Math.sin(s * folds * Math.PI * 4 + 0.7);
          const z = S.curtainZ + amp * pleat * (0.68 + 0.32 * yy);
          pos.setXYZ(j * n + i, x, S.top + yy * H, z);
        }
      }
      pos.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
      mesh.geometry.computeBoundingSphere();
      const tieOn = smooth((open - 0.78) / 0.22);
      tie.visible = tieOn > 0.01;
      tie.position.set(side * (S.open + 0.16 - openW(TIE) / 2 - 0.05), S.top + TIE * H, S.curtainZ + 0.06);
      tie.scale.set(tieOn, tieOn, 1);
    }
  }

  /** where to hang a name tag / emoji over someone, in world space */
  headOf(p: Person): THREE.Vector3 | null {
    if (p.seat != null) { const [x, y, z] = seatPos(p.seat); return new THREE.Vector3(x, y + 1.12 + p.hop * 0.25, z); }
    if (p.stand != null) { const [x, y, z] = standPos(p.stand); return new THREE.Vector3(x, y + 2.15 + p.hop * 0.25, z); }
    return null;
  }

  private actor(i: number) { while (this.actors.length <= i) this.actors.push(new Actor(this.root)); return this.actors[i]; }
  private fx(i: number) { while (this.fxs.length <= i) this.fxs.push(new Fx(this.root)); return this.fxs[i]; }

  update(f: Frame, cam: THREE.PerspectiveCamera) {
    // ---- camera (with optional gentle Dutch/bank roll for sweeping cranes) ----
    cam.position.set(...f.cam.pos);
    cam.up.set(Math.sin(f.cam.roll ?? 0), Math.cos(f.cam.roll ?? 0), 0);
    cam.lookAt(...f.cam.look);
    cam.fov = f.cam.fov; cam.near = 0.05; cam.far = 200; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    cam.layers.enable(NOINK);

    // ---- lighting: richer warm hall illumination that dims gracefully into cozy cinema ambiance ----
    const h = f.house, k = 0.2 + 0.8 * h;
    const sunDir = new THREE.Vector3(-0.32, 0.78, 0.56).normalize();
    this.sun.position.set(0, 2, -3).addScaledVector(sunDir, 40); this.sun.target.position.set(0, 2, -3);
    this.sun.intensity = 2.6;
    TONE.uLitCol.value.set(1.32 * k, 1.16 * k, 1.0 * k);
    TONE.uShadeCol.value.set(0.64 * k, 0.6 * k, 0.66 * k);
    TONE.uShadeLift.value.set(0.036 * k, 0.032 * k, 0.036 * k);
    TONE.uLambert.value = 0.34; TONE.uSideK.value = 0.9; TONE.uTerm.value = 0.25;
    TONE.uBounce.value.set(0.038 * k, 0.016 * k, 0.004 * k); TONE.uSat.value = 1.08;
    CHAR.uCharTint.value.set(1.0, 0.94, 0.88); CHAR.uCharShade.value = 0.9; CHAR.uGrad.value = 0.08;
    CHAR.uBodyGrad.value = 0.2; CHAR.uSideTint.value.set(0.9, 0.89, 0.93);

    for (const g of this.glow) {
      const fl = g.floor ?? 0.14;
      g.mat.color.copy(g.base).multiplyScalar(fl + (1 - fl) * h);
    }
    for (const sh of this.sconceHalos) sh.opacity = 0.12 + 0.46 * h;
    // Footlights glow warmly whenever the curtain is opening or the MC is onstage
    const footK = Math.max(0.14, 0.14 + 0.24 * h + 0.22 * (1 - h) * Math.max(f.curtain, f.spot));
    for (const fp of this.footPools) fp.opacity = footK;

    // ---- curtain, mahogany wing doors & screen ----
    this.setCurtain(f.curtain, f.time);
    for (const d of this.doors) {
      const o = d.side < 0 ? f.doors[0] : f.doors[1];
      d.pivot.rotation.y = (d.side < 0 ? 1 : -1) * 1.38 * o;
      d.room.color.set("#060508").lerp(ROOM_LIT, Math.min(1, o * 1.4));
      d.spill.opacity = 0.62 * o;
    }
    for (const cm of this.curtainMats) cm.color.setScalar(Math.max(1, 0.68 / k));
    // wingDoor now has a mahogany texture map, so gentle lift keeps wood warm and never bleaches white!
    for (const dm of this.doorMats) dm.color.setScalar(Math.max(0.92, Math.min(1.35, 0.36 / k)));
    if (this.screenMat.map !== f.screenTex) { this.screenMat.map = f.screenTex; this.screenMat.needsUpdate = true; }
    this.screenMat.color.setScalar(f.screenK);

    // ---- volumetric follow spot on the MC (soft Fresnel, zero dark halo!) ----
    const spot = f.mc.visible ? f.spot : 0;
    const spotSrc = new THREE.Vector3(0.4, 6.4, HALL.back - 0.2);
    const spotTgt = new THREE.Vector3(f.mc.x, STAGE.top + 0.35, MC_Z);
    const spotLen = spotSrc.distanceTo(spotTgt) + 1.8;
    this.beam.position.copy(spotSrc);
    this.beam.lookAt(spotTgt);
    this.beam.scale.set(1.42, 1.42, spotLen);
    this.beam.visible = spot > 0.01;
    this.beamMat.uniforms.uOpacity.value = 0.34 * spot;
    this.beamMat.uniforms.uTime.value = f.time;

    // soft concentric golden floor pool beneath the MC
    this.floorPool.position.set(f.mc.x, STAGE.top + 0.008, MC_Z + 0.06);
    this.floorPool.scale.set(2.35, 1.85, 1);
    this.floorPoolOuter.position.set(f.mc.x, STAGE.top + 0.005, MC_Z + 0.12);
    this.floorPoolOuter.scale.set(3.8, 2.75, 1);
    this.poolMats[0].opacity = 0.68 * spot;
    this.poolMats[1].opacity = 0.28 * spot;
    this.floorPool.visible = this.floorPoolOuter.visible = spot > 0.01;

    // ---- volumetric cinema projector beam from the back booth to the screen ----
    const pSrc = new THREE.Vector3(0, 5.49, HALL.back - 0.06);
    const pTgt = new THREE.Vector3(0, SCREEN.cy, SCREEN.z + 0.1);
    const pLen = pSrc.distanceTo(pTgt);
    this.projBeam.position.copy(pSrc);
    this.projBeam.lookAt(pTgt);
    this.projBeam.scale.set(3.1, 1.85, pLen);
    const flicker = 0.94 + 0.06 * Math.sin(f.time * 24) * Math.cos(f.time * 13.7);
    this.projBeam.visible = f.projBeam > 0.01;
    this.projBeamMat.uniforms.uOpacity.value = 0.16 * f.projBeam * flicker;
    this.projBeamMat.uniforms.uTime.value = f.time;

    // ---- floating auditorium dust motes ----
    this.dustMat.uniforms.uTime.value = f.time;
    this.dustMat.uniforms.uSpotX.value = f.mc.x;
    this.dustMat.uniforms.uSpotOn.value = Math.max(spot, f.projBeam * 0.7);
    this.dustMat.uniforms.uHouse.value = h;

    // ---- cast ----
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0); right.y = 0; right.normalize();
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let ai = 0, fi = 0;
    const used: Actor[] = [], fused: Fx[] = [];
    const place = (key: string, pos: V3, draw: (p: any) => void, mirror: boolean, bright: number, scaleX = 1, scaleY = 1, contact = false, contactScale = 1) => {
      const d = cam.position.distanceTo(new THREE.Vector3(pos[0], pos[1] + 0.9, pos[2]));
      const [w, hh, kk] = tierLive(d);
      const act = this.actor(ai++);
      act.r = this.pool.req(key, w, hh, kk, draw);
      act.mesh.visible = true;
      act.mesh.position.set(...pos);
      act.mesh.rotation.set(0, Math.atan2(cam.position.x - pos[0], cam.position.z - pos[2]), 0);
      act.mesh.scale.set((mirror ? -1 : 1) * scaleX, scaleY, scaleX);
      act.mat.color.setScalar(bright);
      used.push(act);
      if (contact) {
        const fx = this.fx(fi++);
        fx.r = this.pool.req("blob|c|#241628", 128, 128, 1, contactDraw("#241628"));
        fx.mesh.visible = true;
        fx.mesh.position.set(pos[0], pos[1] + 0.015, pos[2]);
        fx.mesh.rotation.set(-Math.PI / 2, 0, 0);
        fx.mesh.scale.set(0.76 * contactScale, 0.42 * contactScale, 1);
        fused.push(fx);
      }
    };

    const crowdK = 0.28 + 0.72 * h;
    for (const p of f.people) {
      let pos: V3;
      if (p.seat != null) pos = seatPos(p.seat);
      else if (f.showStanding && p.stand != null && p.stand < STAND_MAX) pos = standPos(p.stand);
      else continue;
      pos = [pos[0], pos[1] + Math.max(0, p.hop) * 0.14, pos[2]];
      if (!this.frustum.intersectsSphere(this.sph.set(new THREE.Vector3(pos[0], pos[1] + 0.9, pos[2]), 1.4))) continue;
      if (p.pop <= 0.01) continue;
      const breath = 1 + Math.sin(f.time * 2.1 + (p.sway ?? 0)) * 0.008;
      const sx = p.pop * (1 + Math.max(0, p.hop) * 0.06);
      const sy = p.pop * breath * (1 - Math.max(0, p.hop) * 0.05);
      const pose = drawPerson(lookToOutfit(p.look), lookSeed(p.look), {
        x: pos[0], z: pos[2], yaw: Math.PI, mode: p.seat != null ? "sit" : "stand", expr: p.expr ?? lookExpr(p.look),
        arms: "hang", lid: p.blink, headTilt: p.tilt,
      }, cam.position, right, sunDir);
      place(`P|${p.id}|${fkey(p.look)}|${pose.key}`, pos, pose.draw, pose.mirror, crowdK, sx, sy, p.seat == null);
    }

    if (f.mc.visible) {
      const yaw = f.mc.walking ? (f.mc.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : 0;
      const bounce = f.mc.bounce ?? 0;
      const pose = drawPerson(MC_OUTFIT, MC_SEED, {
        x: f.mc.x, z: MC_Z, yaw, mode: f.mc.walking ? "walk" : "stand", walkPhase: f.mc.walkPhase,
        expr: f.mc.expr, arms: f.mc.arms, talk: f.mc.talk, lid: f.mc.blink, headTilt: f.mc.tilt,
        lookBias: f.mc.lookBias,
      }, cam.position, right, sunDir);
      const mcY = STAGE.top + Math.max(0, bounce) * 0.055;
      const sx = 1 - Math.max(0, bounce) * 0.025;
      const sy = 1 + Math.max(0, bounce) * 0.03;
      place(`MC|${pose.key}`, [f.mc.x, mcY, MC_Z], pose.draw, pose.mirror, Math.max(crowdK, 0.34 + 0.82 * spot), sx, sy, true, 1.1);
    }

    for (let i = ai; i < this.actors.length; i++) this.actors[i].mesh.visible = false;
    for (let i = fi; i < this.fxs.length; i++) this.fxs[i].mesh.visible = false;
    this.pool.flush();
    for (const a of used) a.bind();
    for (const x of fused) x.bind();
  }
}

type Pose = {
  x: number; z: number; yaw: number; mode: "sit" | "stand" | "walk"; expr: Expr; arms: ArmPose;
  talk?: number; lid?: number; walkPhase?: number; headTilt?: number; lookBias?: number;
};

/** front / back / side drawing for one pose as seen from the camera */
function drawPerson(o: Outfit, seed: number, a: Pose, camPos: THREE.Vector3, camRight: THREE.Vector3, sun: THREE.Vector3) {
  const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
  const tx = camPos.x - a.x, tz = camPos.z - a.z, tl = Math.hypot(tx, tz) || 1;
  const toward = (fx * tx + fz * tz) / tl;
  const across = fx * camRight.x + fz * camRight.z;
  if (a.mode === "walk" && Math.abs(toward) < 0.75) {
    const mirror = across < 0, light = light2D(sun, camRight, mirror);
    const so: SideOpts = { mode: "march", phase: q(a.walkPhase ?? 0, 16), expr: a.expr, blink: a.lid ?? 0, stride: 0.74, stomp: 0.44, light, seed };
    return { key: `S|${fkey(so)}`, mirror, draw: (p: any) => bodySide(p, o, so) };
  }
  const back = toward < -0.35;
  const facing = Math.abs(across) > 0.35 && !back ? (across > 0 ? 1 : -1) : 0;
  const light = light2D(sun, camRight);
  const lookVal = Math.max(-1, Math.min(1, facing * 0.8 + (a.lookBias ?? 0)));
  const fo: FrontOpts = {
    mode: a.mode === "sit" ? "sit" : a.mode === "walk" ? "stroll" : "stand", phase: q(a.walkPhase ?? 0, 16),
    expr: a.expr, arms: a.arms, talk: q(a.talk ?? 0, 8), blink: a.lid ?? 0, back, facing: facing as -1 | 0 | 1,
    look: q(lookVal, 6), headTilt: Math.round(a.headTilt ?? 0), light, seed,
  };
  return { key: `F|${fkey(fo)}`, mirror: false, draw: (p: any) => bodyFront(p, o, fo) };
}
