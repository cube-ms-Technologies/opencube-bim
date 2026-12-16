// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Edge Profile tool: click edges of slabs in a plan or 3D view, then Finish; each slab's picked
// edges get one Edge Profile swept along them (./edgeProfile.js). Started with an Edge Profile's
// id it is Pick Edges Again. In a 3D view the edge under the pointer lights up where the profile
// would go (dashed when a wall or beam stands in front of it), whether the pointer is on the
// slab's side, its top or bottom line.
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { entryIn } from '../../src/plugin/model.js';
import { Tool, opt } from '../../src/plugin/tools.js';
import { EDGE_AT, edgeIndex, edgeRef } from './edgeProfile.js';
import { ensureEnvelopeKit } from '../profiles/profiles.js';
import { shell } from '../../src/plugin/ui.js';
import type { ElementRecord } from '../../src/plugin-api/declared.js';
import type { ContextTab, PointerInput } from '../../src/plugin-api/tools.js';
import type { OverlayGfx, ViewController } from '../../src/plugin/tools.js';
import type { View3D } from '../../src/views/view3d.js';
import type { PointLike } from '../../src/core/geom.js';
import type { SlabGeo } from './geom.js';
import type { Vector3 } from 'three';

declare module '../../src/ctx.js' {
  interface ToolMemory {
    /** Edge Profile: the edge it follows, as last chosen ('type', 'top' or 'bottom'). */
    edgeProfile?: { at: string };
  }
}

/** A slab edge picked, or under the pointer: the slab, its loop (-1: the outline), the edge's index, how far the pointer is (px), and (3D) whether it is in sight. */
interface EdgeHit { slab: string; loop: number; i: number; d: number; seen?: boolean }
/** A slab edge near the pointer in a 3D view: its corners in the model (P) and on the screen (S). */
interface Candidate { slab: string; loop: number; i: number; d: number; P: number[][]; S: number[][] }

const AMBER = '#e0731c';
const BLUE = '#1f6fe5';
const HIT = 10;

const HIT3 = 12; // px: how close to a slab's edge the pointer must be in a 3D view
const SEEN = 0.03; // m: something this much in front of an edge does not hide it
const NEARBY = 1.0; // m: an edge hidden by what stands on it or next to it (a wall, a beam) can still be picked

const loopsOf = (slab: ElementRecord): number[][][] => [slab.boundary || [], ...(slab.holes || [])];
const keyOf = (loop: number, i: number) => `${loop}:${i}`;

