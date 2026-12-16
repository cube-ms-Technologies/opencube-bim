// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Sketch mode (Edit Outline): amber boundary lines that become an element when finished (a slab,
// roof, ceiling, hatch area, railing path and so on, by kind). Kinds that allow it also sketch in
// 3D views, on a working plane at the element's height, and preview the element once the loops close.
import * as G from '../core/geom.js';
import { app, shell } from '../ctx.js';
import { Tool, opt } from './tool.js';
import { fmtLen } from '../core/units.js';
import { pickSegment, draftsIn } from './draw.js';
import { arcPoints, wallProject, wallEndCut } from '../geometry/regen.js';
import { sketchKinds } from '../kernel/api.js';
import type { OverlayGfx, PlanShape, PointLike, ViewController } from './tool.js';
import type { ElementDraft, Point2 } from '../plugin-api/model.js';
import type { ContextTab, PointerInput, ToolOption } from '../plugin-api/tools.js';
import type { ElementRecord } from '../plugin-api/declared.js';
import type { WallArc, WallGeo } from '../geometry/regen.js';
import type { Shape } from '../geometry/solids.js';
import type { PatchOf } from '../model/doc.js';

export const SKETCH = '#e0731c'; // amber: sketch lines, set apart from the blue of a selection
const BLUE = '#1f6fe5';

// Edit commands that act on the sketch lines in sketch mode, with their first prompt. The keys are
// command ids, so the Edit tab, two-letter shortcuts and the sketch's own panel all reach them.
const EDIT_MODES: Record<string, string> = {
  trim: 'Join Corner: click the part of the first line to keep.',
  trimSingle: 'Trim or Extend: click the boundary (a sketch line, wall, grid or other line).',
  split: 'Split: click a sketch line where it should be split.',
  offset: 'Offset: point at a sketch line; the dashed preview shows the side. Click to offset it.',
  move: 'Move: click the start point.',
  copy: 'Copy: click the start point.',
  rotate: 'Rotate: click a point to set the start direction (about the centre of the selected lines).',
  mirrorPick: 'Mirror: pick the axis (a sketch line, wall face, grid or other line).',
  mirrorDraw: 'Mirror: click the first point of the axis.',
  align: 'Align: click the reference (a sketch line, wall face, grid or other line).',
};
const NEEDS_SELECTION = new Set(['move', 'copy', 'rotate', 'mirrorPick', 'mirrorDraw']);

// Keep the part of line `l` on the picked side of X (trim), or reach X (extend).
function trimLineTo(l: SketchLine, X: PointLike, pick: PointLike) {
  const keepA = G.dot(G.sub(pick, X), G.sub(l.b, l.a)) < 0;
  if (keepA) l.b = X; else l.a = X;
}

/** A closed loop without points repeated or in line with their neighbours (within 1 mm). */
export function cleanLoop(loop: readonly PointLike[]) {
  let pts = loop.filter((p, i) => !G.eq(p, loop[(i + 1) % loop.length], 1));
  for (let changed = true; changed && pts.length > 3;) {
    changed = false;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
      if (G.distToSeg(b, a, c) < 1) { pts = pts.filter((_, j) => j !== i); changed = true; break; }
    }
  }
  return pts;
}

// The kinds of sketch come from the registry (api.sketch.registerKind in src/kernel/api.js). A kind is
//   { label, typeCat, closed, loopOk, pick: 'walls' | 'lines' | 'edges', slopes, in3d, room, ground,
//     viewSpecific, ghost, toCore }                  what is drawn, where, and whether 3D previews it
//                            (room: Pick Room takes the outline of the area enclosed by walls that is
//                            clicked; toCore: Pick Walls can take the face of a wall's core)
// and may bring hooks, each given the tool:
//   edits(el) -> true        this kind edits that element's outline (Edit Outline, in a plan or 3D view;
//                            with editInPlan: true, from 3D it opens the plan of the element's storey)
//   init(tool)               its settings on a new tool
//   start(tool)              when the tool starts, before an edited element is loaded
//   load(tool, el)           editing: take the element's settings; return its outline's points if they are
//                            not el.boundary or el.path, or true if it filled tool.lines itself
//   planeZ(tool) -> z        the height of the plane sketched on in 3D (otherwise the storey's)
//   prompt(tool) -> text     what the status bar says to begin with
//   ready(tool)              when the tool has started: an edited element is loaded, the prompt is set
//   options(tool) -> [opt]   its Tool Options
//   draw(tool, g, view)      more sketch graphics, over the lines
//   picked(tool, el, geo)    Pick Edges took an edge of this element
//   elements(tool, r) -> []  the elements for the loops or path (r from tool.loops())
//   ghosts(tool, r) -> []    what 3D previews, if not those elements
//   keep(tool, patch)        editing: take out of the patch what the outline does not change
//   finish(tool, r)          finishing altogether (it writes the document and calls tool.done())

/** The sketch kind that edits this element's outline, of the kinds that say so (`edits`), or null. */
export function sketchKindOf(el: ElementRecord | null | undefined): string | null {
  if (!el) return null;
  for (const [kind, def] of sketchKinds.entries()) if (def.edits?.(el)) return kind;
  return null;
}

/** Whether Edit Outline works on this element where it is, in a 3D view (its kind is not edited in a plan only). */
export function sketchEditsIn3d(el: ElementRecord | null | undefined) {
  const kind = sketchKindOf(el), def = kind ? sketchKinds.get(kind) : undefined;
  return !!def && !def.editInPlan;
}

/** Outer loops with the loops inside them as holes, largest first. */
export function outerLoops<L extends { pts: PointLike[] }>(loops: readonly L[]) {
  const sorted = loops.map((l) => ({ ...l, area: Math.abs(G.polyArea(l.pts)) })).sort((a, b) => b.area - a.area);
  const outers: (L & { area: number, holes: L['pts'][] })[] = [];
  for (const l of sorted) {
    const host = outers.find((o) => G.pointInPoly(G.polyCentroid(l.pts), o.pts) && G.pointInPoly(l.pts[0], o.pts));
    if (host) host.holes.push(l.pts); else outers.push({ ...l, holes: [] });
  }
  return outers;
}

