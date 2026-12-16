// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Roof by Profile and Roof on Face tools (./forms.js). A profile is drawn in a section or
// elevation (in a plan, a reference line picked opens a section along it); faces are picked on
// masses and objects in 3D.
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { CATS, sectionView, hasEnds } from '../../src/plugin/model.js';
import { Tool, opt, levelOptions } from '../../src/tools/tool.js';
import { fmtLen } from '../../src/core/units.js';
import { offsetLine, profileLine, elementTriangles, faceRegion, upNormal, packTris, unpackTris, currentFace } from './forms.js';
import { shell } from '../../src/plugin/ui.js';
import type { PointLike, Vec2 } from '../../src/core/geom.js';
import type { Layer } from '../../src/plugin/geometry.js';
import type { ElementRecord } from '../../src/plugin-api/declared.js';
import type { PointerInput, ToolOption, ToolView } from '../../src/plugin-api/tools.js';
import type { OverlayGfx, View3dController, ViewController } from '../../src/plugin/tools.js';
import type { SectionGeometry } from '../../src/plugin/views.js';
import type { FaceRecord, Tri3 } from './forms.js';

declare module '../../src/ctx.js' {
  interface ToolMemory {
    /** Roof by Profile: Runs from / to (mm) and the side of the line the build-up is on, as last set. */
    roofProfile?: { depth0?: number; depth1?: number; side?: string };
  }
}

/** A face picked for a roof on faces: the element it is on, its normal, the point picked and its triangles now. */
interface PickedFace { host: string; n: number[]; p: number[]; region: Tri3[]; error?: undefined }

const AMBER = '#e0731c';
const BLUE = '#1f6fe5';
const HIT = 8;
const r1 = (v: number) => Math.round(v * 10) / 10;

const roofType = () => shell().toolType?.('roof') || app.doc.defaultType('roof')?.id;
const typeThk = (tid: string | undefined) => (app.doc.type(tid)?.layers || []).reduce((s: number, l: Layer) => s + l.thk, 0) || 150;
// the storey a roof goes on: the highest one at or below z, else the lowest
function storeyFor(z: number) {
  const lv = app.doc.levels();
  return ([...lv].reverse().find((l) => l.elevation <= z + 1) || lv[0])?.id;
}

// ---------------------------------------------------------------- Roof by Profile
export function startRoofByProfile() {
  const v = shell().activeView;
  if (v?.kind !== 'section' && v?.kind !== 'plan') { shell().toast('Draw a roof by profile in a section or elevation, or pick a reference line in a plan.', 'warn'); return; }
  shell().setTool(new RoofProfileTool());
}

// Open the selected roof's profile in a section along its line (one that is open, or a new one).
export function editRoofProfile() {
  const id = [...app.selection].find((x) => app.doc.el(x)?.form === 'profile') || null;
  const el = id && app.doc.el(id);
  const start = el ? el.a : undefined;
  if (!el || !start) { shell().toast('Select a roof made by profile.', 'warn'); return; }
  const parallel = (geo: SectionGeometry | null | undefined) => geo && Math.abs(G.dot(G.norm(el.d as number[]), geo.d)) > 0.999;
  const here = shell().activeView;
  if (!(here?.kind === 'section' && parallel(here.geometry?.()))) {
    const open = [...shell().controllers.values()].find((c) => c.kind === 'section' && parallel(c.geometry?.()));
    if (open) shell().activateView(open.id);
    else {
      const b = G.add(start, G.mul(G.norm(el.d as number[]), Math.max(1000, ...(el.pts || []).map((p: Vec2) => p[0] + 1000))));
      let vid: string | undefined;
      const depth = Math.max(8000, Math.abs(Number(el.depth1) || 6000) + 2000);
      app.doc.run('New Section', () => { vid = app.doc.add('views', sectionView(app.doc, start, b, `Roof Profile ${app.doc.c.views.size}`, { depth })).id; });
      if (vid) shell().openView(vid);
    }
  }
  shell().setSelection([]);
  shell().setTool(new RoofProfileTool(id));
}

