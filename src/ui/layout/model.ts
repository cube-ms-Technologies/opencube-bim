// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The window layout as one plain object, so it can be saved, restored and simulated: panels
// (Properties, Project Explorer, ...) and views are items shown as tabs in frames, and frames sit
// in lines inside containers:
//   rings   docks around the views area, innermost first; each takes its side of what the
//           outer ones leave, so their order decides who spans whom (at most MAX_RINGS)
//   doc     the views area in the middle
//   floats  windows over the views area (x, y relative to it)
//   pops    pop-out windows (a browser window, or an in-page one), remembering their origin
// Side docks are rows of frames side by side; top and bottom docks are columns. The views area,
// floats and pop-outs turn from rows to columns (`axis`) when a frame splits across a single row of
// several, so two views can stack beside one that stays full height.
// Panels dock around the views area and views stay in it; either can float or pop out, but no
// frame, floating window or pop-out holds both.
// Every operation works on a copy and leaves no empty frames, lines or containers behind.

/** A side of the views area, where a dock is. */
export type Side = 'left' | 'right' | 'top' | 'bottom';
/** Which way a container's lines go: 'rows' stacked vertically, 'cols' side by side (axisOf). */
export type Axis = 'rows' | 'cols';
/** A rectangle, in pixels. */
export interface Rect { x: number; y: number; w: number; h: number }
/** A frame: its items as tabs ("v:<view id>" for a view, else a panel's id), and the one showing. */
export interface Frame { tabs: string[]; active: string | null }
/** A line of frames: its share of its container, its frames' ids and their shares of it. */
export interface Line { size: number; frames: string[]; sizes: number[] }
/** What holds frames, in lines: a dock, the views area, a floating window or a pop-out. */
export interface Container {
  id: string;
  lines: Line[];
  /** The views area, a float or a pop-out turned (docks go by their side). */
  axis?: Axis;
  /** A dock's side. */
  side?: Side;
  /** A dock's width (or height, at the top and bottom). */
  size?: number;
  /** Where a float or a pop-out is, and its size. */
  x?: number;
  y?: number;
  w?: number;
  h?: number;
}
/** A dock around the views area. */
export interface Ring extends Container { side: Side; size: number }
/** A window over the views area (x, y relative to it). */
export interface Float extends Container { x: number; y: number; w: number; h: number }
/** A pop-out: a browser window ('window') or one in the page ('page'), and where its frames came from. */
export interface Pop extends Float { kind: 'window' | 'page'; origin: Origin }
/** The kinds of container: docks, the views area, floats and pop-outs. */
export type ContainerKind = 'ring' | 'doc' | 'float' | 'pop';
/** A container and its kind. */
export type Placed = { c: Ring; kind: 'ring' } | { c: Container; kind: 'doc' } | { c: Float; kind: 'float' } | { c: Pop; kind: 'pop' };
/** Where a frame sits: its container, and its line and place in that line. */
export type FrameAt = Placed & { li: number; fi: number };
/** The window layout: frames by id, the docks (innermost first), the views area, floats, pop-outs, the maximised frame and the focused one in the views area. */
export interface Layout {
  v: number;
  seq: number;
  frames: { [fid: string]: Frame };
  rings: Ring[];
  doc: Container;
  floats: Float[];
  pops: Pop[];
  max: string | null;
  focus: string | null;
}
/** Where a frame sat before it popped out (origin): to dock it back there. */
export interface Origin {
  kind: ContainerKind;
  side: Side | null;
  ring: number | null;
  rect: Rect | null;
  size: number | null;
  neighbour: string | null;
  along: boolean;
  before: boolean;
  /** Some of a frame's tabs popped out: the frame they go back to as tabs. */
  tabIn?: string;
}
/** Where items go (move). */
export type Target =
  | { type: 'tab'; fid: string }
  | { type: 'split'; fid: string; dir: Side }
  | { type: 'dock'; side: Side; full?: boolean }
  | { type: 'float'; x: number; y: number; w?: number; h?: number }
  | { type: 'doc' }
  | { type: 'edge'; side: Side };
/** Where an item opens when it is not open anywhere (open): a dock, floating, or the views area. */
export interface Spot {
  dock?: Side;
  full?: boolean;
  tabWith?: readonly string[];
  below?: readonly string[];
  float?: boolean;
  corner?: 'br';
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  doc?: boolean;
}
/** A resize handle (measure): between two lines of a container, two frames of a line, or on a dock's inner edge. */
export type Handle =
  | { type: 'line'; cid: string; li: number; fi?: undefined; axis: 'x' | 'y'; at: number; rect: Rect; kind: ContainerKind }
  | { type: 'cell'; cid: string; li: number; fi: number; axis: 'x' | 'y'; at: number; rect: Rect; kind: ContainerKind }
  | { type: 'ring'; cid: string; side: Side; axis: 'x' | 'y'; at: number; rect: Rect };
