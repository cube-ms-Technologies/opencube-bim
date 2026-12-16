// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Sections and elevations. Projected geometry is rendered by WebGL (hidden line by default)
// from the shared scene; cut poché, datums and annotations are 2D items in view coordinates
// (u along the section line, z = elevation), drawn on top.
import * as THREE from 'three';
import * as G from '../../src/core/geom.js';
import { sectionDisplay } from '../../src/kernel/api.js';
import * as C from '../../src/core/clip.js';
import { app } from '../../src/plugin.js';
import { CanvasView, paintItems, canvasBg, indexById, drawnKey } from '../../src/plugin/views.js';
import { partFailed } from '../../src/plugin/geometry.js';
import type { Regen } from '../../src/plugin/geometry.js';
import type { DisplayItem, Doc, MaterialRec } from '../../src/plugin/model.js';
import { getParts, blitTo, sizeRenderer } from '../../src/views/scene3d.js';
import { slice, solidsFor } from '../../src/geometry/solids.js';
import { sectionGeometry, elementShown, PAT_COLOR } from '../../src/views/display.js';
import { viewGraphics, applyViewGraphics } from '../../src/model/overrides.js';
import type { BBox, PointLike, Vec2 } from '../../src/core/geom.js';
import type { Vec3 } from '../../src/core/vec3.js';
import type { DisplayList, Hit, Item, PlanCamera, SectionGeometry, Snaps, Temp } from '../../src/plugin/views.js';
import type { ElementRecord, ViewRecord } from '../../src/plugin-api/declared.js';
import { ctx2d } from '../../src/plugin/ui.js';

/** An item of a section's display list, in its coordinates (u along the line, z up): what it draws (t), the element (none for what only shows), and its kind's own fields. */
export interface SectionItem extends Item {
  id: string | null;
  cat: string;
  z: number;
}

/** What buildSection is asked for besides the view: the temporary hiding, and where views are placed on sheets. */
export interface SectionOpts {
  temp?: Temp | null;
  sheetNumbers?: unknown;
}

/** What each pass of a section (sectionDisplay.register) is given to draw with. */
export interface SectionContext {
  doc: Doc;
  regen: Regen;
  view: ViewRecord;
  geo: SectionGeometry;
  opts: SectionOpts;
  items: SectionItem[];
  snaps: Snaps;
  scale: number;
  /** Paper millimetres in view millimetres. */
  paper: (mm: number) => number;
  push: (it: SectionItem) => number;
  temp: Temp | null | undefined;
  a: PointLike;
  d: Vec2;
  look: Vec2;
  L: number;
  /** A model point [x, y, z] in the view's coordinates (u, z). */
  toUZ: (p: PointLike) => Vec2;
  u0: number;
  u1: number;
  zMin: number;
  zMax: number;
  detail: string;
  /** Whether the view shows an element. */
  shown: (el: ElementRecord) => boolean;
}

/** A pass of a section, in the order it draws. */
interface SectionPass { key: string; order: number; i: number; draw: ((ctx: SectionContext) => void) | undefined }

/** What a section draws: its items (in drawing order), what snaps, and its extent. */
export interface SectionList extends DisplayList {
  items: SectionItem[];
  bounds: BBox;
}

/** A cut of one part: its material and its loops in view coordinates. */
interface Cap { mat: string | undefined; loops: Vec2[][] }

const BLACK = '#000000';
const capCache = new Map<string, Cap[]>();
/** Another project is open (docattach): the cuts kept for the sections of the one before go. */
export function forgetCaps(): void { capCache.clear(); }

// After the cut itself (which every class gets from its solids), what a section or elevation
// draws comes from passes: sectionDisplay.register(key, { order, draw(ctx) }) in
// src/kernel/api.js. ctx: { doc, regen, view, geo, opts, push, paper, snaps, shown, toUZ, ... }.
// (The core's own, the view's annotations and its detail views, are in src/views/sectionPasses.js.)
let passList: SectionPass[] | null = null;
sectionDisplay.onChange(() => { passList = null; });
function sectionPasses(): SectionPass[] {
  if (passList) return passList;
  passList = sectionDisplay.entries().map(([key, def], i) => (typeof def === 'function'
    ? { key, order: 500, i, draw: (ctx: SectionContext) => { for (const el of ctx.doc.elements()) { if (el.cat !== key || !ctx.shown(el)) continue; const g = ctx.regen.get(el.id); if (g) def(ctx, el, g); } } }
    : { key, order: def.order ?? 500, i, draw: def.draw }));
  passList.sort((x, y) => x.order - y.order || x.i - y.i);
  return passList;
}

