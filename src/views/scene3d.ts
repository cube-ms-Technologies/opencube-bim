// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// One three.js scene shared by every 3D and section view. Meshes are rebuilt only when an
// element's derived geometry changes. Units inside the root group are millimetres, measured from
// the scene's origin (`origin`), which the root's position adds back: the buffers hold small numbers
// that 32-bit floats keep exact even for a model placed at survey coordinates, while everything
// read from the scene (picks, boxes, matrices, cameras) stays in world metres.
// Large models: the elements are also drawn from merged batches (views/batches.js) in 3D and
// section views, a shape placed by a matrix (solids.register's `instanced`: a linked model at each of
// its placements) is held once however many elements draw it, picking goes through box and triangle
// indexes (views/bvh.js), and a frame that only moves the camera skips bringing the meshes and
// their styles up to date, and three.js's walk for world matrices skips the elements' (views/still.js).
import { overlays3d, objects3d, solids, solidsOverrides } from '../kernel/api.js';
import * as THREE from 'three';
import { partsFor, solidsFor, instancedParts } from '../geometry/solids.js';
import { extraParts } from '../geometry/planeExtras.js';
import { elementShown } from './display.js';
import { classTrait } from '../model/foreign.js';
import { viewGraphics, override3d } from '../model/overrides.js';
import { Batches, type BatchStyle, disposeBatchMaterial } from './batches.js';
import { Still, fix } from './still.js';
import { rayBoxes, creaseEdges } from './bvh.js';
import { indexedRaycast, trianglesOf } from './meshPick.js';
import { syncDone, syncOnly, restyles, pickIndexOf } from './sceneEdits.js';
import type { Numbers } from './bvh.js';
import type { Doc, ElementRec, ViewRec } from '../model/doc.js';
import type { Geo, Regen } from '../geometry/regen.js';
import type { Detail } from '../geometry/solids.js';
import type { Doc as ApiDoc, Object3dDef, Part, Point3 } from '../plugin-api/declared.js';
import type { Vec3Like } from '../core/vec3.js';

// The scene's types: src/views/scene3dTypes.ts.
import type {
  Mesh, Edges, Object3D, Group, GroupOf, ColourMaterial, BufferGeometry, Box3, Camera, WebGLRenderer, Raycaster, Positions,
  Part3D, HeldShape, SceneObj, TempHide, SyncState, PreviewOpts, PrepareOpts, LinkMark, PickIndex, Hit, PartsEntry, Override3d, StyleCtx
} from './scene3dTypes.js';
import { ctx2d } from '../ui/dom.js';
export type {
  Mesh, Edges, Object3D, Group, GroupOf, Material, ColourMaterial, BufferGeometry, Box3, Vector3, Camera, WebGLRenderer, Raycaster, Positions,
  Part3D, HeldShape, SceneObj, TempHide, SyncState, PreviewOpts, PrepareOpts, LinkMark, PickIndex, Hit
} from './scene3dTypes.js';

// Triangle parts by element, kept for when an element is drawn again (another detail level, a section view's cut) until another project is open (forgetParts),
// and only up to partsBudget bytes, the least recently used going first: once the 3D view has made its own (32-bit) copy, keeping every element's parts (in
// 64-bit numbers) was the largest use of memory in a large project's 3D view (520 MB of 2 GB for 125,000 elements).
const partsCache = new Map<string, PartsEntry>(); // key -> { sig, parts, bytes, stamp }
let partsBudget = 128 * 1048576;
/** Keep fewer of them (phones and tablets, whose browsers stop a page that takes much: src/views/view3d.js). */
export function keepFewerParts(): void { partsBudget = 16 * 1048576; }
let partsBytes = 0, partsStamp = 0, partsQueue: (string | number)[] = [], partsHead = 0; // use order: [key, stamp, ...]
const partsSize = (parts: Part3D[]) => { let s = 0; for (const p of parts) s += (p.pos as Float32Array)?.byteLength ?? (p.pos?.length || 0) * 8; return s; };
function touchParts(key: string, e: PartsEntry): void { e.stamp = ++partsStamp; partsQueue.push(key, e.stamp); }
function keepParts(key: string, entry: PartsEntry): void {
  const old = partsCache.get(key);
  if (old) partsBytes -= old.bytes ?? 0;
  entry.bytes = partsSize(entry.parts);
  partsCache.set(key, entry);
  partsBytes += entry.bytes;
  touchParts(key, entry);
  // the least recently used go first (a use later in the queue makes an earlier mark stale)
  while (partsBytes > partsBudget && partsHead < partsQueue.length) {
    const k = partsQueue[partsHead] as string, stamp = partsQueue[partsHead + 1];
    partsHead += 2;
    const e = partsCache.get(k);
    if (e && e.stamp === stamp && k !== key) { partsCache.delete(k); partsBytes -= e.bytes ?? 0; }
  }
  if (partsHead > 200000) { partsQueue = partsQueue.slice(partsHead); partsHead = 0; }
}
export function forgetParts(): void { partsCache.clear(); partsBytes = 0; partsQueue = []; partsHead = 0; } // (all at once: views/forget3d.js)
const BIG_MESH = 2000; // triangles: a mesh this large is picked through an index of its triangles

// The crease edges of a buffer of triangles as line geometry (creaseEdges: what THREE.EdgesGeometry
// draws, far faster). pos: the triangles as the mesh holds them (32-bit, measured from the origin).
function edgeGeometry(pos: Numbers): BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(creaseEdges(pos, 25), 3));
  return g;
}

// What the classes registered for 3D views (their solids, the objects plugins build): a change to
// it makes the next sync look at every element again.
let registered = 0;
for (const reg of [objects3d, solids, solidsOverrides]) reg.onChange(() => { registered++; });

// The scene's origin sits on a whole kilometre near the middle of the model, and stays at zero for a
// model whose middle is within a kilometre of the project's zero (so such a model draws exactly as
// it did). It moves only when the model's middle goes more than a kilometre from it: then every
// buffer is built again.
const ORIGIN_STEP = 1e6; // mm
const nearTo = (c: number[], o: number[]) => c.every((v, i) => Math.abs(v - o[i]) <= ORIGIN_STEP);

// The look in 3D: sky-and-ground light with a warm key and a cool fill, and navy-tinted edges.
// Every face is flat (triangles as made, never smoothed), so lit materials take each face's
// normal from its slope on screen (flatShading) and meshes store no normals: half the memory.
const LIGHT = { sky: 0xf2f8fc, ground: 0xc8bfb3, hemi: 1.55, key: 0xfff4e8, keyI: 1.45, fill: 0xd6e7f4, fillI: 0.5 };
const INK = 0x1d2c3d; // edges

// Triangle parts for an element at a detail level, cached by geometry signature.
export function getParts(el: ElementRec, g: Geo | null | undefined, detail: Detail): Part3D[] {
  if (!g) return [];
  const key = `${el.id}|${detail}`;
  const c = partsCache.get(key);
  if (c && c.sig === g.sig) { touchParts(key, c); return c.parts; }
  // with what shows over the element: face finishes, and 3D Lines' bars (geometry/planeExtras.js)
  const parts = [...(partsFor(el, g, detail) || []), ...extraParts(el, g)].filter((p: Part) => !p.empty && p.pos?.length) as Part3D[];
  keepParts(key, { sig: g.sig, parts });
  return parts;
}

