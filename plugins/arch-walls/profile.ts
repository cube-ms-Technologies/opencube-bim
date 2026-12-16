// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Edit Wall Outline in place: the wall's elevation outline sketched where the wall stands, in a 3D
// view or in an elevation/section that sees the wall side-on. Points are (u, z): u along the
// wall's centre line from its start (arc length on curved walls), z above the wall's base. Finish
// stores { L, outer, holes }; regen stretches u if the wall's length changes later.
import * as THREE from 'three';
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { Tool, opt } from '../../src/plugin/tools.js';
import { partsFor } from '../../src/plugin/geometry.js';
import { fmtLen } from '../../src/core/units.js';
import { wallFrame, arcParam } from '../../src/geometry/regen.js';
import { shell } from '../../src/plugin/ui.js';
import type { PointLike } from '../../src/core/geom.js';
import type { Vec2 } from '../../src/plugin/geometry.js';
import type { ElementRec, LevelRec } from '../../src/plugin/model.js';
import type { Part } from '../../src/plugin-api/declared.js';
import type { ContextTab, PointerInput, ToolOption } from '../../src/plugin-api/tools.js';
import type { OverlayGfx, ViewController } from '../../src/plugin/tools.js';
import type { Camera } from '../../src/plugin/views.js';
import type { WallG } from './geom.js';
import { entryIn } from '../../src/plugin/model.js';

/** A wall's elevation outline as Edit Wall Outline sketches it: points (u, z), z above the wall's base. */
export interface ProfileShape { outer: Vec2[]; holes: Vec2[][] }
// The mapping between a wall's (u, z) and a view's screen pixels (viewMap): S to the screen, W back (null where the ray misses the wall).
interface ViewMap { kind: '3d' | 'section'; S(p: PointLike): number[]; W(sx: number, sy: number): Vec2 | null }
// A view's controller as the outline editor reads it (src/tools/tool.js), with a 3D view's camera and size, and a point of the
// screen in the view's coordinates.
interface EditView extends ViewController {
  cam?: Camera;
  W: number;
  H: number;
  toModel(sx: number, sy: number): number[];
}
interface ModKeys { shiftKey?: boolean; ctrlKey?: boolean; shift?: boolean; ctrl?: boolean }
// Where a point snapped (snapPoint): the point, to what ('corner', 'intersection', 'align', 'increment'), and the u and z it aligned with.
interface Snap { p: Vec2; kind: string; ku?: number | null; kz?: number | null }

const SKETCH = '#e0731c'; // the app's amber: sketch lines, set apart from the blue of a selection
const SEL = '#1f6fe5';
const REF = '#7d8a99';
const HIT = 7;

// ---------------------------------------------------------------- shape helpers (pure)
// The shape a wall has now, in (u, zRel): its saved profile, its attached top, or a rectangle.
export function currentProfile(g: WallG, w: ElementRec): ProfileShape {
  const L = g.L;
  const prof = w.profile;
  if (prof && (prof.outer?.length ?? 0) >= 3) {
    const sc = prof.L ? L / prof.L : 1;
    const f = ([u, z]: Vec2): Vec2 => [u * sc, z];
    return { outer: prof.outer.map(f), holes: (prof.holes || []).map((hh: Vec2[]) => hh.map(f)) };
  }
  const base = g.baseZ;
  if (g.topProfile?.length) {
    const top = [...g.topProfile].reverse().map(([u, z]) => [u, z - base]);
    return { outer: [[0, 0], [L, 0], ...top], holes: [] };
  }
  return { outer: [[0, 0], [L, 0], [L, g.z1 - base], [0, g.z1 - base]], holes: [] };
}

function segX(a: PointLike, b: PointLike, c: PointLike, d: PointLike) {
  const r = G.sub(b, a), s = G.sub(d, c);
  const den = G.cross(r, s);
  if (Math.abs(den) < 1e-9) return false;
  const t = G.cross(G.sub(c, a), s) / den, u = G.cross(G.sub(c, a), r) / den;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6;
}

function selfIntersects(loop: PointLike[]) {
  const n = loop.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (segX(loop[i], loop[(i + 1) % n], loop[j], loop[(j + 1) % n])) return true;
    }
  }
  return false;
}

function loopsCross(A: PointLike[], B: PointLike[]) {
  for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j += 1) {
    if (segX(A[i], A[(i + 1) % A.length], B[j], B[(j + 1) % B.length])) return true;
  }
  return false;
}

// Returns an error message, or null when the sketch makes a valid wall shape.
export function validateProfile(shape: ProfileShape): string | null {
  const { outer, holes } = shape;
  if (!outer || outer.length < 3) return 'The outline needs at least three corners.';
  if (Math.abs(G.polyArea(outer)) < 1e4) return 'The outline encloses no area.';
  if (selfIntersects(outer)) return 'The outline crosses itself. Lines must form one closed loop without overlaps.';
  for (const [i, hl] of holes.entries()) {
    if (hl.length < 3 || Math.abs(G.polyArea(hl)) < 100) return `Opening ${i + 1} is too small.`;
    if (selfIntersects(hl)) return `Opening ${i + 1} crosses itself.`;
    if (!hl.every((p) => G.pointInPoly(p, outer)) || loopsCross(hl, outer)) return `Opening ${i + 1} must lie inside the outline.`;
    for (let j = 0; j < i; j++) if (loopsCross(hl, holes[j]) || G.pointInPoly(hl[0], holes[j])) return `Openings ${j + 1} and ${i + 1} overlap.`;
  }
  return null;
}