export class RoofProfileTool extends Tool {
  /** Where the roof runs from and to, square to the view (mm). */
  declare depth0: number;
  declare depth1: number;
  /** The point being dragged, or null. */
  declare drag: { i: number } | null;
  /** The roof whose profile this edits, or null for a new roof. */
  declare editId: string | null;
  declare label: string;
  /** The storey the roof goes on ('' for the one below the line). */
  declare levelId: string;
  declare name: string;
  /** The profile's points, in the view: [u, z]. */
  declare pts: Vec2[];
  /** The point picked to edit, or -1. */
  declare selPt: number;
  /** 'up' (the build-up above the line) or 'down'. */
  declare side: string;
  declare typeCat: string;
  /** Whether Runs from / to were set by hand. */
  declare userDepth: boolean;
  constructor(editId: string | null = null) {
    super();
    this.name = 'roofProfile';
    this.label = editId ? 'Edit Roof Profile' : 'Roof by Profile';
    this.typeCat = 'roof';
    this.editId = editId;
    const m = app.toolMemory?.roofProfile || {};
    this.depth0 = m.depth0 ?? 0;
    this.depth1 = m.depth1 ?? 6000;
    // until Runs from / to are set by hand, a new roof runs across the building (fitDepth)
    this.userDepth = m.depth0 != null || m.depth1 != null;
    this.side = m.side || 'up';
    this.levelId = '';
    this.pts = []; // in the view: [u, z]
    this.selPt = -1;
    this.drag = null;
  }

  wantsSnap(v?: ToolView) { return v?.kind === 'section' && !this.drag; }
  remember() { if (app.toolMemory) app.toolMemory.roofProfile = { depth0: this.depth0, depth1: this.depth1, side: this.side }; }

  // the active section's line, and how the roof's own line maps to it
  geo(v: ViewController | null | undefined = this.view) { return v?.kind === 'section' ? v.geometry?.() : null; }
  // (a: the roof's start; a roof without one is not edited)
  toView(geo: SectionGeometry, el: ElementRecord, a: Vec2, [u, z]: Vec2): Vec2 {
    return [G.dot(G.sub(G.add(a, G.mul(G.norm(el.d as number[]), u)), geo.a), geo.d), z];
  }
  fromView(geo: SectionGeometry, el: ElementRecord, a: Vec2, [u, z]: Vec2): Vec2 {
    return [G.dot(G.sub(G.add(geo.a, G.mul(geo.d, u)), a), G.norm(el.d as number[])), z];
  }

  start() {
    const v = this.view;
    if (this.editId) {
      const el = app.doc.el(this.editId);
      const geo = this.geo(v);
      const a = el?.a;
      if (!el || !geo || !a) { shell().toast('Open a section along the roof to edit its profile.', 'warn'); this.exit(); return; }
      const zb = app.doc.elev(el.levelId) + (el.baseOffset || 0);
      this.pts = (el.pts || []).map(([u, z]: Vec2) => this.toView(geo, el, a, [u, zb + z]));
      const d1 = Number(el.depth1);
      this.depth0 = Number(el.depth0) || 0; this.depth1 = Number.isFinite(d1) ? d1 : 6000; this.side = (el.side as string | undefined) || 'up';
      this.levelId = el.levelId ?? '';
      this.setPrompt('Edit Roof Profile: drag a point, double-click a segment to add one, Delete removes the picked point. Enter or Finish saves.');
      return;
    }
    if (v?.kind === 'plan') { this.setPrompt('Roof by Profile: pick a reference line; a section along it opens to draw the profile in.'); return; }
    this.prompt0();
  }
  prompt0() { this.setPrompt(this.pts.length ? 'Click the next point of the profile; Enter or double-click finishes, Backspace takes the last point back.' : 'Roof by Profile: click the first point of the roof\'s profile line in this section or elevation.'); }

  escape() {
    if (this.drag) { this.drag = null; return true; }
    if (!this.editId && this.pts.length) { this.pts = []; this.prompt0(); this.redraw(); return true; }
    return false;
  }

  contextTab() {
    return {
      title: this.editId ? 'Selected: Roofs by Profile > Edit Roof Profile' : 'Placing: Roof by Profile',
      panels: [
        { title: 'Mode', items: [{ big: true, label: 'Finish', icon: 'finish', run: () => this.finishLine() }, { big: true, label: 'Cancel', icon: 'cancel', run: () => this.cancel() }] },
        { title: 'Properties', items: [{ big: true, label: 'Type Settings', icon: 'typeprops', run: () => app.commands.run('typeProps') }] },
      ],
    };
  }

