// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Keeping what the viewer talks about in sight. A sheet covers part of the view: what is zoomed to goes in the middle of
// the part that is left, and what was tapped is brought out from under the sheet.
import * as THREE from 'three';
import { app } from '../../ctx.js';
import * as G from '../../core/geom.js';
import { itemBBox } from '../../views/display.js';
import { built } from './layers.js';
import type { BBox } from '../../core/geom.js';
import type { ViewController } from '../../tools/tool.js';
import type { CanvasView } from '../../views/canvasView.js';
import type { View3D } from '../../views/view3d.js';

const EDGE = 48; // (CSS pixels from the edge of what is left, at the least)
const SIDE = 22; // (CSS pixels left free on each side of what is fitted)
const NEAR = 2500; // (mm round an element in a drawing: enough to tell where it is)
const LEAST = 1.6; // (metres that half the height of a 3D view shows, for the smallest things)
const GLIDE = 220; // ms

/** The part of a view that nothing covers, in CSS pixels from its corner. */
interface Free { left: number; top: number; right: number; bottom: number }

export function freeOf(v: ViewController, sheets = true): Free {
  const el = (v as unknown as { el: HTMLElement }).el.getBoundingClientRect();
  const box = (sel: string) => { const r = document.querySelector(sel)?.getBoundingClientRect(); return r?.height ? r : null; };
  const free: Free = { left: 0, top: (box('.mv-top')?.bottom ?? el.top) - el.top, right: el.width, bottom: el.height };
  const sheet = sheets ? box('.mv-sheet') : null, bar = document.querySelector('.mv-stage[data-tools="bar"]') ? box('.mv-tools') : null;
  // (a sheet is at the side where the phone is held sideways)
  const beside = sheet && sheet.left > el.left + el.width * 0.3 && sheet.top < el.top + el.height * 0.2;
  if (sheet && beside) free.right = sheet.left - el.left;
  else if (sheet) free.bottom = sheet.top - el.top;
  for (const over of sheet ? [] : [bar, box('.mv-panel')]) if (over) free.bottom = Math.min(free.bottom, over.top - el.top);
  const column = document.querySelector('.mv-stage[data-tools="column"]') ? box('.mv-tools') : null;
  if (column) free.right = Math.min(free.right, column.left - el.left);
  // (a sheet at its full height leaves too little to look at: what is behind it is then left where it is)
  if (free.bottom - free.top < 90) free.bottom = el.height;
  return free;
}

/** Move what a view shows by so many CSS pixels. */
function move(v: ViewController, dx: number, dy: number) {
  if (v.kind === '3d') { (v as unknown as View3D).pan(dx, dy); return; }
  const flat = v as unknown as CanvasView;
  flat.cx -= dx / flat.k;
  flat.cy += dy / flat.k;
  flat.schedule(true);
}

let glide = 0;
/** Bring a point of the view (CSS pixels from its corner) out from under what covers it. */
export function bringOut(v: ViewController, x: number, y: number): void {
  if ((v as { walk?: unknown }).walk) return; // (who walks stays where they are)
  const f = freeOf(v);
  const dx = Math.min(0, Math.max(f.right - EDGE, f.left + EDGE) - x), dy = Math.min(0, Math.max(f.bottom - EDGE, f.top + EDGE) - y);
  if (!dx && !dy) return;
  cancelAnimationFrame(glide);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { move(v, dx, dy); return; }
  const t0 = performance.now();
  let done = 0;
  const step = (t: number) => {
    const k = Math.min(1, Math.max(0, (t - t0) / GLIDE)), at = 1 - (1 - k) ** 3;
    move(v, dx * (at - done), dy * (at - done));
    done = at;
    if (k < 1) glide = requestAnimationFrame(step);
  };
  glide = requestAnimationFrame(step);
}