const round = (p: PointLike): Vec2 => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];

// ---------------------------------------------------------------- wall plane <-> screen
// Point where a view ray meets the wall's centre surface, as (u, zRel), or null.
function rayToWall(v: EditView, g: WallG, sx: number, sy: number): Vec2 | null {
  const cam = v.cam; // (a view with a camera: viewMap)
  if (!cam) return null;
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((sx / v.W) * 2 - 1, -(sy / v.H) * 2 + 1), cam);
  const o = ray.ray.origin.clone().multiplyScalar(1000);
  const d = ray.ray.direction;
  if (g.arc) {
    const A = g.arc;
    const ox = o.x - A.c[0], oy = o.y - A.c[1];
    const a = d.x * d.x + d.y * d.y;
    if (a < 1e-9) return null;
    const b = 2 * (ox * d.x + oy * d.y), c = ox * ox + oy * oy - A.rc * A.rc;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const meets = [(-b - Math.sqrt(disc)) / (2 * a), (-b + Math.sqrt(disc)) / (2 * a)].map((t) => {
      const ang = arcParam(A, [o.x + d.x * t, o.y + d.y * t]);
      return { score: (ang >= -0.2 && ang <= Math.abs(A.sweep) + 0.2 ? 0 : 1e12) + t, u: ang * A.rc, z: o.z + d.z * t };
    });
    // the nearer crossing that lies on the wall wins (the first, of two as near)
    const best = meets.reduce((p, q) => (q.score < p.score ? q : p));
    return [best.u, best.z - g.baseZ];
  }
  const c0 = wallFrame(g, 0).p;
  const den = d.x * g.n[0] + d.y * g.n[1];
  if (Math.abs(den) < 1e-6) return null;
  const t = ((c0[0] - o.x) * g.n[0] + (c0[1] - o.y) * g.n[1]) / den;
  const P = [o.x + d.x * t, o.y + d.y * t];
  return [G.dot(G.sub(P, c0), g.d), o.z + d.z * t - g.baseZ];
}

// The mapping between the wall's (u, z) and a view's screen pixels, or null where the
// profile can't be edited (plans, sections that see the wall end-on, curved walls in sections).
function viewMap(v: EditView | null | undefined, g: WallG): ViewMap | null {
  if (v?.kind === '3d') {
    const project = v.project;
    if (!v.cam || !project) return null;
    return {
      kind: '3d',
      S: ([u, z]) => { const p = wallFrame(g, u).p; const s = project([p[0], p[1], g.baseZ + z]); return [s[0], s[1]]; },
      W: (sx, sy) => rayToWall(v, g, sx, sy),
    };
  }
  if (v?.kind === 'section' && !g.arc) {
    const geo = v.geometry?.();
    if (!geo) return null;
    const k = G.dot(g.d, geo.d);
    if (Math.abs(k) < 0.25) return null;
    const U0 = G.dot(G.sub(wallFrame(g, 0).p, geo.a), geo.d);
    return {
      kind: 'section',
      S: ([u, z]) => v.toScreen([U0 + u * k, g.baseZ + z]),
      W: (sx, sy) => { const m = v.toModel(sx, sy); return [(m[0] - U0) / k, m[1] - g.baseZ]; },
    };
  }
  return null;
}

// Start editing a wall's profile in the active view, or in a 3D view when this one can't show
// the wall side-on.
export async function startProfileEdit(id: string) {
  const w = app.doc.el(id);
  const g = w && app.regen.get<WallG>(id);
  if (w?.cat !== 'wall' || !g) { shell().toast('Select a wall to edit its outline.', 'warn'); return; }
  const v = shell().activeView as EditView | null;
  const here = v?.kind === '3d' || (v?.kind === 'section' && viewMap(v, g));
  if (!here) {
    const open3d = [...shell().controllers.values()].find((c) => c.kind === '3d');
    if (open3d) { shell().activateView(open3d.id); shell().win?.popupOf(open3d.id)?.focus(); }
    else {
      const v3 = [...app.doc.c.views.values()].find((x) => x.kind === '3d');
      if (v3) shell().openView(v3.id); else await app.commands.run('view3d');
    }
    if (v?.kind === 'section') shell().toast('This view does not see the wall side-on, so the outline opens in 3D.', 'info');
  }
  shell().setSelection([]);
  shell().setTool(new ProfileTool(id));
}