export class SketchTool extends Tool {
  /** The kind of sketch, and its definition (api.sketch.registerKind). */
  declare kind: string;
  declare cfg: SketchKind;
  /** The element whose outline it edits, or null for a new one. */
  declare editId: string | null;
  /** The view it was started in, and the storey it sketches on. */
  declare viewId?: string;
  declare levelId: string | null;
  /** The sketch lines, and the indices of those selected. */
  declare lines: SketchLine[];
  declare sel: Set<number>;
  /** How a click draws or edits: 'modify' (selects lines), 'line', 'rect', 'polygon', 'pick', 'picklines', 'room', or an edit command (EDIT_MODES). */
  declare mode: string;
  /** The point the next line starts from, and the points of a polygon being drawn. */
  declare start0: Point2 | null;
  declare poly?: PointLike[] | null;
  declare drawsIn3d: boolean;
  declare in3d: boolean;
  /** In 3D, points are picked on the terrain. */
  declare onGround: boolean;
  /** Slopes (a roof's): whether new lines define a slope, its angle (°), and the overhang Pick Walls puts lines out by. */
  declare definesSlope: boolean;
  declare slope: number;
  declare overhang: number;
  /** Pick Walls: how far out from the face lines are put, and whether they go to the wall's core. */
  declare pickOffset: number;
  declare extendToCore: boolean;
  /** Pick Edges takes the whole loop of the edge clicked. */
  declare pickLoop: boolean;
  /** The edit commands' settings: Offset's distance and copy, Mirror's copy, Copy's multiple, Rotate's angle (°). */
  declare offsetDist: number;
  declare offsetCopy: boolean;
  declare mirrorCopy: boolean;
  declare copyMultiple: boolean;
  declare rotAngle: number;
  /** The edit commands' clicks so far: Join Corner's first line, the boundary or reference line, Move's start point, Rotate's start ray. */
  declare pick1?: { i: number, p: Point2 } | null;
  declare ref?: Seg | null;
  declare base?: Point2 | null;
  declare rot0?: Point2 | null;
  /** Under the pointer: a sketch line (its index), a line in the view, the room Pick Room would take. */
  declare hoverLine?: number | null;
  declare hoverSeg?: Seg | null;
  declare roomHover?: Shape | null;
  constructor(kind: string, editId: string | null = null) {
    super();
    this.kind = kind;
    this.cfg = { ...(sketchKinds.get(kind) || { label: kind, typeCat: null, closed: true, pick: 'lines' }) } as SketchKind;
    this.in3d = this.drawsIn3d = !!this.cfg.in3d;
    this.onGround = !!this.cfg.ground; // in 3D, points are picked on the terrain
    this.name = `sketch-${kind}`;
    this.label = this.cfg.label;
    this.typeCat = this.cfg.typeCat;
    this.editId = editId;
    this.lines = [];
    this.mode = 'line';
    this.start0 = null;
    this.sel = new Set();
    this.acceptsLength = true;
    this.definesSlope = !!this.cfg.slopes; // (a kind with slopes: its lines define one to begin with)
    this.slope = 30;
    this.overhang = this.cfg.slopes ? 600 : 0;
    this.pickOffset = 0;
    this.extendToCore = false;
    this.pickLoop = false; // Pick Edges takes the whole loop of the edge clicked
    this.offsetDist = 1000;
    this.offsetCopy = true;
    this.mirrorCopy = true;
    this.copyMultiple = false;
    this.rotAngle = 90;
    this.cfg.init?.(this);
  }

  get isSketch() { return true; }

  start() {
    const v = this.view;
    const lv = this.levelOf(v);
    // hatch areas are drawn in any 2D view: sections, 2D views, legends and sheets too
    const free = this.cfg.viewSpecific && v?.kind !== 'plan' && draftsIn(v?.kind);
    if (!lv && !free) { shell().toast(this.drawsIn3d ? 'Sketch this in a plan or 3D view.' : 'Sketches are drawn in a plan view.', 'warn'); this.exit(); return; }
    this.viewId = v?.id;
    this.levelId = lv || null;
    this.cfg.start?.(this);
    if (this.editId) this.loadExisting();
    this.setPrompt(this.cfg.prompt?.(this)
      || (this.cfg.closed ? 'Sketch closed boundary loops, then click Finish (✓). Pick Walls places lines on wall faces.'
        : 'Sketch the path, then click Finish (✓).'));
    this.cfg.ready?.(this);
    shell().refreshRibbon();
  }

  // Pick Room (slabs and ceilings): the area enclosed by walls, room boundary lines and pillars on
  // the sketch's storey that the click is in; its outline becomes the boundary, its islands (a column
  // or a shaft in the middle) holes in it.
  roomAt(p: PointLike | null | undefined): Shape | null {
    if (!this.levelId || !p) return null;
    const { regions } = app.regen.levelRegions(this.levelId);
    return regions.find((r: Shape) => G.pointInShape(p, r)) || null;
  }

  pickRoom(e: PointerInput) {
    const r = this.roomAt(e.raw);
    if (!r) { shell().toast('There is no area enclosed by walls here: the walls round it must meet.', 'warn'); return; }
    const loops = [r.outer, ...(r.holes || [])].map(cleanLoop).filter((l) => l.length >= 3);
    const first = loops[0];
    if (this.lines.some((l) => G.eq(l.a, first[0], 1) && G.eq(l.b, first[1], 1))) return; // picked already
    for (const loop of loops) for (let i = 0; i < loop.length; i++) this.addLine(loop[i], loop[(i + 1) % loop.length]);
    this.setPrompt(`${this.cfg.label} boundary taken from the room${loops.length > 1 ? `, with ${loops.length - 1} hole${loops.length > 2 ? 's' : ''}` : ''}. Click Finish (✓), or pick another room.`);
    this.redraw();
  }

