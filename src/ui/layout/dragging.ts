// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Moving the window layout's frames and tabs with the pointer: resizing a dock or a split by its handle, and dragging
// a frame or a tab by its header, with the compass of targets it can be let go on (a side of the views area, a
// split or a tab of a frame, floating) and a preview of where it would go.
import * as M from './model.js';
import { icon } from '../icons.js';
import { esc } from '../widgets.js';
import type { Layout, Rect, Side, Target } from './model.js';
import type { HandleEl, LayoutManager } from './manager.js';
import { part } from '../dom.js';

/** A rectangle by its edges, as the browser measures elements. */
export interface Bounds { left: number; right: number; top: number; bottom: number }
/** A drop target while dragging: a target of the layout (model.js move), or the middle of the views area (centre), or where a floating window was let go (keep). */
export type DragTarget = Target & { centre?: boolean; keep?: boolean; full?: boolean; side?: Side; fid?: string; dir?: Side };
/**
 * A frame or a tab being dragged, from the press on its header: what moves (its items, led by
 * `active`), where the pointer went down and is, whether the drag has started, and what it is over.
 */
export interface Drag {
  fid: string;
  items: string[];
  active: string;
  kind: 'view' | 'panel';
  tab: string | null;
  head: HTMLElement;
  frameEl: HTMLElement;
  x0: number;
  y0: number;
  started: boolean;
  own: boolean;
  floatId: string | null;
  whole: boolean;
  /** The last pointer event. */
  e?: PointerEvent;
  /** Stops listening to the pointer. */
  off?(): void;
  /** A floating window moved with the pointer: where it started, and where it is. */
  fx?: number;
  fy?: number;
  nx?: number;
  ny?: number;
  /** A tab moved along its own strip, and the place it is at. */
  reorder?: boolean;
  index?: number;
  target?: DragTarget | null;
  /** The target the preview shows, as text. */
  pkey?: string;
  /** Whether the targets are made for this drag. */
  built?: boolean;
  mainRect?: Bounds | null;
  /** A view: the sides of the views area it can go along, and their targets. */
  edges?: Side[];
  edgeRects?: Bounds[];
}