// ---------------------------------------------------------------- the tool
export class ProfileTool extends Tool {
  /** The selection window being dragged, in screen pixels. */
  declare box: { s0: number[]; s1: number[] } | null;
  /** The mapping the sketch was last painted with, for the selection window. */
  declare boxMap: ViewMap;
  /** The sketch's point under the pointer (u, z), or null. */
  declare pointer: Vec2 | null;
  /** The loop being drawn (Line, Rectangle), or null. */
  declare draft: Vec2[] | null;
  /** The corners being dragged: the point grabbed, where the drag started (u, z and screen px), each corner where it was, and whether it moved. */
  declare drag: { anchor: Vec2; start: Vec2; s0: number[]; orig: Map<string, Vec2>; moved: boolean } | null;
  /** The sketches Undo and Redo go back and forth through, as JSON. */
  declare future: string[];
  /** The wall's geometry when the edit started. */
  declare g: WallG;
  declare history: string[];
  /** The corner (its id) or 'edge' under the pointer, or null. */
  declare hover: string | null;
  declare label: string;
  declare mode: 'modify' | 'line' | 'rect';
  declare name: string;
  /** The 3D preview: the wall's parts with the sketch as its outline, for the sketch (key, as JSON). */
  declare pv: { key: string; parts: Part[] };
  /** The selected corners: 'o:3' (corner 3 of the outline) or 'h1:0' (corner 0 of opening 1). */
  declare sel: Set<string>;
  /** The sketch. */
  declare shape: ProfileShape;
  /** Where the point under the pointer snapped, or null. */
  declare snap: Snap | null;
  /** The wall's record when the edit started. */
  declare w: ElementRec;
  declare wallId: string;
  constructor(wallId: string) {
    super();
    this.name = 'profile';
    this.label = 'Edit Wall Outline';
    this.wallId = wallId;
    this.mode = 'modify';
    this.sel = new Set(); // "o:3" (outline corner 3) or "h1:0" (opening 1, corner 0)
    this.draft = null;
    this.pointer = null;
    this.history = [];
    this.future = [];
  }

  get isSketch() { return true; }
  wantsSnap() { return false; }

  start() {
    const w = app.doc.el(this.wallId);
    const g = w && app.regen.get<WallG>(this.wallId);
    if (!g) { this.exit(); return; }
    this.w = w;
    this.g = g;
    const cur = currentProfile(g, w);
    this.shape = { outer: cur.outer.map(round), holes: cur.holes.map((hl) => hl.map(round)) };
    this.status();
    this.views();
  }

  // Called when the tool ends (Finish, Cancel or another tool): drop the preview.
  finish() {
    app.scene3d.clearPreview();
    this.views();
  }

  views() { for (const c of shell().controllers.values()) c.schedule?.(true); }

  status(msg?: string) {
    const prompts = {
      modify: 'Edit Wall Outline: drag corners or edges on the wall (they snap to storeys, wall ends and openings). Double-click an edge to add a corner. Orbit and pan as usual.',
      line: this.draft?.length ? 'Click the next corner; click the first corner or press Enter to close the loop. Esc cancels the loop.' : 'Line: click the first corner of a loop. Inside the outline it becomes an opening; outside, it replaces the outline.',
      rect: this.draft?.length ? 'Click the opposite corner.' : 'Rectangle: click the first corner. Inside the outline it becomes an opening; outside, it replaces the outline.',
    };
    this.setPrompt(msg || prompts[this.mode]);
  }

  map(v: EditView | null | undefined) { return viewMap(v, this.g); }

  // ---------------------------------------------------------------- ribbon and options
  contextTab(): ContextTab {
    return {
      title: 'Selected: Walls > Edit Wall Outline',
      panels: [
        { title: 'Mode', items: [{ big: true, label: 'Finish', icon: 'finish', run: () => this.finishEdit() }, { big: true, label: 'Cancel', icon: 'cancel', run: () => this.cancelEdit() }] },
        { title: 'Draw', items: [
          { label: 'Select', icon: 'select', on: this.mode === 'modify', run: () => this.setMode('modify') },
          { label: 'Line', icon: 'line', on: this.mode === 'line', run: () => this.setMode('line') },
          { label: 'Rectangle', icon: 'rect', on: this.mode === 'rect', run: () => this.setMode('rect') },
        ] },
        { title: 'Shape', items: [[
          { label: 'Gable Top', icon: 'editprofile', run: () => this.preset('gable') },
          { label: 'Sloped Top', icon: 'editprofile', run: () => this.preset('slope') },
          { label: 'Rectangle', icon: 'resetprofile', run: () => this.preset('rect') },
        ]] },
        { title: 'Edit', items: [[
          { label: 'Delete Corners', icon: 'delete', run: () => this.deleteSel() },
          { label: 'Undo', icon: 'undo', run: () => this.undo() },
          { label: 'Redo', icon: 'redo', run: () => this.redo() },
        ]] },
      ],
    };
  }