  options() {
    const out: ToolOption[] = [
      opt.len('Runs from:', this.depth0, (x: number) => { this.depth0 = x; this.userDepth = true; this.remember(); }),
      opt.len('to:', this.depth1, (x: number) => { this.depth1 = x; this.userDepth = true; this.remember(); }),
      opt.select('Build-up:', this.side, [['up', 'Above the line'], ['down', 'Below the line']], (x: string) => { this.side = x; this.remember(); this.redraw(); }),
      opt.select('Storey:', this.levelId || '', levelOptions('Below the line'), (x: string) => { this.levelId = x; }),
    ];
    if (this.editId && this.selPt >= 0 && this.pts[this.selPt]) {
      const p = this.pts[this.selPt];
      out.push(opt.len('Height:', p[1], (x: number) => { p[1] = x; this.redraw(); }));
    }
    out.push(opt.sep(), opt.button('✓ Finish', () => this.finishLine(), { cls: 'ob-ok' }), opt.button('✗ Cancel', () => this.cancel(), { cls: 'ob-cancel' }));
    return out;
  }

  cancel() { const id = this.editId; shell().setTool(null); if (id) shell().setSelection([id]); }

  // ---------------------------------------------------------------- input
  hitPt(v: ViewController, sx: number, sy: number) {
    let best = -1, bd = HIT;
    this.pts.forEach((p, i) => { const s = v.toScreen(p); const d = G.dist(s, [sx, sy]); if (d <= bd) { bd = d; best = i; } });
    return best;
  }