// Screen distance from point s to the quadrilateral q (4 screen points), 0 inside it.
function quadDist(s: PointLike, q: number[][]) {
  let inside = false;
  for (let i = 0, j = 3; i < 4; j = i++) {
    if ((q[i][1] > s[1]) !== (q[j][1] > s[1]) && s[0] < ((q[j][0] - q[i][0]) * (s[1] - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) inside = !inside;
  }
  if (inside) return 0;
  let d = Infinity;
  for (let i = 0; i < 4; i++) d = Math.min(d, G.closestOnSeg(s, q[i], q[(i + 1) % 4]).d);
  return d;
}

/**
 * The slab edge at screen point (sx, sy) of 3D view v: { slab, loop, i, d, seen } or null. An
 * edge is the band between the slab's top and bottom along one side of its outline (or of an
 * opening): the pointer on that band, on its top or bottom line or within HIT3 px of it picks the
 * edge, on any slab given. An edge in sight comes first; one hidden by what stands on it or just
 * in front of it (a wall, a beam: within NEARBY) can still be picked when nothing else is near
 * (seen: false); one far behind other elements, or outside the clipping box, cannot. Over a
 * slab's top or bottom, away from its edges, the nearest edge of that slab within 40 px is taken.
 */
export function slabEdgeAt3d(v: View3D, sx: number, sy: number, slabs: ElementRecord[]): EdgeHit | null {
  const doc = app.doc, regen = app.regen;
  const objs = app.scene3d?.objs;
  const planes = v.clipPlanes?.() || [];
  const inView = (S: number[]) => S[2] >= -1 && S[2] <= 1;
  const cands: Candidate[] = [];
  for (const s of slabs) {
    const o = objs?.get(s.id);
    if (o && !o.group.visible) continue; // hidden in this view
    const g: SlabGeo | null = regen.get(s.id);
    if (!g) continue;
    const top = (p: PointLike) => [p[0], p[1], g.topAt?.(p) ?? g.z1], bot = (p: PointLike) => [p[0], p[1], g.bottomAt?.(p) ?? g.z0];
    loopsOf(s).forEach((loop, li) => {
      const n = loop.length;
      for (let i = 0; i < n; i++) {
        const a = loop[i], b = loop[(i + 1) % n];
        const P = [top(a), top(b), bot(b), bot(a)];
        const S = P.map((q) => v.project(q));
        if (!S.every(inView)) continue;
        const d = quadDist([sx, sy], S);
        if (d <= HIT3) cands.push({ slab: s.id, loop: li - 1, i, d, P, S });
      }
    });
  }
  if (!cands.length) {
    // over a slab's top or bottom: its nearest edge (as before, for a big slab seen from above)
    const hit = v.pick?.(sx, sy);
    const id = hit?.object?.userData?.id;
    const slab = id && slabs.find((s) => s.id === id);
    if (!slab) return null;
    const g: SlabGeo | null = regen.get(slab.id);
    if (!g) return null;
    let best = null as EdgeHit | null;
    loopsOf(slab).forEach((loop, li) => {
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i], b = loop[(i + 1) % loop.length];
        for (const z of [g.z1, g.z0]) {
          const pr = G.closestOnSeg([sx, sy], v.project([a[0], a[1], z]), v.project([b[0], b[1], z]));
          if (!best || pr.d < best.d) best = { slab: slab.id, loop: li - 1, i, d: pr.d, seen: true };
        }
      }
    });
    return best && best.d <= 40 ? best : null;
  }
  // in sight or hidden: what the pointer's ray meets at the edge's nearest point on screen, if it
  // is not the slab itself (or an Edge Profile on it), against how far away the edge is there
  const seenAt = (c: Candidate) => {
    const ab = [c.S[1][0] - c.S[0][0], c.S[1][1] - c.S[0][1]], q = ab[0] ** 2 + ab[1] ** 2;
    const t = q > 1e-9 ? Math.max(0, Math.min(1, ((sx - c.S[0][0]) * ab[0] + (sy - c.S[0][1]) * ab[1]) / q)) : 0.5;
    const A = c.P[0].map((x, k) => x + (c.P[1][k] - x) * t), B = c.P[3].map((x, k) => x + (c.P[2][k] - x) * t);
    const W = A.map((x, k) => (x + B[k]) / 2); // halfway up the edge
    if (planes.length && !planes.every((pl) => pl.distanceToPoint({ x: W[0] / 1000, y: W[1] / 1000, z: W[2] / 1000 } as Vector3) >= -1e-4)) return null; // (a plane reads only x, y and z of the point)
    const Sw = v.project(W);
    const hit = v.pick?.(Sw[0], Sw[1]);
    if (!hit) return 'seen';
    const id = hit.object?.userData?.id, el = id && doc.el(id);
    if (id === c.slab || (el?.cat === 'slabEdge' && el.hostId === c.slab)) return 'seen';
    if (!v.cam) return 'behind';
    const inv = v.cam.matrixWorldInverse;
    const depth = (p: Vector3) => -p.clone().applyMatrix4(inv).z;
    const gap = depth(hit.point.clone().set(W[0] / 1000, W[1] / 1000, W[2] / 1000)) - depth(hit.point);
    return gap <= SEEN ? 'seen' : gap <= NEARBY ? 'behind' : null;
  };
  let best: (EdgeHit & { score: number }) | null = null;
  for (const c of cands) {
    const how = seenAt(c);
    if (!how) continue; // outside the clipping box, or far behind something else (the other side of the building)
    const score = c.d + (how === 'seen' ? 0 : 6);
    if (!best || score < best.score) best = { slab: c.slab, loop: c.loop, i: c.i, d: c.d, seen: how === 'seen', score };
  }
  return best;
}