  options() {
    const out: ToolOption[] = [opt.info(`Outline: ${app.doc.type(this.w?.typeId)?.name || 'Wall'}`)];
    if (this.sel.size === 1) {
      const id = [...this.sel][0];
      const v = this.vtx(id);
      if (v) {
        out.push(opt.len('Along wall:', v[0], (x: number) => this.setVertex(id, 0, x)));
        out.push(opt.len('Height:', v[1], (x: number) => this.setVertex(id, 1, x)));
      }
    }
    out.push(opt.sep());
    out.push(opt.button('✓ Finish', () => this.finishEdit(), { cls: 'ob-ok' }));
    out.push(opt.button('✗ Cancel', () => this.cancelEdit(), { cls: 'ob-cancel' }));
    return out;
  }

  setMode(m: 'modify' | 'line' | 'rect') {
    this.mode = m;
    this.draft = null;
    this.status();
    shell().refreshOptions();
    shell().refreshRibbon();
    this.views();
  }

  setVertex(id: string, i: number, x: number) {
    const v = this.vtx(id);
    if (!v || !Number.isFinite(x)) return;
    this.push();
    v[i] = Math.round(x * 10) / 10;
    this.changed();
  }

  // ---------------------------------------------------------------- shape access and history
  loops(): [string, Vec2[]][] { return [['o', this.shape.outer], ...this.shape.holes.map((hl, i): [string, Vec2[]] => [`h${i}`, hl])]; }
  loopOf(key: string): Vec2[] { return key === 'o' ? this.shape.outer : this.shape.holes[Number(key.slice(1))]; }
  vtx(id: string) { const [lk, i] = id.split(':'); return this.loopOf(lk)?.[Number(i)]; }

  push() {
    this.history.push(JSON.stringify(this.shape));
    if (this.history.length > 200) this.history.shift();
    this.future = [];
  }
  undo() {
    const s = this.history.pop();
    if (s === undefined) return;
    this.future.push(JSON.stringify(this.shape));
    this.shape = JSON.parse(s);
    this.sel.clear();
    this.changed();
  }
  redo() {
    const s = this.future.pop();
    if (s === undefined) return;
    this.history.push(JSON.stringify(this.shape));
    this.shape = JSON.parse(s);
    this.sel.clear();
    this.changed();
  }
  changed() { shell().refreshOptions(); this.views(); }

  // ---------------------------------------------------------------- operations
  deleteSel() {
    if (!this.sel.size) return;
    this.push();
    const byLoop = new Map<string, Set<number>>();
    for (const id of this.sel) { const [lk, i] = id.split(':'); entryIn(byLoop, lk, () => new Set()).add(Number(i)); }
    const holes: (Vec2[] | null)[] = [...this.shape.holes];
    for (const [lk, idx] of byLoop) {
      const loop = this.loopOf(lk).filter((_, i) => !idx.has(i));
      if (lk === 'o') {
        if (loop.length < 3) { this.history.pop(); shell().toast('The outline needs at least three corners.', 'warn'); return; }
        this.shape.outer = loop;
      } else holes[Number(lk.slice(1))] = loop.length >= 3 ? loop : null;
    }
    this.shape.holes = holes.filter(Boolean) as Vec2[][];
    this.sel.clear();
    this.changed();
  }

  // A closed loop from Line or Rectangle: an opening inside the outline, else the new outline.
  addLoop(pts: Vec2[]) {
    if (pts.length < 3 || Math.abs(G.polyArea(pts)) < 100) { shell().toast('That loop encloses no area.', 'warn'); return; }
    this.push();
    const inside = pts.every((p) => G.pointInPoly(p, this.shape.outer)) && !loopsCross(pts, this.shape.outer);
    if (inside) this.shape.holes.push(pts.map(round));
    else {
      this.shape.outer = pts.map(round);
      this.shape.holes = this.shape.holes.filter((hl) => hl.every((p) => G.pointInPoly(p, this.shape.outer)));
    }
    this.sel.clear();
    this.changed();
  }

  preset(kind: string) {
    this.push();
    const L = this.g.L;
    const top = Math.max(...this.shape.outer.map((p) => p[1]));
    const H = this.g.profiled || kind !== 'rect' ? Math.min(top, this.g.z1 - this.g.baseZ) : this.g.z1 - this.g.baseZ;
    if (kind === 'gable') this.shape.outer = [[0, 0], [L, 0], [L, H], [L / 2, H + Math.min(L / 4, 2500)], [0, H]].map(round);
    else if (kind === 'slope') this.shape.outer = [[0, 0], [L, 0], [L, H + Math.min(L / 6, 1500)], [0, H]].map(round);
    else this.shape.outer = [[0, 0], [L, 0], [L, H], [0, H]].map(round);
    this.shape.holes = this.shape.holes.filter((hl) => hl.every((p) => G.pointInPoly(p, this.shape.outer)));
    this.sel.clear();
    this.changed();
  }