// Positions as a buffer attribute: a Float32Array as it is (no copy), anything else copied into one.
const attr = (pos: Numbers) => (pos instanceof Float32Array ? new THREE.BufferAttribute(pos, 3) : new THREE.Float32BufferAttribute(pos, 3));

export class Scene3D {
  /** The sky-and-ground light. */
  declare ambient: THREE.HemisphereLight;
  /** The elements merged by material, for 3D and section views. */
  declare batches: Batches;
  /** Whether the edges of leaves and the like are made (addSoftEdges): from the first view that draws them on. */
  declare softEdges?: boolean;
  /** Those edges, which a shaded 3D view leaves out. */
  declare softLines: WeakSet<object>;
  /** Chunks of the batches still to build after the last prepare. */
  declare batchesLeft?: number;
  /** Whether the frame being prepared draws from the batches. */
  declare batchOn: boolean;
  /** How the batches draw the frame being prepared, or null (not from the batches). */
  declare batchStyle?: BatchStyle | null;
  declare dark: boolean;
  declare detail: Detail;
  declare drawMat: ColourMaterial;
  declare edgeMat: ColourMaterial;
  declare edgeMatDrawing: ColourMaterial;
  declare edgeMatInk: ColourMaterial;
  declare edgeMatLight: ColourMaterial;
  /** What the elements' groups hang from: the walk over the scene before a frame does not go into it (src/views/still.js). */
  declare els: Still;
  declare ghostEdge: ColourMaterial;
  declare ghostMat: ColourMaterial;
  declare ghostMatDark: ColourMaterial;
  declare hlEdge: ColourMaterial;
  declare hlMat: ColourMaterial;
  declare hoverEdge: ColourMaterial;
  /** Face materials tinted toward the hover blue, by the material's uuid. */
  declare hoverMats: Map<string, ColourMaterial>;
  declare markHover: ColourMaterial;
  /** Elements inside linked models picked out (markLinked). */
  declare marks: GroupOf<Mesh | Edges>;
  declare markSel: ColourMaterial;
  declare marksKey: string;
  declare matEpoch: number;
  /** Face materials, by style, material and theme. */
  declare mats: Map<string, ColourMaterial>;
  /** The elements' objects, by element id. */
  declare objs: Map<string, SceneObj>;
  /** What the root's buffers are measured from (mm). */
  declare origin: number[];
  declare originKey: string | null;
  declare originRegen?: Regen;
  /** The tiles laid over the model (views.overlay3d). */
  declare overlay: GroupOf<THREE.Mesh<BufferGeometry, THREE.MeshBasicMaterial>>;
  declare overlayKey: string | null;
  /** Materials with a Graphic Override, by the material and the override. */
  declare ovMats?: Map<string, ColourMaterial>;
  /** Elements a plugin builds (views.object3d), looked at on every frame. */
  declare ownIds: string[];
  /** The boxes of every element mesh, indexed (pickIndex). */
  declare pickIdx?: PickIndex;
  /** Elements drawn from the batches in the frame being prepared. */
  declare plain: Set<SceneObj>;
  /** What the last prepare was for: its key, the element under the pointer's key, and how it styled them. */
  declare prep?: { key: string; hk: string; ctx: StyleCtx; at: string };
  /** The preview shown in place of an element being edited, or null. */
  declare preview: { key: string; group: GroupOf<Mesh | Edges>; meshes: Mesh[] } | null;
  declare renderer: WebGLRenderer | null;
  /** The group the elements hang from: millimetres, measured from the origin. */
  declare root: Group;
  declare scene: THREE.Scene;
  /** The ground that catches shadows in a sun study. */
  declare shadowPlane: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>;
  /** Shapes placed by matrices, by their positions. */
  declare shapes: Map<Positions, HeldShape>;
  /** The key light, which casts the shadows in a sun study. */
  declare sun: THREE.DirectionalLight;
  // what the last sync that finished was for, and the one going on (a slice a frame; only: the ids it looks at, after edits alone)
  declare syncDoc?: Doc;
  declare syncEpoch?: number;
  declare syncJob?: {
    doc: Doc; regen: Regen; epoch: number; key: string; els: ElementRec[]; i: number; seen: Set<string>; ownIds: string[]; only: Set<string> | null;
  } | null;
  declare syncKey?: string | null;
  declare syncRegen?: Regen;
  /** Solid colours that stand out (an issue under review), by colour. */
  declare tintMats?: Map<string | number, ColourMaterial>;
  /** Counts changes to the objects (picking index, prepare). */
  declare version: number;
  declare xrayMat: ColourMaterial;
  declare xrayMatDark: ColourMaterial;
  constructor() {
    this.scene = new THREE.Scene();
    this.root = new THREE.Group();
    this.root.scale.setScalar(0.001);
    // the scene and its elements stay where they are: their matrices are set when they change, not every frame
    this.scene.matrixAutoUpdate = false;
    this.root.matrixAutoUpdate = false;
    this.root.updateMatrix();
    this.scene.add(this.root);
    this.origin = [0, 0, 0]; // mm: what the root's buffers are measured from (placeOrigin)
    this.originKey = null;
    this.batches = new Batches(); // the elements merged by material, for 3D and section views
    this.root.add(this.batches.root);
    this.els = new Still(); // the elements' groups: their world matrices are worked out when they are built or moved
    this.root.add(this.els);
    this.plain = new Set(); // elements drawn from the batches in the frame being prepared
    this.batchOn = false;
    this.version = 0; // counts changes to the objects (picking index, prepare)
    this.matEpoch = 0;
    this.shapes = new Map(); // a shape placed by matrices (its positions) -> { geo, edges, refs }: held once
    this.ownIds = []; // elements a plugin builds (views.object3d): looked at on every frame (a picture sharpens by itself)
    // sky above, ground below (z is up), then a warm key light from the front left
    this.ambient = new THREE.HemisphereLight(LIGHT.sky, LIGHT.ground, LIGHT.hemi);
    this.ambient.position.set(0, 0, 1);
    this.scene.add(this.ambient);
    const sun = new THREE.DirectionalLight(LIGHT.key, LIGHT.keyI);
    sun.position.set(-0.45, -0.75, 1.0);
    this.scene.add(sun, sun.target);
    this.sun = sun;
    // tiles laid over the model (views.overlay3d)
    this.overlay = new THREE.Group() as GroupOf<THREE.Mesh<BufferGeometry, THREE.MeshBasicMaterial>>; // (it holds the tiles' mesh)
    this.overlay.visible = false;
    this.root.add(this.overlay);
    this.overlayKey = null;
    // the ground that catches shadows in a sun study
    this.shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0xe6e9ec, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }));
    this.shadowPlane.receiveShadow = true;
    this.shadowPlane.visible = false;
    this.scene.add(this.shadowPlane);
    const fill = new THREE.DirectionalLight(LIGHT.fill, LIGHT.fillI);
    fill.position.set(0.6, 0.5, 0.4);
    this.scene.add(fill);
    this.objs = new Map();
    this.softLines = new WeakSet();
    this.mats = new Map();
    this.edgeMat = new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.78 });
    this.edgeMatDrawing = new THREE.LineBasicMaterial({ color: 0x202020 }); // sections and sheets stay crisp
    this.edgeMatLight = new THREE.LineBasicMaterial({ color: 0x8a8a8a });
    this.hlMat = new THREE.MeshLambertMaterial({ flatShading: true, color: 0x5c9dff, emissive: 0x0a2f7a, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    this.hlEdge = new THREE.LineBasicMaterial({ color: 0x0b4fd1 });
    // the element under the pointer: its edges in light blue, its faces a touch bluer
    this.hoverEdge = new THREE.LineBasicMaterial({ color: 0x3d8bff });
    this.hoverMats = new Map();
    this.edgeMatInk = new THREE.LineBasicMaterial({ color: 0xcfd5dc });
    // editing in place: everything else turns into faint, unpickable glass
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0xc9d0d8, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
    this.ghostMatDark = new THREE.MeshBasicMaterial({ color: 0x55606c, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide });
    this.ghostEdge = new THREE.LineBasicMaterial({ color: 0x8794a2, transparent: true, opacity: 0.35 });
    // a host seen through so that what is inside it shows (CategoryDef.xrayHost)
    this.xrayMat = new THREE.MeshLambertMaterial({ flatShading: true, color: 0xb9bec5, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide });
    this.xrayMatDark = new THREE.MeshLambertMaterial({ flatShading: true, color: 0x6d7681, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
    // an element being drawn in 3D: translucent blue until it is placed
    this.drawMat = new THREE.MeshLambertMaterial({ flatShading: true, color: 0x6fa8ff, emissive: 0x0a2f7a, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
    this.preview = null; // { key, group, meshes } for the element being edited
    // elements inside linked models picked out (selected, or under the pointer after Tab): drawn
    // again over the link, pulled toward the camera so they win over the link's own faces
    this.marks = new THREE.Group() as GroupOf<Mesh | Edges>; // (it holds meshes and their edges)
    this.marks.visible = false;
    this.root.add(this.marks);
    this.root.updateMatrixWorld(true); // (the world matrices of what hangs from the root, the elements' group's among them)
    this.marksKey = '';
    const front = { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 };
    this.markSel = new THREE.MeshLambertMaterial({ flatShading: true, color: 0x5c9dff, emissive: 0x0a2f7a, ...front });
    this.markHover = new THREE.MeshLambertMaterial({ flatShading: true, color: 0x9cc2ff, emissive: 0x0a2f7a, transparent: true, opacity: 0.85, ...front });
    this.detail = 'medium';
    this.renderer = null;
    this.dark = false;
  }

  // Dark theme: hidden-line faces take the canvas colour and edges turn light (only for
  // views that opt in with prepare(..., { themed: true }); sheet renders stay on paper).
  setTheme(dark: boolean): void { this.dark = !!dark; this.clearMaterials(); }

  getRenderer(): WebGLRenderer {
    if (!this.renderer) {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
      this.renderer.setPixelRatio(window.devicePixelRatio || 1);
      this.renderer.domElement.className = 'gl-canvas';
      // shadows only show while a view's sun study is on (the sun light casts them then); PCF, three.js's soft kind
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
    }
    return this.renderer;
  }

  material(matId: string, style: string, doc: Doc, themed = false): ColourMaterial {
    const dark = themed && this.dark;
    const key = `${style}|${matId}|${dark ? 'd' : 'l'}`;
    const had = this.mats.get(key);
    if (had) return had;
    // a linked model's materials are colours: '#rrggbb', or '#rrggbb/0.35' (opacity) when see-through
    const lk = /^(#[0-9a-f]{6})(?:\/([\d.]+))?$/i.exec(matId || '');
    const m = lk ? { color: lk[1], transparency: lk[2] ? 1 - Number(lk[2]) : 0 } : doc.mat(matId);
    const color = new THREE.Color(m?.color || '#cccccc');
    const see = m?.transparency || 0;
    const transparent = see > 0;
    const common = { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };
    let mat: THREE.MeshBasicMaterial | THREE.MeshLambertMaterial;
    if (style === 'hidden') {
      mat = new THREE.MeshBasicMaterial({ ...common, color: dark ? 0x131c27 : 0xffffff, transparent, opacity: transparent ? 0.35 : 1, depthWrite: !transparent });
    } else if (style === 'consistent') {
      mat = new THREE.MeshBasicMaterial({ ...common, color, transparent, opacity: transparent ? 1 - see : 1, depthWrite: !transparent });
    } else {
      mat = new THREE.MeshLambertMaterial({ ...common, flatShading: true, color, transparent, opacity: transparent ? 1 - see : 1, depthWrite: !transparent });
    }
    this.mats.set(key, mat);
    return mat;
  }

  // A face material tinted toward the hover blue (kept per material, like the plan's light fill).
  hoverMaterial(mat: ColourMaterial): ColourMaterial {
    let h = this.hoverMats.get(mat.uuid);
    if (!h) {
      h = mat.clone();
      h.color.lerp(new THREE.Color(0x3d8bff), 0.22);
      this.hoverMats.set(mat.uuid, h);
    }
    return h;
  }

  // Graphic Override in 3D, sections and elevations: a face material with the override's
  // surface colour, halftone and transparency; an edge material with its projection line colour.
  overrideMaterial(mat: ColourMaterial, ov: Override3d, themed: boolean): ColourMaterial {
    const dark = themed && this.dark;
    const key = `${mat.uuid}|${ov.color}|${ov.halftone}|${ov.opacity}|${dark}`;
    this.ovMats ||= new Map();
    let m = this.ovMats.get(key);
    if (!m) {
      m = mat.clone();
      if (ov.color) m.color.set(ov.color);
      if (ov.halftone) m.color.lerp(new THREE.Color(dark ? 0x131c27 : 0xffffff), 0.5);
      if (ov.opacity < 1) { m.transparent = true; m.opacity = (mat.opacity ?? 1) * ov.opacity; m.depthWrite = false; }
      this.ovMats.set(key, m);
    }
    return m;
  }

  overrideEdge(mat: ColourMaterial, ov: Override3d): ColourMaterial {
    if (!ov.edge && !ov.halftone) return mat;
    const key = `e|${mat.uuid}|${ov.edge}|${ov.halftone}|${this.dark}`;
    this.ovMats ||= new Map();
    let m = this.ovMats.get(key);
    if (!m) {
      m = mat.clone();
      if (ov.edge) m.color.set(ov.edge);
      if (ov.halftone) m.color.lerp(new THREE.Color(this.dark ? 0x131c27 : 0xffffff), 0.55);
      this.ovMats.set(key, m);
    }
    return m;
  }

  // A solid colour that stands out (an issue under review), kept per colour.
  tintMaterial(color: string | number): ColourMaterial {
    this.tintMats ||= new Map();
    let m = this.tintMats.get(color);
    if (!m) {
      m = new THREE.MeshLambertMaterial({ flatShading: true, color, emissive: new THREE.Color(color).multiplyScalar(0.25), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      this.tintMats.set(color, m);
    }
    return m;
  }

  clearMaterials(): void {
    this.matEpoch++;
    for (const m of this.mats.values()) { disposeBatchMaterial(m); m.dispose(); }
    this.mats.clear();
    for (const m of this.hoverMats.values()) m.dispose();
    this.hoverMats.clear();
    for (const m of this.ovMats?.values() || []) m.dispose();
    this.ovMats?.clear();
  }

  // Bring meshes up to date with the model at the given detail level. Given the view (and its
  // temporary hiding), an element it does not show is not built: hidden reinforcement, say, costs no
  // memory until a view shows it (one built before is kept, and brought up to date when shown).
  // While the model, its geometry, the detail level and what the view shows stay as they were (a
  // frame that only moves the camera), only what plugins build is looked at, as a picture sharpens
  // by itself. budget (ms): make what is missing a slice at a time (a large project's first 3D
  // view: 125,000 elements took a long frozen wait); the next call goes on where this one stopped.
  // -> { done, at, total } (at: elements looked at so far).
  sync(doc: Doc, regen: Regen, detail: Detail = 'medium', { view = null, temp = null, budget = Infinity }: { view?: ViewRec | null; temp?: TempHide | null; budget?: number } = {}): SyncState {
    this.placeOrigin(regen);
    const key = `${regen.counter}|${detail}|${this.dark}|${view ? view.id : ''}|${keyOf(temp)}|${registered}`;
    if (doc === this.syncDoc && regen === this.syncRegen && doc.epoch === this.syncEpoch && key === this.syncKey) {
      for (const id of this.ownIds) { const el = doc.el(id), own = el && objects3d.get(el.cat); if (own) this.syncOwn(doc, el, own); }
      return { done: true };
    }
    let job = this.syncJob;
    if (!job || job.doc !== doc || job.regen !== regen || job.epoch !== doc.epoch || job.key !== key) {
      const only = syncOnly(this, doc, regen, view, key); // (after edits alone: only what they reach, sceneEdits.js)
      const els = only?.els || [...doc.elements()];
      job = this.syncJob = { doc, regen, epoch: doc.epoch, key, els, i: 0, seen: new Set(), ownIds: [], only: only?.ids || null };
    }
    if (view) viewGraphics(doc, regen, view); // (the view's filters, which can hide elements)
    const { seen, ownIds, els } = job;
    const t0 = performance.now(), from = job.i;
    for (; job.i < els.length; job.i++) {
      if (job.i > from && performance.now() - t0 > budget) return { done: false, at: job.i, total: els.length };
      const el = els[job.i];
      if (!doc.el(el.id)) continue; // deleted while the scene was being made
      const own = objects3d.get(el.cat); // a class shown by an object its plugin builds (views.object3d: an imported PDF)
      if (own) { seen.add(el.id); ownIds.push(el.id); this.syncOwn(doc, el, own); continue; }
      if (!solidsFor(el.cat)?.in3d) continue; // classes with registered 3D parts (solids.register in src/kernel/api.js), plus elements of unloaded plugins
      seen.add(el.id);
      if (view && !elementShown(view, el, temp)) continue;
      const g = regen.get(el.id);
      const cur = this.objs.get(el.id);
      if (!g) { if (cur) this.drop(el.id); continue; }
      if (cur && cur.sig === g.sig && cur.detail === detail && cur.typeKey === el.typeId) continue;
      if (cur) this.drop(el.id);
      this.build(doc, el, g, detail, regen);
    }
    for (const id of [...this.objs.keys()]) if (!seen.has(id) && (!job.only || job.only.has(id) || !doc.el(id))) this.drop(id);
    this.syncDoc = doc; this.syncRegen = regen; this.syncEpoch = doc.epoch; this.syncKey = key;
    this.ownIds = ownIds;
    this.syncJob = null;
    syncDone(this, doc, regen, view);
    return { done: true };
  }

  // An element's meshes and edges. Its triangles go into the batches too, unless a part of it is a
  // shape placed by matrices (held once for all who draw it): such an element draws from its own.
  build(doc: Doc, el: ElementRec, g: Geo, detail: Detail, regen: Regen): void {
    // a class that gives its parts for 3D views with each shape it repeats held once (solids.register's instanced): those, and nothing in the parts cache
    const parts = regen.attempt(el.id, 'its 3D parts', (): Part3D[] => {
      const inst = instancedParts(el, g, detail);
      return inst ? [...inst, ...extraParts(el, g)].filter((p) => p.pos?.length) as Part3D[] : getParts(el, g, detail);
    });
    if (!parts) return;
    this.version++;
    const group = new THREE.Group() as GroupOf<Mesh | Edges>; // (it holds the element's meshes and edges)
    group.userData.id = el.id;
    const meshes = [], shapes = [];
    const batched = !parts.some((p) => p.matrices);
    let soft: Mesh[] | undefined;
    for (const p of parts) {
      const mat = this.material(p.mat || 'm-default', 'shaded', doc);
      let mesh: THREE.Mesh, edges = null;
      if (p.matrices) {
        const s = this.shape(p);
        shapes.push(s);
        if (p.matrices.length === 16) { // drawn at one place: a mesh moved there, with the shape's edges where it has them
          mesh = new THREE.Mesh(s.geo, mat);
          this.place(mesh, p.matrices);
          if (s.big) mesh.raycast = indexedRaycast;
          if (s.edges) { edges = new THREE.LineSegments(s.edges, this.edgeMat); this.place(edges, p.matrices); }
        } else { // one shape drawn at each matrix
          const inst = new THREE.InstancedMesh(s.geo, mat, p.matrices.length / 16);
          // (each matrix's place measured from the origin before it goes into 32-bit numbers)
          const arr = inst.instanceMatrix.array, M = p.matrices, [ox, oy, oz] = this.origin;
          for (let k = 0; k < M.length; k++) { const c = k % 16; arr[k] = c === 12 ? M[k] - ox : c === 13 ? M[k] - oy : c === 14 ? M[k] - oz : M[k]; }
          inst.computeBoundingBox(); inst.computeBoundingSphere();
          mesh = inst;
        }
      } else {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', this.positions(p.pos));
        geo.computeBoundingBox();
        mesh = new THREE.Mesh(geo, mat);
        if (p.pos.length / 9 >= BIG_MESH) mesh.raycast = indexedRaycast;
      }
      mesh.userData = { id: el.id, mat: p.mat || 'm-default' };
      if (p.owners) mesh.userData.owners = p.owners; // a linked model: which element owns which triangles
      mesh.castShadow = mesh.receiveShadow = p.mat !== 'm-envelope';
      group.add(mesh);
      meshes.push(mesh);
      if (batched) this.batches.add(mesh, el.id, `m|${p.mat || 'm-default'}`);
      // a class drawn without edges (thin bars would be all edges: edges3d), and a shape drawn many times; zoning envelopes stay light
      if (classTrait(doc, el.cat, 'edges3d') === false || p.mat === 'm-envelope' || (p.matrices && !edges)) continue;
      // (leaves and the like, drawn without edges when shaded: made when a view first wants them)
      if (!edges && doc.c.materials.get(p.mat || 'm-default')?.edges === false) { soft ??= []; soft.push(mesh); continue; }
      this.addEdges(group, el.id, edges ?? new THREE.LineSegments(edgeGeometry(mesh.geometry.attributes.position.array), this.edgeMat), batched);
    }
    this.els.add(group);
    fix(group);
    this.objs.set(el.id, { group, meshes, sig: g.sig, detail, cat: el.cat, typeKey: el.typeId, batched, shapes, soft });
    if (this.softEdges) this.addSoftEdges(el.id);
  }

  addEdges(group: SceneObj['group'], id: string, edges: Edges, batched: boolean, soft = false): void {
    edges.userData = { id, edge: true };
    if (soft) this.softLines.add(edges);
    group.add(edges);
    if (batched) this.batches.add(edges, id, soft ? 'e|soft' : 'e');
  }

  // The edges of an element's leaves (MaterialFields.edges), for the views that draw them.
  addSoftEdges(id: string): void {
    const o = this.objs.get(id);
    if (!o?.soft) return;
    for (const { geometry: g } of o.soft) {
      // (a mesh merged into a batch has its corners through an index)
      const pos = (g.index ? g.toNonIndexed() : g).attributes.position.array;
      this.addEdges(o.group, id, new THREE.LineSegments(edgeGeometry(pos), this.edgeMat), !!o.batched, true);
    }
    o.soft = undefined;
    fix(o.group);
    this.version++;
  }

  // A shape placed by matrices, held once for every element that draws it (the same positions:
  // a linked model's baked triangles at each of its placements). edges: its crease edges, where
  // the part gives them (segment ends in its own coordinates).
  shape(p: Part3D): HeldShape {
    let s = this.shapes.get(p.pos);
    if (!s) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', attr(p.pos));
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      let edges = null;
      if (p.edges?.length >= 6) {
        edges = new THREE.BufferGeometry();
        edges.setAttribute('position', attr(p.edges));
        edges.computeBoundingSphere();
      }
      s = { key: p.pos, geo, edges, refs: 0, big: p.pos.length / 9 >= BIG_MESH };
      this.shapes.set(p.pos, s);
    }
    s.refs++;
    return s;
  }

  // Put an object at one of a part's matrices (16 numbers, column-major, world millimetres), measured from the origin.
  place(obj: Object3D, m: Numbers): void {
    const [ox, oy, oz] = this.origin;
    obj.matrix.fromArray([m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], m[12] - ox, m[13] - oy, m[14] - oz, m[15]]);
    obj.matrix.decompose(obj.position, obj.quaternion, obj.scale);
  }

  // Keep the origin near the model: worked out from the model's extent each time the model or its
  // geometry changes, and moved only as the rule at the top of this file says.
  placeOrigin(regen: Regen | null | undefined): void {
    if (!regen?.doc) return;
    const key = `${regen.doc._rev}|${regen.counter}`;
    if (regen === this.originRegen && key === this.originKey) return;
    this.originRegen = regen; this.originKey = key;
    const bb = regen.modelBBox();
    const c = [(bb.minX + bb.maxX) / 2, (bb.minY + bb.maxY) / 2, (bb.minZ + bb.maxZ) / 2];
    if (!c.every(Number.isFinite)) return;
    if (nearTo(c, [0, 0, 0])) this.setOrigin([0, 0, 0]);
    else if (!nearTo(c, this.origin)) this.setOrigin(c.map((v) => Math.round(v / ORIGIN_STEP) * ORIGIN_STEP));
  }

  // Measure the buffers from `o` (mm): what was built from the old origin is dropped, to be built
  // again by the next sync (elements), prepare (a preview), syncOverlay and markLinked.
  setOrigin(o: number[]): void {
    if (o.every((v, i) => v === this.origin[i])) return;
    for (const id of [...this.objs.keys()]) this.drop(id);
    this.clearPreview();
    for (const c of [...this.overlay.children]) { this.overlay.remove(c); c.geometry?.dispose(); c.material?.dispose(); }
    this.overlayKey = null;
    for (const c of [...this.marks.children]) { this.marks.remove(c); c.geometry?.dispose(); }
    this.marksKey = '';
    this.origin = [...o];
    this.root.position.set(o[0] / 1000, o[1] / 1000, o[2] / 1000);
    this.root.updateMatrix(); // (the root's matrix is not worked out on every frame)
    this.root.updateMatrixWorld(true);
  }

  // Triangle positions in world millimetres as a buffer measured from the origin.
  positions(pos: Numbers): THREE.BufferAttribute {
    const [ox, oy, oz] = this.origin;
    if (!ox && !oy && !oz) return attr(pos);
    const out = new Float32Array(pos.length);
    for (let i = 0; i + 2 < pos.length; i += 3) { out[i] = pos[i] - ox; out[i + 1] = pos[i + 1] - oy; out[i + 2] = pos[i + 2] - oz; }
    return new THREE.BufferAttribute(out, 3);
  }

  // An element whose plugin builds its 3D object (views.object3d in src/kernel/api.js: an imported
  // PDF), rebuilt when its signature changes (it moves, or its picture sharpens). The plugin is
  // handed the origin to measure its positions from.
  syncOwn(doc: Doc, el: ElementRec, own: Object3dDef): void {
    const sig = own.sig(doc as ApiDoc, el, this.dark);
    const cur = this.objs.get(el.id);
    if (cur && cur.sig === sig) return;
    if (cur) this.drop(el.id);
    const made = own.build(doc as ApiDoc, el, this.dark, [...this.origin] as Point3);
    if (!made) return;
    this.root.add(made.group);
    this.objs.set(el.id, { meshes: [], ...made, sig, cat: el.cat, own });
    this.version++;
  }

  drop(id: string): void {
    const o = this.objs.get(id);
    if (!o) return;
    o.own?.dispose?.(o);
    o.group.removeFromParent(); // (the elements' group, or the root for what a plugin builds)
    this.plain.delete(o);
    // (a shape held for several elements goes with the last of them)
    const held = new Set();
    for (const s of o.shapes || []) { held.add(s.geo); if (s.edges) held.add(s.edges); }
    o.group.traverse((c: Object3D) => {
      if (c.isInstancedMesh) c.dispose(); // (its matrices on the GPU)
      if (!c.geometry || held.has(c.geometry)) return;
      this.batches.remove(c);
      c.geometry.dispose();
    });
    for (const s of o.shapes || []) this.release(s);
    this.objs.delete(id);
    this.version++;
    this.syncKey = null; // dropped from outside sync (a project closing): look at everything next time
  }

  release(s: HeldShape): void {
    if (--s.refs > 0) return;
    s.geo.dispose();
    s.edges?.dispose();
    this.shapes.delete(s.key);
  }

  // Show `parts` in place of an element while it is edited; `key` identifies the shape so
  // unchanged previews are not rebuilt.
  setPreview(key: string, parts: Part[] | null | undefined, doc: Doc): void {
    if (this.preview?.key === key) return;
    this.clearPreview();
    const group = new THREE.Group() as GroupOf<Mesh | Edges>; // (it holds the preview's meshes and edges)
    const meshes = [];
    for (const p of parts || []) {
      if (!p.pos?.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', this.positions(p.pos));
      const mesh = new THREE.Mesh(geo, this.material(p.mat || 'm-default', 'shaded', doc));
      mesh.userData = { mat: p.mat || 'm-default', preview: true, host: !!p.host };
      const edges = new THREE.LineSegments(edgeGeometry(geo.attributes.position.array), this.edgeMat);
      edges.userData = { host: !!p.host };
      group.add(mesh, edges);
      meshes.push(mesh);
    }
    this.root.add(group);
    this.preview = { key, group, meshes };
  }

  clearPreview(): void {
    if (!this.preview) return;
    this.root.remove(this.preview.group);
    this.preview.group.traverse((c: Object3D) => { if (c.geometry) c.geometry.dispose(); });
    this.preview = null;
  }

  // Apply a view's style, visibility and selection before rendering. In-place editors pass { ghost: true, hideId,
  // preview: { key, parts } } (model ghosted, edited element replaced by its preview); drawing in 3D passes { preview:
  // { key, parts, tint }, hideIds } (new elements in translucent blue, with any host they change). `xray`: ids drawn
  // see-through (hosts round what shows through them); `view3d`: softer edges than sections and sheets; `hover`: the id to outline.
  // `batch`: draw the elements in no state of their own from the merged batches (renderFrame), with
  // `batchBudget` (ms) building what changed in them a slice a frame (batchesLeft: chunks still to
  // build); `solo`: ids drawn from their own meshes (elements being dragged).
  // When nothing that decides how the elements look has changed since the last call (only the
  // camera moved) this returns at once; when only the element under the pointer changed, only
  // the elements it left and the ones it is on are styled again; after an edit, only the objects
  // whose look it may have changed (sceneEdits.js restyles).
  prepare(doc: Doc, view: ViewRec, opts: PrepareOpts = {}): void {
    const style = opts.style || view.style || 'shaded';
    // (leaves are drawn with their edges only where edges make the picture)
    const softEdges = view.kind !== '3d' || style === 'hidden' || style === 'wireframe';
    if (softEdges && !this.softEdges) { this.softEdges = true; for (const id of this.objs.keys()) this.addSoftEdges(id); }
    this.batchesLeft = opts.batch && this.batches.update({ budget: opts.batchBudget ?? Infinity }) ? this.batches.left() : 0;
    const key = prepKey(this, doc, view, opts), at = `${this.version}|${doc.epoch}`;
    const hk = hoverKey(opts);
    const last = this.prep;
    if (last && last.key === key && last.at === at) {
      if (last.hk === hk) return;
      const ids = new Set([...hoverIdsOf(last.ctx.opts), ...hoverIdsOf(opts)]);
      last.ctx.opts = opts;
      last.hk = hk;
      for (const id of ids) { const o = this.objs.get(id); if (o) this.styleEl(doc, view, id, o, last.ctx); }
      return;
    }
    const edges = style !== 'shaded' || view.edges !== false;
    const sel = opts.selection || new Set();
    const themed = !!opts.themed;
    const inkEdges = themed && this.dark && (style === 'hidden' || style === 'wireframe');
    const ink = opts.view3d ? this.edgeMat : this.edgeMatDrawing;
    if (opts.preview) this.setPreview(opts.preview.key, opts.preview.parts, doc);
    this.overlay.visible = !!opts.overlay3d;
    this.marks.visible = false; // a 3D view that wants them shows them (markLinked)
    if (this.preview) {
      this.preview.group.visible = !!opts.preview;
      for (const c of this.preview.group.children) {
        const tint = opts.preview?.tint && !c.userData.host; // a changed host keeps its look
        if (c.isMesh) { c.visible = tint || style !== 'wireframe'; c.material = tint ? this.drawMat : this.material(c.userData.mat, style, doc, themed); }
        else c.material = tint ? this.hlEdge : inkEdges ? this.edgeMatInk : ink;
      }
    }
    viewGraphics(doc, null, view); // the view's filters (visibility) and overrides
    const batch = !!opts.batch;
    this.batchOn = batch;
    const ctx = { style, edges, softEdges, sel, themed, inkEdges, ink, batch, opts };
    const again = restyles(doc, view, last?.key !== key, last && last.hk !== hk ? [...hoverIdsOf(last.ctx.opts), ...hoverIdsOf(opts)] : []);
    for (const [id, o] of this.objs) if (again(id, o)) this.styleEl(doc, view, id, o, ctx);
    this.batchStyle = batch ? { meshes: style !== 'wireframe', edges, softEdges, mat: (m) => this.material(m, style, doc, themed), edgeMat: inkEdges ? this.edgeMatInk : ink } : null;
    if (!batch) this.batches.hideAll();
    this.prep = { key, hk, ctx, at };
  }

  // One element's visibility and look in the frame being prepared (see prepare).
  styleEl(doc: Doc, view: ViewRec, id: string, o: SceneObj, ctx: StyleCtx): void {
    const { sel, themed, opts } = ctx;
    const el = doc.el(id);
    const vis = el && elementShown(view, el, opts.temp) && id !== opts.hideId && !opts.hideIds?.has(id);
    if (o.own) { // (only3d: sections and elevations draw an imported PDF in 2D)
      o.group.visible = !!(vis && (!o.own.only3d || view.kind === '3d') && !opts.linesOnly);
      if (o.group.visible && el) o.own.style?.(o, el, override3d(doc, view, el), { hl: sel.has(id), hov: opts.hover === id, ghost: !!(opts.ghost && id !== opts.keepId), hlEdge: this.hlEdge, hoverEdge: this.hoverEdge });
      return;
    }
    o.group.visible = !!vis;
    o.ghost = !!(vis && opts.ghost && id !== opts.keepId && !opts.keepIds?.has(id)); // keepId(s): elements edited in place (or under review) stay solid
    let plain: boolean | undefined = false;
    if (o.ghost) {
      for (const c of o.group.children) {
        c.visible = true;
        c.material = c.isMesh ? (themed && this.dark ? this.ghostMatDark : this.ghostMat) : this.ghostEdge;
      }
    } else if (vis && el) {
      plain = this.styleShown(doc, view, id, el, o, ctx);
    }
    if (plain) this.plain.add(o); else this.plain.delete(o);
    if (!o.batched) return;
    for (const c of o.group.children) this.batches.setHidden(c, !plain);
  }

  // The look of an element that is shown, and not as a ghost: selected, under the pointer, see-through, in a
  // issue's colours or with a Graphic Override; true when it is in no state of its own and its batch draws it.
  styleShown(doc: Doc, view: ViewRec, id: string, el: ElementRec, o: SceneObj, ctx: StyleCtx): boolean | undefined {
    const { style, edges, softEdges, sel, themed, inkEdges, ink, opts } = ctx;
    const hl = sel.has(id);
    const xr = !hl && opts.xray?.has(id);
    // an element with elements inside it (a linked model) is tinted whole only while it is the one under the
    // pointer, not one of its elements (hoverSub) (hoverIds: every member of a model group under the pointer)
    const hov = !hl && (opts.hover === id || !!opts.hoverIds?.has(id)) && (id !== opts.hover || opts.hoverSub == null);
    const ov = hl || xr ? null : override3d(doc, view, el); // Graphic Override
    const tint = opts.tints?.get(id); // an issue under review: its elements in their own colours
    // in no state of its own: drawn from its batch, so its own meshes need no material now
    const plain = ctx.batch && o.batched && !hl && !xr && !hov && !ov && tint == null && !opts.solo?.has(id);
    for (const c of o.group.children) {
      if (c.isMesh) {
        c.visible = style !== 'wireframe';
        if (plain) continue;
        let m = xr ? (themed && this.dark ? this.xrayMatDark : this.xrayMat) : this.material(c.userData.mat, style, doc, themed);
        if (ov) m = this.overrideMaterial(m, ov, themed);
        c.material = tint != null ? this.tintMaterial(tint) : hl ? this.hlMat : hov && !xr ? this.hoverMaterial(m) : m;
      } else if (c.isLineSegments) {
        c.visible = (edges && (softEdges || !this.softLines.has(c))) || hl || hov;
        if (plain) continue;
        const e = hl ? this.hlEdge : hov ? this.hoverEdge : xr ? this.ghostEdge : inkEdges ? this.edgeMatInk : ink;
        c.material = ov && !hl && !hov ? this.overrideEdge(e, ov) : e;
      }
    }
    return plain;
  }

  // Render a prepared frame. The elements drawn from the batches are taken out of the scene for
  // the moment, so their own meshes are not drawn as well. While the camera moves a slow view can
  // leave out the batches' edges and the elements smaller than `minSize` (mm).
  renderFrame(r: WebGLRenderer, cam: Camera, { edges = true, minSize = 0 }: { edges?: boolean; minSize?: number } = {}): void {
    const bs = this.batchOn && this.batchStyle;
    if (bs) this.batches.style({ ...bs, edges: bs.edges && edges, minSize });
    if (bs) for (const o of this.plain) o.group.visible = false;
    try { this.render(r, cam); } finally { if (bs) for (const o of this.plain) o.group.visible = true; }
  }

  // The tiles laid over the model (views.overlay3d in src/kernel/api.js), rebuilt when they change.
  syncOverlay(): void {
    const on = overlays3d.all().map((o) => ({ o, key: o.key() })).filter((x) => x.key != null);
    const key = on.length ? on.map((x) => x.key).join('|') : null;
    if (key === this.overlayKey) return;
    this.overlayKey = key;
    for (const c of [...this.overlay.children]) { this.overlay.remove(c); c.geometry?.dispose(); c.material?.dispose(); }
    if (!on.length) return;
    const pos: number[] = [], col: number[] = [];
    const [ox, oy, oz] = this.origin;
    for (const { o } of on) for (const q of o.points()) {
      if (!Number.isFinite(q.v)) continue;
      const n = q.n, u = q.u;
      const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
      const lift = q.kind === 'ground' ? 40 : 60;
      const c0 = [q.p[0] + n[0] * lift, q.p[1] + n[1] * lift, q.p[2] + n[2] * lift - (q.kind === 'ground' ? 60 : 0)];
      const hw = q.w * 0.48, hh = q.h * 0.48;
      const P = (a: number, b: number) => [c0[0] + u[0] * a + v[0] * b, c0[1] + u[1] * a + v[1] * b, c0[2] + u[2] * a + v[2] * b];
      const quad = [P(-hw, -hh), P(hw, -hh), P(hw, hh), P(-hw, -hh), P(hw, hh), P(-hw, hh)];
      const rgb = o.color(q).map((x) => x / 255);
      for (const p of quad) { pos.push(p[0] - ox, p[1] - oy, p[2] - oz); col.push(rgb[0], rgb[1], rgb[2]); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    mesh.userData = { overlay: true };
    this.overlay.add(mesh);
  }

  // Sun study: the sun light at a direction (unit vector, project coordinates) casting shadows
  // over the model's extent (box, given with a direction); null puts the default lighting back.
  setSun(dir: Vec3Like | null, box?: Box3): void {
    if (!dir || !box) {
      this.shadowPlane.visible = false;
      this.sun.castShadow = false;
      this.sun.position.set(-0.45, -0.75, 1.0); this.sun.target.position.set(0, 0, 0);
      this.sun.intensity = LIGHT.keyI; this.ambient.intensity = LIGHT.hemi;
      return;
    }
    const c = box.getCenter(new THREE.Vector3()), r = Math.max(10, box.getSize(new THREE.Vector3()).length() / 2);
    this.sun.position.set(c.x + dir[0] * r * 2, c.y + dir[1] * r * 2, c.z + dir[2] * r * 2);
    this.sun.target.position.copy(c);
    this.sun.intensity = dir[2] > 0 ? 2.2 : 0;
    this.ambient.intensity = 0.9;
    this.sun.castShadow = dir[2] > 0;
    const cam = this.sun.shadow.camera;
    cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r; cam.near = 0.1; cam.far = r * 4;
    cam.updateProjectionMatrix();
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.06;
    this.shadowPlane.visible = dir[2] > 0;
    this.shadowPlane.material.color.setHex(this.dark ? 0x7a828c : 0xe6e9ec);
    this.shadowPlane.position.set(c.x, c.y, box.min.z - 0.02);
    this.shadowPlane.scale.set(4 * r, r * 4, 1);
  }

  // Draw the scene with camera `cam`. While the sun casts shadows, the GPU looks them up from world
  // positions it works out in 32-bit numbers, coarse far from zero: so the scene is drawn moved back by
  // the origin (the camera and the clipping planes with it), which puts those positions near zero, and
  // is put back after, for what reads world coordinates from it (picks, boxes). (renderFrame draws a
  // prepared frame with the batches; this draws the scene as it stands.)
  render(r: WebGLRenderer, cam: Camera): void {
    const [ox, oy, oz] = this.origin.map((v) => v / 1000);
    if (!this.sun.castShadow || (!ox && !oy && !oz)) { r.render(this.scene, cam); return; }
    const back = new THREE.Vector3(-ox, -oy, -oz);
    const planes = r.clippingPlanes;
    r.clippingPlanes = planes.map((p: THREE.Plane) => p.clone().translate(back));
    this.scene.position.copy(back);
    this.scene.updateMatrix(); // (the scene's matrix is not worked out on every frame)
    cam.position.add(back);
    cam.updateMatrixWorld();
    try {
      r.render(this.scene, cam);
    } finally {
      this.scene.position.set(0, 0, 0);
      this.scene.updateMatrix();
      cam.position.sub(back);
      r.clippingPlanes = planes;
      this.scene.updateMatrixWorld();
      cam.updateMatrixWorld();
    }
  }

  // Show elements inside placed links picked out: marks [{ id (the link element), sub, kind: 'sel' | 'hover' }].
  // Where the geometry gives its model's own triangles (model.parts) and the matrix that places them
  // (`matrix`, 16 numbers in rows, as THREE.Matrix4.set takes them), those are moved into place, so
  // picking out an element never makes the copy of the whole model in project coordinates (`parts`).
  markLinked(marks: LinkMark[], regen: Regen): void {
    const key = marks.map((m) => `${m.id}:${m.sub}:${m.kind}:${regen.get(m.id)?.sig || ''}`).join('|');
    if (key !== this.marksKey) {
      this.marksKey = key;
      for (const c of [...this.marks.children]) { this.marks.remove(c); c.geometry?.dispose(); }
      for (const m of marks) {
        const g = regen.get(m.id);
        const e = g?.model?.elems[m.sub];
        if (!e) continue;
        const own = g.matrix?.length === 16 && g.model.parts ? new THREE.Matrix4().set(...g.matrix as THREE.Matrix4Tuple) : null;
        const n = e.spans.reduce((s: number, [, , k]: number[]) => s + k * 9, 0);
        const pos = new Float32Array(n);
        const [ox, oy, oz] = own ? [0, 0, 0] : this.origin;
        let o = 0;
        for (const [pi, t0, k] of e.spans) {
          const src = (own ? g.model.parts : g.parts)[pi].pos;
          for (let i = t0 * 9; i < (t0 + k) * 9; i += 3) { pos[o++] = src[i] - ox; pos[o++] = src[i + 1] - oy; pos[o++] = src[i + 2] - oz; }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        const mesh = new THREE.Mesh(geo, m.kind === 'sel' ? this.markSel : this.markHover);
        const edges = new THREE.LineSegments(edgeGeometry(pos), m.kind === 'sel' ? this.hlEdge : this.hoverEdge);
        if (own) for (const x of [mesh, edges]) this.place(x, own.elements);
        this.marks.add(mesh, edges);
      }
    }
    this.marks.visible = this.marks.children.length > 0;
  }

  meshes(): Mesh[] {
    const out: Mesh[] = [];
    for (const o of this.objs.values()) if (o.group.visible && !o.ghost) for (const m of o.meshes || []) if (m.visible !== false) out.push(m);
    return out;
  }

  // What a ray meets among the elements (the meshes meshes() lists), nearest first, as
  // raycaster.intersectObjects(this.meshes(), false) gives, through an index of their boxes.
  // `extra`: more meshes to try (ones a drawing preview stands in for).
  intersect(raycaster: Raycaster, extra: Mesh[] = []): Hit[] {
    const idx = this.pickIndex();
    const { origin: o, direction: d } = raycaster.ray;
    const hits: Hit[] = [];
    for (const ix of idx.more ? [idx, idx.more] : [idx]) for (const [i] of rayBoxes(ix.bvh, ix.boxes, o.x, o.y, o.z, d.x, d.y, d.z, raycaster.far)) {
      const m = ix.list[i], ob = ix.objs[i];
      if (!ob.group.visible || ob.ghost || m.visible === false || this.objs.get(m.userData.id) !== ob) continue;
      m.raycast(raycaster, hits);
    }
    for (const m of extra) m.raycast(raycaster, hits);
    return hits.sort((a, b) => a.distance - b.distance);
  }

  // Make the picking indexes before they are first needed, while the view is idle: the boxes of
  // the elements, then the triangles of each large mesh (a linked model's take a few hundred
  // milliseconds), one at a time. True while there is more to do.
  warmPicking(budget = 40): boolean {
    const t0 = performance.now();
    this.pickIndex();
    for (const o of this.objs.values()) {
      for (const m of o.meshes || []) {
        if (m.raycast !== indexedRaycast || trianglesOf(m.geometry, false)) continue;
        if (performance.now() - t0 > budget) return true;
        trianglesOf(m.geometry);
      }
    }
    return false;
  }

  // The boxes of every element mesh, indexed; made again after the objects change (sceneEdits.js).
  pickIndex(): PickIndex { this.pickIdx = pickIndexOf(this); return this.pickIdx; }

  bbox(): Box3 {
    const box = new THREE.Box3();
    for (const o of this.objs.values()) if (o.group.visible) box.expandByObject(o.group);
    return box;
  }
}

// What a sync or a frame is worked out for, as text: the same object gives the same number.
const objIds = new WeakMap<object, number>();
let objCount = 0;
function keyOf(x: unknown): string | number {
  if (!x || typeof x !== 'object') return '';
  let n = objIds.get(x);
  if (n === undefined) { n = ++objCount; objIds.set(x, n); }
  return n;
}

// What decides how the elements look in a frame, bar the camera and the element under the pointer.
const plainSig = (k: string, x: unknown) => (k === 'cam' ? undefined : x instanceof Set || x instanceof Map ? [...x] : x);
function sigOf(v: unknown): string {
  if (v instanceof Set) return `S${v.size}:${[...v].join(',')}`;
  if (v instanceof Map) return `M${v.size}:${[...v].map(([a, b]) => `${a}=${b}`).join(',')}`;
  if (v && typeof v === 'object') return JSON.stringify(v, plainSig);
  return String(v);
}
function prepKey(sc: Scene3D, doc: Doc, view: ViewRec, opts: PrepareOpts): string {
  const out = [sc.matEpoch, sc.dark, keyOf(doc), JSON.stringify(view, plainSig)];
  for (const k of Object.keys(opts).sort()) {
    if (k === 'hover' || k === 'hoverSub' || k === 'hoverIds') continue;
    const v = opts[k];
    out.push(k, k === 'preview' ? (v ? `${(v as PreviewOpts).key}|${!!(v as PreviewOpts).tint}` : '') : sigOf(v));
  }
  return out.join('\u0001');
}
const hoverKey = (opts: PrepareOpts) => `${opts.hover ?? ''}|${opts.hoverSub ?? ''}|${opts.hoverIds ? sigOf(opts.hoverIds) : ''}`;
const hoverIdsOf = (opts: PrepareOpts | undefined) => [opts?.hover, ...(opts?.hoverIds || [])].filter(Boolean) as string[];

// Size the shared renderer for a view, only when that changes: giving a canvas a size, even the
// one it has, clears and reallocates its drawing buffer (it was done twice on every frame).
const _size = new THREE.Vector2();
export function sizeRenderer(r: WebGLRenderer, W: number, H: number, dpr: number): void {
  const s = r.getSize(_size), c = r.domElement;
  if (s.x === W && s.y === H && r.getPixelRatio() === dpr && c.width === Math.floor(W * dpr) && c.height === Math.floor(H * dpr)) return;
  r.setDrawingBufferSize(W, H, dpr);
}

// Copy the shared renderer's frame into a view's own canvas. One WebGL context serves every
// view (tiled or in other windows); each keeps its last frame as a plain 2D image. Call it
// right after rendering, in the same task, so the drawing buffer is still intact.
export function blitTo(canvas: HTMLCanvasElement, renderer: WebGLRenderer, W: number, H: number, dpr: number): void {
  const w = Math.max(1, Math.round(W * dpr)), h = Math.max(1, Math.round(H * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const ctx = ctx2d(canvas);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(renderer.domElement, 0, 0, w, h);
}