export function startEdgeProfile(editId: string | null = null) {
  const v = shell().activeView;
  if (v?.kind !== 'plan' && v?.kind !== '3d') { shell().toast('Pick slab edges in a plan or 3D view.', 'warn'); return; }
  ensureEnvelopeKit(app.doc);
  const id = editId || null;
  shell().setTool(new EdgeProfileTool(id));
}

export function editEdgeProfile() {
  const id = [...app.selection].find((x: string) => app.doc.el(x)?.cat === 'slabEdge');
  if (!id) { shell().toast('Select an Edge Profile.', 'warn'); return; }
  startEdgeProfile(id);
}

export class EdgeProfileTool extends Tool {
  /** The edge it follows: 'type' (its type's), 'top' or 'bottom'. */
  declare at: string;
  /** The Edge Profile whose edges are picked again, or null for new ones. */
  declare editId: string | null;
  declare flip: boolean;
  declare hOff: number;
  declare hover: EdgeHit | null;
  declare label: string;
  /** The slab clicked last (All Edges takes its outline). */
  declare lastSlab: string | null;
  declare name: string;
  /** The edges picked: slab id -> 'loop:i' keys. */
  declare picks: Map<string, Set<string>>;
  declare typeCat: string;
  declare vOff: number;
  constructor(editId: string | null = null) {
    super();
    this.name = 'edgeProfile';
    this.label = editId ? 'Pick Edges Again' : 'Edge Profile';
    this.typeCat = 'slabEdge';
    this.editId = editId;
    this.picks = new Map(); // slab id -> Set of 'loop:i'
    this.hover = null; // { slab, loop, i }
    const m: { at?: string } = app.toolMemory?.edgeProfile || {};
    this.at = m.at || 'type';
    this.hOff = 0; this.vOff = 0; this.flip = false;
    this.lastSlab = null;
  }

  wantsSnap() { return false; }
  remember() { if (app.toolMemory) app.toolMemory.edgeProfile = { at: this.at }; }

  start() {
    if (this.editId) {
      const el = app.doc.el(this.editId);
      const slab = el && app.doc.el(el.hostId as string);
      if (!slab) { this.exit(); return; }
      if (el.typeId) app.toolTypes.slabEdge = el.typeId;
      const set = new Set<string>();
      for (const e of el.edges || []) { const loop = e.loop ?? -1; const i = edgeIndex(loopsOf(slab)[loop < 0 ? 0 : loop + 1] || [], e); if (i >= 0) set.add(keyOf(loop, i)); }
      this.picks.set(slab.id, set);
      this.at = el.at || 'type'; this.hOff = Number(el.hOff) || 0; this.vOff = Number(el.vOff) || 0; this.flip = !!el.flip;
      this.lastSlab = slab.id;
    } else {
      const sel = [...app.selection].find((x: string) => app.doc.el(x)?.cat === 'floor');
      if (sel) this.lastSlab = sel;
    }
    this.setPrompt('Edge Profile: click edges of slabs (click again to leave one out; All Edges takes a slab\'s whole outline), then Finish or Enter.');
  }
  finish() { this.views(); }
  views() { for (const c of shell().controllers.values()) c.schedule?.(true); }
  get count() { let n = 0; for (const s of this.picks.values()) n += s.size; return n; }

  escape() { if (this.count && !this.editId) { this.picks.clear(); this.views(); shell().refreshOptions?.(); return true; } return false; }

  contextTab(): ContextTab {
    return {
      title: this.editId ? 'Selected: Edge Profiles > Pick Edges Again' : 'Placing: Edge Profile',
      panels: [
        { title: 'Mode', items: [{ big: true, label: 'Finish', icon: 'finish', run: () => this.create() }, { big: true, label: 'Cancel', icon: 'cancel', run: () => this.cancel() }] },
        { title: 'Edges', items: [{ big: true, label: 'All Edges', icon: 'edgeprofile', run: () => this.allEdges() }] },
        { title: 'Properties', items: [{ big: true, label: 'Type Settings', icon: 'typeprops', run: () => app.commands.run('typeProps') }] },
      ],
    };
  }