/** Move what a view shows from the middle of what there was of it into the middle of what a sheet leaves. Returns what puts it back, once the sheet is gone. */
export function makeRoom(v: ViewController): () => void {
  const all = v as unknown as { H: number; W: number }, { H, W } = all, f = freeOf(v), had = freeOf(v, false);
  const dx = Math.min(0, (f.right - had.right) / 2), dy = Math.min(0, (f.bottom - had.bottom) / 2);
  if (!dx && !dy || (v as { walk?: unknown }).walk) return () => {};
  move(v, dx, dy);
  // (the phone was turned meanwhile: the view was framed anew for that, src/ui/mobile/stage.js, and there is nothing to take back)
  return () => { if (all.H === H && all.W === W) move(v, -dx, -dy); };
}

/**
 * What a drawing is drawn of, without the notes that stand far from it. (What a section shows beyond its cut is not in its
 * list, but the model's own bodies.)
 */
function drawnBox(v: CanvasView & { elementBox?(id: string): BBox | null }, ids: readonly string[] | null): BBox | null | undefined {
  const list = v.displayList?.();
  let box: BBox | null | undefined = null;
  for (const id of ids || []) box = G.bboxUnion(box, v.elementBox?.(id) ?? null);
  for (const it of ids ? ids.flatMap((id) => list?.byId?.get(id) || []) : list?.items || []) {
    if (ids || (it.cat && (built(it.cat) || it.cat === 'grid'))) box = G.bboxUnion(box, itemBBox(it));
  }
  return box;
}

/** What a 3D view shows of the model: all of it, or the part in its own clipping box, or only what is left where it is cut (`left`). */
function shownBox(view: View3D, left: boolean): THREE.Box3 {
  const all = view.modelBox(), clip = left && view.cut || view.view?.sectionBox;
  const part = clip ? new THREE.Box3(new THREE.Vector3(...clip.min).divideScalar(1000), new THREE.Vector3(...clip.max).divideScalar(1000)).intersect(all) : all;
  return part.isEmpty() ? all : part;
}

/** Fill the room there is for a view with these elements, or with all it shows, or what is left of that where it is cut. */
export function fit(v: ViewController, ids: readonly string[] | null = null, left = false): void {
  cancelAnimationFrame(glide);
  const f = freeOf(v), wide = f.right - f.left - 2 * SIDE, high = f.bottom - f.top - 2 * SIDE;
  if (v.kind === '3d') {
    const view = v as unknown as View3D, box = new THREE.Box3();
    for (const id of ids || []) { const o = app.scene3d.objs.get(id); if (o) box.expandByObject(o.group); }
    if (box.isEmpty()) box.copy(shownBox(view, left));
    view.zoomToBox(box);
    // (how much of the screen it takes then, and how much it can)
    const cam = view.camera(), ends = [box.min, box.max];
    const at = ends.flatMap((a) => ends.flatMap((b) => ends.map((c) => view.project([a.x * 1000, b.y * 1000, c.z * 1000], cam))));
    const across = (i: 0 | 1) => Math.max(1, Math.max(...at.map((p) => p[i])) - Math.min(...at.map((p) => p[i])));
    const by = Math.min(wide / across(0), high / across(1));
    if (view.view?.persp) view.camPos.sub(view.target).divideScalar(by).add(view.target);
    else view.size = Math.max(view.size / by, ids ? LEAST : 0);
  } else {
    const flat = v as unknown as CanvasView, box = drawnBox(flat, ids), room = ids ? NEAR : 0;
    if (!box) { flat.zoomToFit?.(); return; }
    flat.zoomToBounds({ minX: box.minX - room, minY: box.minY - room, maxX: box.maxX + room, maxY: box.maxY + room }, 0);
    flat.k *= Math.min(wide / flat.W, high / flat.H, 1);
  }
  const { W, H } = v as unknown as { W: number; H: number };
  move(v, (f.left + f.right - W) / 2, (f.top + f.bottom - H) / 2);
  (v as { saveCamera?(): void }).saveCamera?.();
}
