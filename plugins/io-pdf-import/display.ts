// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Imported PDFs in plans and sections: the page as a picture under the drawing (an 'img' item the
// painter draws through raster.js), its lines for snapping and picking (VectorIndex, built the first
// time it is needed), and, in plans, the trace of pages that stand upright.
import { pageEntry } from './raster.js';
import { VectorIndex } from './vectors.js';
import { planMatrix, sectionMatrix, uprightFootprint, pageCorners, apply } from './geom.js';
import type { Doc, ElementRec, ViewRec } from '../../src/plugin/model.js';
import type { PointLike, Vec2 } from '../../src/core/geom.js';
import type { PageEntry } from './raster.js';
import type { SectionGeometry, StoreyHeights } from './geom.js';
import type { ProjectFiles } from './pdfjs.js';
import type { SnapPoint, SnapSegment } from './vectors.js';

/** A page as a picture item of a view's display list ('img'): the page, where it goes (m: page points to view), its corners and how it shows. */
export interface PdfItem {
  id: string; cat: 'pdf'; t: 'img';
  file: string; page: number; w: number; h: number;
  m: number[]; corners: Vec2[];
  alpha: number; knock: boolean; grey: boolean;
  z: number; pick: string;
  /** The page's lines in view coordinates, once they have been read. */
  vec(): VectorIndex | null;
  /** The view's own transparency and halftone for it (the painter sets them). */
  fa?: number; ht?: boolean;
}
/** Adds an item to a view's display list and returns it. */
type Push = <T extends object>(item: T) => T;

export const PDF_Z = -100; // under everything else

const INDEX = new Map<string, VectorIndex>(); // key -> VectorIndex
function indexFor(el: ElementRec, e: PageEntry, m: number[]) {
  const key = `${el.id}|${e.key}|${e.vec?.n}|${m.map((x) => { return x.toFixed(4); }).join(',')}`;
  let ix = INDEX.get(key);
  if (!ix) {
    ix = new VectorIndex(e.vec?.segs ?? [], m, el.id);
    INDEX.set(key, ix);
    for (const k of INDEX.keys()) { if (INDEX.size <= 16) break; INDEX.delete(k); }
  }
  return ix;
}

/** The picture item of a page placed by m (page points -> view coordinates). */
export function pdfItem(doc: (ProjectFiles & StoreyHeights) | null | undefined, el: ElementRec, m: number[]): PdfItem {
  const file = el.fileId ?? '', page = el.page ?? 1;
  const e = pageEntry(file, page, doc);
  const corners = pageCorners(el).map((q) => apply(m, q));
  return {
    id: el.id, cat: 'pdf', t: 'img', file, page, w: el.w ?? 0, h: el.h ?? 0, m, corners,
    alpha: 1 - Math.min(100, Math.max(0, el.transparency || 0)) / 100, knock: el.knock !== false, grey: !!el.grey,
    z: PDF_Z, pick: 'area',
    // the page's lines in view coordinates, once they have been read
    vec: () => (e.vec?.n ? indexFor(el, e, m) : null),
  };
}

/** PDFs in a plan view: pages lying flat on its storey, and the trace of upright ones in its range. */
export function planPdfItems(doc: Doc, view: ViewRec, R: { bottom: number; top: number }, push: Push, shown: (el: ElementRec) => boolean, vecs?: PdfItem[]) {
  for (const el of doc.byCat('pdf')) {
    if (!shown(el) || !el.w || !el.h) continue;
    if (!el.upright) {
      if (el.viewId ? el.viewId !== view.id : el.levelId !== view.levelId) continue;
      const it = push(pdfItem(doc, el, planMatrix(doc, el)));
      vecs?.push(it);
    } else {
      const f = uprightFootprint(doc, el);
      if (f.z1 < R.bottom - 1 || f.z0 > R.top + 1) continue;
      push({ id: el.id, cat: 'pdf', t: 'line', a: f.a, b: f.b, stroke: '#7d8a99', w: 'medium', dash: 'dash', z: 3, pick: 'edge' });
    }
  }
}

/** Upright PDFs a section or elevation sees face on. */
export function sectionPdfItems(doc: Doc, _view: ViewRec, geo: SectionGeometry | null | undefined, push: Push, shown: (el: ElementRec) => boolean, vecs?: PdfItem[]) {
  for (const el of doc.byCat('pdf')) {
    if (!el.upright || !shown(el) || !el.w || !el.h) continue;
    const m = sectionMatrix(doc, el, geo);
    if (!m) continue;
    const it = push(pdfItem(doc, el, m));
    vecs?.push(it);
  }
}

/** Snapping to PDF lines near p (called by CanvasView.snap for the items in dl.vecs). */
export function pdfSnaps(vecs: PdfItem[] | undefined, p: PointLike, tol: number, pts: SnapPoint[], segs: SnapSegment[]) {
  for (const it of vecs || []) {
    const b = it.corners;
    const minX = Math.min(...b.map((q) => q[0])) - tol, maxX = Math.max(...b.map((q) => q[0])) + tol;
    const minY = Math.min(...b.map((q) => q[1])) - tol, maxY = Math.max(...b.map((q) => q[1])) + tol;
    if (p[0] < minX || p[0] > maxX || p[1] < minY || p[1] > maxY) continue;
    it.vec?.()?.near(p, tol, pts, segs);
  }
}

/** The PDF line nearest p on a picture item, or null. */
export function pdfLineAt(it: PdfItem, p: PointLike, tol: number) {
  const s = it?.vec?.()?.nearest(p, tol);
  return s ? { a: s.a, b: s.b, id: it.id } : null;
}