  options() {
    return [
      opt.select('Edge:', this.at, [['type', 'Type\'s default'], ...EDGE_AT], (v: string) => { this.at = v; this.remember(); }),
      opt.len('Horizontal offset:', this.hOff, (x: number) => { this.hOff = x; }),
      opt.len('Vertical offset:', this.vOff, (x: number) => { this.vOff = x; }),
      opt.check('Flip', this.flip, (x: boolean) => { this.flip = x; }),
      opt.button('All Edges', () => this.allEdges()),
      opt.info(`${this.count} edge${this.count === 1 ? '' : 's'} picked`),
      opt.sep(),
      opt.button('✓ Finish', () => this.create(), { cls: 'ob-ok' }),
      opt.button('✗ Cancel', () => this.cancel(), { cls: 'ob-cancel' }),
    ];
  }

  cancel() { const id = this.editId; shell().setTool(null); if (id) shell().setSelection([id]); }
  onKey(ev: KeyboardEvent) { if (ev.key === 'Enter') { ev.preventDefault(); this.create(); return true; } return false; }

  toggle(h: EdgeHit) {
    if (this.editId && this.picks.size && !this.picks.has(h.slab)) { shell().toast('An Edge Profile stays on its own slab.', 'warn'); return; }
    const s = entryIn(this.picks, h.slab, () => new Set<string>()), k = keyOf(h.loop, h.i);
    if (s.has(k)) s.delete(k); else s.add(k);
    if (!s.size) this.picks.delete(h.slab);
    this.lastSlab = h.slab;
    shell().refreshOptions?.();
    this.views();
  }

  allEdges() {
    const slab = app.doc.el(this.lastSlab);
    if (!slab) { shell().toast('Click an edge of the slab first.', 'warn'); return; }
    const s = new Set(this.picks.get(slab.id) || []);
    (slab.boundary ?? []).forEach((_: number[], i: number) => { s.add(keyOf(-1, i)); });
    this.picks.set(slab.id, s);
    shell().refreshOptions?.();
    this.views();
  }

  // slabs this view can pick from
  slabs(): ElementRecord[] { return app.doc.byCat('floor').filter((s: ElementRecord) => (s.boundary?.length ?? 0) >= 3 && app.regen.get(s.id)); }

  // ---------------------------------------------------------------- plan
  edgeNear(p: PointLike, tol: number) {
    let best = null as EdgeHit | null;
    const v = this.view;
    const lv = v?.kind === 'plan' ? v.view?.levelId ?? null : null;
    for (const s of this.slabs()) {
      if (lv && s.levelId !== lv && !(this.editId && this.picks.has(s.id))) continue;
      loopsOf(s).forEach((loop, li) => {
        for (let i = 0; i < loop.length; i++) {
          const d = G.distToSeg(p, loop[i], loop[(i + 1) % loop.length]);
          if (d <= tol && (!best || d < best.d)) best = { slab: s.id, loop: li - 1, i, d };
        }
      });
    }
    return best;
  }
  onDown(e: PointerInput, v: ViewController) {
    if (e.button !== 0 || v.kind !== 'plan') return;
    const h = this.edgeNear(e.raw || e.p, HIT / v.k);
    if (h) this.toggle(h);
  }
  onMove(e: PointerInput, v: ViewController) { if (v.kind === 'plan') { this.hover = this.edgeNear(e.raw || e.p, HIT / v.k); this.redraw(); } }
  drawOverlay(g: OverlayGfx, v: ViewController) {
    if (v.kind !== 'plan') return;
    const seg = (slab: ElementRecord, loop: number, i: number, color: string, w: number) => { const L = loopsOf(slab)[loop + 1]; if (L?.length) g.line(L[i], L[(i + 1) % L.length], { color, w }); };
    for (const [sid, set] of this.picks) { const s = app.doc.el(sid); if (s) for (const k of set) { const [lp, i] = k.split(':').map(Number); seg(s, lp, i, AMBER, 4); } }
    if (this.hover) { const s = app.doc.el(this.hover.slab); if (s) seg(s, this.hover.loop, this.hover.i, BLUE, 3); }
  }

