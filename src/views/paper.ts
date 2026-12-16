// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A view on paper: plans, sections, 3D views, 2D views, legends and schedules laid out in paper mm
// at their scale (viewportInfo), then painted (paintViewport: sheets, prints, PDF pages) or returned
// as items (viewportPaperItems: DXF). Plans are vector; 3D views are cached WebGL images or projected
// edges. Other kinds supply their own via views.registerKind(kind, { paper }): tables in paper mm, or
// scaled drawings in view coordinates with the model behind them as an image or projected edges.
import * as THREE from 'three';
import { app } from '../ctx.js';
import { viewKinds } from '../kernel/api.js';
import { keptPlans } from './display.js';
import { paintItems } from './painter.js';
import { mapItem, clipItemsToRect } from './itemMath.js';
import { viewOnSheet } from '../model/viewLinks.js';
import { view3dEdges } from './projection.js';
import { partFailed } from '../core/failures.js';
import type { BBox, PointLike, Vec2 } from '../core/geom.js';
import type { ViewRecord } from '../plugin-api/declared.js';
import type { Item, PaintContext, Xf } from './painter.js';
import type { PlanList } from './display.js';
import { ctx2d } from '../ui/dom.js';

/** A view placed on paper: its view, where its middle is (paper mm); printed alone, the scale asked and a 3D view's size (mm). A sheet's viewport is an element, with its id. */
export interface Viewport { id?: string; viewId: string; x: number; y: number; scaleOverride?: number | null; size3d?: number[] | null }

/** Where a placed view is on paper (mm): its left, right, bottom and top. */
export interface Frame { x0: number; x1: number; y0: number; y1: number }

/**
 * A placed view's size and content (viewportInfo): its kind and view, the scale it is drawn at (null:
 * none), its size on paper (w, h: mm); for a plan its display list, its clipping and the model point
 * at its middle (mc); for another kind what its paper contribution's info gives (items: its own, in
 * view coordinates).
 */
export interface ViewportInfo {
  kind: string;
  view: ViewRecord;
  scale: number | null;
  w: number;
  h: number;
  dl?: PlanList;
  clip?: BBox | null;
  mc?: PointLike;
  items?: Item[];
  [field: string]: unknown;
}

/** Gives the projected edges of a placed view, or null where it is drawn otherwise (projector). */
export type Projector = (info: ViewportInfo) => Item[] | null | undefined;

// ---------------------------------------------------------------- viewport contents
const infoCache = new Map<string, ViewportInfo>();
let infoEpoch = -1;
// the plans of placed views, kept between edits so that an edit draws again only what it reaches
const planOf = keptPlans();
// What is kept (placed views' sizes and contents, 3D images) is the open project's, at its epoch: another project
// opened (a copy of this one may be at the same epoch) starts again with nothing kept.
let keptFor: unknown = null;
function keptForThisProject() {
  if (keptFor === app.doc) return;
  keptFor = app.doc;
  infoCache.clear(); infoEpoch = -1;
  imgCache.clear();
}

// Size and content of a placed view. scaleOverride/size3d are used when printing single views.
export function viewportInfo(viewId: string, scaleOverride: number | null = null, size3d: number[] | null = null): ViewportInfo | null {
  keptForThisProject();
  if (infoEpoch !== app.doc.epoch) { infoCache.clear(); infoEpoch = app.doc.epoch; }
  const key = `${viewId}|${scaleOverride || ''}|${size3d ? size3d.join('x') : ''}`;
  const hit = infoCache.get(key);
  if (hit) return hit;
  const v = viewOnSheet(app.doc.view(viewId)); // as it really is (not its Temporary Settings), without Clip Zones
  if (!v) return null;
  let info: ViewportInfo;
  switch (v.kind) {
    case 'plan': {
      const dl = planOf(app.doc, app.regen, v, { sheetNumbers: app.sheetNumbers?.() });
      const scale = scaleOverride || v.scale || 100;
      const clip = v.cropOn && v.crop ? v.crop : null;
      const b = clip || dl.bounds || { minX: 0, minY: 0, maxX: 10000, maxY: 8000 };
      info = {
        kind: 'plan', view: v, dl, scale, clip,
        mc: [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2],
        w: Math.max(10, (b.maxX - b.minX) / scale), h: Math.max(10, (b.maxY - b.minY) / scale),
      };
      break;
    }
    case '3d':
      info = { kind: '3d', view: v, scale: null, w: size3d ? size3d[0] : 200, h: size3d ? size3d[1] : 150 };
      break;
    default: {
      // a kind with a paper contribution: its size, its scale if drawn at one, and what painting needs
      const own = viewKinds.get(v.kind)?.paper?.info(v, { doc: app.doc, regen: app.regen, scale: scaleOverride as number | undefined });
      if (!own) return null;
      info = { kind: v.kind, view: v, scale: null, ...own };
    }
  }
  infoCache.set(key, info);
  return info;
}