/** The layout measured for a viewer: the views area's rectangle, each dock's, container's and frame's, and the handles. */
export interface Measured {
  model: Rect;
  rings: { id: string; side: Side; rect: Rect }[];
  boxes: Map<string, Rect>;
  frames: Map<string, Rect>;
  handles: Handle[];
  mobile: boolean;
}

export const VERSION = 2;
export const MAX_RINGS = 6;
export const LIMITS = { side: [220, 760], cap: [120, 560], row: 90, col: 160, float: [260, 200], model: 200 };
export const DOCK_SIZE: { [S in Side]: number } = { left: 300, right: 320, top: 240, bottom: 240 };
export const FLOAT = { w: 320, h: 380, col: 320, row: 220, step: [28, 24] };
export const CELL = 200; // a dock widens to at least this per column (or per row, for top and bottom docks)

export const isSide = (s: string | null | undefined) => s === 'left' || s === 'right';
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** 'rows': lines stacked vertically, frames side by side; 'cols': the same turned 90 degrees. Docks go by their side. */
export const axisOf = (c: { side?: Side; axis?: Axis }): Axis => (c.side ? (c.side === 'top' || c.side === 'bottom' ? 'cols' : 'rows') : c.axis === 'cols' ? 'cols' : 'rows');

export function blank(): Layout {
  return { v: VERSION, seq: 0, frames: {}, rings: [], doc: { id: 'doc', lines: [] }, floats: [], pops: [], max: null, focus: null };
}
export const clone = <T>(L: T): T => JSON.parse(JSON.stringify(L));
const line = (fids: string[]): Line => ({ size: 1, frames: [...fids], sizes: fids.map(() => 1) });

export function containers(L: Layout): Placed[] {
  return [...L.rings.map((c) => ({ c, kind: 'ring' as const })), { c: L.doc, kind: 'doc' as const }, ...L.floats.map((c) => ({ c, kind: 'float' as const })), ...L.pops.map((c) => ({ c, kind: 'pop' as const }))];
}
export function containerById(L: Layout, id: string) { return containers(L).find((x) => x.c.id === id) || null; }

/** Where a frame sits: its container, line and position. */
export function locate(L: Layout, fid: string): FrameAt | null {
  for (const { c, kind } of containers(L)) {
    for (let li = 0; li < c.lines.length; li++) {
      const fi = c.lines[li].frames.indexOf(fid);
      if (fi >= 0) return { c, kind, li, fi } as FrameAt;
    }
  }
  return null;
}
export function frameOf(L: Layout, item: string) {
  for (const [fid, f] of Object.entries(L.frames)) if (f.tabs.includes(item)) return fid;
  return null;
}

// ------------------------------------------------------------------ panels and views
/** Views are items named "v:<view id>"; everything else is a panel. */
export const isViewItem = (item: unknown) => typeof item === 'string' && item.startsWith('v:');
const kindOf = (items: string[]) => (items.every(isViewItem) ? 'view' : items.some(isViewItem) ? 'mixed' : 'panel');
export function frameKind(L: Layout, fid: string) { const t = L.frames[fid]?.tabs; return t?.length ? kindOf(t) : null; }
/** Whether `items` may go to `target`: panels never into the views area or a view's frame, views never into a dock or a panel's frame. */
export function allowed(L: Layout, items: string[], target: Target) {
  const k = kindOf(items);
  if (!items.length || k === 'mixed') return false;
  if (target.type === 'tab' || target.type === 'split') return frameKind(L, target.fid) === k;
  if (target.type === 'dock') return k === 'panel';
  if (target.type === 'edge') return k === 'view';
  if (target.type === 'doc') return k === 'view';
  return true;
}
export function openItems(L: Layout) { return new Set(Object.values(L.frames).flatMap((f) => f.tabs)); }
export const isOpen = (L: Layout, item: string) => !!frameOf(L, item);

function newFrame(L: Layout, tabs: string[], active: string) {
  const fid = `f${++L.seq}`;
  L.frames[fid] = { tabs: [...tabs], active: tabs.includes(active) ? active : tabs[0] };
  return fid;
}
const newId = (L: Layout, p: string) => `${p}${++L.seq}`;

// ------------------------------------------------------------------ cleaning up
/** Remove items from their frames; the next tab becomes active where the active one went. */
export function removeItems(L: Layout, items: string[]) {
  const gone = new Set(items);
  for (const f of Object.values(L.frames)) {
    if (!f.tabs.some((t) => gone.has(t))) continue;
    const i = f.active ? f.tabs.indexOf(f.active) : -1;
    const rest = f.tabs.filter((t) => !gone.has(t));
    if (!f.active || !rest.includes(f.active)) {
      const after = f.tabs.slice(i + 1).find((t) => !gone.has(t));
      f.active = after ?? rest[rest.length - 1] ?? null;
    }
    f.tabs = rest;
  }
  return L;
}

/**
 * Drop empty frames, lines and containers, frames or items listed twice, items `known` rejects;
 * merge docks on the same side that ended up next to each other. Throws if L is not a layout.
 */