  finishEdit() {
    if (this.draft?.length) { shell().toast('Close or cancel (Esc) the loop you are drawing first.', 'warn'); return; }
    const err = validateProfile(this.shape);
    if (err) { shell().toast(err, 'err'); this.status(err); return; }
    const outer = G.ccw(this.shape.outer).map(round);
    const holes = this.shape.holes.map((hl) => hl.map(round));
    const L = Math.round(10 * this.g.L) / 10;
    const H = this.g.z1 - this.g.baseZ;
    const near = (a: number, b: number) => Math.abs(a - b) < 0.5;
    const plain = !holes.length && outer.length === 4 && !this.g.topProfile && !this.g.profiled
      && outer.every(([u, z]) => (near(u, 0) || near(u, L)) && (near(z, 0) || near(z, H)));
    const id = this.wallId;
    app.doc.run('Edit Wall Outline', () => app.doc.setEl(id, { profile: plain ? undefined : { L, outer, holes } }));
    shell().setTool(null);
    shell().setSelection([id]);
  }

  cancelEdit() {
    const id = this.wallId;
    shell().setTool(null);
    shell().setSelection([id]);
  }

  escape() {
    if (this.draft) { this.draft = null; this.status(); this.views(); return true; }
    if (this.mode !== 'modify') { this.setMode('modify'); return true; }
    if (this.sel.size) { this.sel.clear(); shell().refreshOptions(); this.views(); }
    return true; // stay in edit mode; Finish or Cancel leaves it
  }