export function frameOf(vp: { x: number; y: number }, info: { w: number; h: number }): Frame {
  return { x0: vp.x - info.w / 2, x1: vp.x + info.w / 2, y0: vp.y - info.h / 2, y1: vp.y + info.h / 2 };
}

// ---------------------------------------------------------------- offscreen WebGL images
const imgCache = new Map<string, HTMLCanvasElement>();
const bucket = (r: number) => 2 ** (Math.round(Math.log2(Math.max(r, 1e-6)) * 2) / 2);

function cachePut(key: string, c: HTMLCanvasElement) {
  imgCache.set(key, c);
  for (const k of imgCache.keys()) { if (imgCache.size <= 24) break; imgCache.delete(k); }
}

function fitPixels(wmm: number, hmm: number, res: number, cap: number) {
  let wpx = Math.round(wmm * res), hpx = Math.round(hmm * res);
  const m = Math.max(wpx, hpx);
  if (m > cap) { const s = cap / m; wpx = Math.round(wpx * s); hpx = Math.round(hpx * s); }
  return [wpx, hpx];
}

function renderGL(view: ViewRecord, cam: THREE.Camera, wpx: number, hpx: number, style: string, planes: THREE.Plane[] | null | undefined): HTMLCanvasElement | null {
  if (!app.scene3d || typeof document === 'undefined') return null; // no WebGL here (tests)
  try {
    const sc = app.scene3d;
    const r = sc.getRenderer();
    sc.sync(app.doc, app.regen, view.detail || 'medium');
    sc.prepare(app.doc, view, { selection: new Set(), style });
    const prev = r.getPixelRatio();
    r.setPixelRatio(1);
    r.setSize(wpx, hpx, false);
    r.setScissorTest(false);
    r.clippingPlanes = planes || [];
    r.setClearColor(0xffffff, 1);
    r.clear();
    r.render(sc.scene, cam);
    const c = document.createElement('canvas');
    c.width = wpx; c.height = hpx;
    ctx2d(c).drawImage(r.domElement, 0, 0, wpx, hpx);
    r.setPixelRatio(prev);
    const av = app.ui?.activeView;
    if (av && !viewKinds.get(av.kind)?.holds) av.schedule?.(true); // (not a sheet: it is drawing this)
    return c;
  } catch (err) {
    partFailed('the view could not be drawn', err); // (a print or PDF of it says so)
    return null;
  }
}

/**
 * The model seen through `cam` as an image, for kinds that go on paper as one. w, h: the camera's
 * extent across and up (model mm); res: pixels wanted per unit of w and h; cap: the most pixels a
 * side. Cached until the project changes.
 */
export function modelImage(view: ViewRecord, cam: THREE.Camera, w: number, h: number, res: number, { cap = 3200, style = 'hidden', planes = [] }: { cap?: number; style?: string; planes?: THREE.Plane[] } = {}) {
  const [wpx, hpx] = fitPixels(w, h, bucket(res), cap);
  if (wpx < 2 || hpx < 2) return null;
  keptForThisProject();
  const key = `${app.doc.epoch}|${view.id}|${wpx}x${hpx}|${style}`;
  if (imgCache.has(key)) return imgCache.get(key);
  const c = renderGL(view, cam, wpx, hpx, style, planes);
  if (c) cachePut(key, c);
  return c;
}