  // ---------------------------------------------------------------- 3D
  // The slab edge at the pointer (slabEdgeAt3d), on any slab in the view, also where a wall or a
  // beam stands on it; while picking edges again, only on the Edge Profile's own slab.
  edgeAt3d(v: View3D, sx: number, sy: number) {
    const host = this.editId ? app.doc.el(this.editId)?.hostId : null;
    return slabEdgeAt3d(v, sx, sy, host ? this.slabs().filter((s) => s.id === host) : this.slabs());
  }
  on3dDown(sx: number, sy: number, e: { button: number }, v: View3D) { if (e.button !== 0) return false; const h = this.edgeAt3d(v, sx, sy); this.hover = h; if (h) this.toggle(h); return true; }
  on3dMove(sx: number, sy: number, _e: unknown, v: View3D) {
    this.hover = this.edgeAt3d(v, sx, sy);
    if (v.over) v.over.style.cursor = this.hover ? 'pointer' : 'crosshair';
  }
  on3dUp() {}
  // The edge as the profile would follow it: at the slab's top or bottom (the Edge option or the type's).
  edge3d(sid: string, loop: number, i: number) {
    const s = app.doc.el(sid), L: number[][] | undefined = s && loopsOf(s)[loop + 1], g: SlabGeo | null = app.regen.get(sid);
    if (!L?.length || !g) return null;
    const t = app.doc.type(shell().toolType?.('slabEdge'))?.at || 'top';
    const at = this.at === 'type' ? t : this.at;
    const z = (p: PointLike) => (at === 'bottom' ? (g.bottomAt?.(p) ?? g.z0) : (g.topAt?.(p) ?? g.z1));
    const a = L[i], b = L[(i + 1) % L.length];
    return [[a[0], a[1], z(a)], [b[0], b[1], z(b)]];
  }
  draw3d(ctx: CanvasRenderingContext2D, v: View3D) {
    ctx.save();
    ctx.setTransform(v.dpr || 1, 0, 0, v.dpr || 1, 0, 0);
    const seg = (sid: string, loop: number, i: number, color: string, w: number, dash?: boolean) => {
      const E = this.edge3d(sid, loop, i);
      if (!E) return;
      const a = v.project(E[0]), b = v.project(E[1]);
      if ([a, b].some((q) => q[2] < -1 || q[2] > 1)) return;
      ctx.setLineDash(dash ? [7, 4] : []);
      ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    };
    for (const [sid, set] of this.picks) for (const k of set) { const [lp, i] = k.split(':').map(Number); seg(sid, lp, i, AMBER, 4); }
    // the edge under the pointer; dashed where something stands in front of it
    if (this.hover) seg(this.hover.slab, this.hover.loop, this.hover.i, BLUE, 3, !this.hover.seen);
    ctx.restore();
  }

  // ---------------------------------------------------------------- finish
  create() {
    if (!this.count) { shell().toast('Click the slab edges first.', 'warn'); return; }
    const typeId = shell().toolType?.('slabEdge') || app.doc.defaultType('slabEdge')?.id;
    if (!typeId) { shell().toast('There is no Edge Profile type in the project.', 'warn'); return; }
    const base = { at: this.at === 'type' ? undefined : this.at, hOff: this.hOff || undefined, vOff: this.vOff || undefined, flip: this.flip || undefined };
    const ids: string[] = [];
    app.doc.run(this.editId ? 'Pick Edges Again' : 'Edge Profile', () => {
      for (const [sid, set] of this.picks) {
        const slab = app.doc.el(sid);
        if (!slab) continue;
        const edges = [...set].map((k) => { const [lp, i] = k.split(':').map(Number); return edgeRef(slab, lp, i); });
        if (this.editId) { app.doc.setEl(this.editId, { edges, typeId, ...base }); ids.push(this.editId); }
        else ids.push(app.doc.addEl({ cat: 'slabEdge', typeId, hostId: sid, edges, ...base }).id);
      }
    });
    shell().setTool(null);
    shell().setSelection(ids);
    shell().setPrompt(`${ids.length} Edge Profile${ids.length === 1 ? '' : 's'} ${this.editId ? 'changed' : 'placed'}.`);
  }
}