  onKey(ev: KeyboardEvent) {
    const ctrl = ev.ctrlKey || ev.metaKey;
    if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); this.deleteSel(); return true; }
    if (ctrl && ev.key.toLowerCase() === 'z') { ev.preventDefault(); this.undo(); return true; }
    if (ctrl && ev.key.toLowerCase() === 'y') { ev.preventDefault(); this.redo(); return true; }
    const d = this.draft;
    if (ev.key === 'Enter' && this.mode === 'line' && d && d.length >= 3) { ev.preventDefault(); this.draft = null; this.addLoop(d); this.status(); return true; }
    return false;
  }

  // ---------------------------------------------------------------- scene and overlay hooks
  // 3D views: ghost the model, hide the wall and show it built from the sketch.
  sceneOpts() {
    return { ghost: true, hideId: this.wallId, preview: this.preview() };
  }

  preview() {
    const key = JSON.stringify(this.shape);
    if (this.pv?.key === key) return this.pv;
    let parts: Part[] = [];
    try {
      const el = { ...this.w, profile: { L: this.g.L, outer: this.shape.outer, holes: this.shape.holes } };
      const g = app.regen.compute(el);
      if (g) parts = (partsFor(el, g, 'medium') ?? []).filter((p) => !p.empty);
    } catch (err) { console.warn('profile preview', err); }
    this.pv = { key, parts };
    return this.pv;
  }

  // Sections: the rest of the drawing is dimmed under the sketch.
  dimsBase(v: EditView) { return !!this.map(v); }

  // 3D view events (screen px)
  on3dDown(sx: number, sy: number, e: ModKeys, v: EditView) { const M = this.map(v); if (M) this.down(sx, sy, e, M); return true; }
  on3dMove(sx: number, sy: number, _e: ModKeys, v: EditView) { const M = this.map(v); if (M) this.move(sx, sy, M); }
  on3dUp(sx: number, sy: number) { this.up(sx, sy); }
  on3dDbl(sx: number, sy: number, _e: ModKeys, v: EditView) { const M = this.map(v); if (M) this.dbl(sx, sy, M); return true; }
  draw3d(ctx: CanvasRenderingContext2D, v: EditView) { const M = this.map(v); if (M) this.paint(ctx, M, false); }

  // Plan and section views
  onDown(ev: PointerInput, v: EditView) {
    const M = this.map(v);
    if (!M) { this.status('Edit the outline in a 3D view, or in an elevation or section that sees this wall side-on.'); return; }
    this.down(ev.sx, ev.sy, ev, M);
    v.schedule?.();
  }
  onMove(ev: PointerInput, v: EditView) { const M = this.map(v); if (M) { this.move(ev.sx, ev.sy, M); v.schedule?.(); } }
  onUp(ev: PointerInput, v: EditView) { this.up(ev.sx, ev.sy); v.schedule?.(); }
  onDbl(ev: PointerInput, v: EditView) { const M = this.map(v); if (M) this.dbl(ev.sx, ev.sy, M); }
  drawOverlay(g: OverlayGfx, v: EditView) {
    const M = this.map(v);
    if (!M) return;
    const ctx = g.ctx;
    ctx.save();
    ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
    this.paint(ctx, M, true);
    ctx.restore();
  }

  // ---------------------------------------------------------------- hit testing and snapping
  edgePts(M: ViewMap, a: PointLike, b: PointLike) {
    const n = this.g.arc ? Math.min(G.MOST_STEPS, Math.max(1, Math.ceil(Math.abs(b[0] - a[0]) / 250))) : 1;
    const out = [];
    for (let i = 0; i <= n; i++) out.push(M.S(G.lerp(a, b, i / n)));
    return out;
  }

  hitVertex(sx: number, sy: number, M: ViewMap): { id: string; d: number } | null {
    let best: { id: string; d: number } | null = null;
    for (const [lk, loop] of this.loops()) {
      loop.forEach((p, i) => {
        const d = G.dist(M.S(p), [sx, sy]);
        if (d <= HIT && (!best || d < best.d)) best = { id: `${lk}:${i}`, d };
      });
    }
    return best;
  }

  hitEdge(sx: number, sy: number, M: ViewMap): { lk: string; i: number; d: number; t: number } | null {
    let best: { lk: string; i: number; d: number; t: number } | null = null;
    for (const [lk, loop] of this.loops()) {
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i], b = loop[(i + 1) % loop.length];
        const pts = this.edgePts(M, a, b);
        for (let k = 1; k < pts.length; k++) {
          const pr = G.closestOnSeg([sx, sy], pts[k - 1], pts[k]);
          if (pr.d <= HIT - 2 && (!best || pr.d < best.d)) best = { lk, i, d: pr.d, t: (k - 1 + pr.t) / (pts.length - 1) };
        }
      }
    }
    return best;
  }

  refs() {
    const base = this.g.baseZ;
    const lv: { name: string; z: number }[] = app.doc.levels().map((l: LevelRec) => ({ name: l.name, z: l.elevation - base }));
    const ops = (this.g.openings || []).map((o) => ({ u0: o.u0, u1: o.u1, z0: o.z0 - base, z1: o.z1 - base }));
    return { lv, ops, ends: [0, this.g.L] };
  }

  // Snap (u, z): corners, then per-axis alignment with corners, levels, wall ends and
  // openings, then an increment that suits the zoom.
  snapPoint(p: PointLike, M: ViewMap, exclude: Set<string> = new Set()): Snap {
    const s0 = M.S(p);
    const su = M.S([p[0] + 100, p[1]]), sz = M.S([p[0], p[1] + 100]);
    const kU = Math.max(G.dist(su, s0) / 100, 1e-6), kZ = Math.max(G.dist(sz, s0) / 100, 1e-6);
    const verts: Vec2[] = [];
    for (const [lk, loop] of this.loops()) loop.forEach((q, i) => { if (!exclude.has(`${lk}:${i}`)) verts.push(q); });
    if (this.draft) verts.push(...this.draft);
    const { lv, ops, ends } = this.refs();
    for (const o of ops) verts.push([o.u0, o.z0], [o.u1, o.z0], [o.u1, o.z1], [o.u0, o.z1]);
    let best: { d: number; q: Vec2 } | null = null;
    for (const q of verts) { const d = G.dist(M.S(q), s0); if (d < HIT && (!best || d < best.d)) best = { d, q }; }
    if (best) return { p: [...best.q], kind: 'corner' };
    let u = p[0], z = p[1], ku: number | null = null, kz: number | null = null;
    let du = HIT / kU, dz = HIT / kZ;
    for (const x of [...ends, ...verts.map((q) => q[0])]) if (Math.abs(x - p[0]) < du) { du = Math.abs(x - p[0]); u = x; ku = x; }
    for (const y of [...lv.map((l) => l.z), ...verts.map((q) => q[1])]) if (Math.abs(y - p[1]) < dz) { dz = Math.abs(y - p[1]); z = y; kz = y; }
    const k = Math.min(kU, kZ);
    const step = [1, 5, 10, 50, 100, 500, 1000].find((s) => s * k >= 4) || 1000;
    if (ku == null) u = Math.round(u / step) * step;
    if (kz == null) z = Math.round(z / step) * step;
    return { p: [u, z], kind: ku != null && kz != null ? 'intersection' : ku != null || kz != null ? 'align' : 'increment', ku, kz };
  }

  // ---------------------------------------------------------------- input (screen px)
  down(sx: number, sy: number, e: ModKeys, M: ViewMap) {
    const raw = M.W(sx, sy);
    const add = e.shiftKey || e.ctrlKey || e.shift || e.ctrl;
    if (this.mode === 'line' || this.mode === 'rect') {
      if (!raw) return;
      const p = this.snapPoint(raw, M).p;
      if (!this.draft) { this.draft = [p]; this.status(); return; }
      if (this.mode === 'rect') {
        const a = this.draft[0];
        this.draft = null;
        if (Math.abs(p[0] - a[0]) < 1 || Math.abs(p[1] - a[1]) < 1) { shell().toast('The rectangle needs width and height.', 'warn'); this.status(); return; }
        this.addLoop([a, [p[0], a[1]], p, [a[0], p[1]]]);
        this.status();
        return;
      }
      if (this.draft.length >= 3 && G.dist(M.S(this.draft[0]), [sx, sy]) <= HIT + 2) { const d = this.draft; this.draft = null; this.addLoop(d); this.status(); return; }
      if (G.dist(p, this.draft[this.draft.length - 1]) > 0.5) this.draft.push(p);
      this.status();
      return;
    }
    const hv = this.hitVertex(sx, sy, M);
    const he = !hv && this.hitEdge(sx, sy, M);
    if (hv) {
      if (add) { if (this.sel.has(hv.id)) this.sel.delete(hv.id); else this.sel.add(hv.id); } else if (!this.sel.has(hv.id)) { this.sel.clear(); this.sel.add(hv.id); }
      this.startDrag(this.vtx(hv.id), raw, sx, sy);
    } else if (he) {
      const loop = this.loopOf(he.lk);
      if (!add) this.sel.clear();
      this.sel.add(`${he.lk}:${he.i}`);
      this.sel.add(`${he.lk}:${(he.i + 1) % loop.length}`);
      this.startDrag(G.lerp(loop[he.i], loop[(he.i + 1) % loop.length], he.t), raw, sx, sy);
    } else {
      if (!add) this.sel.clear();
      this.box = { s0: [sx, sy], s1: [sx, sy] };
    }
    shell().refreshOptions();
    this.views();
  }

  startDrag(anchor: PointLike, raw: Vec2 | null, sx: number, sy: number) {
    if (!raw) return;
    this.drag = { anchor: [...anchor], start: raw, s0: [sx, sy], orig: new Map([...this.sel].map((id): [string, Vec2] => [id, [...this.vtx(id)]])), moved: false };
  }

  move(sx: number, sy: number, M: ViewMap) {
    const raw = M.W(sx, sy);
    const D = this.drag;
    if (D) {
      if (!raw) return;
      if (!D.moved && G.dist(D.s0, [sx, sy]) < 3) return;
      if (!D.moved) { this.push(); D.moved = true; }
      const sn = this.snapPoint(G.add(D.anchor, G.sub(raw, D.start)), M, new Set(D.orig.keys()));
      const delta = G.sub(sn.p, D.anchor);
      for (const [id, p0] of D.orig) { const v = this.vtx(id); v[0] = Math.round((p0[0] + delta[0]) * 10) / 10; v[1] = Math.round((p0[1] + delta[1]) * 10) / 10; }
      this.snap = sn;
      this.pointer = sn.p;
      this.views();
      return;
    }
    if (this.box) { this.box.s1 = [sx, sy]; return; }
    if (this.mode !== 'modify') { this.snap = raw ? this.snapPoint(raw, M) : null; this.pointer = this.snap?.p || null; }
    else {
      this.snap = null;
      this.pointer = raw;
      this.hover = this.hitVertex(sx, sy, M)?.id || (this.hitEdge(sx, sy, M) ? 'edge' : null);
    }
    if (this.pointer) shell().setPrompt(`${this.prompt.split('  —  ')[0]}  —  along ${fmtLen(this.pointer[0])}, height ${fmtLen(this.pointer[1])}`);
  }

  up(sx: number, sy: number) {
    if (this.drag) { const moved = this.drag.moved; this.drag = null; this.snap = null; if (moved) this.changed(); return; }
    if (this.box) {
      const { s0, s1 } = this.box;
      this.box = null;
      const M = this.boxMap;
      if (M && G.dist(s0, s1) > 3) {
        const x0 = Math.min(s0[0], s1[0]), x1 = Math.max(s0[0], s1[0]), y0 = Math.min(s0[1], s1[1]), y1 = Math.max(s0[1], s1[1]);
        for (const [lk, loop] of this.loops()) loop.forEach((p, i) => { const q = M.S(p); if (q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1) this.sel.add(`${lk}:${i}`); });
      }
      void sx; void sy;
      shell().refreshOptions();
      this.views();
    }
  }

  dbl(sx: number, sy: number, M: ViewMap) {
    if (this.mode !== 'modify') return;
    const he = this.hitEdge(sx, sy, M);
    if (!he) return;
    const loop = this.loopOf(he.lk);
    const p = this.snapPoint(G.lerp(loop[he.i], loop[(he.i + 1) % loop.length], he.t), M).p;
    this.push();
    loop.splice(he.i + 1, 0, round(p));
    this.sel.clear();
    this.sel.add(`${he.lk}:${he.i + 1}`);
    this.changed();
  }

  // ---------------------------------------------------------------- drawing (CSS px)
  paint(ctx: CanvasRenderingContext2D, M: ViewMap, fill: boolean) {
    this.boxMap = M;
    const { lv, ends } = this.refs();
    const zs = this.shape.outer.map((p) => p[1]);
    const zMin = Math.min(0, ...zs), zMax = Math.max(...zs);
    ctx.save();
    ctx.font = '11px "Segoe UI", Arial, sans-serif';
    // references: levels near the wall and its ends
    ctx.strokeStyle = REF;
    ctx.fillStyle = REF;
    ctx.lineWidth = 1;
    ctx.setLineDash([8, 4, 2, 4]);
    for (const l of lv) {
      if (l.z < zMin - 3000 || l.z > zMax + 3000) continue;
      const pts = this.edgePts(M, [-600, l.z], [this.g.L + 600, l.z]);
      ctx.beginPath(); pts.forEach((q, i) => { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.stroke();
      const e = pts[pts.length - 1];
      ctx.fillText(l.name, e[0] + 4, e[1] + 4);
    }
    ctx.setLineDash([4, 4]);
    for (const u of ends) { const a = M.S([u, zMin - 400]), b = M.S([u, zMax + 400]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
    ctx.setLineDash([]);
    // in 2D views the new shape is filled; 3D shows the wall itself
    if (fill) {
      ctx.beginPath();
      for (const [, loop] of this.loops()) {
        loop.forEach((p, i) => { const q = M.S(p); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
        ctx.closePath();
      }
      ctx.fillStyle = 'rgba(194, 24, 122, 0.12)';
      ctx.fill('evenodd');
    }
    // the sketch
    ctx.lineWidth = 2.2;
    let lenEdge: [Vec2, Vec2] | null = null;
    for (const [lk, loop] of this.loops()) {
      for (let i = 0; i < loop.length; i++) {
        const j = (i + 1) % loop.length;
        const on = this.sel.has(`${lk}:${i}`) && this.sel.has(`${lk}:${j}`);
        if (on && this.sel.size === 2) lenEdge = [loop[i], loop[j]];
        ctx.strokeStyle = on ? SEL : SKETCH;
        const pts = this.edgePts(M, loop[i], loop[j]);
        ctx.beginPath(); pts.forEach((q, k) => { if (k) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.stroke();
      }
    }
    for (const [lk, loop] of this.loops()) {
      loop.forEach((p, i) => {
        const q = M.S(p);
        const on = this.sel.has(`${lk}:${i}`);
        ctx.fillStyle = on ? SEL : '#ffffff';
        ctx.strokeStyle = on || this.hover === `${lk}:${i}` ? SEL : SKETCH;
        ctx.lineWidth = 1.5;
        ctx.fillRect(q[0] - 4, q[1] - 4, 8, 8);
        ctx.strokeRect(q[0] - 4, q[1] - 4, 8, 8);
      });
    }
    if (lenEdge) this.lenLabel(ctx, M, lenEdge[0], lenEdge[1]);
    // loop being drawn
    if (this.draft?.length) {
      ctx.strokeStyle = SKETCH;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 3]);
      const at = this.pointer;
      const pts = this.mode === 'rect' && at
        ? [this.draft[0], [at[0], this.draft[0][1]], at, [this.draft[0][0], at[1]], this.draft[0]]
        : [...this.draft, ...(at ? [at] : [])];
      ctx.beginPath();
      for (let i = 1; i < pts.length; i++) { const seg = this.edgePts(M, pts[i - 1], pts[i]); seg.forEach((q, k) => { if (k || i > 1) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); }
      if (pts.length === 1) { const q = M.S(pts[0]); ctx.moveTo(q[0], q[1]); }
      ctx.stroke();
      ctx.setLineDash([]);
      if (at && this.mode === 'line') this.lenLabel(ctx, M, this.draft[this.draft.length - 1], at);
    }
    // snap feedback
    if (this.snap && (this.mode !== 'modify' || this.drag?.moved)) {
      const q = M.S(this.snap.p);
      ctx.strokeStyle = SEL;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      if (this.snap.ku != null) { const a = M.S([this.snap.ku, zMin - 600]), b = M.S([this.snap.ku, zMax + 600]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
      if (this.snap.kz != null) { const pts = this.edgePts(M, [-600, this.snap.kz], [this.g.L + 600, this.snap.kz]); ctx.beginPath(); pts.forEach((s, k) => { if (k) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); }); ctx.stroke(); }
      ctx.setLineDash([]);
      ctx.lineWidth = 1.5;
      if (this.snap.kind === 'corner') ctx.strokeRect(q[0] - 6, q[1] - 6, 12, 12);
      else { ctx.beginPath(); ctx.moveTo(q[0] - 6, q[1] - 6); ctx.lineTo(q[0] + 6, q[1] + 6); ctx.moveTo(q[0] + 6, q[1] - 6); ctx.lineTo(q[0] - 6, q[1] + 6); ctx.stroke(); }
    }
    if (this.box) {
      const { s0, s1 } = this.box;
      ctx.strokeStyle = SEL;
      ctx.fillStyle = 'rgba(31, 111, 229, 0.08)';
      ctx.lineWidth = 1;
      ctx.fillRect(s0[0], s0[1], s1[0] - s0[0], s1[1] - s0[1]);
      ctx.strokeRect(s0[0], s0[1], s1[0] - s0[0], s1[1] - s0[1]);
    }
    ctx.restore();
  }

  lenLabel(ctx: CanvasRenderingContext2D, M: ViewMap, a: PointLike, b: PointLike) {
    const L = G.dist(a, b);
    if (L < 1) return;
    const m = M.S(G.mid(a, b));
    const txt = fmtLen(L);
    const w = ctx.measureText(txt).width + 8;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = SEL;
    ctx.lineWidth = 1;
    ctx.fillRect(m[0] - w / 2, m[1] - 18, w, 15);
    ctx.strokeRect(m[0] - w / 2, m[1] - 18, w, 15);
    ctx.fillStyle = SEL;
    ctx.fillText(txt, m[0] - w / 2 + 4, m[1] - 7);
  }
}