/** The orthographic camera a 3D viewport is drawn with (and its clipping planes). */
export function view3dCamera(info: ViewportInfo) {
  const v = info.view;
  const bb = app.regen.modelBBox();
  let target: THREE.Vector3, dir: THREE.Vector3, halfH: number;
  if (v.cam) {
    target = new THREE.Vector3().fromArray(v.cam.target);
    dir = new THREE.Vector3().fromArray(v.cam.pos).sub(target).normalize();
    halfH = v.cam.size;
  } else {
    target = new THREE.Vector3((bb.minX + bb.maxX) / 2000, (bb.minY + bb.maxY) / 2000, (bb.minZ + bb.maxZ) / 2000);
    dir = new THREE.Vector3(1, -1, 0.85).normalize();
    const diag = Math.hypot(bb.maxX - bb.minX, bb.maxY - bb.minY, bb.maxZ - bb.minZ) / 1000;
    halfH = Math.max(diag * 0.5, 3) * 0.75;
  }
  const halfW = halfH * (info.w / info.h);
  const dist = Math.max(halfH * 4, 10);
  const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, -dist * 20 - 500, dist * 20 + 500);
  cam.up.set(0, 0, 1);
  cam.position.copy(target).addScaledVector(dir, dist);
  cam.lookAt(target);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  let planes: THREE.Plane[] = [];
  if (v.sectionBox) {
    const mn = v.sectionBox.min.map((x: number) => { return x / 1000; }), mx = v.sectionBox.max.map((x: number) => x / 1000);
    planes = [
      new THREE.Plane(new THREE.Vector3(1, 0, 0), -mn[0]), new THREE.Plane(new THREE.Vector3(-1, 0, 0), mx[0]),
      new THREE.Plane(new THREE.Vector3(0, 1, 0), -mn[1]), new THREE.Plane(new THREE.Vector3(0, -1, 0), mx[1]),
      new THREE.Plane(new THREE.Vector3(0, 0, 1), -mn[2]), new THREE.Plane(new THREE.Vector3(0, 0, -1), mx[2]),
    ];
  }
  return { cam, planes };
}

function view3dImage(info: ViewportInfo, ppm: number) {
  const v = info.view;
  const [wpx, hpx] = fitPixels(info.w, info.h, bucket(ppm), 2400);
  if (wpx < 2 || hpx < 2) return null;
  keptForThisProject();
  const key = `${app.doc.epoch}|${v.id}|3d|${wpx}x${hpx}|${info.w}x${info.h}|${JSON.stringify(v.cam || null)}|${JSON.stringify(v.sectionBox || null)}|${v.style}`;
  if (imgCache.has(key)) return imgCache.get(key);
  const { cam, planes } = view3dCamera(info);
  const c = renderGL(v, cam, wpx, hpx, v.style || 'shaded', planes);
  if (c) cachePut(key, c);
  return c;
}

// Items from a kind's paper contribution, in paper mm inside the frame.
const ownItems = (info: ViewportInfo, fr: Frame): Item[] => viewKinds.get(info.kind)?.paper?.items?.(info, fr) || [];

// A 3D viewport that cannot be drawn as lines (shaded) is a framed placeholder in DXF.
function placeholderItems(fr: Frame, label: string): Item[] {
  return [
    { id: null, cat: 'sheet', t: 'poly', pts: [[fr.x0, fr.y0], [fr.x1, fr.y0], [fr.x1, fr.y1], [fr.x0, fr.y1]], stroke: '#000', w: 'thin', z: 5, pick: 'none' },
    { id: null, cat: 'sheet', t: 'text', p: [(fr.x0 + fr.x1) / 2, (fr.y0 + fr.y1) / 2], text: label, size: 2.5, align: 'center', base: 'middle', color: '#000', z: 6, pick: 'none' },
  ];
}

