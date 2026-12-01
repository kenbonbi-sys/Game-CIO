// The cinema as one three.js scene, built with the film's engine (two-tone world materials, ink pass, toon cards).
//
// Plan (metres, y up). The audience faces -z, toward the stage.
//   screen wall z = -11.8 (screen 7.6 x 4.275 at z -11.6)     stage  x ±5.2, top y 1.0, z -11.8 .. -7.2
//   main curtain z -9.25, proscenium arch z -9.0 (opening x ±4.4, y 1.0 .. 6.8)
//   wing doors on both sides of the apron: x ±5.2, z -9.0 .. -7.4 (the MC walks in from the left, out to the right)
//   house: rows A..E (A nearest the stage) at z = -3.0 + 1.25 r on tiers 0.34 m high; seats x = -2 .. 2
//   back wall z = 5.0 with the projection booth and the exit
import * as THREE from "three";
import { Batch, V, lam, unlit, box, boxGeo, quad, quadUp, quadDown } from "../engine/kit";
import { mergeGeometries as mergeGeos } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { TONE, CHAR } from "../engine/shade";
import { NOINK } from "../engine/ink";
import { Pool, Actor, Fx, light2D, contactDraw } from "../engine/cards";
import { bodyFront, bodySide, type FrontOpts, type SideOpts, type Outfit, type Expr, type ArmPose } from "../engine/toon";
import { carpetTex, velvetTex, wallPanelTex, stageWoodTex, valanceTex, prosceniumTex, exitTex, poolTex, beamTex } from "./paint";
import { lookToOutfit, lookSeed, lookExpr, type Look } from "../common/avatar";
import { COLS, ROWS } from "../../shared/show.js";

export const HALL = { halfW: 5.2, back: 5.0, ceil: 9.0 };
export const STAGE = { top: 1.0, lip: -7.2, prosc: -9.0, curtainZ: -9.25, open: 4.4, openTop: 6.8, wall: -11.8 };
export const SCREEN = { z: -11.6, w: 7.6, h: 7.6 * 9 / 16, cy: 3.85 };
export const MC_Z = -8.1;
export const ROW_Z = (r: number) => -3.0 + r * 1.25;
export const ROW_Y = (r: number) => r * 0.34;
export const SEAT_X = (c: number) => (c - (COLS - 1) / 2) * 1.0;
const CUR_COLS = 88, CUR_ROWS = 24;
const ROOM_LIT = new THREE.Color("#8a5a32");
const SIT_BASE = 0.33; // card base above the tier floor for a seated person (hips on the cushion)
const SEAT_FRONT = -0.3; // ... and how far in front of the row line it stands

