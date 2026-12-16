// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Hidden-line projection as vectors: the 3D scene's feature edges projected through a camera (a 3D
// view's here; a section's in its plugin), keeping only the unhidden parts. The scene is rendered
// once to a depth image and each edge is sampled against it. Used for PDF/DXF sheets and DXF of
// sections and elevations, so projected geometry comes out as lines, not pixels.
import * as THREE from 'three';
import { app } from '../ctx.js';
import type { PointLike, Vec2 } from '../core/geom.js';
import type { ViewRecord } from '../plugin-api/declared.js';
import type { Item } from './painter.js';
import type { ViewportInfo } from './paper.js';
import type { Edges, Object3D } from './scene3d.js';
import { ctx2d } from '../ui/dom.js';

// A point of three's (a Vector3), as it is read here.
interface XYZ { x: number; y: number; z: number }
// An object of the scene, as isShown reads it.
interface SceneNode { visible: boolean; parent: SceneNode | null }

/** How visibleEdges looks: the image's size (px), clipping planes (three's), where edges are not drawn (mask: x, y in px), and how far behind the depth an edge still shows (eps). */
export interface EdgeOpts { wpx: number; hpx: number; planes?: THREE.Plane[] | null; mask?: ((px: number, py: number) => boolean) | null; style?: string; eps?: number }

export const MAX_PX = 4096;

// depth packed by MeshDepthMaterial (RGBADepthPacking), back to 0..1
const unpack = (r: number, g: number, b: number, a: number) => r / 256 + g / 65536 + b / 16777216 + a / (255 * 16777216);

/**
 * Visible edges seen through an orthographic camera, as segments in normalised device
 * coordinates ([-1, 1] across and up). opts: { wpx, hpx, planes (clipping), mask(x, y) -> true
 * where edges are not drawn (cut faces), style }.
 */
export function visibleEdges(view: ViewRecord, cam: THREE.Camera, opts: EdgeOpts): [Vec2, Vec2][] | null {
  const sc = app.scene3d;
  if (!sc?.getRenderer) return null;
  let r: THREE.WebGLRenderer;
  try { r = sc.getRenderer(); } catch { return null; }
  const wpx = Math.max(2, Math.round(opts.wpx)), hpx = Math.max(2, Math.round(opts.hpx));
  sc.sync(app.doc, app.regen, view.detail || 'medium');
  sc.prepare(app.doc, view, { selection: new Set(), style: 'hidden', linesOnly: true }); // pictures (an imported PDF's) are not lines

  // ---- depth pass (edges hidden, faces of both sides written)
  const lines: [Edges, boolean][] = [];
  sc.scene.traverse((o: Object3D) => { if (o.isLineSegments) lines.push([o, o.visible]); });
  const visibleEdgesObjs = lines.filter(([o, vis]) => vis && o.userData?.edge && isShown(o));
  for (const [o] of lines) o.visible = false;
  const rt = new THREE.WebGLRenderTarget(wpx, hpx, { depthBuffer: true });
  const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  const prevOverride = sc.scene.overrideMaterial;
  const prevTarget = r.getRenderTarget();
  const prevPlanes = r.clippingPlanes;
  const prevClear = new THREE.Color(); r.getClearColor(prevClear);
  const prevAlpha = r.getClearAlpha();
  const buf = new Uint8Array(wpx * hpx * 4);
  try {
    sc.scene.overrideMaterial = depthMat;
    depthMat.clippingPlanes = opts.planes || null;
    r.clippingPlanes = opts.planes || [];
    r.setRenderTarget(rt);
    r.setClearColor(0xffffff, 1);
    r.clear(true, true, true);
    r.render(sc.scene, cam);
    r.readRenderTargetPixels(rt, 0, 0, wpx, hpx, buf);
  } finally {
    sc.scene.overrideMaterial = prevOverride;
    r.setRenderTarget(prevTarget);
    r.clippingPlanes = prevPlanes;
    r.setClearColor(prevClear, prevAlpha);
    for (const [o, vis] of lines) o.visible = vis;
    rt.dispose();
    depthMat.dispose();
    app.ui?.activeView?.schedule?.(true);
  }
  const depth = new Float32Array(wpx * hpx);
  for (let i = 0; i < wpx * hpx; i++) depth[i] = unpack(buf[i * 4], buf[i * 4 + 1], buf[i * 4 + 2], buf[i * 4 + 3]);
  // the farthest depth around each pixel: an edge on a silhouette counts as seen
  const near = (px: number, py: number) => {
    let m = -1;
    for (let dy = -1; dy <= 1; dy++) {
      const y = py + dy;
      if (y < 0 || y >= hpx) continue;
      for (let dx = -1; dx <= 1; dx += 1) {
        const x = px + dx;
        if (x < 0 || x >= wpx) continue;
        const d = depth[y * wpx + x];
        if (d > m) m = d;
      }
    }
    return m;
  };

  // ---- edges: project, clip to the view volume, sample against the depth image
  const out: [Vec2, Vec2][] = [];
  const A = new THREE.Vector3(), B = new THREE.Vector3();
  const planes = opts.planes || [];
  const eps = opts.eps ?? 2e-3;
  for (const [o] of visibleEdgesObjs) {
    const pos = o.geometry?.attributes?.position;
    if (!pos) continue;
    o.updateMatrixWorld();
    const m = o.matrixWorld;
    for (let i = 0; i + 1 < pos.count; i += 2) {
      A.fromBufferAttribute(pos, i).applyMatrix4(m);
      B.fromBufferAttribute(pos, i + 1).applyMatrix4(m);
      // clipping planes (a clipping box): keep the part on the kept side of each
      let a = A.clone(), b = B.clone(), keep = true;
      for (const pl of planes) {
        const da = pl.distanceToPoint(a), db = pl.distanceToPoint(b);
        if (da < 0 && db < 0) { keep = false; break; }
        if (da < 0 || db < 0) {
          const t = da / (da - db);
          const q = a.clone().lerp(b, t);
          if (da < 0) a = q; else b = q;
        }
      }
      if (!keep) continue;
      a.project(cam); b.project(cam);
      const seg = clipNDC(a, b);
      if (!seg) continue;
      sample(seg[0], seg[1]);
    }
  }

  function sample(a: XYZ, b: XYZ) {
    const ax = (a.x + 1) / 2 * wpx, ay = (a.y + 1) / 2 * hpx, bx = (b.x + 1) / 2 * wpx, by = (b.y + 1) / 2 * hpx;
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.max(1, Math.ceil(len / 0.5));
    let runStart: number | null = null;
    let last: number | null = null;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      const z = ((a.z + (b.z - a.z) * t) + 1) / 2;
      const px = Math.min(wpx - 1, Math.max(0, Math.floor(x))), py = Math.min(hpx - 1, Math.max(0, Math.floor(y)));
      const seen = z <= near(px, py) + eps && !(opts.mask?.(px, py));
      if (seen && runStart == null) runStart = t;
      if (!seen && runStart != null) { push(runStart, last); runStart = null; }
      if (seen) last = t;
    }
    if (runStart != null) push(runStart, last);
    function push(t0: number, t1: number | null) {
      if (t1 == null || t1 - t0 < 1e-6) return;
      out.push([[a.x + (b.x - a.x) * t0, a.y + (b.y - a.y) * t0], [a.x + (b.x - a.x) * t1, a.y + (b.y - a.y) * t1]]);
    }
  }
  return out;
}