export function cleanup(L: Layout, known: ((item: string) => unknown) | null = null) {
  if (!L || typeof L !== 'object' || !L.frames || !Array.isArray(L.rings) || !L.doc || !Array.isArray(L.doc.lines)) throw new Error('not a layout');
  L.floats ||= []; L.pops ||= [];
  const usedF = new Set(), usedI = new Set();
  for (const f of Object.values(L.frames)) {
    if (!f || !Array.isArray(f.tabs)) continue;
    f.tabs = f.tabs.filter((t) => {
      if (typeof t !== 'string' || (known && !known(t)) || usedI.has(t)) return false;
      usedI.add(t);
      return true;
    });
    if (!f.active || !f.tabs.includes(f.active)) f.active = f.tabs[0] ?? null;
  }
  const keepLine = (ln: Line) => {
    if (!ln || !Array.isArray(ln.frames)) return false;
    const sizes = Array.isArray(ln.sizes) ? ln.sizes : [];
    const keep: [fid: string, size: number][] = [];
    ln.frames.forEach((fid, i) => { if (L.frames[fid]?.tabs?.length && !usedF.has(fid)) { usedF.add(fid); keep.push([fid, sizes[i] > 0 ? sizes[i] : 1]); } });
    ln.frames = keep.map((k) => k[0]);
    ln.sizes = keep.map((k) => k[1]);
    if (!(ln.size > 0)) ln.size = 1;
    return ln.frames.length > 0;
  };
  for (const { c } of containers(L)) {
    c.lines = (Array.isArray(c.lines) ? c.lines : []).filter(keepLine);
    if (c.side || c.axis !== 'cols') delete c.axis; // only the views area, floats and pop-outs turn
  }
  L.rings = L.rings.filter((r) => ['left', 'right', 'top', 'bottom'].includes(r.side) && r.lines.length);
  for (let i = 0; i < L.rings.length; i++) {
    // two docks on one side with nothing across their edge between them become one
    const j = L.rings.findIndex((r, k) => k > i && r.side === L.rings[i].side && L.rings.slice(i + 1, k).every((x) => x.side === OPPOSITE[r.side]));
    if (j > 0) { L.rings[i].lines.push(...L.rings[j].lines); L.rings.splice(j, 1); i--; }
  }
  L.floats = L.floats.filter((c) => c.lines.length);
  L.pops = L.pops.filter((c) => c.lines.length);
  for (const fid of Object.keys(L.frames)) if (!usedF.has(fid)) delete L.frames[fid];
  if (L.max && !usedF.has(L.max)) L.max = null;
  const docF = L.doc.lines.flatMap((l) => l.frames);
  if (!L.focus || !docF.includes(L.focus)) L.focus = docF[0] ?? null;
  L.seq = Math.max(L.seq | 0, ...[...Object.keys(L.frames), ...containers(L).map(({ c }) => String(c.id || ''))].map((k) => +k.slice(1) || 0));
  L.v = VERSION;
  return L;
}

const signature = (c: Container) => `${axisOf(c)}:${c.lines.map((l) => l.frames.join(',')).join('|')}`;
/** Where the set of frames in a container changed, its splits go back to equal sizes. */
export function equalize(before: Layout, after: Layout) {
  const sig = new Map(containers(before).map(({ c }) => [c.id, signature(c)]));
  for (const { c } of containers(after)) {
    if (sig.get(c.id) === signature(c)) continue;
    for (const ln of c.lines) { ln.size = 1; ln.sizes = ln.frames.map(() => 1); }
  }
  return after;
}