const DRAG = 6, EDGE = 28, CT = 36, CG = 4;
const inside = (r: Bounds, x: number, y: number) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
// compass target icons: a window with the part that would be taken filled in
const C = {
  frame: '<rect x="2" y="2" width="16" height="16" rx="2.5"/>',
  band: { top: '<rect x="2" y="2" width="16" height="6" rx="2" fill="currentColor" stroke="none"/>', bottom: '<rect x="2" y="12" width="16" height="6" rx="2" fill="currentColor" stroke="none"/>', left: '<rect x="2" y="2" width="6" height="16" rx="2" fill="currentColor" stroke="none"/>', right: '<rect x="12" y="2" width="6" height="16" rx="2" fill="currentColor" stroke="none"/>' },
  half: { top: '<rect x="2" y="2" width="16" height="8" rx="2" fill="currentColor" stroke="none" opacity=".75"/>', bottom: '<rect x="2" y="10" width="16" height="8" rx="2" fill="currentColor" stroke="none" opacity=".75"/>', left: '<rect x="2" y="2" width="8" height="16" rx="2" fill="currentColor" stroke="none" opacity=".75"/>', right: '<rect x="10" y="2" width="8" height="16" rx="2" fill="currentColor" stroke="none" opacity=".75"/>' },
};
const cicon = (body: string) => `<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">${body}</svg>`;
const FULL_MARK = { top: '<path d="M1 1h18" />', bottom: '<path d="M1 19h18"/>', left: '<path d="M1 1v18"/>', right: '<path d="M19 1v18"/>' };
const HINT = {
  tab: 'Add as tab', float: 'Float', none: 'Pick a target', doc: 'Back to the views area',
  split: { top: 'Split above', bottom: 'Split below', left: 'Split left', right: 'Split right' },
  dock: { top: 'Dock top', bottom: 'Dock bottom', left: 'Dock left', right: 'Dock right' },
  full: { top: 'Dock top, full width', bottom: 'Dock bottom, full width', left: 'Dock left, full height', right: 'Dock right, full height' },
  edge: { top: 'Above all views, full width', bottom: 'Below all views, full width', left: 'Left of all views, full height', right: 'Right of all views, full height' },
};
const hintOf = (t: DragTarget | null | undefined) => (!t ? HINT.none : t.type === 'tab' ? HINT.tab : t.type === 'float' ? HINT.float : t.type === 'doc' ? HINT.doc : t.type === 'edge' ? HINT.edge[t.side] : t.type === 'split' ? HINT.split[t.dir] : t.full ? HINT.full[t.side] : HINT.dock[t.side]);
// the main compass: for panels, the docks around the views area (outer cells: full width or height)
const FLOAT_ICON = '<rect x="1.5" y="1.5" width="17" height="17" rx="2.5" stroke-dasharray="2.5 2"/><rect x="5" y="6" width="10" height="8" rx="1.5" fill="currentColor" stroke="none"/>';
const PANEL_CELLS: [row: number, col: number, target: DragTarget, icon: string][] = [
  [1, 2, { type: 'dock', side: 'top' }, C.frame + C.band.top],
  [2, 1, { type: 'dock', side: 'left' }, C.frame + C.band.left],
  [2, 2, { type: 'float', x: 0, y: 0, centre: true }, FLOAT_ICON],
  [2, 3, { type: 'dock', side: 'right' }, C.frame + C.band.right],
  [3, 2, { type: 'dock', side: 'bottom' }, C.frame + C.band.bottom],
  [0, 2, { type: 'dock', side: 'top', full: true }, C.frame + C.band.top + FULL_MARK.top],
  [2, 0, { type: 'dock', side: 'left', full: true }, C.frame + C.band.left + FULL_MARK.left],
  [2, 4, { type: 'dock', side: 'right', full: true }, C.frame + C.band.right + FULL_MARK.right],
  [4, 2, { type: 'dock', side: 'bottom', full: true }, C.frame + C.band.bottom + FULL_MARK.bottom],
];
// for a view, only a way back into an empty views area (views split and tab over other views)
const VIEW_CELLS: [row: number, col: number, target: DragTarget, icon: string][] = [[2, 2, { type: 'doc' }, '<rect x="2" y="2" width="16" height="16" rx="2.5"/><rect x="5" y="5" width="10" height="10" rx="1.5" fill="currentColor" stroke="none"/>']];
// pointer capture keeps a drag going outside the element (scripted presses have nothing to capture)
export const capture = (el: Element, e: PointerEvent) => { try { el.setPointerCapture(e.pointerId); } catch { /* not a live pointer */ } };