export type V3 = [number, number, number];
export type CamPose = { pos: V3; look: V3; fov: number };
export type Person = {
  id: string; look: Look; seat: number | null; stand?: number;
  expr?: Expr | null; pop: number; hop: number; blink: number; tilt: number;
};
export type McPose = { visible: boolean; x: number; walking: boolean; dir: 1 | -1; walkPhase: number; talk: number; expr: Expr; arms: ArmPose; blink: number; tilt: number };
export type Frame = {
  cam: CamPose; house: number; spot: number; curtain: number;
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
const tierLive = (d: number): [number, number, number] => (d < 3 ? [900, 1500, 1.5] : d < 7.5 ? [600, 1000, 1.0] : [420, 700, 0.7]);

/** where a seated person's card stands */
export const seatPos = (seat: number): V3 => {
  const r = Math.floor(seat / COLS), c = seat % COLS;
  // the card stands at the FRONT edge of the cushion (which spans z -0.27..+0.23): any further back and the cushion's
  // front half hides the hips and legs from the stage side
  return [SEAT_X(c), ROW_Y(r) + SIT_BASE, ROW_Z(r) + SEAT_FRONT];
};
/** people still choosing clothes stand in the right-hand aisle near the front */
export const standPos = (i: number): V3 => [3.45 + (i % 2) * 0.85, 0, -6.4 + Math.floor(i / 2) * 0.95];
export const STAND_MAX = 8;

export class Theater {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private sun = new THREE.DirectionalLight("#fff1dc", 2.6);
  private curtains: { mesh: THREE.Mesh; side: number; tie: THREE.Mesh }[] = [];
  private curtainMats: THREE.MeshLambertMaterial[] = [];
  private doorMats: THREE.MeshLambertMaterial[] = [];
  private doors: { pivot: THREE.Group; side: number; room: THREE.MeshBasicMaterial; spill: THREE.MeshBasicMaterial }[] = [];
  private screenMat: THREE.MeshBasicMaterial;
  private glow: { mat: THREE.MeshBasicMaterial; base: THREE.Color }[] = [];
  private beam: THREE.Mesh; private beamMat: THREE.MeshBasicMaterial;
  private floorPool: THREE.Mesh; private wallPool: THREE.Mesh; private poolMats: THREE.MeshBasicMaterial[] = [];
  private frustum = new THREE.Frustum(); private m4 = new THREE.Matrix4(); private sph = new THREE.Sphere();
  private lastCurtain = -1;

  constructor() {
    const R = this.root;
    const b = new Batch();
    const m = {
      carpet: lam("c_carpet", () => ({ map: carpetTex() })),
      riser: lam("c_riser", () => ({ color: "#121213" })),
      wall: lam("c_wall", () => ({ map: wallPanelTex() })),
      dark: lam("c_dark", () => ({ color: "#111113" })),
      ceiling: lam("c_ceil", () => ({ color: "#0e0e10" })),
      stage: lam("c_stage", () => ({ map: stageWoodTex() })),
      stageFace: lam("c_stageFace", () => ({ color: "#2a1a1f" })),
      prosc: lam("c_prosc", () => ({ map: prosceniumTex() })),
      gold: lam("c_gold", () => ({ color: "#d6a64e" })),
      seat: lam("c_seat", () => ({ map: velvetTex("c_seatVel", "#a8283a") })),
      seatBack: lam("c_seatBack", () => ({ color: "#1c1c1e" })),
      arm: lam("c_arm", () => ({ color: "#1a1a1c" })),
      curtain: lam("c_curtain", () => ({ map: velvetTex("c_curtVel", "#b3243a"), side: THREE.DoubleSide })),
      door: lam("c_door", () => ({ color: "#26262a" })),
      black: unlit("c_black", () => ({ color: new THREE.Color("#050407") })),
      blackDS: new THREE.MeshBasicMaterial({ color: new THREE.Color("#050407"), side: THREE.DoubleSide, fog: false }),
      wingDoor: lam("c_wingDoor", () => ({ color: "#6a4632" })),
      wingDoorPanel: lam("c_wingDoorPanel", () => ({ color: "#7d5640" })),
    };
    const W = HALL.halfW, S = STAGE;

    // ---------------- house floor: front floor + 4 tiers + back walkway ----------------
    b.add(quadUp(-W, W, ROW_Z(0) + 0.62, S.lip, 0, 2), m.carpet);
    for (let r = 1; r < ROWS.length; r++) {
      const z0 = ROW_Z(r) - 0.63, z1 = ROW_Z(r) + 0.62, y = ROW_Y(r);
      b.add(quadUp(-W, W, z1, z0, y, 2), m.carpet);
      b.add(quad(V(-W, y - 0.34, z0), V(W, y - 0.34, z0), V(W, y, z0), V(-W, y, z0)).scale(1, 1, 1), m.riser); // riser faces the stage
      this.glowBox(R, box(0, y - 0.03, z0 - 0.012, 2 * W, 0.025, 0.02), "#ffcf6b", 1.6); // step light
    }
    const yb = ROW_Y(ROWS.length - 1);
    b.add(quadUp(-W, W, HALL.back, ROW_Z(ROWS.length - 1) + 0.62, yb, 2), m.carpet);
    // tiers' sides, so the stack reads as solid from the stage
    for (let r = 1; r < ROWS.length; r++) for (const sx of [-1, 1]) b.add(boxGeo(V(sx > 0 ? W - 0.02 : -W, 0, ROW_Z(r) - 0.63), V(sx > 0 ? W : -W + 0.02, ROW_Y(r), HALL.back)), m.riser);

    // ---------------- walls + ceiling ----------------
    for (const sx of [-1, 1]) {
      const x = sx * W;
      // house segment (z -7.4 .. back)
      b.add(sx < 0 ? quad(V(x, 0, HALL.back), V(x, 0, -7.4), V(x, HALL.ceil, -7.4), V(x, HALL.ceil, HALL.back), 12.4 / 2.6, HALL.ceil / 2.6)
        : quad(V(x, 0, -7.4), V(x, 0, HALL.back), V(x, HALL.ceil, HALL.back), V(x, HALL.ceil, -7.4), 12.4 / 2.6, HALL.ceil / 2.6), m.wall);
      // wing door segment: lintel above a dark opening (z -9.0 .. -7.4, y 1.0 .. 3.6)
      const z0 = S.prosc, z1 = -7.4, yt = 3.6;
      b.add(sx < 0 ? quad(V(x, yt, z1), V(x, yt, z0), V(x, HALL.ceil, z0), V(x, HALL.ceil, z1)) : quad(V(x, yt, z0), V(x, yt, z1), V(x, HALL.ceil, z1), V(x, HALL.ceil, z0)), m.wall);
      // backstage: a dark room open toward the stage, so the door can swing into it and the MC is seen in the doorway
      const xb = sx * (W + 1.8), xo = sx * W;
      m.blackDS = new THREE.MeshBasicMaterial({ color: new THREE.Color("#050407"), side: THREE.DoubleSide, fog: false });
      b.add(quad(V(xb, S.top, z0), V(xb, S.top, z1), V(xb, yt, z1), V(xb, yt, z0)), m.blackDS);
      b.add(quad(V(xo, S.top, z0), V(xb, S.top, z0), V(xb, S.top, z1), V(xo, S.top, z1)), m.blackDS);
      b.add(quad(V(xo, yt, z0), V(xb, yt, z0), V(xb, yt, z1), V(xo, yt, z1)), m.blackDS);
      b.add(quad(V(xo, S.top, z0), V(xb, S.top, z0), V(xb, yt, z0), V(xo, yt, z0)), m.blackDS);
      b.add(quad(V(xo, S.top, z1), V(xb, S.top, z1), V(xb, yt, z1), V(xo, yt, z1)), m.blackDS);
      // the door itself: hinged on the audience-side jamb, opens inward (away from the stage)
      const pivot = new THREE.Group();
      pivot.position.set(xo, S.top, z1);
      const leafW = z1 - z0, leafH = yt - S.top - 0.02;
      const leaf = new THREE.Mesh(boxGeo(V(-0.035, 0, -leafW + 0.02), V(0.035, leafH, 0)), m.wingDoor);
      leaf.castShadow = true; leaf.receiveShadow = true;
      const panelGeo = (zz: number) => boxGeo(V(-0.05, 0.25, zz - 0.62), V(0.05, leafH - 0.25, zz - 0.08));
      const panels = new THREE.Mesh(mergeGeos([panelGeo(0), panelGeo(-0.78)]), m.wingDoorPanel);
      const knob = new THREE.Mesh(box(0, 1.05, -leafW + 0.22, 0.16, 0.08, 0.08), m.gold);
      pivot.add(leaf, panels, knob);
      R.add(pivot);
      // light spilling out of the doorway onto the stage floor when the door is open
      const spillMat = new THREE.MeshBasicMaterial({ map: poolTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0, color: new THREE.Color("#ffc27a") });
      const spill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), spillMat);
      spill.rotation.x = -Math.PI / 2; spill.layers.set(NOINK);
      spill.position.set(xo - sx * 0.9, S.top + 0.006, (z0 + z1) / 2); spill.scale.set(2.0, 1.9, 1);
      R.add(spill);
      this.doors.push({ pivot, side: sx, room: m.blackDS, spill: spillMat });
      // glowing exit sign over the door, facing the stage
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.34), new THREE.MeshBasicMaterial({ map: exitTex(), color: new THREE.Color(1.4, 1.4, 1.4), fog: false }));
      sign.rotation.y = -sx * Math.PI / 2; sign.position.set(xo - sx * 0.02, yt + 0.42, (z0 + z1) / 2);
      R.add(sign); this.glow.push({ mat: sign.material as THREE.MeshBasicMaterial, base: new THREE.Color(1.4, 1.4, 1.4) });
      b.add(boxGeo(V(sx < 0 ? -W - 0.02 : W - 0.06, yt - 0.04, z0 - 0.05), V(sx < 0 ? -W + 0.06 : W + 0.02, yt + 0.1, z1 + 0.05)), m.gold); // lintel trim
      // sconces
      for (const z of [-5.2, -1.2, 2.8]) {
        b.add(box(x - sx * 0.06, 4.1, z, 0.12, 0.5, 0.32), m.gold);
        this.glowQuad(R, x - sx * 0.125, 4.18, z, sx, 0.22, 0.34, "#ffd28a", 2.2);
      }
    }
    b.add(quadDown(-W, W, S.wall, HALL.back, HALL.ceil, 3), m.ceiling);
    // back wall with the booth window and the exit
    b.add(quad(V(W, 0, HALL.back), V(-W, 0, HALL.back), V(-W, HALL.ceil, HALL.back), V(W, HALL.ceil, HALL.back), 4, 3.5), m.wall);
    this.glowQuad(R, 0, 5.4, HALL.back - 0.02, 0, 1.4, 0.7, "#9fc8ff", 1.5); // projection booth window
    b.add(boxGeo(V(-0.8, 5.0, HALL.back - 0.08), V(0.8, 5.08, HALL.back)), m.gold);
    b.add(boxGeo(V(3.0, yb, HALL.back - 0.06), V(4.4, yb + 2.2, HALL.back)), m.door);
    const exit = new THREE.Mesh(quad(V(4.1, yb + 2.35, HALL.back - 0.03), V(3.3, yb + 2.35, HALL.back - 0.03), V(3.3, yb + 2.65, HALL.back - 0.03), V(4.1, yb + 2.65, HALL.back - 0.03)),
      new THREE.MeshBasicMaterial({ map: exitTex(), color: new THREE.Color(1.3, 1.3, 1.3), fog: false }));
    R.add(exit); this.glow.push({ mat: exit.material as THREE.MeshBasicMaterial, base: new THREE.Color(1.3, 1.3, 1.3) });

    // ---------------- stage, proscenium, screen ----------------
    b.add(boxGeo(V(-W, 0, S.wall), V(W, S.top, S.lip)), m.stageFace);
    b.add(quadUp(-W, W, S.lip, S.wall, S.top + 0.001, 2.4), m.stage);
    b.add(boxGeo(V(-W, S.top - 0.06, S.lip - 0.04), V(W, S.top + 0.012, S.lip + 0.02)), m.gold); // lip trim
    for (let i = 0; i < 9; i++) this.glowBox(R, box(-4 + i, 0.5, S.lip + 0.015, 0.1, 0.06, 0.02), "#ffcf6b", 1.4); // foot lights in the lip face
    // proscenium arch: two pillars + header, gold edge around the opening
    for (const sx of [-1, 1]) {
      b.add(boxGeo(V(sx < 0 ? -W : S.open, S.top, S.prosc - 0.2), V(sx < 0 ? -S.open : W, HALL.ceil, S.prosc + 0.2)), m.prosc);
      b.add(boxGeo(V(sx * S.open - 0.09, S.top, S.prosc - 0.24), V(sx * S.open + 0.09, S.openTop + 0.09, S.prosc + 0.24)), m.gold);
    }
    b.add(boxGeo(V(-S.open, S.openTop, S.prosc - 0.2), V(S.open, HALL.ceil, S.prosc + 0.2)), m.prosc);
    b.add(boxGeo(V(-S.open - 0.09, S.openTop - 0.09, S.prosc - 0.24), V(S.open + 0.09, S.openTop + 0.09, S.prosc + 0.24)), m.gold);
    // behind the arch: the screen wall, black masking and the screen
    b.add(quad(V(-W, S.top, S.wall), V(W, S.top, S.wall), V(W, HALL.ceil, S.wall), V(-W, HALL.ceil, S.wall)), m.dark);
    b.add(boxGeo(V(-SCREEN.w / 2 - 0.18, SCREEN.cy - SCREEN.h / 2 - 0.18, SCREEN.z - 0.1), V(SCREEN.w / 2 + 0.18, SCREEN.cy + SCREEN.h / 2 + 0.18, SCREEN.z - 0.02)), m.black);
    this.screenMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1), fog: false, toneMapped: true });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), this.screenMat);
    screen.position.set(0, SCREEN.cy, SCREEN.z); screen.layers.set(NOINK);
    R.add(screen);

    // ---------------- seats ----------------
    for (let r = 0; r < ROWS.length; r++) {
      const y = ROW_Y(r), z = ROW_Z(r);
      for (let c = 0; c < COLS; c++) {
        const x = SEAT_X(c);
        b.add(box(x, y + 0.4, z - 0.02, 0.56, 0.13, 0.5), m.seat); // cushion
        b.add(box(x, y + 0.77, z + 0.3, 0.6, 0.66, 0.1), m.seat); // back (velvet facing the sitter)
        b.add(box(x, y + 0.77, z + 0.36, 0.62, 0.7, 0.04), m.seatBack); // shell
        b.add(box(x, y + 0.17, z + 0.02, 0.4, 0.34, 0.3), m.arm); // pedestal
      }
      for (let c = 0; c <= COLS; c++) {
        const x = SEAT_X(c) - 0.5;
        b.add(box(x, y + 0.62, z + 0.02, 0.09, 0.06, 0.52), m.arm);
        b.add(box(x, y + 0.3, z + 0.2, 0.07, 0.6, 0.08), m.arm);
      }
    }
    b.build(R);

    // ---------------- curtain (rebuilt when it moves), valance in front ----------------
    for (const side of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(1, 1, CUR_COLS, CUR_ROWS);
      const mesh = new THREE.Mesh(geo, m.curtain);
      mesh.castShadow = true; mesh.receiveShadow = true;
      R.add(mesh);
      // the gold rope that ties the gathered drape back (only once it is open)
      const tie = new THREE.Mesh(box(0, 0, 0, 0.7, 0.09, 0.42), m.gold);
      tie.castShadow = true;
      R.add(tie);
      this.curtains.push({ mesh, side, tie });
    }
    this.curtainMats = [m.curtain];
    this.doorMats = [m.wingDoor, m.wingDoorPanel];
    const valMat = lam("c_valance", () => ({ map: valanceTex(), alphaTest: 0.5, side: THREE.DoubleSide }));
    const val = new THREE.Mesh(quad(V(-S.open - 0.05, S.openTop - 1.05, S.prosc - 0.26), V(S.open + 0.05, S.openTop - 1.05, S.prosc - 0.26), V(S.open + 0.05, S.openTop + 0.05, S.prosc - 0.26), V(-S.open - 0.05, S.openTop + 0.05, S.prosc - 0.26)), valMat);
    val.receiveShadow = true;
    R.add(val);
    this.curtainMats.push(valMat);

    // ---------------- follow spot: beam from the booth, pools on the floor and the curtain ----------------
    this.beamMat = new THREE.MeshBasicMaterial({ map: beamTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, opacity: 0 });
    const cone = new THREE.CylinderGeometry(1, 0.06, 1, 40, 1, true);
    cone.translate(0, 0.5, 0); cone.rotateX(Math.PI / 2); // along +z, from the apex (z 0) to the wide end (z 1)
    this.beam = new THREE.Mesh(cone, this.beamMat);
    this.beam.layers.set(NOINK); this.beam.renderOrder = 5;
    R.add(this.beam);
    const pm = () => { const mm = new THREE.MeshBasicMaterial({ map: poolTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 }); this.poolMats.push(mm); return mm; };
    this.floorPool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), pm());
    this.floorPool.rotation.x = -Math.PI / 2; this.floorPool.layers.set(NOINK);
    this.wallPool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), pm());
    this.wallPool.layers.set(NOINK);
    R.add(this.floorPool, this.wallPool);

    // ---------------- key light ----------------
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -14; sc.right = 14; sc.top = 14; sc.bottom = -14; sc.near = 1; sc.far = 80; sc.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.03;
    R.add(this.sun, this.sun.target);
    this.setCurtain(0);
  }

  private glowQuad(R: THREE.Object3D, x: number, y: number, z: number, faceX: number, w: number, h: number, col: string, k: number) {
    const base = new THREE.Color(col).multiplyScalar(k);
    const mat = new THREE.MeshBasicMaterial({ color: base.clone(), fog: false });
    const g = new THREE.PlaneGeometry(w, h);
    if (faceX) g.rotateY(-faceX * Math.PI / 2); else g.rotateY(Math.PI);
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(x, y, z);
    R.add(mesh);
    this.glow.push({ mat, base });
  }
  private glowBox(R: THREE.Object3D, geo: THREE.BufferGeometry, col: string, k: number) {
    const base = new THREE.Color(col).multiplyScalar(k);
    const mat = new THREE.MeshBasicMaterial({ color: base.clone(), fog: false });
    R.add(new THREE.Mesh(geo, mat));
    this.glow.push({ mat, base });
  }

  /**
   * 0 = closed (the two halves meet in the middle), 1 = drawn to the sides and tied back.
   * A real tab curtain: the rail at the top pulls first and the hem drags behind, the fabric bunches into deeper folds
   * as it gathers, and the open drape is pinched by a gold tieback a third of the way up, so it stays visible at the
   * sides of the stage instead of vanishing behind the proscenium.
   */
  private setCurtain(open: number) {
    if (Math.abs(open - this.lastCurtain) < 1e-4) return;
    this.lastCurtain = open;
    const S = STAGE, H = S.openTop + 0.2 - S.top, closedW = S.open + 0.12, folds = 11, TIE = 0.3;
    const smooth = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
    /** width of the open drape at height yy (0 hem .. 1 rail): wide at the rail, pinched at the tieback, flared at the floor */
    const openW = (yy: number) => yy > TIE ? lerp(0.5, 1.7, Math.pow((yy - TIE) / (1 - TIE), 1.4)) : lerp(0.5, 0.95, Math.pow((TIE - yy) / TIE, 1.6));
    const n = CUR_COLS + 1;
    for (const { mesh, side, tie } of this.curtains) {
      const pos = (mesh.geometry as THREE.PlaneGeometry).attributes.position as THREE.BufferAttribute;
      for (let j = 0; j <= CUR_ROWS; j++) {
        const yy = 1 - j / CUR_ROWS; // PlaneGeometry rows run top to bottom
        const ey = smooth(open * 1.3 - (1 - yy) * 0.3); // the rail leads, the hem follows
        const w = lerp(closedW, openW(yy), ey);
        const gather = 1 - w / closedW; // 0 flat .. ~0.9 bunched
        const amp = 0.05 + 0.2 * gather;
        const swing = Math.sin(Math.PI * smooth(open)) * 0.25 * (1 - yy); // the hem swings while travelling
        for (let i = 0; i < n; i++) {
          const s = i / (n - 1); // 0 = inner (leading) edge, 1 = outer edge
          const x = side * (S.open + 0.15 - w * (1 - s) + swing * (1 - s));
          const z = S.curtainZ + amp * Math.sin(s * folds * Math.PI * 2 + (side > 0 ? 1.3 : 0)) * (0.7 + 0.3 * yy);
          pos.setXYZ(j * n + i, x, S.top + yy * H, z);
        }
      }
      pos.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
      mesh.geometry.computeBoundingSphere();
      const tieOn = smooth((open - 0.8) / 0.2);
      tie.visible = tieOn > 0.01;
      tie.position.set(side * (S.open + 0.15 - openW(TIE) / 2 - 0.05), S.top + TIE * H, S.curtainZ + 0.05);
      tie.scale.set(tieOn, 1, 1);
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
    // ---- camera ----
    cam.position.set(...f.cam.pos); cam.up.set(0, 1, 0); cam.lookAt(...f.cam.look);
    cam.fov = f.cam.fov; cam.near = 0.05; cam.far = 200; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    cam.layers.enable(NOINK);

    // ---- light: the key comes from the house side (over the booth); house level dims everything but the spot ----
    const h = f.house, k = 0.16 + 0.84 * h;
    const sunDir = new THREE.Vector3(-0.35, 0.78, 0.6).normalize();
    this.sun.position.set(0, 2, -3).addScaledVector(sunDir, 40); this.sun.target.position.set(0, 2, -3);
    this.sun.intensity = 2.6;
    TONE.uLitCol.value.set(1.28 * k, 1.13 * k, 0.98 * k); TONE.uShadeCol.value.set(0.62 * k, 0.6 * k, 0.64 * k);
    TONE.uShadeLift.value.set(0.03 * k, 0.03 * k, 0.03 * k);
    TONE.uLambert.value = 0.32; TONE.uSideK.value = 0.9; TONE.uTerm.value = 0.25; TONE.uBounce.value.set(0.03 * k, 0.012 * k, 0); TONE.uSat.value = 1.06;
    CHAR.uCharTint.value.set(1.0, 0.93, 0.86); CHAR.uCharShade.value = 0.9; CHAR.uGrad.value = 0.08; CHAR.uBodyGrad.value = 0.2; CHAR.uSideTint.value.set(0.9, 0.89, 0.92);
    for (const g of this.glow) g.mat.color.copy(g.base).multiplyScalar(0.12 + 0.88 * h);

    // ---- curtain + screen: stage lights keep the velvet readable while the house goes dark ----
    this.setCurtain(f.curtain);
    for (const d of this.doors) {
      const o = d.side < 0 ? f.doors[0] : f.doors[1];
      d.pivot.rotation.y = (d.side < 0 ? 1 : -1) * 1.35 * o;
      d.room.color.set("#050407").lerp(ROOM_LIT, Math.min(1, o * 1.5)); // the lit corridor behind the door
      d.spill.opacity = 0.55 * o;
    }
    for (const cm of this.curtainMats) cm.color.setScalar(Math.max(1, 0.62 / k));
    for (const dm of this.doorMats) dm.color.setScalar(Math.max(1, 0.34 / k));
    if (this.screenMat.map !== f.screenTex) { this.screenMat.map = f.screenTex; this.screenMat.needsUpdate = true; }
    this.screenMat.color.setScalar(f.screenK);

    // ---- follow spot on the MC ----
    const spot = f.mc.visible ? f.spot : 0;
    const tgt = new THREE.Vector3(f.mc.x, STAGE.top + 1.0, MC_Z), src = new THREE.Vector3(0.6, 6.2, HALL.back - 0.3);
    const len = src.distanceTo(tgt) + 1.2;
    this.beam.position.copy(src); this.beam.lookAt(tgt); this.beam.scale.set(1.25, 1.25, len);
    this.beam.visible = spot > 0.01; this.beamMat.opacity = 0.45 * spot;
    this.floorPool.position.set(f.mc.x, STAGE.top + 0.004, MC_Z + 0.1); this.floorPool.scale.set(2.6, 2.0, 1);
    this.wallPool.position.set(f.mc.x + 0.15, STAGE.top + 1.6, STAGE.curtainZ + 0.32); this.wallPool.scale.set(3.4, 3.6, 1);
    // the pool on the curtain only exists while the curtain is there to catch it
    this.poolMats[0].opacity = 0.75 * spot; this.poolMats[1].opacity = 0.42 * spot * (1 - f.curtain);
    this.floorPool.visible = this.wallPool.visible = spot > 0.01;

    // ---- cast ----
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0); right.y = 0; right.normalize();
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let ai = 0, fi = 0;
    const used: Actor[] = [], fused: Fx[] = [];
    const place = (key: string, pos: V3, draw: (p: any) => void, mirror: boolean, bright: number, scale = 1, contact = false) => {
      const d = cam.position.distanceTo(new THREE.Vector3(pos[0], pos[1] + 0.9, pos[2]));
      const [w, hh, kk] = tierLive(d);
      const act = this.actor(ai++);
      act.r = this.pool.req(key, w, hh, kk, draw);
      act.mesh.visible = true;
      act.mesh.position.set(...pos);
      act.mesh.rotation.set(0, Math.atan2(cam.position.x - pos[0], cam.position.z - pos[2]), 0);
      act.mesh.scale.set((mirror ? -1 : 1) * scale, scale, scale);
      act.mat.color.setScalar(bright);
      used.push(act);
      if (contact) {
        const fx = this.fx(fi++);
        fx.r = this.pool.req("blob|c|#3a2a3a", 128, 128, 1, contactDraw("#3a2a3a"));
        fx.mesh.visible = true; fx.mesh.position.set(pos[0], pos[1] + 0.012, pos[2]); fx.mesh.rotation.set(-Math.PI / 2, 0, 0); fx.mesh.scale.set(0.62, 0.42, 1);
        fused.push(fx);
      }
    };
    const crowdK = 0.22 + 0.78 * h;
    for (const p of f.people) {
      let pos: V3;
      if (p.seat != null) pos = seatPos(p.seat);
      else if (f.showStanding && p.stand != null && p.stand < STAND_MAX) pos = standPos(p.stand);
      else continue;
      pos = [pos[0], pos[1] + Math.max(0, p.hop) * 0.12, pos[2]];
      if (!this.frustum.intersectsSphere(this.sph.set(new THREE.Vector3(pos[0], pos[1] + 0.9, pos[2]), 1.4))) continue;
      if (p.pop <= 0.01) continue;
      const pose = drawPerson(lookToOutfit(p.look), lookSeed(p.look), {
        x: pos[0], z: pos[2], yaw: Math.PI, mode: p.seat != null ? "sit" : "stand", expr: p.expr ?? lookExpr(p.look),
        arms: p.seat != null ? "hang" : "hang", lid: p.blink, headTilt: p.tilt,
      }, cam.position, right, sunDir);
      place(`P|${p.id}|${fkey(p.look)}|${pose.key}`, pos, pose.draw, pose.mirror, crowdK, p.pop, p.seat == null);
    }
    if (f.mc.visible) {
      const yaw = f.mc.walking ? (f.mc.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : 0;
      const pose = drawPerson(MC_OUTFIT, MC_SEED, {
        x: f.mc.x, z: MC_Z, yaw, mode: f.mc.walking ? "walk" : "stand", walkPhase: f.mc.walkPhase, expr: f.mc.expr, arms: f.mc.arms,
        talk: f.mc.talk, lid: f.mc.blink, headTilt: f.mc.tilt,
      }, cam.position, right, sunDir);
      place(`MC|${pose.key}`, [f.mc.x, STAGE.top, MC_Z], pose.draw, pose.mirror, Math.max(crowdK, 0.3 + 0.85 * spot), 1, true);
    }
    for (let i = ai; i < this.actors.length; i++) this.actors[i].mesh.visible = false;
    for (let i = fi; i < this.fxs.length; i++) this.fxs[i].mesh.visible = false;
    this.pool.flush();
    for (const a of used) a.bind();
    for (const x of fused) x.bind();
  }
}