  onDown(e: PointerInput, v: ViewController) {
    if (e.button !== 0) return;
    if (v.kind === 'plan') { this.pickReference(e, v); return; }
    if (v.kind !== 'section') return;
    if (this.editId) {
      const i = this.hitPt(v, e.sx, e.sy);
      this.selPt = i;
      if (i >= 0) this.drag = { i };
      shell().refreshOptions?.();
      this.redraw();
      return;
    }
    const p = e.p;
    if (this.pts.length && G.dist(this.pts[this.pts.length - 1], p) * v.k < 3) return;
    this.pts.push([r1(p[0]), r1(p[1])]);
    this.prompt0();
    this.redraw();
  }
  onMove(e: PointerInput) { if (this.drag) { this.pts[this.drag.i] = [r1(e.p[0]), r1(e.p[1])]; } this.redraw(); }
  onUp() { if (this.drag) { this.drag = null; shell().refreshOptions?.(); } }
  onDbl(e: PointerInput, v: ViewController) {
    if (v.kind !== 'section') return;
    if (!this.editId) { this.finishLine(); return; }
    // a point added on the segment double-clicked
    for (let i = 0; i + 1 < this.pts.length; i++) {
      const pr = G.closestOnSeg([e.sx, e.sy], v.toScreen(this.pts[i]), v.toScreen(this.pts[i + 1]));
      if (pr.d <= HIT) { this.pts.splice(i + 1, 0, G.lerp(this.pts[i], this.pts[i + 1], pr.t).map(r1) as Vec2); this.selPt = i + 1; this.redraw(); return; }
    }
  }
  onKey(ev: KeyboardEvent) {
    if (ev.key === 'Enter') { ev.preventDefault(); this.finishLine(); return true; }
    if (ev.key === 'Backspace' && !this.editId && this.pts.length) { ev.preventDefault(); this.pts.pop(); this.prompt0(); this.redraw(); return true; }
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && this.editId && this.selPt >= 0) {
      ev.preventDefault();
      if (this.pts.length <= 2) { shell().toast('A profile needs two points at least.', 'warn'); return true; }
      this.pts.splice(this.selPt, 1); this.selPt = -1; this.redraw(); return true;
    }
    return false;
  }

  // a plan: a reference line picked opens a section along it
  pickReference(e: PointerInput, v: ViewController) {
    const near = app.doc.byCat('refplane').filter(hasEnds).map((r) => ({ r, d: G.distToSeg(e.raw || e.p, r.a, r.b) }))
      .sort((a: { d: number }, b: { d: number }) => a.d - b.d)[0];
    if (!near || near.d * v.k > 1.5 * HIT) { shell().toast('Pick a reference line (Grids > Guides > Reference Line), or open a section or elevation.', 'warn'); return; }
    const { r } = near;
    let vid: string | undefined;
    const title = `Roof Profile${r.name ? ` ${r.name}` : ''}`;
    app.doc.run('New Section', () => { vid = app.doc.add('views', sectionView(app.doc, r.a, r.b, title, { depth: 30000 })).id; });
    if (vid) shell().openView(vid);
    this.prompt0();
    shell().toast('A section along the reference line is open: draw the roof\'s profile in it.', 'info');
  }

  // A new roof's depth when Runs from / to were not set by hand: across the building's walls,
  // slabs, roofs and columns, measured along the view (an elevation's line stands outside the
  // building, so a roof starting on it would sit in front of the building).
  fitDepth(geo: SectionGeometry) {
    const look = geo.look;
    if (!look) return;
    let lo = Infinity, hi = -Infinity;
    for (const e of app.doc.elements()) {
      if (!['wall', 'floor', 'roof', 'column', 'acolumn'].includes(e.cat)) continue;
      const b = app.regen.get(e.id)?.bbox;
      if (!b) continue;
      for (const p of [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]]) {
        const w = G.dot(G.sub(p, geo.a), look);
        lo = Math.min(lo, w); hi = Math.max(hi, w);
      }
    }
    if (!(hi - lo > 100)) return;
    this.depth0 = r1(lo);
    this.depth1 = r1(hi);
  }

  // ---------------------------------------------------------------- finish
  finishLine() {
    const v = this.view;
    const geo = this.geo(v);
    if (!geo) { shell().toast('Draw the profile in a section or elevation.', 'warn'); return; }
    if (!this.editId && !this.userDepth) this.fitDepth(geo);
    const pts = this.pts.filter((p, i, a) => !i || G.dist(p, a[i - 1]) > 1);
    if (pts.length < 2) { shell().toast('Click two points at least.', 'warn'); return; }
    if (Math.abs(pts[pts.length - 1][0] - pts[0][0]) < 10) { shell().toast('The profile has to run along the view, not only up and down.', 'warn'); return; }
    if (Math.abs(this.depth1 - this.depth0) < 10) { shell().toast('Runs from and to need to be apart: the roof needs some depth.', 'warn'); return; }
    const zMin = Math.min(...pts.map((p) => p[1]));
    const levelId = this.levelId || storeyFor(zMin);
    const zb = app.doc.elev(levelId);
    if (this.editId) {
      const el = app.doc.el(this.editId), a = el?.a;
      if (!el || !a) { shell().setTool(null); return; }
      const zb2 = app.doc.elev(this.levelId || el.levelId) + (el.baseOffset || 0);
      const own = pts.map((p) => this.fromView(geo, el, a, p)).map(([u, z]) => [r1(u), r1(z - zb2)]);
      app.doc.run('Edit Roof Profile', () => app.doc.setEl(el.id, { pts: own, levelId: this.levelId || el.levelId, depth0: this.depth0, depth1: this.depth1, side: this.side === 'down' ? 'down' : undefined }));
      const id = el.id;
      shell().setTool(null);
      shell().setSelection([id]);
      return;
    }
    let id: string | undefined;
    app.doc.run('Roof by Profile', () => {
      id = app.doc.addEl({
        cat: 'roof', form: 'profile', typeId: roofType(), levelId, baseOffset: 0, a: geo.a.map(r1), d: geo.d,
        pts: pts.map(([u, z]) => [r1(u), r1(z - zb)]), depth0: this.depth0, depth1: this.depth1, ...(this.side === 'down' ? { side: 'down' } : {}),
      }).id;
    });
    const g = id ? app.regen.get(id) : undefined;
    if (!g) { app.doc.undo(); shell().toast('That profile does not make a roof: check its points and its depth.', 'err'); return; }
    this.pts = [];
    this.prompt0();
    shell().setPrompt(`Roof by Profile placed (${fmtLen(Math.abs(this.depth1 - this.depth0))} deep). Draw another, or Esc.`);
    this.redraw();
  }

  // ---------------------------------------------------------------- drawing (view coordinates)
  drawOverlay(g: OverlayGfx, v: ViewController) {
    if (v.kind !== 'section') return;
    const pts: PointLike[] = [...this.pts];
    if (!this.editId && v.cursor && pts.length) pts.push(v.cursor);
    if (!pts.length) return;
    for (let i = 1; i < pts.length; i++) g.line(pts[i - 1], pts[i], { w: 2, color: AMBER });
    // the build-up's other face, dashed
    const ordered = pts.length >= 2 && pts[pts.length - 1][0] < pts[0][0] ? [...pts].reverse() : pts;
    if (ordered.length >= 2 && ordered.every((p, i) => !i || G.dist(p, ordered[i - 1]) > 1)) {
      const T = typeThk(roofType()) * (this.side === 'down' ? -1 : 1);
      const off = offsetLine(ordered, T);
      for (let i = 1; i < off.length; i += 1) g.line(off[i - 1], off[i], { w: 1, dash: [5, 3], color: AMBER });
    }
    for (const [i, p] of this.pts.entries()) g.circle(p, 4 / v.k, { w: i === this.selPt ? 2.5 : 1.2, color: i === this.selPt ? BLUE : AMBER });
    const last = this.pts[this.pts.length - 1];
    if (!this.editId && last && v.cursor && G.dist(last, v.cursor) > 1) g.tempDim(last, v.cursor, fmtLen(G.dist(last, v.cursor)), { offset: 18 });
  }
}