export function buildSection(doc: Doc, regen: Regen, view: ViewRecord, geo: SectionGeometry, opts: SectionOpts = {}): SectionList {
  const items: SectionItem[] = [];
  const snaps: Snaps = { pts: [], segs: [], vecs: [] };
  const vs = view.scale ?? 0, scale = vs > 0 ? vs : 100; // (a scale of 0 or less, or none, is 1:100)
  const paper = (mm: number) => mm * scale;
  const push = (it: SectionItem) => items.push(it);
  viewGraphics(doc, regen, view); // the view's filters and overrides
  const temp = opts.temp;
  const { a, d, look, L } = geo;
  const toUZ = (p: PointLike): Vec2 => [G.dot(G.sub([p[0], p[1]], a), d), p[2]];
  const u0 = 0, u1 = L;
  const zMin = geo.zMin, zMax = geo.zMax;
  const detail = view.detail || 'medium';

  // ---------------------------------------------------------------- cut poché
  if (!view.elevation) {
    const p0: Vec3 = [a[0] + look[0], a[1] + look[1], 0];
    const nrm: Vec3 = [look[0], look[1], 0];
    // Clip View on (as it is unless switched off): the cut is drawn inside the crop only, as the model beyond it is
    const crop: Vec2[] | null = view.cropOn !== false ? [[u0, zMin], [u1, zMin], [u1, zMax], [u0, zMax]] : null;
    const within = (lp: Vec2[]) => lp.every((p) => p[0] >= u0 && p[0] <= u1 && p[1] >= zMin && p[1] <= zMax);
    for (const el of doc.elements()) {
      if (!solidsFor(el.cat)?.cut || !elementShown(view, el, temp)) continue; // the classes registered as cut (solids.register), and elements of a plugin that is not loaded
      const g = regen.get(el.id);
      if (!g?.bbox) continue;
      const corners = [[g.bbox.minX, g.bbox.minY], [g.bbox.maxX, g.bbox.minY], [g.bbox.maxX, g.bbox.maxY], [g.bbox.minX, g.bbox.maxY]];
      const ws = corners.map((c) => G.dot(G.sub(c, a), look));
      if (Math.max(...ws) < 1 || Math.min(...ws) > 1) continue;
      const us = corners.map((c) => G.dot(G.sub(c, a), d));
      if (Math.max(...us) < u0 - 1 || Math.min(...us) > u1 + 1) continue;
      const key = `${view.id}|${el.id}|${detail}|${g.sig}|${geo.a}|${geo.b}`;
      let caps = capCache.get(key);
      if (!caps) {
        caps = [];
        for (const part of getParts(el, g, detail)) {
          if (part.finish) continue; // a face finish is a surface: nothing to cut
          const loops = slice(part.pos as number[], p0, nrm).map((lp) => lp.map(toUZ)).filter((lp) => Math.abs(G.polyArea(lp)) > 1);
          if (loops.length) caps.push({ mat: part.mat, loops });
        }
        capCache.set(key, caps);
        for (const k of capCache.keys()) { if (capCache.size <= 5000) break; capCache.delete(k); }
      }
      if (!caps.length) continue;
      const allShapes: { outer: Vec2[]; holes: Vec2[][] }[] = [];
      for (const c of caps) {
        const m: Partial<MaterialRec> = doc.mat(c.mat) ?? {};
        const loops = crop ? c.loops.flatMap((lp) => (within(lp) ? [lp] : C.intersection([lp], [crop]).map((s) => s.outer as Vec2[]))) : c.loops;
        if (!loops.length) continue;
        const shapes = loops.map((lp) => ({ outer: lp, holes: [] }));
        let fill: string | { pat: string; color: string } | null = null;
        if (c.mat?.[0] === '#') fill = '#d6dbe1'; // a linked model's cut: light grey, as plans draw it
        else if (m.cls === 'Metal') fill = '#2e2e2e';
        else if (m.cls === 'Glass') fill = null;
        else if (detail !== 'coarse' && m.cut && m.cut !== 'none') fill = { pat: m.cut, color: PAT_COLOR };
        else if (detail === 'coarse' && (el.cat === 'floor' || el.cat === 'beam' || el.cat === 'column' || el.cat === 'footing' || el.cat === 'stair' || el.cat === 'ramp' || el.cat === 'roof')) fill = '#8c8c8c';
        push({ id: el.id, cat: el.cat, t: 'shapes', shapes, fill, stroke: BLACK, w: 'fine', z: 50, pick: 'area', cut: true });
        allShapes.push(...shapes);
        for (const lp of loops) lp.forEach((p, i) => { snaps.pts.push({ p, kind: 'end', id: el.id }); snaps.segs.push({ a: p, b: lp[(i + 1) % lp.length], id: el.id }); });
      }
      for (const s of C.boolean('union', allShapes, [], 'evenodd')) {
        for (const ring of [s.outer, ...s.holes]) push({ id: null, of: el.id, cat: el.cat, t: 'pl', pts: ring, closed: true, stroke: BLACK, w: 'cut', z: 60, pick: 'none' });
      }
    }
  }

  const shown = (el: ElementRecord) => elementShown(view, el, temp);
  const ctx: SectionContext = { doc, regen, view, geo, opts, items, snaps, scale, paper, push, temp, a, d, look, L, toUZ, u0, u1, zMin, zMax, detail, shown };
  // each pass on its own: one that fails (on values a file made wrong) is left out, and said, and the rest is drawn
  for (const p of sectionPasses()) {
    const at = [items.length, snaps.pts.length, snaps.segs.length];
    try { p.draw?.(ctx); } catch (err) {
      items.length = at[0]; snaps.pts.length = at[1]; snaps.segs.length = at[2];
      partFailed(`its ${p.key} could not be drawn`, err);
    }
  }

  // crop region
  if (view.cropVisible !== false) {
    push({ id: `crop:${view.id}`, cat: 'crop', t: 'poly', pts: [[u0, zMin], [u1, zMin], [u1, zMax], [u0, zMax]], stroke: '#444', w: 'thin', z: 99, pick: 'edge' });
  }
  applyViewGraphics(doc, regen, view, items as DisplayItem[]); // Graphic Override
  return { items: items.sort((x, y) => x.z - y.z), snaps, bounds: { minX: u0 - paper(15), maxX: u1 + paper(15), minY: zMin - paper(5), maxY: zMax + paper(12) } };
}