function isShown(o: SceneNode) {
  for (let p: SceneNode | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

// the part of a segment inside the NDC cube
function clipNDC(a: XYZ, b: XYZ): XYZ[] | null {
  let t0 = 0, t1 = 1;
  const d = [b.x - a.x, b.y - a.y, b.z - a.z];
  const s = [a.x, a.y, a.z];
  for (let k = 0; k < 3; k++) {
    for (const [p, q] of [[-d[k], s[k] + 1], [d[k], 1 - s[k]]]) {
      if (Math.abs(p) < 1e-12) { if (q < 0) return null; continue; }
      const t = q / p;
      if (p < 0) { if (t > t1) return null; if (t > t0) t0 = t; } else { if (t < t0) return null; if (t < t1) t1 = t; }
    }
  }
  const at = (t: number): XYZ => new THREE.Vector3(a.x + d[0] * t, a.y + d[1] * t, a.z + d[2] * t);
  return [at(t0), at(t1)];
}

// ---------------------------------------------------------------- per view kind
// (the open project's, at its epoch: another project opened, a copy of this one at the same epoch, starts again with none kept)
const cache = new Map<string, Item[] | null>();
let keptFor: unknown = null;

/** Projected edges of a 3D viewport, in paper mm from the viewport's lower-left corner. */
export function view3dEdges(info: ViewportInfo, view3dCamera: (info: ViewportInfo) => { cam: THREE.Camera; planes: THREE.Plane[] }): Item[] | null {
  const v = info.view;
  if (keptFor !== app.doc) { cache.clear(); keptFor = app.doc; }
  const key = `${app.doc.epoch}|${v.id}|3|${info.w}x${info.h}|${JSON.stringify(v.cam || null)}|${JSON.stringify(v.sectionBox || null)}`;
  if (cache.has(key)) return cache.get(key) as Item[] | null;
  const res = Math.min(MAX_PX / info.w, MAX_PX / info.h, 12);
  const { cam, planes } = view3dCamera(info);
  const segs = visibleEdges(v, cam, { wpx: info.w * res, hpx: info.h * res, planes, eps: 2e-5 });
  const items: Item[] | null = segs ? [{ id: null, cat: 'projection', t: 'multi', segs: segs.map(([p, q]) => [[(p[0] + 1) / 2 * info.w, (p[1] + 1) / 2 * info.h], [(q[0] + 1) / 2 * info.w, (q[1] + 1) / 2 * info.h]]), stroke: '#000000', w: 'thin', z: 1, pick: 'none' }] : null;
  cache.set(key, items);
  for (const k of cache.keys()) { if (cache.size <= 40) break; cache.delete(k); } // (the last 40 drawn, as a section's)
  return items;
}

// A raster of the cut faces (to leave them to the poché): true where a pixel is inside a cut.
export function cutMask(items: Item[], wpx: number, hpx: number, toPx: (p: PointLike) => PointLike): ((px: number, py: number) => boolean) | null {
  const cuts = items.filter((it) => it.cut && it.t === 'shapes');
  if (!cuts.length || typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = wpx; c.height = hpx;
  const g = ctx2d(c);
  g.fillStyle = '#000';
  g.beginPath();
  for (const it of cuts) for (const s of it.shapes ?? []) for (const ring of [s.outer, ...(s.holes || [])]) {
    ring.forEach((p, i) => { const q = toPx(p); if (i) g.lineTo(q[0], hpx - q[1]); else g.moveTo(q[0], hpx - q[1]); });
    g.closePath();
  }
  g.fill('evenodd');
  const data = g.getImageData(0, 0, wpx, hpx).data;
  // shrink by a pixel so edges on the cut's outline still show
  return (px, py) => {
    const y = hpx - 1 - py;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = px + dx, yy = y + dy;
      if (x < 0 || yy < 0 || x >= wpx || yy >= hpx) return false;
      if (!data[(yy * wpx + x) * 4 + 3]) return false;
    }
    return true;
  };
}