// ---------------------------------------------------------------- Roof on Face

export async function startRoofOnFace(editId: string | null = null) {
  if (shell().activeView?.kind !== '3d') {
    const open3d = [...shell().controllers.values()].find((c) => c.kind === '3d');
    if (open3d) shell().activateView(open3d.id);
    else { const v3 = [...app.doc.c.views.values()].find((x) => x.kind === '3d'); if (v3) shell().openView(v3.id); else await app.commands.run('view3d'); }
  }
  shell().setTool(new RoofFaceTool(editId));
}

export function editRoofFaces() {
  const id = [...app.selection].find((x) => app.doc.el(x)?.form === 'face');
  if (!id) { shell().toast('Select a roof made on faces.', 'warn'); return; }
  startRoofOnFace(id);
}

export class RoofFaceTool extends Tool {
  /** The triangles of the elements faces were picked on, by id. */
  declare cache: Map<string, Tri3[]>;
  /** The roof whose faces this picks again, or null for a new roof. */
  declare editId: string | null;
  /** The faces picked. */
  declare faces: PickedFace[];
  /** The face under the pointer, or null. */
  declare hover: PickedFace | null;
  declare label: string;
  declare name: string;
  declare typeCat: string;
  constructor(editId: string | null = null) {
    super();
    this.name = 'roofFace';
    this.label = editId ? 'Pick Faces Again' : 'Roof on Face';
    this.typeCat = 'roof';
    this.editId = editId;
    this.faces = []; // { host, n, p, tris, region }
    this.hover = null;
    this.cache = new Map();
  }

  start() {
    if (this.editId) {
      const el = app.doc.el(this.editId);
      const tris = (id: string) => this.trisOf(id);
      this.faces = (el?.faces || []).map((f: FaceRecord) => ({ ...f, region: currentFace(app.regen, f, tris).tris }) as PickedFace);
    }
    this.setPrompt('Roof on Face: click the faces of masses or custom objects the roof goes on (click one again to leave it out), then Create Roof or Enter.');
  }
  finish() { this.views(); }
  views() { for (const c of shell().controllers.values()) c.schedule?.(true); }
  trisOf(id: string) {
    const had = this.cache.get(id);
    if (had) return had;
    const tris = elementTriangles(app.regen, id);
    this.cache.set(id, tris);
    return tris;
  }

  escape() { if (this.faces.length && !this.editId) { this.faces = []; this.views(); shell().refreshOptions?.(); return true; } return false; }

  contextTab() {
    return {
      title: this.editId ? 'Selected: Roofs on Faces > Pick Faces Again' : 'Placing: Roof on Face',
      panels: [
        { title: 'Mode', items: [{ big: true, label: this.editId ? 'Finish' : 'Create Roof', icon: 'finish', run: () => this.create() }, { big: true, label: 'Cancel', icon: 'cancel', run: () => { const id = this.editId; shell().setTool(null); if (id) shell().setSelection([id]); } }] },
        { title: 'Properties', items: [{ big: true, label: 'Type Settings', icon: 'typeprops', run: () => app.commands.run('typeProps') }] },
      ],
    };
  }

  options() {
    return [
      opt.info(`${this.faces.length} face${this.faces.length === 1 ? '' : 's'} picked`),
      opt.button('Clear', () => { this.faces = []; this.views(); shell().refreshOptions?.(); }),
      opt.sep(),
      opt.button(this.editId ? '✓ Finish' : '✓ Create Roof', () => this.create(), { cls: 'ob-ok' }),
    ];
  }

  onKey(ev: KeyboardEvent) { if (ev.key === 'Enter') { ev.preventDefault(); this.create(); return true; } return false; }