// Paint one viewport. xf maps paper mm to device pixels; ppm = device pixels per paper mm.
// opts.projector(info) may return projected edges (view coordinates) to draw instead of an image.
export function paintViewport(ctx: PaintContext, vp: Viewport, xf: Xf, ppm: number, dpr: number, opts: { thin?: boolean; projector?: Projector } = {}) {
  const info = viewportInfo(vp.viewId, vp.scaleOverride || null, vp.size3d || null);
  if (!info) return null;
  const fr = frameOf(vp, info);
  const tl = xf([fr.x0, fr.y1]), br = xf([fr.x1, fr.y0]);
  const f = info.scale ? 1 / info.scale : 1;
  const mc = info.mc ?? [0, 0];
  const m2d = (p: PointLike) => xf([vp.x + (p[0] - mc[0]) * f, vp.y + (p[1] - mc[1]) * f]);
  ctx.save();
  if (info.kind === 'plan') {
    if (info.clip) { ctx.beginPath(); ctx.rect(tl[0], tl[1], br[0] - tl[0], br[1] - tl[1]); ctx.clip(); }
    paintItems(ctx, info.dl?.items ?? [], m2d, { dpr, k: ppm * f, thin: opts.thin });
  } else if (info.scale) {
    // a paper kind drawn at a scale (a section): the model behind its items as projected edges if
    // the projector gives them, else as the kind's rendered image
    const edges = opts.projector?.(info);
    if (edges) {
      // the model beyond the cut stays inside the view's clipping; storey heads and grid bubbles may go outside it
      ctx.save();
      ctx.beginPath(); ctx.rect(tl[0], tl[1], br[0] - tl[0], br[1] - tl[1]); ctx.clip();
      paintItems(ctx, edges, m2d, { dpr, k: ppm * f, thin: opts.thin });
      ctx.restore();
    } else {
      const img = viewKinds.get(info.kind)?.paper?.image?.(info, ppm * f);
      if (img) ctx.drawImage(img, tl[0], tl[1], br[0] - tl[0], br[1] - tl[1]);
    }
    paintItems(ctx, info.items || [], m2d, { dpr, k: ppm * f, thin: opts.thin });
  } else if (info.kind === '3d') {
    const edges = opts.projector?.(info);
    if (edges) {
      const fx = (p: PointLike) => xf([fr.x0 + p[0], fr.y0 + p[1]]); // edges in paper mm from the frame's corner
      ctx.beginPath(); ctx.rect(tl[0], tl[1], br[0] - tl[0], br[1] - tl[1]); ctx.clip();
      paintItems(ctx, edges, fx, { dpr, k: ppm, thin: opts.thin });
    } else {
      const img = view3dImage(info, ppm);
      if (img) ctx.drawImage(img, tl[0], tl[1], br[0] - tl[0], br[1] - tl[1]);
    }
  } else {
    paintItems(ctx, ownItems(info, fr), xf, { dpr, k: ppm, thin: opts.thin });
  }
  ctx.restore();
  return { info, fr };
}

// ---------------------------------------------------------------- the model as lines
/**
 * Projected edges for viewports drawn as lines: 3D views in Hidden Line or Wireframe (all 3D views
 * with lines3d), and kinds that supply paper.edges (sections, elevations). Shaded views keep their
 * image in a PDF.
 */
export function projector({ lines3d = false }: { lines3d?: boolean } = {}): Projector {
  return (info) => {
    try {
      if (info.kind === '3d') {
        const st = info.view.style || 'shaded';
        if (!lines3d && st !== 'hidden' && st !== 'wireframe') return null;
        return view3dEdges(info, view3dCamera);
      }
      return viewKinds.get(info.kind)?.paper?.edges?.(info, { lines3d }) ?? null;
    } catch (err) { partFailed('its lines could not be worked out, so it is drawn as an image', err); }
    return null;
  };
}

// ---------------------------------------------------------------- as items in paper millimetres
/**
 * A placed view's content as items in paper millimetres, moved and scaled onto the paper (a plan
 * clipped to its clipping), added to `out`. opts.projector(info) gives projected edges for
 * sections and 3D views.
 */
export function viewportPaperItems(vp: Viewport, opts: { projector?: Projector } = {}, out: Item[] = []): Item[] {
  const info = viewportInfo(vp.viewId, vp.scaleOverride || null, vp.size3d || null); // (as paintViewport sees it)
  if (!info) return out;
  const fr = frameOf(vp, info);
  const f = info.scale ? 1 / info.scale : 1;
  const mc = info.mc ?? [0, 0];
  const P = (p: PointLike): Vec2 => [vp.x + (p[0] - mc[0]) * f, vp.y + (p[1] - mc[1]) * f];
  const rect = { minX: fr.x0, minY: fr.y0, maxX: fr.x1, maxY: fr.y1 };
  if (info.kind === 'plan') {
    const moved = (info.dl?.items ?? []).filter((it) => !it.onlySelected).map((it) => mapItem(it, P, f));
    out.push(...(info.clip ? clipItemsToRect(moved, rect) : moved));
  } else if (info.scale) {
    const edges = opts.projector?.(info) || [];
    out.push(...clipItemsToRect(edges.map((it) => mapItem(it, P, f)), rect));
    out.push(...(info.items || []).map((it) => mapItem(it, P, f)));
  } else if (info.kind === '3d') {
    const edges = opts.projector?.(info);
    if (edges) out.push(...clipItemsToRect(edges.map((it) => mapItem(it, (p) => [fr.x0 + p[0], fr.y0 + p[1]], 1)), rect));
    else out.push(...placeholderItems(fr, `${info.view.name} (3D view)`));
  } else {
    out.push(...ownItems(info, fr));
  }
  return out;
}