export class SectionView extends CanvasView {
  /** The three.js camera of the last frame drawn (none before the first). */
  declare cam: THREE.OrthographicCamera | undefined;
  declare cx: number;
  declare cy: number;
  declare dl: SectionList | null;
  declare dlKey: string;
  declare fitted: boolean;
  declare geo: SectionGeometry | null;
  declare geoKey: number;
  declare glc: HTMLCanvasElement;
  declare holder: HTMLDivElement;
  declare k: number;
  declare kind: string;
  declare tempVer: number;
  constructor(id: string) {
    super(id);
    this.kind = 'section';
    this.holder = document.createElement('div');
    this.holder.className = 'gl-holder';
    this.glc = document.createElement('canvas');
    this.holder.append(this.glc);
    this.el.insertBefore(this.holder, this.base);
    this.base.classList.add('transparent');
    const cam = app.cams?.get(id) as PlanCamera | undefined;
    if (cam) { this.cx = cam.cx; this.cy = cam.cy; this.k = cam.k; this.fitted = true; }
  }

  saveCamera() { app.cams?.set(this.id, { cx: this.cx, cy: this.cy, k: this.k }); }

  geometry(): SectionGeometry | null {
    if (this.geoKey === app.doc.epoch && this.geo) return this.geo;
    if (!this.view) return null;
    this.geo = sectionGeometry(app.doc, app.regen, this.view);
    this.geoKey = app.doc.epoch;
    return this.geo;
  }

  displayList(): SectionList | null {
    const v = this.view;
    if (!v) return null;
    const key = `${app.doc.epoch}|${this.tempVer || 0}|${drawnKey()}`;
    if (this.dl && this.dlKey === key) return this.dl;
    const geo = this.geometry();
    if (!geo) return null;
    this.dl = indexById(buildSection(app.doc, app.regen, v, geo, { temp: this.temp, sheetNumbers: app.sheetNumbers?.() }));
    this.dlKey = key;
    return this.dl;
  }

  setTemp(temp: Temp | null) { this.temp = temp; this.tempVer = (this.tempVer || 0) + 1; this.invalidate(); }

  // view (u, z) -> world metres
  world(u: number, z: number, w = 0) {
    const g = this.geometry();
    if (!g) throw new Error('A section view with no view has no model point');
    return new THREE.Vector3((g.a[0] + g.d[0] * u + g.look[0] * w) / 1000, (g.a[1] + g.d[1] * u + g.look[1] * w) / 1000, z / 1000);
  }