  loadExisting() {
    const e = app.doc.el(this.editId);
    if (!e) return;
    const own = this.cfg.load?.(this, e); // the kind's own settings, and its outline if it is kept another way
    if (own === true) return;
    const pts = (Array.isArray(own) ? own : null) || e.boundary || e.path || [];
    const n = pts.length;
    const closed = this.cfg.closed || (!!this.cfg.loopOk && !!e.closed);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      this.lines.push({ a: pts[i], b: pts[(i + 1) % n], slope: e.slopes ? e.slopes[i] ?? null : null });
    }
    for (const h of e.holes || []) for (let i = 0; i < h.length; i++) this.lines.push({ a: h[i], b: h[(i + 1) % h.length], slope: null });
    this.levelId = e.levelId || e.baseLevel || this.levelId;
  }

  // In 3D the sketch lies on a plane at the element's height, on its own level (or where its kind
  // says: reinforcement, on top of its host).
  planeLevel(): string | null | undefined { return this.levelId; }
  planeZ(): number {
    const own = this.cfg.planeZ?.(this);
    if (own != null) return own;
    return app.doc.elev(this.levelId);
  }
  levelChanged(v: ViewController) { const lv = !this.editId && this.levelOf(v); if (lv) this.levelId = lv; }

  // The element(s) Finish would make, shown in 3D while sketching (once the loops close).
  ghosts(): ElementDraft[] {
    if (!this.cfg.ghost) return [];
    if (!this.lines.length) return [];
    const r = this.loops();
    if (r.error) return [];
    if (this.cfg.ghosts) return this.cfg.ghosts(this, r);
    return this.elementsFrom(r).map((el, i) => (this.editId && i === 0 ? { ...app.doc.el(this.editId), ...el, replaces: this.editId } : el));
  }

  snapRef() { return this.start0; }
  snapOpts() {
    const extraPts: { p: PointLike, kind: string }[] = [];
    const extraSegs: { a: PointLike, b: PointLike }[] = [];
    for (const l of this.lines) { extraPts.push({ p: l.a, kind: 'end' }, { p: l.b, kind: 'end' }, { p: G.mid(l.a, l.b), kind: 'mid' }); extraSegs.push({ a: l.a, b: l.b }); }
    return { extraPts, extraSegs };
  }

  escape() {
    if (EDIT_MODES[this.mode]) {
      if (this.pick1 || this.ref || this.base || this.rot0) { this.pick1 = null; this.ref = null; this.base = null; this.rot0 = null; this.setPrompt(EDIT_MODES[this.mode]); }
      else this.setMode('modify');
      this.redraw();
      return true;
    }
    if (this.start0) { this.start0 = null; this.redraw(); return true; }
    if (this.sel.size) { this.sel.clear(); this.redraw(); return true; }
    return true; // stay in sketch mode; use Finish or Cancel
  }

  // The ribbon takes a tool's tab as { title, panels } (src/ui/ribbon.js, refreshContext); a kind of
  // sketch that extends this tool adds to it (ToolTab).
  contextTab(): ContextTab {
    return {
      title: `Sketch: ${this.cfg.label} Boundary`,
      panels: [
        { title: 'Mode', items: [{ big: true, label: 'Finish', icon: 'finish', run: () => this.finishSketch() }, { big: true, label: 'Cancel', icon: 'cancel', run: () => this.cancelSketch() }] },
        { title: 'Draw', items: [
          { label: 'Select', icon: 'select', on: this.mode === 'modify', run: () => this.setMode('modify') },
          ...(this.cfg.room ? [{ label: 'Pick Room', icon: 'pickroom', on: this.mode === 'room', run: () => this.setMode('room') }] : []),
          { label: 'Line', icon: 'line', on: this.mode === 'line', run: () => this.setMode('line') },
          { label: 'Rectangle', icon: 'rect', on: this.mode === 'rect', run: () => this.setMode('rect') },
          { label: 'Polygon', icon: 'polygon', on: this.mode === 'polygon', run: () => this.setMode('polygon') },
          { label: this.cfg.pick === 'walls' ? 'Pick Walls' : this.cfg.pick === 'edges' ? 'Pick Edges' : 'Pick Lines', icon: this.cfg.pick === 'walls' ? 'pickwalls' : 'picklines', on: this.mode === 'pick', run: () => this.setMode('pick') },
          ...(this.cfg.pick === 'walls' || this.cfg.pick === 'edges' ? [{ label: 'Pick Lines', icon: 'picklines', on: this.mode === 'picklines', run: () => this.setMode('picklines') }] : []),
        ] },
        { title: 'Edit', items: [['align', 'offset', 'mirrorPick'], ['mirrorDraw', 'move', 'copy'], ['rotate', 'trim', 'trimSingle'], ['split', 'delete']].map((col) => col.map((id) => {
          const c = app.commands.get(id);
          return { label: c?.label || id, icon: c?.icon, on: this.mode === id, run: () => this.sketchCommand(id) };
        })) },
      ],
    } satisfies ToolTab;
  }

  setMode(m: string) {
    this.mode = m;
    this.start0 = null; this.poly = null;
    this.pick1 = null; this.ref = null; this.base = null; this.rot0 = null; this.hoverLine = null; this.hoverSeg = null; this.roomHover = null;
    if (EDIT_MODES[m]) this.setPrompt(EDIT_MODES[m]);
    if (m === 'room') this.setPrompt(`Click inside a room enclosed by walls: its outline becomes the ${this.cfg.label.toLowerCase()}'s boundary. Then Finish (✓).`);
    shell().refreshOptions(); shell().refreshRibbon();
    this.redraw();
  }

  // A Modify command while sketching: runs on the sketch lines. Returns false for commands
  // that have no sketch version, which then run as usual.
  sketchCommand(id: string) {
    if (id === 'delete') { this.deleteSelected(); return true; }
    if (!EDIT_MODES[id]) return false;
    if (NEEDS_SELECTION.has(id) && !this.sel.size) {
      shell().toast('Select sketch lines first: in Select, click or Ctrl+click them.', 'warn');
      this.setMode('modify');
      return true;
    }
    this.setMode(id);
    return true;
  }

  deleteSelected() {
    if (!this.sel.size) return;
    this.lines = this.lines.filter((_, i) => !this.sel.has(i));
    this.sel.clear();
    this.redraw();
  }

  // A reference segment: a sketch line, or a line in the view (wall face, grid, model line...).
  segAt(e: PointerInput, v: ViewController): Seg | null {
    const h = this.lineAt(e, v);
    if (h) return { a: this.lines[h.i].a, b: this.lines[h.i].b };
    return pickSegment(v, e);
  }

  selCenter(): [number, number] {
    const bb = G.bbox([...this.sel].flatMap((i) => (this.lines[i] ? [this.lines[i].a, this.lines[i].b] : [])));
    return [(bb.minX + bb.maxX) / 2, (bb.minY + bb.maxY) / 2];
  }

  // Apply fn to the selected lines, in place or as copies (which become the selection).
  transformSelected(fn: (p: PointLike) => PointLike, copy: boolean, swapEnds = false) {
    const idx = [...this.sel].filter((i) => this.lines[i]);
    const made: number[] = [];
    for (const i of idx) {
      const l = this.lines[i];
      const a = fn(l.a), b = fn(l.b);
      const nl = { ...l, a: swapEnds ? b : a, b: swapEnds ? a : b };
      if (copy) { this.lines.push(nl); made.push(this.lines.length - 1); } else this.lines[i] = nl;
    }
    if (copy) this.sel = new Set(made);
  }

  editDown(e: PointerInput, v: ViewController) {
    const toast = (m: string) => shell().toast(m, 'warn');
    switch (this.mode) {
      case 'trim': {
        const h = this.lineAt(e, v);
        if (!h) return;
        if (!this.pick1) { this.pick1 = { i: h.i, p: e.raw }; this.setPrompt('Join Corner: click the part of the second line to keep.'); break; }
        if (h.i === this.pick1.i) return;
        const l1 = this.lines[this.pick1.i], l2 = this.lines[h.i];
        const X = G.lineLine(l1.a, l1.b, l2.a, l2.b);
        if (!X) toast('Those lines are parallel.');
        else { trimLineTo(l1, X, this.pick1.p); trimLineTo(l2, X, e.raw); }
        this.pick1 = null;
        this.setPrompt(EDIT_MODES.trim);
        break;
      }
      case 'trimSingle': {
        if (!this.ref) { const s = this.segAt(e, v); if (s) { this.ref = s; this.setPrompt('Trim or Extend: click each sketch line to trim or extend (on the part to keep). Esc picks a new boundary.'); } break; }
        const h = this.lineAt(e, v);
        if (!h) return;
        const l = this.lines[h.i];
        const X = G.lineLine(this.ref.a, this.ref.b, l.a, l.b);
        if (!X) { toast('That line is parallel to the boundary.'); break; }
        if (G.closestOnSeg(X, l.a, l.b).d < 1) trimLineTo(l, X, e.raw);
        else if (G.dist(l.a, X) < G.dist(l.b, X)) l.a = X; else l.b = X;
        break;
      }
      case 'split': {
        const h = this.lineAt(e, v);
        if (!h) return;
        const l = this.lines[h.i];
        const pr = G.closestOnSeg(e.p, l.a, l.b);
        if (pr.t <= 0.001 || pr.t >= 0.999) return;
        this.lines.splice(h.i + 1, 0, { ...l, a: pr.p, b: l.b });
        l.b = pr.p;
        this.sel.clear();
        break;
      }
      case 'offset': {
        const h = this.lineAt(e, v) || (this.hoverLine != null ? { i: this.hoverLine } : null);
        if (!h) return;
        const l = this.lines[h.i];
        const side = Math.sign(G.sideDist(e.raw, l.a, l.b)) || 1;
        const n = G.mul(G.perp(G.norm(G.sub(l.b, l.a))), this.offsetDist * side);
        const nl = { ...l, a: G.add(l.a, n), b: G.add(l.b, n) };
        if (this.offsetCopy) this.lines.push(nl); else this.lines[h.i] = nl;
        break;
      }
      case 'move': case 'copy': {
        if (!this.base) { this.base = e.p; this.setPrompt(`${this.mode === 'move' ? 'Move' : 'Copy'}: click the end point, or type a distance.`); break; }
        this.applyMove(G.sub(e.p, this.base));
        break;
      }
      case 'rotate': {
        const c = this.selCenter();
        if (!this.rot0) { this.rot0 = e.p; this.setPrompt('Rotate: click to set the angle, or type it in Tool Options.'); break; }
        this.applyRotate(G.angle(G.sub(e.p, c)) - G.angle(G.sub(this.rot0, c)));
        break;
      }
      case 'mirrorPick': {
        const s = this.segAt(e, v);
        if (!s) return;
        this.applyMirror(s.a, s.b);
        break;
      }
      case 'mirrorDraw': {
        if (!this.base) { this.base = e.p; this.setPrompt('Mirror: click the second point of the axis.'); break; }
        if (G.dist(this.base, e.p) > 1) this.applyMirror(this.base, e.p);
        break;
      }
      case 'align': {
        if (!this.ref) { const s = this.segAt(e, v); if (s) { this.ref = s; this.setPrompt('Align: click the sketch line to move onto the reference.'); } break; }
        const h = this.lineAt(e, v);
        if (!h) return;
        const l = this.lines[h.i];
        const dr = G.norm(G.sub(this.ref.b, this.ref.a));
        if (Math.abs(G.cross(dr, G.norm(G.sub(l.b, l.a)))) > 0.02) { toast('Align moves lines parallel to the reference.'); break; }
        const n = G.mul(G.perp(dr), G.sideDist(l.a, this.ref.a, this.ref.b));
        this.lines[h.i] = { ...l, a: G.sub(l.a, n), b: G.sub(l.b, n) };
        this.ref = null;
        this.setPrompt(EDIT_MODES.align);
        break;
      }
      default: break;
    }
    this.redraw();
  }

  applyMove(delta: PointLike) {
    if (G.len(delta) < 0.01) return;
    const copy = this.mode === 'copy';
    this.transformSelected((p) => G.add(p, delta), copy);
    if (copy && this.copyMultiple) { this.base = null; this.setPrompt(EDIT_MODES.copy); } else this.setMode('modify');
  }

  applyRotate(ang: number) {
    if (!Number.isFinite(ang) || Math.abs(ang) < 1e-6) return;
    const c = this.selCenter();
    this.transformSelected((p) => G.rotate(p, ang, c), false);
    this.setMode('modify');
  }

  applyMirror(a: PointLike, b: PointLike) {
    this.transformSelected((p) => G.mirror(p, a, b), this.mirrorCopy, true);
    this.setMode('modify');
  }

  options() {
    const out: ToolOption[] = [opt.info(`Sketch: ${this.cfg.label}`)];
    if (this.cfg.slopes) {
      out.push(opt.check('Defines slope', this.definesSlope, (v) => { this.definesSlope = v; this.applyToSelected({ slope: v ? this.slope : null }); }));
      out.push(opt.num('Slope (°):', this.slope, (v) => { this.slope = v; this.applyToSelected({ slope: v }, true); }));
      out.push(opt.len('Overhang:', this.overhang, (v) => { this.overhang = v; }));
    }
    if (this.mode === 'pick' && this.cfg.pick === 'walls' && !this.cfg.slopes) {
      out.push(opt.len('Offset:', this.pickOffset, (v) => { this.pickOffset = v; }));
      out.push(opt.check('Extend into wall (to core)', this.extendToCore, (v) => { this.extendToCore = v; }));
    }
    if (this.cfg.options) out.push(...this.cfg.options(this));
    if (this.mode === 'offset') { out.push(opt.len('Offset:', this.offsetDist, (x) => { this.offsetDist = x; })); out.push(opt.check('Copy', this.offsetCopy, (x) => { this.offsetCopy = x; })); }
    if (this.mode === 'copy') out.push(opt.check('Multiple', this.copyMultiple, (x) => { this.copyMultiple = x; }));
    if (this.mode === 'mirrorPick' || this.mode === 'mirrorDraw') out.push(opt.check('Copy', this.mirrorCopy, (x) => { this.mirrorCopy = x; }));
    if (this.mode === 'rotate') { out.push(opt.num('Angle (°):', this.rotAngle, (x) => { this.rotAngle = x; })); out.push(opt.button('Rotate', () => this.applyRotate((this.rotAngle * Math.PI) / 180))); }
    out.push(opt.sep());
    out.push(opt.button('✓ Finish', () => this.finishSketch(), { cls: 'ob-ok' }));
    out.push(opt.button('✗ Cancel', () => this.cancelSketch(), { cls: 'ob-cancel' }));
    return out;
  }

  applyToSelected(patch: Partial<SketchLine>, onlySloped = false) {
    if (!this.sel.size) return;
    for (const i of this.sel) {
      const l = this.lines[i];
      if (!l) continue;
      if (onlySloped && l.slope == null) continue;
      Object.assign(l, patch);
    }
    this.redraw();
  }

  addLine(a: PointLike, b: PointLike) {
    if (G.dist(a, b) < 1) return;
    this.lines.push({ a, b, slope: this.cfg.slopes && this.definesSlope ? this.slope : null });
  }

  onKey(ev: KeyboardEvent) {
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && this.sel.size) {
      ev.preventDefault();
      this.lines = this.lines.filter((_, i) => !this.sel.has(i));
      this.sel.clear();
      this.redraw();
      return true;
    }
    if (ev.key === 'Enter' && this.mode === 'polygon' && (this.poly?.length ?? 0) >= 3) { this.closePoly(); return true; }
    return false;
  }

  lineAt(e: PointerInput, v: ViewController) {
    let best = null as { i: number, d: number } | null;
    this.lines.forEach((l, i) => {
      const d = G.distToSeg(e.raw, l.a, l.b) * v.k;
      if (d < 6 && (!best || d < best.d)) best = { i, d };
    });
    return best;
  }

  onDown(e: PointerInput, v: ViewController) {
    if (EDIT_MODES[this.mode]) { this.editDown(e, v); return; }
    if (this.mode === 'modify') {
      const h = this.lineAt(e, v);
      if (!h) { if (!e.ctrl) this.sel.clear(); }
      else if (e.ctrl) this.sel.add(h.i);
      else if (e.shift) this.sel.delete(h.i);
      else { this.sel.clear(); this.sel.add(h.i); }
      if (this.sel.size === 1 && this.cfg.slopes) { const l = this.lines[[...this.sel][0]]; this.definesSlope = l.slope != null; if (l.slope != null) this.slope = l.slope; shell().refreshOptions(); }
      this.redraw();
      return;
    }
    if (this.mode === 'pick') { if (this.cfg.pick === 'edges') this.pickEdge(e, v); else this.pickWall(e, v); return; }
    if (this.mode === 'room') { this.pickRoom(e); return; }
    if (this.mode === 'picklines') { const s = pickSegment(v, e); if (s) { this.addLine(s.a, s.b); this.redraw(); } return; }
    if (this.mode === 'rect') {
      if (!this.start0) { this.start0 = e.p; return; }
      const a = this.start0, b = e.p;
      const c = [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]];
      for (let i = 0; i < 4; i++) this.addLine(c[i], c[(i + 1) % 4]);
      this.start0 = null;
      this.redraw();
      return;
    }
    if (this.mode === 'polygon') {
      if (!this.poly) this.poly = [];
      if (this.poly.length >= 3 && G.dist(e.p, this.poly[0]) * v.k < 8) { this.closePoly(); return; }
      this.poly.push(e.p);
      this.start0 = e.p;
      this.redraw();
      return;
    }
    // line (chain)
    if (!this.start0) { this.start0 = e.p; return; }
    this.addLine(this.start0, e.p);
    this.start0 = e.p;
    // close automatically when returning to an existing endpoint
    if (this.lines.some((l, i) => i < this.lines.length - 1 && (G.eq(l.a, e.p, 0.5)))) this.start0 = null;
    this.redraw();
  }

  closePoly() {
    const p = this.poly;
    if (!p) return;
    for (let i = 0; i < p.length; i += 1) this.addLine(p[i], p[(i + 1) % p.length]);
    this.poly = null;
    this.start0 = null;
    this.redraw();
  }

  onLength(L: number) {
    const v = this.view;
    if ((this.mode === 'move' || this.mode === 'copy') && this.base && v?.cursor) { this.applyMove(G.mul(G.norm(G.sub(v.snapInfo?.p || v.cursor, this.base)), L)); this.redraw(); return; }
    if (this.mode === 'offset') { this.offsetDist = L; shell().refreshOptions(); return; }
    if (!this.start0 || !v?.cursor) return;
    const dir = G.norm(G.sub(v.snapInfo?.p || v.cursor, this.start0));
    const end = G.add(this.start0, G.mul(dir, L)) as [number, number];
    if (this.mode === 'polygon') { this.poly?.push(end); this.start0 = end; }
    else { this.addLine(this.start0, end); this.start0 = end; }
    this.redraw();
  }

  pickWall(e: PointerInput, v: ViewController) {
    const h = v.hitTest(e.sx, e.sy, { filter: (it) => it.cat === 'wall' })[0];
    if (!h) return;
    const g = app.regen.get<WallGeo>(h.id);
    if (!g) return;
    if (g.arc) { this.pickArcWall(e, g as WallFaces); return; }
    // The face on the cursor's side; its mitered corners make neighbouring picks meet.
    const leftSide = G.sideDist(e.hitRaw || e.raw, g.a, g.b) >= g.cOff;
    const outward = leftSide ? 1 : -1;
    let fa = leftSide ? g.Ls : g.Rs, fb = leftSide ? g.Le : g.Re;
    if (this.cfg.toCore && this.extendToCore) {
      const extIsLeft = g.s > 0;
      const o = leftSide === extIsLeft ? g.coreA : g.coreB;
      const at = (Lp: PointLike, Rp: PointLike, oo: number) => (extIsLeft ? G.lerp(Lp, Rp, oo / g.T) : G.lerp(Rp, Lp, oo / g.T));
      // (an end through the point where three or more walls meet is crossed where wallEndCut says)
      fa = g.Hs ? wallEndCut(g, g, undefined, 's').at(o) : at(g.Ls, g.Rs, o);
      fb = g.He ? wallEndCut(g, g, undefined, 'e').at(o) : at(g.Le, g.Re, o);
    }
    const extra = this.cfg.slopes ? this.overhang : this.pickOffset;
    const sh = G.mul(g.n, outward * extra);
    const a = G.add(fa, sh), b = G.add(fb, sh);
    if (this.lines.some((l) => G.eq(l.a, a, 1) && G.eq(l.b, b, 1))) return;
    this.addLine(a, b);
    this.joinPicked();
    this.redraw();
  }

  // Pick Edges: the slab or terrain edge nearest the click (the whole loop with Whole loop on) becomes
  // sketch lines; the kind hears what was picked (and may take its height from it).
  pickEdge(e: PointerInput, v: ViewController) {
    const doc = app.doc;
    const tol = 8 / (v.k || 1);
    let best: { d: number, el: ElementRecord, g: unknown, loop: PointLike[], i: number } | null = null;
    for (const el of doc.elements()) {
      if (el.cat !== 'floor' && el.cat !== 'topo') continue;
      const g = app.regen.get(el.id);
      if (!g) continue;
      const loops = el.cat === 'floor' ? g.shapes.flatMap((s: PlanShape) => [s.outer, ...(s.holes || [])]) : (Array.isArray(g.boundary?.[0]?.[0]) ? g.boundary : [g.boundary]).filter(Boolean);
      for (const loop of loops) {
        for (let i = 0; i < loop.length; i++) {
          const a = loop[i], b = loop[(i + 1) % loop.length];
          const d = G.distToSeg(e.raw, a, b);
          if (d < tol && (!best || d < best.d)) best = { d, el, g, loop, i };
        }
      }
    }
    if (!best) { shell().setPrompt('Pick Edges: click on the edge of a slab or terrain.'); return; }
    const { el, g, loop, i } = best;
    const segs = this.pickLoop ? loop.map((p, k) => [p, loop[(k + 1) % loop.length]]) : [[loop[i], loop[(i + 1) % loop.length]]];
    for (const [a, b] of segs) if (!this.lines.some((l) => (G.eq(l.a, a, 1) && G.eq(l.b, b, 1)) || (G.eq(l.a, b, 1) && G.eq(l.b, a, 1)))) this.addLine(a, b);
    this.cfg.picked?.(this, el, g);
    shell().refreshOptions();
    this.redraw();
  }

  // A curved wall's face becomes a chain of short straight boundary lines.
  pickArcWall(e: PointerInput, g: WallFaces) {
    const A = g.arc;
    const left = wallProject(g, e.hitRaw || e.raw).off >= 0;
    const r0 = left ? A.rL : A.rR;
    const extra = this.cfg.slopes ? this.overhang : this.pickOffset;
    const r = r0 + Math.sign(r0 - A.rc || 1) * extra;
    const pts = arcPoints(A, r, left ? g.Ls : g.Rs, left ? g.Le : g.Re);
    if (this.lines.some((l) => G.eq(l.a, pts[0], 1) && G.eq(l.b, pts[1], 1))) return;
    for (let i = 1; i < pts.length; i++) this.addLine(pts[i - 1], pts[i]);
    this.joinPicked();
    this.redraw();
  }

  // Trim/extend picked lines whose ends are close to each other into clean corners.
  joinPicked() {
    const n = this.lines.length;
    if (n < 2) return;
    const L = this.lines[n - 1];
    for (let i = 0; i < n - 1; i += 1) {
      const o = this.lines[i];
      for (const ka of ['a', 'b'] as const) for (const kb of ['a', 'b'] as const) {
        if (G.dist(L[ka], o[kb]) < 1) continue;
        if (G.dist(L[ka], o[kb]) > Math.max(3000, (this.overhang || 0) * 3)) continue;
        if (Math.abs(G.cross(G.norm(G.sub(L.b, L.a)), G.norm(G.sub(o.b, o.a)))) < 0.05) continue;
        const X = G.lineLine(L.a, L.b, o.a, o.b);
        if (!X) continue;
        if (G.dist(X, L[ka]) < Math.max(3000, (this.overhang || 0) * 3) && G.dist(X, o[kb]) < Math.max(3000, (this.overhang || 0) * 3)) {
          L[ka] = X; o[kb] = X;
        }
      }
    }
  }

  onMove(e: PointerInput, v: ViewController) {
    if (this.mode === 'room') this.roomHover = this.roomAt(e.raw);
    if (EDIT_MODES[this.mode]) {
      this.hoverLine = this.lineAt(e, v)?.i ?? (this.mode === 'offset' ? this.hoverLine : null);
      this.hoverSeg = (this.mode === 'mirrorPick' || ((this.mode === 'align' || this.mode === 'trimSingle') && !this.ref)) ? this.segAt(e, v) : null;
    }
    this.redraw();
  }

  drawOverlay(g: OverlayGfx, v: ViewController) {
    // Pick Room: the room under the pointer, outlined and tinted
    if (this.mode === 'room' && this.roomHover) {
      const r = this.roomHover;
      g.pl([...r.outer], true, { color: SKETCH, w: 1.6, dash: [6, 4], fill: 'rgba(31,111,229,0.08)' });
      for (const h of r.holes || []) g.pl([...h], true, { color: SKETCH, w: 1.2, dash: [4, 3] });
    }
    this.lines.forEach((l, i) => {
      const sel = this.sel.has(i);
      g.line(l.a, l.b, { color: sel ? '#1f6fe5' : SKETCH, w: sel ? 2.6 : 1.8 });
      if (this.cfg.slopes && l.slope != null) {
        const m = G.mid(l.a, l.b);
        const n = G.perp(G.norm(G.sub(l.b, l.a)));
        const tip = G.add(m, G.mul(n, 18 / v.k));
        g.line(G.add(m, G.mul(n, 4 / v.k)), tip, { color: SKETCH, w: 1.2 });
        g.text(G.add(tip, G.mul(n, 9 / v.k)), `${Math.round(l.slope * 10) / 10}°`, { px: 10.5, color: SKETCH, bg: 'rgba(255,255,255,.85)' });
      }
    });
    this.cfg.draw?.(this, g, v);
    const cur = v.cursor;
    if (!cur) return;
    if (EDIT_MODES[this.mode]) { this.drawEditPreview(g, v, cur); return; }
    if (this.mode === 'rect' && this.start0) {
      const a = this.start0, b = cur;
      g.pl([[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]], true, { color: SKETCH, w: 1.4 });
      g.tempDim([a[0], b[1]], [b[0], b[1]], fmtLen(Math.abs(b[0] - a[0])), { offset: 14 });
      g.tempDim([b[0], b[1]], [b[0], a[1]], fmtLen(Math.abs(b[1] - a[1])), { offset: 14 });
    } else if (this.mode === 'polygon' && this.poly?.length) {
      g.pl([...this.poly, cur], false, { color: SKETCH, w: 1.4 });
      g.line(cur, this.poly[0], { color: SKETCH, w: 0.8, dash: [4, 3] });
      g.tempDim(this.poly[this.poly.length - 1], cur, fmtLen(G.dist(this.poly[this.poly.length - 1], cur)), { offset: 14 });
    } else if (this.mode === 'line' && this.start0) {
      g.line(this.start0, cur, { color: SKETCH, w: 1.4 });
      g.tempDim(this.start0, cur, fmtLen(G.dist(this.start0, cur)), { offset: 14 });
    }
  }

  drawEditPreview(g: OverlayGfx, _v: ViewController, cur: Point2) {
    const ghost = (fn: (p: PointLike) => PointLike, swap = false) => { for (const i of this.sel) { const l = this.lines[i]; if (l) g.line(fn(swap ? l.b : l.a), fn(swap ? l.a : l.b), { color: BLUE, w: 1.4, dash: [6, 3] }); } };
    const hl = this.hoverLine != null ? this.lines[this.hoverLine] : null;
    const ref = this.ref || this.hoverSeg;
    if (ref) g.line(ref.a, ref.b, { color: BLUE, w: 2.2, dash: this.ref ? [] : [5, 3] });
    if (this.pick1) { const l = this.lines[this.pick1.i]; if (l) g.line(l.a, l.b, { color: BLUE, w: 2.6 }); }
    switch (this.mode) {
      case 'split':
        if (hl) { const p = G.closestOnSeg(cur, hl.a, hl.b).p; g.circle(p, 0, { px: 5, color: BLUE }); }
        break;
      case 'offset':
        if (hl) {
          const side = Math.sign(G.sideDist(cur, hl.a, hl.b)) || 1;
          const n = G.mul(G.perp(G.norm(G.sub(hl.b, hl.a))), this.offsetDist * side);
          g.line(G.add(hl.a, n), G.add(hl.b, n), { color: SKETCH, w: 1.4, dash: [6, 3] });
          g.tempDim(G.mid(hl.a, hl.b), G.add(G.mid(hl.a, hl.b), n), fmtLen(this.offsetDist), { offset: 0 });
        }
        break;
      case 'move': case 'copy':
        if (this.base) {
          const d = G.sub(cur, this.base);
          ghost((p) => G.add(p, d));
          g.line(this.base, cur, { dash: [5, 3] });
          g.tempDim(this.base, cur, fmtLen(G.len(d)), { offset: 16 });
        }
        break;
      case 'rotate': {
        const c = this.selCenter();
        g.circle(c, 0, { px: 6, color: BLUE });
        if (this.rot0) {
          const ang = G.angle(G.sub(cur, c)) - G.angle(G.sub(this.rot0, c));
          ghost((p) => G.rotate(p, ang, c));
          g.line(c, this.rot0, { dash: [4, 3] });
          g.line(c, cur, { dash: [4, 3] });
          g.text(G.add(c, [0, 0]), `${Math.round(((ang * 180) / Math.PI) * 10) / 10}°`, { px: 11, color: BLUE, bg: 'rgba(255,255,255,.9)' });
        }
        break;
      }
      case 'mirrorPick': {
        const hs = this.hoverSeg;
        if (hs) ghost((p) => G.mirror(p, hs.a, hs.b), true);
        break;
      }
      case 'mirrorDraw': {
        const base = this.base;
        if (base && G.dist(base, cur) > 1) { g.line(base, cur, { color: BLUE, dash: [8, 3, 2, 3] }); ghost((p) => G.mirror(p, base, cur), true); }
        break;
      }
      default:
        if (hl && (this.mode === 'trim' || this.mode === 'trimSingle' || this.mode === 'align')) g.line(hl.a, hl.b, { color: BLUE, w: 2 });
        break;
    }
  }

  // ---------------------------------------------------------------- finish
  loops(): SketchShape {
    const lines = this.lines.map((l) => ({ ...l, a: [...l.a], b: [...l.b] }));
    // merge near-coincident endpoints
    const pts: PointLike[] = [];
    const key = (p: PointLike) => {
      for (let i = 0; i < pts.length; i += 1) if (G.eq(pts[i], p, 2)) return i;
      pts.push(p);
      return pts.length - 1;
    };
    const edges = lines.map((l) => ({ i: key(l.a), j: key(l.b), slope: l.slope }));
    const deg = new Map<number, number>();
    for (const e of edges) { deg.set(e.i, (deg.get(e.i) || 0) + 1); deg.set(e.j, (deg.get(e.j) || 0) + 1); }
    if (!this.cfg.closed) {
      // open path: endpoints degree 1, others 2
      const ends = [...deg.entries()].filter(([, d]) => d === 1).map(([k]) => k);
      // some paths (of a kind that says loopOk) may also run round one closed loop
      if (this.cfg.loopOk && !ends.length && edges.length >= 3 && [...deg.values()].every((d) => d === 2)) {
        const path = [pts[edges[0].i]];
        const used = new Set<number>();
        let cur = edges[0].i;
        for (;;) {
          const ei = edges.findIndex((e, k) => !used.has(k) && (e.i === cur || e.j === cur));
          if (ei < 0) break;
          used.add(ei);
          cur = edges[ei].i === cur ? edges[ei].j : edges[ei].i;
          if (cur === edges[0].i) break;
          path.push(pts[cur]);
        }
        if (used.size !== edges.length) return { error: `The ${this.cfg.label.toLowerCase()}'s path must be one chain or one closed loop of lines.` };
        return { path, closedPath: true };
      }
      if (ends.length !== 2 || [...deg.values()].some((d) => d > 2)) return { error: `The ${this.cfg.named ? `${this.cfg.label.toLowerCase()} ` : ''}path must be one continuous chain of lines.` };
      const path = [pts[ends[0]]];
      const used = new Set<number>();
      let cur = ends[0];
      for (;;) {
        const ei = edges.findIndex((e, k) => !used.has(k) && (e.i === cur || e.j === cur));
        if (ei < 0) break;
        used.add(ei);
        cur = edges[ei].i === cur ? edges[ei].j : edges[ei].i;
        path.push(pts[cur]);
      }
      return { path };
    }
    for (const d of deg.values()) if (d !== 2) return { error: 'Lines must be in closed loops. The highlighted lines are open or overlap.' };
    // segment intersection check
    for (let a = 0; a < lines.length; a++) for (let b = a + 1; b < lines.length; b++) {
      const r = G.segSeg(lines[a].a, lines[a].b, lines[b].a, lines[b].b, -1e-6);
      if (r && r.t > 0.001 && r.t < 0.999 && r.u > 0.001 && r.u < 0.999) return { error: 'Lines must not intersect each other.' };
    }
    const used = new Set<number>();
    const loops: SketchLoop[] = [];
    for (let s = 0; s < edges.length; s++) {
      if (used.has(s)) continue;
      const loop: PointLike[] = [], slopes: (number | null)[] = [];
      let ei = s, cur = edges[s].i;
      for (;;) {
        used.add(ei);
        const e = edges[ei];
        const nxt = e.i === cur ? e.j : e.i;
        loop.push(pts[cur]);
        slopes.push(e.slope ?? null);
        cur = nxt;
        ei = edges.findIndex((x, k) => !used.has(k) && (x.i === cur || x.j === cur));
        if (ei < 0) break;
      }
      loops.push({ pts: loop, slopes });
    }
    return { loops };
  }

  finishSketch() {
    const r = this.loops();
    if (r.error) { shell().toast(r.error, 'err'); return; }
    if (this.cfg.finish) { this.cfg.finish(this, r); return; }
    const doc = app.doc;
    if (!this.cfg.closed) {
      doc.run(this.editId ? `Edit ${this.cfg.label} Path` : this.cfg.label, () => {
        if (this.editId) doc.setEl(this.editId, { path: r.path });
        else doc.addEl(this.elementsFrom(r)[0]);
      });
      this.done();
      return;
    }
    const els = this.elementsFrom(r);
    if (!els.length) { shell().toast('Sketch at least one closed loop.', 'err'); return; }
    doc.run(this.editId ? `Edit ${this.cfg.label} Boundary` : this.cfg.label, () => {
      els.forEach((el, idx) => {
        if (this.editId && idx === 0) {
          const keep: Partial<ElementDraft> = { ...el };
          delete keep.cat; delete keep.typeId; delete keep.levelId; delete keep.viewId;
          this.cfg.keep?.(this, keep);
          doc.setEl(this.editId, keep as PatchOf<'elements'>);
        } else doc.addEl(el);
      });
    });
    this.done();
  }

  // The elements for the sketch's loops (r from loops()): one per outer loop, with the loops
  // inside it as holes; what an open path makes is for its kind to say.
  elementsFrom(r: SketchShape): ElementDraft[] {
    return this.cfg.elements ? this.cfg.elements(this, r) : [];
  }

  cancelSketch() { this.done(); }

  done() {
    const id = this.editId;
    shell().setTool(null);
    if (id) shell().setSelection([id]);
  }
}