  // the face under the pointer: { host, n, p, region } or a message
  faceAt(v: View3dController, sx: number, sy: number): PickedFace | { error: string } | null {
    const h = v.pick?.(sx, sy);
    if (!h) return null;
    const id = h.object.userData.id;
    const el = app.doc.el(id);
    if (!el || !CATS[el.cat]?.faceHost) return { error: 'A roof on a face goes on a mass, a custom object or a generic object.' };
    const pos = h.object.geometry?.attributes?.position?.array;
    const i = h.faceIndex * 9;
    if (!pos || !(i + 8 < pos.length)) return null;
    const tri = [[pos[i], pos[i + 1], pos[i + 2]], [pos[i + 3], pos[i + 4], pos[i + 5]], [pos[i + 6], pos[i + 7], pos[i + 8]]];
    const n = upNormal(tri);
    if (!n || n[2] < 0.1) return { error: 'Pick a face that looks up: a top or a sloping face.' };
    const p = [h.point.x * 1000, h.point.y * 1000, h.point.z * 1000];
    const region = faceRegion(this.trisOf(id), n, p);
    if (!region.length) return null;
    return { host: id, n: n.map((x) => Math.round(x * 1e5) / 1e5), p: p.map(r1), region };
  }

  same(a: PickedFace, b: PickedFace) { return a.host === b.host && Math.abs(a.n[0] - b.n[0]) + Math.abs(a.n[1] - b.n[1]) + Math.abs(a.n[2] - b.n[2]) < 0.01 && faceRegion(a.region, a.n, b.p).length > 0 && a.region.some((t) => t.every((q) => b.region.some((s) => s.some((r) => Math.abs(r[0] - q[0]) + Math.abs(r[1] - q[1]) + Math.abs(r[2] - q[2]) < 1)))); }

  on3dDown(sx: number, sy: number, e: MouseEvent, v: View3dController) {
    if (e.button !== 0) return false;
    const f = this.faceAt(v, sx, sy);
    if (!f) return true;
    if (f.error) { shell().toast(f.error, 'warn'); return true; }
    const k = this.faces.findIndex((q) => this.same(q, f as PickedFace));
    if (k >= 0) this.faces.splice(k, 1); else this.faces.push(f as PickedFace);
    shell().refreshOptions?.();
    this.views();
    return true;
  }
  on3dMove(sx: number, sy: number, _e: MouseEvent, v: View3dController) {
    const f = this.faceAt(v, sx, sy);
    this.hover = f && !f.error ? f as PickedFace : null;
  }
  on3dUp() {}

  draw3d(ctx: CanvasRenderingContext2D, v: View3dController) {
    ctx.save();
    ctx.setTransform(v.dpr || 1, 0, 0, v.dpr || 1, 0, 0);
    const outline = (region: Tri3[], color: string, w: number) => {
      const key = (p: number[]) => p.map((x) => Math.round(x * 2)).join(',');
      const use = new Map<string, number>();
      for (const t of region) for (let i = 0; i < 3; i += 1) { const a = t[i], b = t[(i + 1) % 3]; const k = [key(a), key(b)].sort().join('|'); use.set(k, (use.get(k) || 0) + 1); }
      ctx.strokeStyle = color; ctx.lineWidth = w;
      ctx.beginPath();
      for (const t of region) for (let i = 0; i < 3; i++) {
        const a = t[i], b = t[(i + 1) % 3];
        if (use.get([key(a), key(b)].sort().join('|')) !== 1) continue;
        const s = v.project(a), q = v.project(b);
        ctx.moveTo(s[0], s[1]); ctx.lineTo(q[0], q[1]);
      }
      ctx.stroke();
    };
    for (const f of this.faces) outline(f.region, AMBER, 3);
    if (this.hover) outline(this.hover.region, BLUE, 2);
    ctx.restore();
  }

  create() {
    if (!this.faces.length) { shell().toast('Click the faces the roof goes on first.', 'warn'); return; }
    const faces = this.faces.map((f) => ({ host: f.host, n: f.n, p: f.p, tris: packTris(f.region) }));
    const zMin = Math.min(...this.faces.flatMap((f) => f.region.flatMap((t) => t.map((q) => q[2]))));
    let id = this.editId;
    const edited = id;
    if (edited) app.doc.run('Pick Faces Again', () => app.doc.setEl(edited, { faces }));
    else app.doc.run('Roof on Face', () => { id = app.doc.addEl({ cat: 'roof', form: 'face', typeId: roofType(), levelId: storeyFor(zMin), baseOffset: 0, faces }).id; });
    shell().setTool(null);
    shell().setSelection(id ? [id] : []);
    shell().setPrompt(`Roof on Face: ${faces.length} face${faces.length === 1 ? '' : 's'}.`);
  }
}

// exported for tests: the roof's line as the view draws it
export { profileLine, unpackTris };