  camera() {
    const g = this.geometry(), view = this.view;
    if (!g || !view) return undefined;
    const halfW = this.W / 2 / this.k / 1000, halfH = this.H / 2 / this.k / 1000;
    const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.0005, (g.depth || 10000) / 1000);
    cam.up.set(0, 0, 1);
    const pos = this.world(this.cx, this.cy, view.elevation ? -1 : 1);
    cam.position.copy(pos);
    cam.lookAt(pos.clone().add(new THREE.Vector3(g.look[0], g.look[1], 0)));
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    return cam;
  }

  renderBase() {
    const v = this.view;
    const geo = this.geometry();
    if (!v || !geo) return;
    const sc = app.scene3d;
    const r = sc.getRenderer();
    sc.sync(app.doc, app.regen, v.detail || 'medium');
    // Custom Object: the rest of the model is ghosted, the element being edited stays solid
    // batch: the model drawn merged by material (views/batches.js), as in 3D views
    sc.prepare(app.doc, v, { selection: app.selection, temp: this.temp, style: v.style || 'hidden', themed: true, batch: true, ...(app.tool?.sectionSceneOpts?.(this) || {}) });
    sizeRenderer(r, this.W, this.H, this.dpr);
    r.clippingPlanes = [];
    r.setClearColor(canvasBg(), 1);
    // Crop: only draw geometry inside the crop rectangle.
    const p0 = this.toScreen([0, geo.zMax]), p1 = this.toScreen([geo.L, geo.zMin]);
    r.setScissorTest(false);
    r.clear();
    if (v.cropOn !== false) {
      r.setScissorTest(true);
      r.setScissor(p0[0], this.H - p1[1], p1[0] - p0[0], p1[1] - p0[1]);
    }
    this.cam = this.camera();
    if (this.cam) sc.renderFrame(r, this.cam);
    r.setScissorTest(false);
    blitTo(this.glc, r, this.W, this.H, this.dpr);
    const ctx = ctx2d(this.base);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.base.width, this.base.height);
    const dl = this.displayList();
    if (dl) paintItems(ctx, dl.items, this.xf, { dpr: this.dpr, k: this.k * this.dpr, thin: app.thinLines, themed: true, detail: this.pictureDetail() });
    // editing in place (Edit Wall Outline): the drawing goes halftone under the sketch
    if (app.tool?.dimsBase?.(this)) {
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = canvasBg();
      ctx.fillRect(0, 0, this.base.width, this.base.height);
      ctx.globalAlpha = 1;
    }
  }

  pick3d(sx: number, sy: number) {
    if (!this.cam) return null;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((sx / this.W) * 2 - 1, -(sy / this.H) * 2 + 1), this.cam);
    return app.scene3d.intersect(ray)[0] || null;
  }

  hitTest(sx: number, sy: number, opts: { tolPx?: number; filter?: (it: Item) => boolean } = {}): Hit[] {
    const flat = super.hitTest(sx, sy, opts);
    if (flat.length && flat[0].cat !== 'crop') return flat;
    const hit = this.pick3d(sx, sy);
    if (hit) {
      const id = hit.object.userData.id;
      const el = app.doc.el(id);
      if (el && (!opts.filter || opts.filter({ id, cat: el.cat } as Item))) return [{ id, cat: el.cat, d: 0, it: null }, ...flat]; // (no item of the drawing found it)
    }
    return flat;
  }

  // Bounds of an element's 3D body in view coordinates (u along the view, z up).
  elementBox(id: string) {
    const o = app.scene3d.objs.get(id);
    if (!o?.group.visible) return null;
    const box = new THREE.Box3().setFromObject(o.group);
    const geo = this.geometry();
    if (box.isEmpty() || !geo) return null;
    const us: number[] = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) us.push(G.dot(G.sub([x * 1000, y * 1000], geo.a), geo.d));
    return { minX: Math.min(...us), maxX: Math.max(...us), minY: box.min.z * 1000, maxY: box.max.z * 1000 };
  }

  boxSelect(a: PointLike, b: PointLike, crossing: boolean): string[] {
    const ids = new Set<string>(super.boxSelect(a, b, crossing));
    const p0 = this.toModel(Math.min(a[0], b[0]), Math.max(a[1], b[1]));
    const p1 = this.toModel(Math.max(a[0], b[0]), Math.min(a[1], b[1]));
    const geo = this.geometry();
    if (!geo) return [...ids];
    for (const [id, o] of app.scene3d.objs) {
      if (!o.group.visible) continue;
      const box = new THREE.Box3().setFromObject(o.group);
      if (box.isEmpty()) continue;
      const pts: Vec2[] = [];
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
        const w = G.dot(G.sub([x * 1000, y * 1000], geo.a), geo.look);
        if (w < 0 || w > geo.depth) continue;
        pts.push([G.dot(G.sub([x * 1000, 1000 * y], geo.a), geo.d), z * 1000]);
      }
      if (!pts.length) continue;
      const inside = (q: Vec2) => q[0] >= p0[0] && q[0] <= p1[0] && q[1] >= p0[1] && q[1] <= p1[1];
      if (crossing ? pts.some(inside) : pts.every(inside)) ids.add(id);
    }
    return [...ids];
  }
}