/** A saved layout, cleaned; null when it is broken or from another version. */
export function restore(saved: Layout | null | undefined, known: (item: string) => unknown) {
  try {
    if (!saved || saved.v !== VERSION) return null;
    const L = cleanup(clone(saved), known);
    for (const r of L.rings) { r.id ||= newId(L, 'r'); r.size = Number.isFinite(r.size) ? r.size : DOCK_SIZE[r.side]; }
    for (const f of L.floats) { f.id ||= newId(L, 'w'); for (const k of ['x', 'y', 'w', 'h'] as const) if (!Number.isFinite(f[k])) throw new Error('bad float'); }
    for (const p of L.pops) { p.id ||= newId(L, 'p'); for (const k of ['x', 'y', 'w', 'h'] as const) if (!Number.isFinite(p[k])) throw new Error('bad pop-out'); }
    return L;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ docking
const OPPOSITE: { [S in Side]: Side } = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };
/**
 * The ring a "dock to side" would add to (an index), or where a new ring would go ('in' / 'out').
 * Docks on the opposite side do not come between two docks on one side, so a dock on the same
 * side behind them is joined rather than doubled.
 */
export function ringFor(L: Layout, side: Side, full: boolean) {
  const n = L.rings.length;
  for (let k = 0; k < n; k++) {
    const r = L.rings[full ? n - 1 - k : k];
    if (r.side === side) return full ? n - 1 - k : k;
    if (r.side !== OPPOSITE[side]) break;
  }
  return full ? 'out' : 'in';
}

/** Compass targets that do something different from the inner cross. */
export function outerTargets(L: Layout) {
  const out: Side[] = [];
  const hasSide = L.rings.some((r) => isSide(r.side)), hasCap = L.rings.some((r) => !isSide(r.side));
  for (const side of ['top', 'bottom', 'left', 'right'] as const) {
    if (isSide(side) ? !hasCap : !hasSide) continue;
    const a = ringFor(L, side, false), b = ringFor(L, side, true);
    if (typeof a === 'number' && a === b) continue;
    out.push(side);
  }
  return out;
}

function dockFrame(L: Layout, fid: string, side: Side, full: boolean) {
  const at = ringFor(L, side, full);
  if (typeof at === 'number') { L.rings[at].lines.push(line([fid])); return true; }
  if (L.rings.length >= MAX_RINGS) {
    const same = full ? [...L.rings].reverse().find((r) => r.side === side) : L.rings.find((r) => r.side === side);
    if (!same) return false;
    same.lines.push(line([fid]));
    return true;
  }
  const ring = { id: newId(L, 'r'), side, size: DOCK_SIZE[side], lines: [line([fid])] };
  if (at === 'in') L.rings.unshift(ring); else L.rings.push(ring);
  return true;
}

function growToFit(_L: Layout, c: Container, kind: ContainerKind) {
  if (kind === 'ring') {
    const per = Math.max(...c.lines.map((l) => l.frames.length));
    const [mn, mx] = isSide(c.side) ? LIMITS.side : LIMITS.cap;
    c.size = clamp(Math.max(c.size ?? 0, CELL * per), mn, mx);
  } else if (kind === 'float' || kind === 'pop') {
    c.w = Math.max(c.w ?? 0, FLOAT.col * Math.max(...c.lines.map((l) => l.frames.length)));
    c.h = Math.max(c.h ?? 0, FLOAT.row * c.lines.length);
  }
}

/** Put frame `fid` beside frame `target` on side `dir` ('top', 'bottom', 'left', 'right'). */
function splitFrame(L: Layout, fid: string, target: string, dir: Side) {
  const at = locate(L, target);
  if (!at) return false;
  const { c, kind } = at;
  let { li, fi } = at;
  let along = axisOf(c) === 'rows' ? dir === 'left' || dir === 'right' : dir === 'top' || dir === 'bottom';
  // Across a single line of several frames (below one of two views side by side), the views area,
  // a float or a pop-out turns the other way first, each frame a line of its own: the new frame then
  // goes beside that frame alone, and the others keep their full height (or width).
  if (!along && kind !== 'ring' && c.lines.length === 1 && c.lines[0].frames.length > 1) {
    const ln = c.lines[0];
    c.axis = axisOf(c) === 'rows' ? 'cols' : 'rows';
    c.lines = ln.frames.map((f, i) => ({ size: ln.sizes[i] > 0 ? ln.sizes[i] : 1, frames: [f], sizes: [1] }));
    li = fi; fi = 0; along = true;
  }
  const before = dir === 'left' || dir === 'top';
  if (along) {
    const ln = c.lines[li];
    ln.frames.splice(before ? fi : fi + 1, 0, fid);
    ln.sizes.splice(before ? fi : fi + 1, 0, 1);
  } else c.lines.splice(before ? li : li + 1, 0, line([fid]));
  growToFit(L, c, kind);
  return true;
}

/**
 * Whether a frame can go along a whole side of container `c` (the views area): at the top or bottom
 * across its full width, at the left or right down its full height. Across its lines it always can;
 * along them only when there is one line, or every line holds one frame (the container then turns).
 */
export function canEdge(c: Container | null | undefined, side: Side) {
  if (!c?.lines?.length) return false;
  const rows = axisOf(c) === 'rows';
  const across = rows ? side === 'top' || side === 'bottom' : side === 'left' || side === 'right';
  return across || c.lines.length === 1 || c.lines.every((l) => l.frames.length === 1);
}

function edgeFrame(L: Layout, fid: string, c: Container, side: Side): boolean {
  if (!canEdge(c, side)) return false;
  const rows = axisOf(c) === 'rows';
  const first = side === 'top' || side === 'left';
  const across = rows ? side === 'top' || side === 'bottom' : side === 'left' || side === 'right';
  if (across) { c.lines.splice(first ? 0 : c.lines.length, 0, line([fid])); return true; }
  if (c.lines.length > 1) {
    // lines of one frame each: turned, they are one line, and the new frame goes across it
    c.lines = [{ size: 1, frames: c.lines.map((l) => l.frames[0]), sizes: c.lines.map((l) => l.size) }];
    c.axis = rows ? 'cols' : 'rows';
    return edgeFrame(L, fid, c, side);
  }
  const ln = c.lines[0];
  ln.frames.splice(first ? 0 : ln.frames.length, 0, fid);
  ln.sizes.splice(first ? 0 : ln.sizes.length, 0, 1);
  return true;
}

/**
 * Move `items` (dragged together; `active` leads) to a target:
 *   { type: 'tab', fid }                 into that frame
 *   { type: 'split', fid, dir }          a new frame beside it
 *   { type: 'dock', side, full }         a dock next to the views area, or along the edge
 *   { type: 'float', x, y, w?, h? }      a new floating window
 *   { type: 'doc' }                      a tab in the focused frame of the views area
 *   { type: 'edge', side }               a view along a whole side of the views area (canEdge)
 * Returns the new layout, or null when nothing would change.
 */
export function move(L0: Layout, items: string[], active: string, target: Target): Layout | null {
  if (!allowed(L0, items, target)) return null;
  const L = clone(L0);
  const src = frameOf(L, active);
  const srcFrame = src && L.frames[src];
  const whole = srcFrame && items.length === srcFrame.tabs.length && items.every((i) => srcFrame.tabs.includes(i));
  if ((target.type === 'tab' || target.type === 'split') && target.fid === src && (whole || target.type === 'tab')) return null;
  removeItems(L, items);
  const fresh = () => newFrame(L, items, active);
  let ok = true;
  if (target.type === 'tab') {
    const f = L.frames[target.fid];
    if (!f) return null;
    f.tabs.push(...items);
    f.active = active;
  } else if (target.type === 'split') {
    ok = splitFrame(L, fresh(), target.fid, target.dir);
  } else if (target.type === 'dock') {
    ok = dockFrame(L, fresh(), target.side, !!target.full);
  } else if (target.type === 'edge') {
    if (L.doc.lines.length) ok = edgeFrame(L, fresh(), L.doc, target.side);
    else L.doc.lines.push(line([fresh()]));
  } else if (target.type === 'float') {
    L.floats.push({ id: newId(L, 'w'), x: target.x, y: target.y, w: target.w || FLOAT.w, h: target.h || FLOAT.h, lines: [line([fresh()])] });
  } else if (target.type === 'doc') {
    const f = L.focus && L.frames[L.focus] && locate(L, L.focus)?.kind === 'doc' ? L.focus : L.doc.lines[0]?.frames[0];
    if (f && L.frames[f]) { L.frames[f].tabs.push(...items); L.frames[f].active = active; } else L.doc.lines.push(line([fresh()]));
  } else return null;
  if (!ok) return null;
  cleanup(L);
  if (L.max && !locate(L, L.max)) L.max = null;
  return equalize(L0, L);
}

/** Close one item; the next tab in its frame becomes active, an empty frame goes. */
export function closeItem(L0: Layout, item: string) {
  const L = clone(L0);
  removeItems(L, [item]);
  return equalize(L0, cleanup(L));
}

/** Make an item the active tab of its frame (and, for the views area, the focused frame). */
export function activate(L0: Layout, item: string) {
  const fid = frameOf(L0, item);
  if (!fid) return L0;
  const L = clone(L0);
  L.frames[fid].active = item;
  if (locate(L, fid)?.kind === 'doc') L.focus = fid;
  return L;
}

/**
 * Open an item at its default spot (`spot`):
 *   { dock: side, full?, tabWith?: [items], below?: [items] }   or   { float: true }   or   { doc: true }
 * `area` is the views area size, used to place and cascade floating windows.
 */
export function open(L0: Layout, item: string, spot: Spot, area = { w: 1200, h: 800 }) {
  if (isOpen(L0, item)) return activate(L0, item);
  const L = clone(L0);
  const host = (list: readonly string[] | undefined) => (list || []).map((i) => frameOf(L, i)).find(Boolean);
  if (spot.doc) return move(L, [item], item, { type: 'doc' }) || L;
  if (spot.float) {
    const last = L.floats[L.floats.length - 1];
    const w = spot.w || FLOAT.w, h = spot.h || FLOAT.h;
    let x = last ? last.x + FLOAT.step[0] : spot.x ?? Math.max(16, area.w - w - 24);
    let y = last ? last.y + FLOAT.step[1] : spot.y ?? 24;
    if (x + w > area.w || y + h > area.h) { x = 24; y = 24; }
    return move(L, [item], item, { type: 'float', x, y, w, h }) || L;
  }
  const tabHost = host(spot.tabWith);
  if (tabHost) return move(L, [item], item, { type: 'tab', fid: tabHost }) || L;
  const below = host(spot.below);
  if (below) return move(L, [item], item, { type: 'split', fid: below, dir: isSide(spot.dock) ? 'bottom' : 'right' }) || L;
  return move(L, [item], item, { type: 'dock', side: spot.dock || 'left', full: !!spot.full }) || L;
}

/**
 * Separate panels and views in a layout that mixes them (an older saved one): panels leave the views
 * area, views leave the docks, and a floating window or pop-out keeps only the kind of its first tab.
 * What moves goes to `spot(item)` (an `open` spot).
 */
export function separate(L0: Layout, spot: (item: string) => Spot) {
  const out: string[] = [];
  for (const { c, kind } of containers(L0)) {
    let want = kind === 'ring' ? 'panel' : kind === 'doc' ? 'view' : null;
    for (const ln of c.lines) for (const fid of ln.frames) for (const it of L0.frames[fid]?.tabs || []) {
      const k = isViewItem(it) ? 'view' : 'panel';
      want ||= k;
      if (k !== want) out.push(it);
    }
  }
  if (!out.length) return L0;
  let L = cleanup(removeItems(clone(L0), out));
  for (const it of out) L = open(L, it, spot(it));
  return L;
}

// ------------------------------------------------------------------ pop-out, maximise
/** Where a frame sits, as something that survives the frame leaving: for docking it back. */
export function origin(L: Layout, fid: string): Origin | null {
  const at = locate(L, fid);
  if (!at) return null;
  const { c, kind, li, fi } = at;
  const o: Origin = { kind, side: c.side || null, ring: kind === 'ring' ? L.rings.indexOf(c) : null, rect: kind === 'float' ? { x: c.x, y: c.y, w: c.w, h: c.h } : null, size: kind === 'ring' ? c.size : null, neighbour: null, along: true, before: false };
  const ln = c.lines[li];
  if (fi > 0) Object.assign(o, { neighbour: ln.frames[fi - 1], along: true, before: false });
  else if (fi + 1 < ln.frames.length) Object.assign(o, { neighbour: ln.frames[fi + 1], along: true, before: true });
  else if (li > 0) Object.assign(o, { neighbour: c.lines[li - 1].frames[0], along: false, before: false });
  else if (li + 1 < c.lines.length) Object.assign(o, { neighbour: c.lines[li + 1].frames[0], along: false, before: true });
  return o;
}

/**
 * Move a frame into a pop-out window (`kind` 'window' or 'page'). With `items` (some of its tabs),
 * only those go, and Dock back returns them to that frame as tabs.
 */
export function popOut(L0: Layout, fid: string, rect: Rect, kind: 'window' | 'page' = 'page', items: string[] | null = null) {
  const L = clone(L0);
  const o = origin(L, fid);
  if (!o || o.kind === 'pop') return null;
  const f = L.frames[fid];
  let pf = fid;
  if (items && items.length < f.tabs.length) {
    const active = f.active && items.includes(f.active) ? f.active : items[0];
    removeItems(L, items);
    pf = newFrame(L, items, active);
    o.tabIn = fid;
  } else {
    const at = locate(L, fid);
    if (at) {
      at.c.lines[at.li].frames.splice(at.fi, 1);
      at.c.lines[at.li].sizes.splice(at.fi, 1);
    }
  }
  L.pops.push({ id: newId(L, 'p'), kind, ...rect, lines: [line([pf])], origin: o });
  if (L.max === fid) L.max = null;
  return equalize(L0, cleanup(L));
}

/** Return a pop-out's frames to where they came from, or to `fallback` (an `open` spot for its first item). */
export function dockBack(L0: Layout, popId: string, fallback?: (item: string) => Spot | null | undefined) {
  const L = clone(L0);
  const p = L.pops.find((x) => x.id === popId);
  if (!p) return null;
  const fids = p.lines.flatMap((l) => l.frames);
  L.pops = L.pops.filter((x) => x !== p);
  const o = p.origin || {};
  for (const fid of fids) {
    if (o.tabIn && L.frames[o.tabIn] && locate(L, o.tabIn)) {
      const t = L.frames[o.tabIn];
      t.tabs.push(...L.frames[fid].tabs);
      t.active = L.frames[fid].active;
      L.frames[fid].tabs = [];
      continue;
    }
    const nbId = o.neighbour, nb = nbId ? locate(L, nbId) : null;
    if (nbId && nb) {
      const rowsAxis = axisOf(nb.c) === 'rows';
      const dir = o.along === rowsAxis ? (o.before ? 'left' : 'right') : o.before ? 'top' : 'bottom';
      if (splitFrame(L, fid, nbId, dir)) continue;
    }
    if (o.kind === 'float' && o.rect) { L.floats.push({ id: newId(L, 'w'), ...o.rect, lines: [line([fid])] }); continue; }
    if (o.kind === 'doc') { L.doc.lines.push(line([fid])); continue; }
    if (o.kind === 'ring' && o.side) {
      const i = Math.min(o.ring ?? 0, L.rings.length);
      if (L.rings[i]?.side === o.side) L.rings[i].lines.push(line([fid]));
      else if (i > 0 && L.rings[i - 1]?.side === o.side) L.rings[i - 1].lines.push(line([fid]));
      else if (L.rings.length < MAX_RINGS) L.rings.splice(i, 0, { id: newId(L, 'r'), side: o.side, size: o.size || DOCK_SIZE[o.side], lines: [line([fid])] });
      else dockFrame(L, fid, o.side, false);
      continue;
    }
    const spot: Spot = fallback?.(L.frames[fid]?.tabs[0]) || { dock: 'left' };
    if (spot.doc) L.doc.lines.push(line([fid]));
    else if (spot.float) L.floats.push({ id: newId(L, 'w'), x: 24, y: 24, w: FLOAT.w, h: FLOAT.h, lines: [line([fid])] });
    else dockFrame(L, fid, spot.dock || 'left', !!spot.full);
  }
  return equalize(L0, cleanup(L));
}

export function maximize(L0: Layout, fid: string) {
  const L = clone(L0);
  const at = locate(L, fid);
  if (!at || at.kind === 'pop') return L0;
  L.max = L.max === fid ? null : fid;
  return L;
}

/** The views area as a grid of frames `cols` wide, one item each (Tile Views), or with no `cols`
 *  as one frame of tabs (Tab Views). */
export function arrangeDoc(L0: Layout, cols = 0) {
  const fids = L0.doc.lines.flatMap((l) => l.frames);
  const items = fids.flatMap((fid) => L0.frames[fid].tabs);
  if (!items.length) return L0;
  const L = clone(L0);
  const active = (L.focus && L.frames[L.focus]?.active) || items[0];
  for (const fid of fids) delete L.frames[fid];
  L.doc.lines = [];
  delete L.doc.axis; // tiles go in rows
  if (!cols) L.doc.lines.push(line([newFrame(L, items, active)]));
  else for (let i = 0; i < items.length; i += cols) L.doc.lines.push(line(items.slice(i, i + cols).map((it) => newFrame(L, [it], it))));
  cleanup(L);
  L.focus = frameOf(L, active);
  return L;
}

/** Bring a floating window to the front. */
export function raise(L0: Layout, floatId: string) {
  const i = L0.floats.findIndex((f) => f.id === floatId);
  if (i < 0 || i === L0.floats.length - 1) return L0;
  const L = clone(L0);
  L.floats.push(...L.floats.splice(i, 1));
  return L;
}

/** Reorder a tab inside its frame. */
export function reorder(L0: Layout, item: string, index: number) {
  const fid = frameOf(L0, item);
  if (!fid) return L0;
  const L = clone(L0);
  const f = L.frames[fid];
  const from = f.tabs.indexOf(item);
  f.tabs.splice(from, 1);
  f.tabs.splice(clamp(index > from ? index - 1 : index, 0, f.tabs.length), 0, item);
  return L;
}

// ------------------------------------------------------------------ geometry
/**
 * Rectangles for a viewer of size W x H: the views area (`model`), each container and frame, and
 * the resize handles. On narrow screens (`mobile`) docks slide over the views area as sheets.
 */
export function measure(L: Layout, W: number, H: number, mobile = W < 640): Measured {
  let A = { x: 0, y: 0, w: W, h: H };
  const rings: Measured['rings'] = [];
  for (let i = L.rings.length - 1; i >= 0; i--) {
    const r = L.rings[i];
    const [mn, mx] = isSide(r.side) ? LIMITS.side : LIMITS.cap;
    let size = clamp(r.size || DOCK_SIZE[r.side], mn, mx);
    if (mobile) {
      // narrow windows: every dock is a sheet over the whole viewer, the side ones up to 86% of the width,
      // the top and bottom ones up to 55% of the height
      size = Math.min(size, isSide(r.side) ? W * 0.86 : H * 0.55);
      const rect = r.side === 'left' ? { x: 0, y: 0, w: size, h: H } : r.side === 'right' ? { x: W - size, y: 0, w: size, h: H } : r.side === 'top' ? { x: 0, y: 0, w: W, h: size } : { x: 0, y: H - size, w: W, h: size };
      rings[i] = { id: r.id, side: r.side, rect };
      continue;
    }
    const avail = isSide(r.side) ? A.w : A.h;
    size = Math.min(size, Math.max(0, avail - LIMITS.model));
    let rect: Rect;
    if (r.side === 'left') { rect = { x: A.x, y: A.y, w: size, h: A.h }; A = { ...A, x: A.x + size, w: A.w - size }; }
    else if (r.side === 'right') { rect = { x: A.x + A.w - size, y: A.y, w: size, h: A.h }; A = { ...A, w: A.w - size }; }
    else if (r.side === 'top') { rect = { x: A.x, y: A.y, w: A.w, h: size }; A = { ...A, y: A.y + size, h: A.h - size }; }
    else { rect = { x: A.x, y: A.y + A.h - size, w: A.w, h: size }; A = { ...A, h: A.h - size }; }
    rings[i] = { id: r.id, side: r.side, rect };
  }
  const model = mobile ? { x: 0, y: 0, w: W, h: H } : A;
  const boxes = new Map<string, Rect>(), frames = new Map<string, Rect>(), handles: Handle[] = [];
  const place = (c: Container, R: Rect, kind: ContainerKind) => {
    boxes.set(c.id, R);
    const rowsAxis = axisOf(c) === 'rows';
    const total = c.lines.reduce((s, l) => s + l.size, 0) || 1;
    let off = 0;
    c.lines.forEach((ln, li) => {
      const len = (rowsAxis ? R.h : R.w) * (ln.size / total);
      const LR = rowsAxis ? { x: R.x, y: R.y + off, w: R.w, h: len } : { x: R.x + off, y: R.y, w: len, h: R.h };
      const ft = ln.sizes.reduce((s, v) => s + v, 0) || 1;
      let o2 = 0;
      ln.frames.forEach((fid, fi) => {
        const l2 = (rowsAxis ? LR.w : LR.h) * (ln.sizes[fi] / ft);
        frames.set(fid, rowsAxis ? { x: LR.x + o2, y: LR.y, w: l2, h: LR.h } : { x: LR.x, y: LR.y + o2, w: LR.w, h: l2 });
        o2 += l2;
        if (fi + 1 < ln.frames.length) handles.push({ type: 'cell', cid: c.id, li, fi, axis: rowsAxis ? 'x' : 'y', at: rowsAxis ? LR.x + o2 : LR.y + o2, rect: LR, kind });
      });
      off += len;
      if (li + 1 < c.lines.length) handles.push({ type: 'line', cid: c.id, li, axis: rowsAxis ? 'y' : 'x', at: rowsAxis ? R.y + off : R.x + off, rect: R, kind });
    });
  };
  L.rings.forEach((r, i) => {
    place(r, rings[i].rect, 'ring');
    const R = rings[i].rect;
    const at = r.side === 'left' ? R.x + R.w : r.side === 'right' ? R.x : r.side === 'top' ? R.y + R.h : R.y;
    handles.push({ type: 'ring', cid: r.id, side: r.side, axis: isSide(r.side) ? 'x' : 'y', at, rect: R });
  });
  place(L.doc, model, 'doc');
  for (const f of L.floats) {
    const w = clamp(f.w, LIMITS.float[0], Math.max(LIMITS.float[0], model.w)), h = clamp(f.h, LIMITS.float[1], Math.max(LIMITS.float[1], model.h));
    const x = clamp(f.x, 0, Math.max(0, model.w - w)), y = clamp(f.y, 0, Math.max(0, model.h - h));
    place(f, { x: model.x + x, y: model.y + y, w, h }, 'float');
  }
  return { model, rings, boxes, frames, handles, mobile };
}

/** Rectangles of a pop-out's frames and resize handles inside its body (W x H). */
export function measureBox(c: Container, W: number, H: number) {
  return measure({ ...blank(), doc: { id: c.id, lines: c.lines, axis: c.axis } }, W, H, false);
}

// ------------------------------------------------------------------ resizing
/** Resize a dock to `size` px (kept within its limits and the room the views area needs). */
export function resizeRing(L0: Layout, id: string, size: number) {
  const L = clone(L0);
  const r = L.rings.find((x) => x.id === id);
  if (!r) return L0;
  const [mn, mx] = isSide(r.side) ? LIMITS.side : LIMITS.cap;
  r.size = clamp(Math.round(size), mn, mx);
  return L;
}

/**
 * Move the boundary after line `li` (or after frame `fi` in line `li`) by `delta` px, given the
 * container's length along that direction; the neighbour stops at its minimum.
 */
export function resizeSplit(L0: Layout, cid: string, h: Exclude<Handle, { type: 'ring' }>, delta: number, total: number) {
  const L = clone(L0);
  const found = containerById(L, cid);
  if (!found) return L0;
  const c = found.c;
  const rowsAxis = axisOf(c) === 'rows';
  let arr: number[], i: number, min: number;
  if (h.type === 'line') { arr = c.lines.map((l) => l.size); i = h.li; min = rowsAxis ? LIMITS.row : LIMITS.col; }
  else { arr = c.lines[h.li].sizes.slice(); i = h.fi; min = rowsAxis ? LIMITS.col : LIMITS.row; }
  const sum = arr.reduce((s, v) => s + v, 0);
  const px = arr.map((v) => (v / sum) * total);
  const pair = px[i] + px[i + 1];
  const lo = Math.min(min, pair * 0.5);
  const a = clamp(px[i] + delta, lo, pair - lo);
  px[i] = a; px[i + 1] = pair - a;
  const w = px.map((v) => v / total);
  if (h.type === 'line') c.lines.forEach((l, k) => { l.size = w[k]; });
  else c.lines[h.li].sizes = w;
  return L;
}

export function resizeBox(L0: Layout, list: 'floats' | 'pops', id: string, patch: Partial<Rect>) {
  const L = clone(L0);
  const c = L[list].find((x) => x.id === id);
  if (!c) return L0;
  Object.assign(c, patch);
  return L;
}