// ---------------------------------------------------------------- resizing
export function resizeStart(lm: LayoutManager, e: PointerEvent, el: HandleEl) {
  if (e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  const h = el.h, L0 = lm.L;
  if (!h) return;
  const x0 = e.clientX, y0 = e.clientY;
  capture(el, e);
  el.classList.add('drag');
  document.body.classList.add('lay-resizing', `lay-resizing-${h.axis}`);
  const move = (m: PointerEvent) => {
    const d = h.axis === 'x' ? m.clientX - x0 : m.clientY - y0;
    if (h.type === 'ring') {
      const sign = h.side === 'left' || h.side === 'top' ? 1 : -1;
      lm.L = M.resizeRing(L0, h.cid, (M.isSide(h.side) ? h.rect.w : h.rect.h) + sign * d);
    } else lm.L = M.resizeSplit(L0, h.cid, h, d, h.axis === 'x' ? h.rect.w : h.rect.h);
    lm.queue();
  };
  const up = () => {
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', up);
    el.classList.remove('drag');
    document.body.classList.remove('lay-resizing', `lay-resizing-${h.axis}`);
    if (lm.L !== L0) { lm.edited = true; lm.render(); lm.save(); }
  };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}

// ---------------------------------------------------------------- dragging frames and tabs
export function press(lm: LayoutManager, e: PointerEvent, frameEl: HTMLElement) {
  if (e.button !== 0 || (e.target as Element).closest('button')) return; // (a tab's cross is no button: a drag may start on it)
  const fid = frameEl.dataset.fid;
  const f = fid ? lm.L.frames[fid] : undefined;
  if (!fid || !f) return;
  const tabEl = (e.target as Element).closest<HTMLElement>('.lf-tab');
  const tab = tabEl?.dataset.item || null;
  const own = frameEl.ownerDocument === document;
  if (!own) return; // frames in a pop-out window move with that window (Dock back returns them)
  const head = e.currentTarget as HTMLElement;
  const items = tab ? [tab] : [...f.tabs];
  const at = M.locate(lm.L, fid);
  const floatId = at?.kind === 'float' && at.c.lines.length === 1 && at.c.lines[0].frames.length === 1 && (!tab || f.tabs.length === 1) ? at.c.id : null;
  const active = tab || f.active;
  if (!active) return;
  if (lm.drag) cancelDrag(lm);
  lm.drag = { fid, items, active, kind: M.isViewItem(active) ? 'view' : 'panel', tab, head, frameEl, x0: e.clientX, y0: e.clientY, started: false, own, floatId, whole: items.length === f.tabs.length };
  // the pointer is captured only once the drag starts, so a plain press on a tab still ends in its click
  const doc = head.ownerDocument;
  const move = (m: PointerEvent) => { if (!lm.drag) return; lm.drag.e = m; if (!lm.dq) lm.dq = requestAnimationFrame(() => { lm.dq = 0; dragMove(lm); }); };
  const up = (u: PointerEvent) => { if (!lm.drag) return; lm.drag.e = u; if (lm.dq) cancelAnimationFrame(lm.dq); lm.dq = 0; dragMove(lm); drop(lm); };
  const cancel = () => cancelDrag(lm);
  const off = () => { doc.removeEventListener('pointermove', move, true); doc.removeEventListener('pointerup', up, true); doc.removeEventListener('pointercancel', cancel, true); };
  lm.drag.off = off;
  doc.addEventListener('pointermove', move, true);
  doc.addEventListener('pointerup', up, true);
  doc.addEventListener('pointercancel', cancel, true);
}

export function dragMove(lm: LayoutManager) {
  const D = lm.drag;
  if (!D?.e) return;
  const x = D.e.clientX, y = D.e.clientY;
  if (!D.started) {
    if (Math.hypot(x - D.x0, y - D.y0) < DRAG) return;
    D.started = true;
    // a maximised frame is restored first, then the pointer is held so the drag carries on outside the header
    if (lm.L.max === D.fid) lm.commit(M.maximize(lm.L, D.fid), { save: false });
    capture(D.head, D.e);
    const G = lm.G, B = D.floatId ? G?.boxes.get(D.floatId) : undefined;
    if (G && B) { D.fx = B.x - G.model.x; D.fy = B.y - G.model.y; }
    document.body.classList.add('lay-dragging');
    lm.closeMenus();
  }
  // a tab dragged along its own strip moves along it
  if (D.tab && D.own) {
    const hr = D.head.getBoundingClientRect();
    const strip = part<HTMLElement>(D.frameEl, '.lf-tabs');
    // (not over a target on the views area's edge, which can sit on a tab strip)
    const onEdge = D.edgeRects?.some((r) => inside(r, x, y));
    if (!onEdge && inside({ left: hr.left, right: hr.right, top: hr.top - 6, bottom: hr.bottom + 6 }, x, y) && lm.L.frames[D.fid]?.tabs.length > 1) {
      overlays(lm, false);
      D.reorder = true;
      const tabs = [...strip.children] as HTMLElement[];
      const me = tabs.find((t) => t.dataset.item === D.tab);
      let idx = tabs.findIndex((t) => { const r = t.getBoundingClientRect(); return x < r.left + r.width / 2; });
      if (idx < 0) idx = tabs.length;
      D.index = idx;
      const ref = tabs[idx];
      if (me && ref !== me && ref !== me.nextSibling) strip.insertBefore(me, ref || null);
      me?.classList.add('lf-dragging');
      return;
    }
    if (D.reorder) { D.reorder = false; lm.fill(D.fid, D.frameEl); }
  }
  if (!D.own) return;
  // a floating window with one frame moves with the pointer
  if (D.floatId) {
    const box = lm.boxes.get(D.floatId), G = lm.G, B = G?.boxes.get(D.floatId);
    if (box && G && B) {
      const nx = Math.max(0, Math.min(G.model.w - B.w, (D.fx ?? 0) + x - D.x0)), ny = Math.max(0, Math.min(G.model.h - B.h, (D.fy ?? 0) + y - D.y0));
      box.style.left = `${nx}px`; box.style.top = `${ny}px`;
      D.nx = nx; D.ny = ny;
    }
  }
  overlays(lm, true);
  const t = hitTest(lm, x, y);
  D.target = t;
  placeScrim(lm, x, y);
  if (lm.ghost) {
    part(lm.ghost, '.lg-hint').textContent = hintOf(t);
    Object.assign(lm.ghost.style, { left: `${x + 14}px`, top: `${y + 16}px` });
  }
  showPreview(lm, t);
}

/** The target a compass's target element stands for. */
const targetOf = (el: HTMLElement): DragTarget | null => (el.dataset.t ? JSON.parse(el.dataset.t) : null);

export function hitTest(lm: LayoutManager, x: number, y: number): DragTarget | null {
  const D = lm.drag;
  if (!D) return null;
  // the main compass first
  for (const el of lm.compass?.querySelectorAll<HTMLElement>('.lc-t') ?? []) {
    const on = !el.hidden && inside(el.getBoundingClientRect(), x, y);
    el.classList.toggle('on', on);
    if (on) return targetOf(el);
  }
  // a view: the targets on the views area's edges (along a whole side)
  for (const el of lm.ecompass?.hidden === false ? lm.ecompass.querySelectorAll<HTMLElement>('.lc-t') : []) {
    const on = inside(el.getBoundingClientRect(), x, y);
    el.classList.toggle('on', on);
    if (on) return targetOf(el);
  }
  // then the compass of the frame under the pointer, when it holds the same kind (panels with panels, views with views)
  const fEl = document.elementsFromPoint(x, y).map((n) => n.closest?.('.lf') as HTMLElement | null).find((n) => n && !(n === D.frameEl && D.whole));
  const fid = fEl?.dataset.fid;
  if (fid && lm.L.frames[fid] && !fEl.classList.contains('lf-max') && M.frameKind(lm.L, fid) === D.kind) {
    frameCompass(lm, fEl, fid);
    for (const el of lm.fcompass?.querySelectorAll<HTMLElement>('.lc-t') ?? []) {
      const on = !el.hidden && inside(el.getBoundingClientRect(), x, y);
      el.classList.toggle('on', on);
      if (on) return targetOf(el);
    }
  } else if (lm.fcompass) lm.fcompass.hidden = true;
  // the edges of the views area dock a panel to that side
  const mr = lm.host.getBoundingClientRect();
  if (inside(mr, x, y)) {
    if (D.kind === 'panel') {
      if (x - mr.left < EDGE) return { type: 'dock', side: 'left' };
      if (mr.right - x < EDGE) return { type: 'dock', side: 'right' };
      if (y - mr.top < EDGE) return { type: 'dock', side: 'top' };
      if (mr.bottom - y < EDGE) return { type: 'dock', side: 'bottom' };
    }
    if (D.kind === 'view' && D.edges?.length) {
      const side = x - mr.left < EDGE ? 'left' : mr.right - x < EDGE ? 'right' : y - mr.top < EDGE ? 'top' : mr.bottom - y < EDGE ? 'bottom' : null;
      if (side && D.edges.includes(side)) return { type: 'edge', side };
    }
    const over = document.elementsFromPoint(x, y).map((n) => n.closest?.('.lf')).find(Boolean);
    if (over === D.frameEl && D.whole && !D.floatId) return null;
    const lp = document.elementsFromPoint(x, y).some((n) => n.closest?.('.lp, .lr'));
    if (lp) return null;
    if (D.floatId) return { type: 'float', x: D.nx ?? 0, y: D.ny ?? 0, keep: true };
    return { type: 'float', x: x - mr.left - 40, y: y - mr.top - 16 };
  }
  return null;
}

// the main compass sits in the middle of the views area
export function overlays(lm: LayoutManager, on: boolean) {
  const D = lm.drag;
  if (!on) {
    for (const k of ['compass', 'fcompass', 'ecompass', 'scrim', 'preview', 'ghost'] as const) if (lm[k]) lm[k].hidden = true;
    if (D) D.pkey = undefined;
    return;
  }
  if (!D) return;
  if (!lm.ghost) {
    lm.ghost = Object.assign(document.createElement('div'), { className: 'lg' });
    lm.preview = Object.assign(document.createElement('div'), { className: 'lpv' });
    lm.compass = Object.assign(document.createElement('div'), { className: 'lc' });
    document.body.append(lm.preview, lm.compass, lm.ghost);
  }
  const { ghost, compass } = lm;
  if (!compass) return;
  if (D.built) { ghost.hidden = false; compass.hidden = !D.mainRect; if (lm.ecompass) lm.ecompass.hidden = !D.edges?.length; return; }
  D.built = true;
  ghost.hidden = false;
  ghost.innerHTML = `${icon(lm.iconOf(D.active), 18)}<span class="lg-t"><b>${esc(D.items.length > 1 ? `${lm.label(D.active)} +${D.items.length - 1}` : lm.label(D.active))}</b><span class="lg-hint">${HINT.none}</span></span>`;
  // which targets: outer ones only when they differ from the inner ones, without the dragged frame;
  // a view gets the main compass only when the views area would otherwise be empty
  const rest = M.cleanup(M.removeItems(M.clone(lm.L), D.items));
  const outer = new Set(M.outerTargets(rest));
  const cells = D.kind === 'panel' ? PANEL_CELLS : rest.doc.lines.length ? [] : VIEW_CELLS;
  // a view, beside other views: targets on the views area's edges put it along a whole side
  D.edges = D.kind === 'view' && rest.doc.lines.length ? (['top', 'bottom', 'left', 'right'] as Side[]).filter((s) => M.canEdge(rest.doc, s)) : [];
  edgeTargets(lm, D.edges);
  compass.innerHTML = '';
  D.mainRect = null;
  if (!cells.length) { compass.hidden = true; return; }
  for (const [r, c, t, ic] of cells) {
    const el = document.createElement('div');
    el.className = 'lc-t';
    el.dataset.t = JSON.stringify(t);
    el.title = hintOf(t);
    el.hidden = !!t.full && !(t.side && outer.has(t.side));
    Object.assign(el.style, { left: `${c * (CT + CG)}px`, top: `${r * (CT + CG)}px` });
    el.innerHTML = cicon(ic);
    compass.append(el);
  }
  const mr = lm.host.getBoundingClientRect();
  const S = 5 * CT + 4 * CG;
  Object.assign(compass.style, { left: `${mr.left + mr.width / 2 - S / 2}px`, top: `${mr.top + mr.height / 2 - S / 2}px`, width: `${S}px`, height: `${S}px` });
  compass.hidden = false;
  D.mainRect = { left: mr.left + mr.width / 2 - S / 2, top: mr.top + mr.height / 2 - S / 2, right: mr.left + mr.width / 2 + S / 2, bottom: mr.top + mr.height / 2 + S / 2 };
}

// targets in the middle of the views area's edges, for a view to go along that whole side
export function edgeTargets(lm: LayoutManager, sides: Side[]) {
  if (!lm.ecompass) { lm.ecompass = Object.assign(document.createElement('div'), { className: 'lc lc-edge' }); document.body.append(lm.ecompass); }
  const ec = lm.ecompass;
  ec.innerHTML = '';
  ec.hidden = !sides.length;
  if (!sides.length) return;
  const mr = lm.host.getBoundingClientRect(), m = 10;
  Object.assign(ec.style, { left: `${mr.left}px`, top: `${mr.top}px`, width: `${mr.width}px`, height: `${mr.height}px` });
  const at = { top: [mr.width / 2 - CT / 2, m], bottom: [mr.width / 2 - CT / 2, mr.height - CT - m], left: [m, mr.height * 0.5 - CT / 2], right: [mr.width - CT - m, mr.height / 2 - CT / 2] };
  // clear of the frames' tab strips, where a tab dragged along its strip is reordered
  const heads = [...document.querySelectorAll('.lf-head')].map((h) => h.getBoundingClientRect());
  for (const s of sides) {
    const x = mr.left + at[s][0], y = mr.top + at[s][1];
    const h = heads.find((r) => x < r.right && x + CT > r.left && y < r.bottom + 4 && y + CT > r.top - 4);
    if (h && s !== 'bottom') at[s][1] = Math.min(h.bottom - mr.top + 6, mr.height - CT - m);
  }
  if (lm.drag) lm.drag.edgeRects = sides.map((s) => ({ left: mr.left + at[s][0], top: mr.top + at[s][1], right: mr.left + at[s][0] + CT, bottom: mr.top + at[s][1] + CT }));
  for (const side of sides) {
    const t: DragTarget = { type: 'edge', side };
    const el = document.createElement('div');
    el.className = 'lc-t';
    el.dataset.t = JSON.stringify(t);
    el.title = hintOf(t);
    Object.assign(el.style, { left: `${at[side][0]}px`, top: `${at[side][1]}px` });
    el.innerHTML = cicon(C.frame + C.band[side] + FULL_MARK[side]);
    ec.append(el);
  }
}

// A light scrim over the area being dragged in (the views area, or the frame whose targets show),
// under the targets, so they stand out from a busy model or drawing behind them.
export function placeScrim(lm: LayoutManager, x: number, y: number) {
  if (!lm.scrim) { lm.scrim = Object.assign(document.createElement('div'), { className: 'lay-scrim', hidden: true }); document.body.append(lm.scrim); }
  const mr = lm.host.getBoundingClientRect();
  const fc = lm.fcompass && !lm.fcompass.hidden ? lm.fcompass.dataset.fid : null;
  const main = lm.compass?.hidden === false || lm.ecompass?.hidden === false;
  let r: DOMRect | null = null;
  if (inside(mr, x, y) && (main || fc)) r = mr;
  else if (fc) r = lm.frames.get(fc)?.getBoundingClientRect() || null;
  if (!r) { lm.scrim.hidden = true; return; }
  Object.assign(lm.scrim.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  lm.scrim.hidden = false;
}

// a 3 x 3 compass over another frame: Tab in the middle, splits around it
export function frameCompass(lm: LayoutManager, fEl: HTMLElement, fid: string) {
  const D = lm.drag;
  if (!D) return;
  if (!lm.fcompass) { lm.fcompass = Object.assign(document.createElement('div'), { className: 'lc lc-frame' }); document.body.append(lm.fcompass); }
  const fc = lm.fcompass;
  fc.hidden = false;
  if (fc.dataset.fid !== fid) {
    fc.dataset.fid = fid;
    const self = fid === D.fid;
    const cells: [row: number, col: number, target: DragTarget, icon: string][] = [
      [0, 1, { type: 'split', fid, dir: 'top' }, C.frame + C.half.top],
      [1, 0, { type: 'split', fid, dir: 'left' }, C.frame + C.half.left],
      [1, 1, { type: 'tab', fid }, '<path d="M2 6.5h7V3.5a1 1 0 0 1 1-1h0"/><rect x="2" y="6.5" width="16" height="11" rx="2"/><rect x="2" y="2.5" width="7" height="4" rx="1.2" fill="currentColor" stroke="none"/>'],
      [1, 2, { type: 'split', fid, dir: 'right' }, C.frame + C.half.right],
      [2, 1, { type: 'split', fid, dir: 'bottom' }, C.frame + C.half.bottom],
    ];
    fc.innerHTML = '';
    for (const [r, c, t, ic] of cells) {
      const el = document.createElement('div');
      el.className = 'lc-t';
      el.dataset.t = JSON.stringify(t);
      el.title = hintOf(t);
      el.hidden = self && t.type === 'tab';
      Object.assign(el.style, { left: `${c * (CT + CG)}px`, top: `${r * (CT + CG)}px` });
      el.innerHTML = cicon(ic);
      fc.append(el);
    }
    const fr = fEl.getBoundingClientRect();
    const S = 3 * CT + 2 * CG;
    let left = fr.left + fr.width / 2 - S / 2, top = fr.top + fr.height / 2 - S / 2;
    const m = D.mainRect;
    if (m && left < m.right + 10 && left + S > m.left - 10 && top < m.bottom + 10 && top + S > m.top - 10) {
      // shift it clear of the main compass, staying inside the frame
      const tries = [[left, m.top - S - 14], [left, m.bottom + 14], [m.left - S - 14, top], [m.right + 14, top]];
      const ok = tries.find(([l, t]) => l >= fr.left + 4 && t >= fr.top + 42 && l + S <= fr.right - 4 && t + S <= fr.bottom - 4);
      if (ok) [left, top] = ok; else fc.hidden = true;
    }
    Object.assign(fc.style, { left: `${left}px`, top: `${top}px`, width: `${S}px`, height: `${S}px` });
  }
}

export function showPreview(lm: LayoutManager, t: DragTarget | null) {
  const D = lm.drag, pv = lm.preview, G = lm.G;
  if (!D || !pv || !G) return;
  const key = JSON.stringify(t);
  if (key === D.pkey) return;
  D.pkey = key;
  if (!t) { pv.hidden = true; pv.classList.remove('on'); return; }
  // where the dragged tabs would land, in screen coordinates: the layout after the drop, measured
  let r: Rect | null = null;
  if (!(t.type === 'float' && t.keep)) {
    const tt = t.centre ? { ...t, x: G.model.w / 2 - M.FLOAT.w / 2, y: G.model.h / 2 - M.FLOAT.h * 0.5 } : t;
    const onPop = (t.type === 'tab' || t.type === 'split') && M.locate(lm.L, t.fid)?.kind === 'pop';
    if (onPop) {
      // inside a pop-out the target frame's own box is the reference
      const b = t.fid ? lm.frames.get(t.fid)?.getBoundingClientRect() : undefined;
      const k = t.type === 'tab' ? [0, 0, 1, 1] : t.dir && { top: [0, 0, 1, 0.5], bottom: [0, 0.5, 1, 0.5], left: [0, 0, 0.5, 1], right: [0.5, 0, 0.5, 1] }[t.dir];
      if (b && k) r = { x: b.left + b.width * k[0], y: b.top + b.height * k[1], w: b.width * k[2], h: b.height * k[3] };
    } else {
      const sim = M.move(lm.L, D.items, D.active, tt);
      const fid = sim && (t.type === 'tab' ? t.fid : M.frameOf(sim, D.active));
      const g = sim && M.measure(sim, lm.viewer.clientWidth, lm.viewer.clientHeight, G.mobile);
      const fr = fid ? g?.frames.get(fid) : undefined;
      const vr = lm.viewer.getBoundingClientRect();
      if (fr) r = { x: vr.left + fr.x, y: vr.top + fr.y, w: fr.w, h: fr.h };
    }
  }
  if (!r) { pv.hidden = true; pv.classList.remove('on'); return; }
  const first = pv.hidden;
  pv.hidden = false;
  if (first) pv.classList.add('snap');
  Object.assign(pv.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  if (first) { void pv.offsetWidth; pv.classList.remove('snap'); }
  pv.classList.add('on');
}

export function drop(lm: LayoutManager) {
  const D = lm.drag;
  if (!D) return;
  endDrag(lm);
  if (!D.started) return;
  lm.dragEnd = Date.now();
  if (D.reorder) {
    const f = lm.L.frames[D.fid];
    const tabs = [...D.frameEl.querySelectorAll<HTMLElement>('.lf-tab')].map((t) => t.dataset.item).filter((it) => it !== undefined);
    if (f && tabs.join() !== f.tabs.join()) {
      const L = M.clone(lm.L);
      L.frames[D.fid].tabs = tabs;
      lm.commit(L, { edit: true });
    } else lm.render();
    return;
  }
  const t = D.target;
  if (!t) { lm.render(); return; }
  let L: Layout | null;
  const model = lm.G?.model;
  if (t.type === 'float' && t.keep && D.floatId) L = M.resizeBox(lm.L, 'floats', D.floatId, { x: t.x, y: t.y });
  else if (t.centre && model) L = M.move(lm.L, D.items, D.active, { type: 'float', x: model.w / 2 - M.FLOAT.w / 2, y: model.h / 2 - M.FLOAT.h * 0.5 });
  else L = M.move(lm.L, D.items, D.active, t);
  if (L) { lm.commit(L, { edit: true }); lm.afterMove(D.active); } else lm.render();
}

export function cancelDrag(lm: LayoutManager) {
  const D = lm.drag;
  if (!D) return;
  endDrag(lm);
  if (D.started) { lm.dragEnd = Date.now(); lm.render(); if (D.reorder) lm.fill(D.fid, D.frameEl); }
}

export function endDrag(lm: LayoutManager) {
  const D = lm.drag;
  lm.drag = null;
  D?.off?.();
  if (lm.dq) cancelAnimationFrame(lm.dq);
  lm.dq = 0;
  overlays(lm, false);
  if (lm.fcompass) delete lm.fcompass.dataset.fid;
  document.body.classList.remove('lay-dragging');
  D?.frameEl.querySelectorAll('.lf-dragging').forEach((t) => { t.classList.remove('lf-dragging'); });
}