type Pose = { x: number; z: number; yaw: number; mode: "sit" | "stand" | "walk"; expr: Expr; arms: ArmPose; talk?: number; lid?: number; walkPhase?: number; headTilt?: number };

/** front / back / side drawing for one pose as seen from the camera (the film's office.ts drawFor) */
function drawPerson(o: Outfit, seed: number, a: Pose, camPos: THREE.Vector3, camRight: THREE.Vector3, sun: THREE.Vector3) {
  const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
  const tx = camPos.x - a.x, tz = camPos.z - a.z, tl = Math.hypot(tx, tz) || 1;
  const toward = (fx * tx + fz * tz) / tl;
  const across = fx * camRight.x + fz * camRight.z;
  if (a.mode === "walk" && Math.abs(toward) < 0.75) {
    const mirror = across < 0, light = light2D(sun, camRight, mirror);
    const so: SideOpts = { mode: "march", phase: q(a.walkPhase ?? 0, 16), expr: a.expr, blink: a.lid ?? 0, stride: 0.7, stomp: 0.4, light, seed };
    return { key: `S|${fkey(so)}`, mirror, draw: (p: any) => bodySide(p, o, so) };
  }
  const back = toward < -0.35;
  const facing = Math.abs(across) > 0.35 && !back ? (across > 0 ? 1 : -1) : 0;
  const light = light2D(sun, camRight);
  const fo: FrontOpts = {
    mode: a.mode === "sit" ? "sit" : a.mode === "walk" ? "stroll" : "stand", phase: q(a.walkPhase ?? 0, 16),
    expr: a.expr, arms: a.arms, talk: q(a.talk ?? 0, 6), blink: a.lid ?? 0, back, facing: facing as -1 | 0 | 1,
    look: facing * 0.8, headTilt: Math.round(a.headTilt ?? 0), light, seed,
  };
  return { key: `F|${fkey(fo)}`, mirror: false, draw: (p: any) => bodyFront(p, o, fo) };
}