// ---------------------------------------------------------------- types
/** A sketch line: its ends, and the slope (°) it defines, or null. */
export interface SketchLine { a: PointLike; b: PointLike; slope: number | null }

/** A closed loop of sketch lines: its points, and the slope each line from a point defines (or null). */
export interface SketchLoop { pts: PointLike[]; slopes: (number | null)[] }

/** What a sketch's lines make (loops()): what is wrong with them, or an open path (closedPath: one that runs round a loop), or closed loops. */
export interface SketchShape { error?: string; path?: PointLike[]; closedPath?: boolean; loops?: SketchLoop[] }

/** A segment: a sketch line or a line in the view. */
export interface Seg { a: PointLike; b: PointLike }

/** A kind of sketch (api.sketch.registerKind): the fields and hooks the comment at the top of this file describes. */
export interface SketchKind {
  label: string;
  typeCat?: string | null;
  closed?: boolean;
  loopOk?: boolean;
  pick?: 'walls' | 'lines' | 'edges';
  slopes?: boolean;
  in3d?: boolean;
  room?: boolean;
  ground?: boolean;
  viewSpecific?: boolean;
  ghost?: boolean;
  toCore?: boolean;
  /** Its path is named by its label in the message about a broken path. */
  named?: boolean;
  editInPlan?: boolean;
  edits?(el: ElementRecord): boolean;
  init?(tool: SketchTool): void;
  start?(tool: SketchTool): void;
  load?(tool: SketchTool, el: ElementRecord): readonly PointLike[] | boolean | null | undefined | void;
  planeZ?(tool: SketchTool): number | null | undefined;
  prompt?(tool: SketchTool): string | null | undefined;
  ready?(tool: SketchTool): void;
  options?(tool: SketchTool): ToolOption[];
  draw?(tool: SketchTool, g: OverlayGfx, view: ViewController): void;
  /** Pick Edges took an edge of this element; geo is its geometry, as its class makes it. */
  picked?(tool: SketchTool, el: ElementRecord, geo: unknown): void;
  elements?(tool: SketchTool, r: SketchShape): ElementDraft[];
  ghosts?(tool: SketchTool, r: SketchShape): ElementDraft[];
  keep?(tool: SketchTool, patch: Partial<ElementDraft>): void;
  finish?(tool: SketchTool, r: SketchShape): void;
}

/** A button of a tool's ribbon tab: big or small, its label and icon, whether it is lit, and what it does. */
export interface TabButton { big?: boolean; label: string; icon?: string; on?: boolean; run(): void }

/** The ribbon tab a tool brings while it runs, as the ribbon takes it (src/ui/ribbon.js, refreshContext): its title, and panels of buttons (a list in a panel is a column of small ones). */
export interface ToolTab { title: string; panels: { title: string, items: (TabButton | TabButton[])[] }[] }

/** A curved wall's geometry as Pick Walls reads it (src/geometry/regen.js): its faces' ends and its arc, with the radii of its faces and location line. */
interface WallFaces extends WallGeo { arc: WallArc }
