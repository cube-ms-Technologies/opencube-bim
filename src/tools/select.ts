// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Default tool: pick, Tab-cycle, window/crossing select, drag to move, grips, flip controls
// and editable temporary dimensions.
import { nested, categories } from '../kernel/api.js';
import * as G from '../core/geom.js';
import { app, shell } from '../ctx.js';
import { keyTip } from '../ui/controls.js';
import { Tool } from './tool.js';
import { paintItem, HIGHLIGHT } from '../views/painter.js';
import { moveElements, moveInView, setWallEnds, sameHeights, topPatch, basePatch } from '../model/ops.js';
import { fmtLen } from '../core/units.js';
import { sectionGeometry } from '../views/display.js';
import { wallFrame, wallProject, arcFromBulge, arcPoints, bulgeThrough } from '../geometry/regen.js';
import { subRef } from '../model/nested.js';
import { hasEnds, hasPoint } from '../model/fields.js';
import type { Linear } from '../model/fields.js';
import { groupCandidates, lockedMembers, boxUnits, isPinned } from '../model/groups.js';
import { drawGroupOverlay } from '../ui/groups.js';
import { pickable, selectable } from '../ui/selectable.js';
import { clipZoneGrips } from './viewLinkTools.js';
import { mepComponent, mepRun } from '../model/categories.js';
import type { OverlayGfx, PointLike, View3dController, ViewController, ViewHit } from './tool.js';
import type { Point2 } from '../plugin-api/model.js';
import type { PointerInput } from '../plugin-api/tools.js';
import type { ElementRecord, ViewRecord } from '../plugin-api/declared.js';
import type { Geo, Regen, WallGeo } from '../geometry/regen.js';
import type { Doc } from '../model/doc.js';

const candKey = (c: ViewHit) => `${c.id}|${c.sub ?? ''}`;
// the selection id of a candidate: an element, or one element inside another (a linked model's)
const candSel = (c: ViewHit) => (c.sub != null ? subRef(c.id, c.sub) : c.id);

// Where a pinned element shows its pin: its point, the middle of its line, or the middle of what it
// covers on plan (a linked model).
function pinAnchor(el: ElementRecord): PointLike | null {
  if (!nested.has(el.cat) && el.p) return el.p;
  if (el.a && el.b) return G.mid(el.a, el.b);
  const b = app.regen.get(el.id)?.bbox;
  return b && Number.isFinite(b.minX) ? [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2] : null;
}

export class SelectTool extends Tool {
  /** What is under the pointer, in the order Tab steps through it, and which of them Tab is on. */
  declare cands: ViewHit[];
  declare tabIdx: number;
  /** The walls connected to the one under the pointer, once Tab offers them as a chain. */
  declare chain: Set<string> | null;
  /** A drag under way: a selection window, a move, or a grip. */
  declare drag?: SelectDrag | null;
  /** A button pressed, until the pointer moves far enough to start a drag or it is released. */
  declare press?: { sx: number, sy: number, p: Point2, hit: ViewHit | null, snapP: Point2 | null } | null;
  constructor() {
    super();
    this.name = 'select';
    this.cursor = 'default';
    this.tabIdx = 0;
    this.cands = [];
    this.chain = null;
    this.prompt = 'Click to select, drag for a window (left to right) or crossing (right to left). Tab cycles, Ctrl adds, Shift removes.';
  }

  start() { this.setPrompt(this.prompt); }

  wantsSnap() { return !!this.drag && this.drag.kind !== 'box'; }
  snapRef() { return (this.drag?.start || null) as Point2 | null; } // (a grip's point is a list of numbers, [x, y] to the snap)
  snapOpts() { return { ignoreIds: this.drag?.ignore }; }

  escape() {
    if (this.drag) { this.drag = null; if (this.view) this.view.box = null; this.redraw(); return true; }
    if (app.selection.size) { shell().setSelection([]); return true; }
    return true;
  }

  // ---------------------------------------------------------------- pointer
  onMove(e: PointerInput, v: ViewController) {
    this.cursor = this.drag?.kind === 'move' ? 'move' : 'default';
    if (this.drag) { this.updateDrag(e, v); return; }
    if (this.press && G.dist([this.press.sx, this.press.sy], [e.sx, e.sy]) > 4) {
      const pr = this.press;
      this.press = null;
      const locked = new Set(lockedMembers([...app.selection])); // a group member picked with Tab stays put
      const ids = [...app.selection].filter((id) => !isPinned(id) && !locked.has(id)); // (and what a pinned group holds)
      if (pr.hit && app.selection.has(pr.hit.id) && !ids.length) shell().setPrompt(locked.size ? `It belongs to a group: Edit Group${keyTip('EG')} moves it on its own.` : 'Pinned, so it cannot be moved. Click its pin (or UP) to unpin it.');
      if (pr.hit && app.selection.has(pr.hit.id) && ids.length && (v.kind === 'plan' || v.kind === 'section')) {
        const ignore = new Set(ids);
        this.drag = { kind: 'move', start: pr.snapP || pr.p, ids, ignore, delta: [0, 0] };
        shell().setPrompt('Drag to move. Release to drop.');
      } else if (!pr.hit) {
        this.drag = { kind: 'box', a: [pr.sx, pr.sy] };
      }
      // (nothing to drag when all the selection is pinned, or the press took its element off with Shift)
      if (this.drag) this.updateDrag(e, v);
      return;
    }
    // what Tab steps through: a linked model or model group first as a whole, then its elements or
    // (read-only) members; not what the selection switches leave out (pinned, links, background storey, PDFs)
    const cands = groupCandidates<ViewHit>(pickable(v.candidates ? v.candidates(e.sx, e.sy) : v.hitTest(e.sx, e.sy)));
    const sameSpot = this.cands.length && cands.length && cands.map(candKey).join() === this.cands.map(candKey).join();
    if (!sameSpot) { this.tabIdx = 0; this.chain = null; }
    this.cands = cands;
    const h = this.current();
    const id = h?.id || null;
    const sub = h?.sub ?? null; // an element inside a linked model
    if (v.hover !== id || v.hoverSub !== sub) { v.hover = id; v.hoverSub = sub; shell().setHoverInfo(id, sub); }
    // a control to click (flip, join) shows the pointer and says what it does; over a selected
    // element that a drag would move (not pinned, not on one of its grips): the move cursor
    const grip = this.gripAt(e, v);
    if (grip?.click) { this.cursor = 'pointer'; if (grip.hint) shell().setPrompt(grip.hint); }
    else if (id && app.selection.has(id) && !app.doc.el(id)?.pinned && !h?.member && (v.kind === 'plan' || v.kind === 'section') && !grip) this.cursor = 'move';
  }

  current(): ViewHit | null {
    if (!this.cands.length) return null;
    return this.cands[this.tabIdx % this.cands.length];
  }

  onDown(e: PointerInput, v: ViewController) {
    const grip = this.gripAt(e, v);
    if (grip) {
      if (grip.click) { grip.click(); this.redraw(); return; }
      this.drag = { kind: 'grip', grip, start: grip.p, ignore: new Set([grip.id]) };
      return;
    }
    const cands = this.cands.length ? this.cands : groupCandidates<ViewHit>(pickable(v.candidates ? v.candidates(e.sx, e.sy) : v.hitTest(e.sx, e.sy)));
    const hit = cands.length ? cands[this.tabIdx % cands.length] : null;
    this.press = { sx: e.sx, sy: e.sy, p: e.raw, hit, snapP: null };
    if (hit) {
      // snap the grab point so drag-move is precise
      const s = v.snap(e.sx, e.sy, null, {});
      this.press.snapP = s.kind && s.kind !== 'near' ? s.p : e.raw;
      const sid = candSel(hit);
      const ids = this.chain?.has(hit.id) ? [...this.chain] : [sid];
      const opts = hit.member ? { member: true } : undefined; // Tab reached one member of a group
      if (e.ctrl) shell().addToSelection(ids, opts);
      else if (e.shift) shell().removeFromSelection(ids, opts);
      else if (!app.selection.has(sid) || this.chain || (opts && app.selection.size > 1)) shell().setSelection(ids, opts);
    }
  }

  onUp(e: PointerInput, v: ViewController) {
    const d = this.drag;
    this.drag = null;
    if (d) {
      if (d.kind === 'box') {
        v.box = null;
        const ids = v.boxSelect(d.a, [e.sx, e.sy], e.sx < d.a[0]);
        const dl = v.displayList?.();
        // what the selection switches allow (a background storey's wall only while it is switched on)
        const ok = (id: string) => { const its = dl?.byId?.get(id); return its ? its.some((it) => selectable(id, it)) : selectable(id); };
        const filtered = boxUnits(ids.filter((id) => !String(id).startsWith('crop:') && ok(id)), e.sx < d.a[0]);
        if (e.ctrl) shell().addToSelection(filtered);
        else if (e.shift) shell().removeFromSelection(filtered);
        else shell().setSelection(filtered);
      } else if (d.kind === 'move') {
        const delta = d.delta;
        if (G.len(delta) > 0.01) app.doc.run('Move', () => moveInView(d.ids, delta, v.view, v.geometry?.()));
        shell().setPrompt(this.prompt);
      } else if (d.kind === 'grip') {
        if (d.cur) d.grip.drop?.(d.cur, e);
      }
      this.redraw();
      return;
    }
    if (this.press && !this.press.hit && !e.ctrl && !e.shift) shell().setSelection([]);
    this.press = null;
  }

  updateDrag(e: PointerInput, v: ViewController) {
    const d = this.drag;
    if (!d) return;
    if (d.kind === 'box') { v.box = { a: d.a, b: [e.sx, e.sy] }; return; }
    if (d.kind === 'move') {
      let delta = G.sub(e.p, d.start);
      // inserts slide along their host wall (in plan; in elevations they also change sill)
      if (d.ids.length === 1 && v.kind === 'plan') {
        const el = app.doc.el(d.ids[0]);
        if (el?.hostId && (el.cat === 'door' || el.cat === 'window' || el.cat === 'opening')) {
          const hg = app.regen.get<WallGeo>(el.hostId as string);
          if (hg) delta = G.mul(hg.d, G.dot(delta, hg.d));
        }
      }
      d.delta = delta;
      return;
    }
    if (d.kind === 'grip') { d.cur = e.p; d.grip.drag?.(e.p, e); }
  }

  onKey(ev: KeyboardEvent) {
    if (ev.key === 'Tab') {
      const v = this.view;
      // (with nothing under the pointer to cycle through, Tab is the browser's: it moves the focus)
      if (v?.kind !== '3d' && !this.cands.length) return false;
      ev.preventDefault();
      // a 3D view keeps its own list of what is under the pointer
      if (v?.kind === '3d') { v.cycleHover?.(); return true; }
      const h = this.current();
      // After a wall, offer the chain of connected walls (Tab cycles to it).
      if (h && h.cat === 'wall' && !h.member && !this.chain) {
        this.chain = wallChain(h.id);
        if (this.chain.size > 1) { if (v) { v.hover = h.id; v.chainHover = this.chain; } shell().setPrompt(`Chain of ${this.chain.size} walls: click to select them all.`); this.redraw(); return true; }
      }
      this.chain = null;
      if (v) v.chainHover = null;
      this.tabIdx++;
      const c = this.current();
      if (v) { v.hover = c?.id || null; v.hoverSub = c?.sub ?? null; }
      shell().setHoverInfo(c?.id || null, c?.sub ?? null);
      if (this.cands.length > 1) shell().tabPosition?.(this.tabIdx % this.cands.length, this.cands.length);
      this.redraw();
      return true;
    }
    return false;
  }

  onDbl(e: PointerInput, v: ViewController) {
    const h = v.hitTest(e.sx, e.sy)[0];
    if (!h) return;
    shell().editElement(h.id, v, e);
  }

  // ---------------------------------------------------------------- overlay
  drawOverlay(g: OverlayGfx, v: ViewController) {
    const dl = v.displayList?.();
    if (v.chainHover && dl) {
      for (const id of v.chainHover) for (const it of dl.byId?.get(id) || []) paintItem(g.ctx, it, v.xf, { dpr: v.dpr, k: v.k * v.dpr, color: '#4f93ff', lwMul: 1.4 });
    }
    const d = this.drag;
    if (d?.kind === 'move' && dl) {
      const xf = (p: PointLike) => v.xf(G.add(p, d.delta));
      for (const id of d.ids) {
        const items = dl.byId?.get(id) || [];
        for (const it of items) paintItem(g.ctx, it, xf, { dpr: v.dpr, k: v.k * v.dpr, color: HIGHLIGHT, lwMul: 1.2 });
        const bb = !items.length && v.elementBox?.(id);
        if (bb) g.pl([[bb.minX, bb.minY], [bb.maxX, bb.minY], [bb.maxX, bb.maxY], [bb.minX, bb.maxY]].map((p) => G.add(p, d.delta)), true, { dash: [5, 3], w: 1.5 });
      }
      if (G.len(d.delta) > 1) {
        g.line(d.start, G.add(d.start, d.delta), { dash: [4, 3] });
        g.tempDim(d.start, G.add(d.start, d.delta), fmtLen(G.len(d.delta)), { offset: 16 });
      }
      return;
    }
    if (d?.kind === 'grip') { d.grip.overlay?.(g, d.cur); }
    if (!d) drawGroupOverlay(g, v); // selected model groups: outline and origin
    if (app.selection.size !== 1 || d) return;
    const id = [...app.selection][0];
    if (lockedMembers([id]).length) return; // a group member picked with Tab: read-only
    for (const gp of this.grips(id, v)) {
      if (gp.flip) { if (gp.dir) g.flipArrows(gp.p, gp.dir); }
      else if (gp.join) g.joinToggle(gp.p, gp.joined);
      else if (gp.pin) g.pinToggle(gp.p);
      else if (gp.lock) g.lockToggle(gp.p, gp.locked);
      else if (gp.eqT) g.eqToggle(gp.p, gp.on);
      else if (gp.box) { const P = v.toScreen(gp.p); g.screenRect(P[0] - 4, P[1] - 4, 8, 8, { color: '#2a7de1', fill: gp.on ? '#2a7de1' : '#fff' }); }
      else g.grip(gp.p, { shape: gp.shape, dir: gp.dir });
    }
    for (const td of tempDims(id, v)) {
      g.tempDim(td.a, td.b, `${td.label || ''}${fmtLen(td.value)}`, {
        offset: td.offset ?? 18, editable: true,
        onClick: (ev) => shell().inlineEdit(ev.sx, ev.sy, fmtLen(td.value), (val: number) => {
          if (!Number.isFinite(val) || val < 0) return;
          app.doc.run('Edit Dimension', () => td.apply(val));
        }, { length: true }),
      });
    }
  }

  gripAt(e: PointerInput, v: ViewController): Grip | null {
    if (app.selection.size !== 1) return null;
    const id = [...app.selection][0];
    if (lockedMembers([id]).length) return null;
    for (const gp of this.grips(id, v)) {
      const P = v.toScreen(gp.p);
      const r = gp.flip ? 12 : gp.join ? 9 : gp.pin || gp.lock ? 10 : gp.eqT ? 13 : 8;
      let hitP = P;
      if (gp.flip) hitP = P;
      if (Math.hypot(hitP[0] - e.sx, hitP[1] - e.sy) <= r) return gp;
    }
    return null;
  }

  // ---------------------------------------------------------------- grips
  grips(id: string, v: ViewController): Grip[] {
    const doc = app.doc;
    const el = doc.el(id);
    const out: Grip[] = [];
    const view = doc.view(id);
    if (view && view.kind === 'section' && v.kind === 'plan') return sectionGrips(view, v);
    if (!el) return out;
    // pinned (links are, when placed): no grips, only the pin, which unpins it
    if (el.pinned) {
      const at = pinAnchor(el);
      if (at && v.kind === 'plan') out.push({ id, pin: true, p: at, hint: 'Pinned, so it cannot be moved. Click the pin (or UP) to unpin it.', click: () => app.doc.run('Unpin', () => app.doc.setEl(id, { pinned: undefined })) });
      return out;
    }
    // a class's grips in every kind of view (viewGrips in categories.register); with viewGripsOnly
    // (text notes, keynotes) they are all it has, otherwise those below join them (a tag's head)
    const own = categories.get(el.cat);
    if (own?.viewGrips) { const more = own.viewGrips(el, v); if (own.viewGripsOnly) return more; out.push(...more); }
    if (v.kind === 'section') {
      if (el.cat === 'level') {
        const geo = v.geometry?.();
        if (!geo) return out;
        const p = [geo.L + (v.view?.scale || 100) * 8, el.elevation ?? 0];
        out.push({ id, p, shape: 'tri', dir: [0, 1], drag: () => {}, overlay: (g, cur) => { if (cur) g.line([0, cur[1]], [geo.L, cur[1]], { dash: [4, 3] }); }, drop: (cur) => app.doc.run('Move Storey', () => app.doc.setEl(id, { elevation: Math.round(cur[1]) })) });
      }
      out.push(...sectionShapeGrips(id, el, v));
      return out;
    }
    const lineEnds = (e: Linear<ElementRecord>, ka: 'a' | 'b' = 'a', kb: 'a' | 'b' = 'b', onDrop?: (k: 'a' | 'b', cur: Point2) => unknown) => {
      for (const k of [ka, kb]) {
        out.push({
          id, p: e[k], drag: () => {},
          overlay: (g, cur) => { if (cur) g.line(k === ka ? cur : e[ka], k === kb ? cur : e[kb], { w: 2 }); },
          drop: (cur) => app.doc.run('Drag End', () => (onDrop ? onDrop(k, cur) : app.doc.setEl(id, { [k]: cur }))),
        });
      }
    };
    switch (el.cat) {
      case 'wall': {
        if (!hasEnds(el)) break;
        lineEnds(el, 'a', 'b', (k, cur) => dragWallEnd(id, k, cur));
        const g = app.regen.get<WallGeo>(id);
        if (g) {
          const fr = wallFrame(g, g.L * 0.5);
          const extN = G.mul(fr.n, g.s);
          const off = g.T / 2 + 14 / v.k;
          out.push({ id, flip: true, p: G.add(fr.p, G.mul(extN, off)), dir: extN, click: () => app.doc.run('Flip Wall', () => app.doc.setEl(id, { flip: !el.flip })) });
          // join controls near each end, on the inside face: allow or disallow the join at that end
          const inset = Math.min(g.L * 0.25, 24 / v.k), side = g.T * 0.5 + 12 / v.k;
          for (const [k, t] of [['a', inset], ['b', g.L - inset]] as [string, number][]) {
            const key = k === 'a' ? 'noJoinA' : 'noJoinB';
            const fe = wallFrame(g, t);
            const joined = !el[key];
            out.push({
              id, join: true, joined, p: G.add(fe.p, G.mul(fe.n, -g.s * side)),
              hint: joined ? 'This end joins the walls it meets. Click to stop the join here.' : 'This end does not join. Click to allow the join here.',
              click: () => app.doc.run(joined ? 'Don\'t Join' : 'Allow Join', () => app.doc.setEl(id, { [key]: joined })),
            });
          }
          if (g.arc) {
            // curvature grip at the middle of the location arc
            const A = g.arc;
            const mloc = G.add(A.c, G.fromAngle(A.a0 + A.sweep / 2, A.R));
            out.push({
              id, p: mloc, shape: 'tri', dir: G.norm(G.sub(mloc, A.c)), drag: () => {},
              overlay: (gx, cur) => { if (!cur) return; const B = arcFromBulge(el.a, el.b, bulgeThrough(el.a, el.b, cur)); if (B) gx.pl(arcPoints(B, B.R, el.a, el.b), false, { w: 2 }); },
              drop: (cur) => { const b = bulgeThrough(el.a, el.b, cur); app.doc.run('Drag Arc', () => app.doc.setEl(id, { bulge: b || undefined })); },
            });
          }
        }
        break;
      }
      case 'beam': case 'refplane': case 'roomSep': case 'modelLine': case 'dline': case 'symbol':
        if (hasEnds(el)) lineEnds(el);
        break;
      case 'grid': {
        if (!hasEnds(el)) break;
        lineEnds(el);
        const dd = G.norm(G.sub(el.b, el.a));
        const r = (v.view?.scale || 100) * 4;
        out.push({ id, box: true, on: el.bubbleA !== false, p: G.sub(el.a, G.mul(dd, r * 2.6)), click: () => app.doc.run('Toggle Bubble', () => app.doc.setEl(id, { bubbleA: el.bubbleA === false })) });
        out.push({ id, box: true, on: !!el.bubbleB, p: G.add(el.b, G.mul(dd, r * 2.6)), click: () => app.doc.run('Toggle Bubble', () => app.doc.setEl(id, { bubbleB: !el.bubbleB })) });
        break;
      }
      case 'door': case 'window': {
        const g = app.regen.get(id);
        if (!g) break;
        const extSide = G.dot(g.extN, g.n) > 0 ? 1 : -1;
        const pf = G.add(g.c, G.mul(g.n, extSide * (g.T / 2 + 16 / v.k)));
        out.push({ id, flip: true, p: pf, dir: g.n, click: () => app.doc.run('Flip Facing', () => app.doc.setEl(id, { flipFacing: !el.flipFacing })) });
        if (el.cat === 'door') {
          const ph = G.add(G.add(g.c, G.mul(g.d, g.w / 2 + 14 / v.k)), G.mul(g.n, -extSide * (g.T / 2 + 10 / v.k)));
          out.push({ id, flip: true, p: ph, dir: g.d, click: () => app.doc.run('Flip Side', () => app.doc.setEl(id, { flipHand: !el.flipHand })) });
        }
        break;
      }
      case 'clipZone': out.push(...clipZoneGrips(id, el, v)); break; // corners and sides (src/tools/viewLinkTools.js)
      case 'room': case 'text': case 'fillLegend':
        if (hasPoint(el)) out.push({ id, p: el.p, drag: () => {}, overlay: (g, cur) => { if (cur) g.circle(cur, 0, { px: 5 }); }, drop: (cur) => app.doc.run('Move', () => app.doc.setEl(id, { p: cur })) });
        break;
      // a class's own (grips in categories.register, src/kernel/api.js): a run's ends, a tag's head
      default: out.push(...(categories.get(el.cat)?.grips?.(el, v) || [])); break;
    }
    return out;
  }
}

// Move one end of a wall; walls joined at that end follow it (not those of the storeys over and under it).
export function dragWallEnd(id: string, k: 'a' | 'b', cur: PointLike) {
  const doc = app.doc;
  const el = doc.el(id);
  if (!el || !hasEnds(el)) return;
  const old = el[k];
  setWallEnds(id, k === 'a' ? cur : el.a, k === 'b' ? cur : el.b);
  for (const w of doc.byCat('wall')) {
    if (w.id === id || !hasEnds(w) || !sameHeights(el, w)) continue;
    if (G.eq(w.a, old, 1)) setWallEnds(w.id, cur, w.b);
    else if (G.eq(w.b, old, 1)) setWallEnds(w.id, w.a, cur);
  }
}

// Section/elevation coordinates: u along the view, w into it.
function sectionFrame(v: ViewController) {
  const geo = v.geometry?.();
  if (!geo) return null;
  return { geo, U: (p: PointLike): number => G.dot(G.sub(p, geo.a), geo.d) };
}


// Shape handles in sections: wall/column top and bottom, and the ends of walls seen side-on.
function sectionShapeGrips(id: string, el: ElementRecord, v: ViewController): Grip[] {
  const F = sectionFrame(v);
  const g = app.regen.get<Geo & { z0: number; z1: number }>(id);
  const out: Grip[] = [];
  if (!F || !g || !['wall', 'column', 'acolumn'].includes(el.cat) || g.curtain) return out;
  const pts = el.cat === 'wall' ? g.poly : g.outer;
  const us = pts.map(F.U);
  const u0 = Math.max(Math.min(...us), 0), u1 = Math.min(Math.max(...us), F.geo.L);
  if (u1 < u0) return out;
  const um = (u0 + u1) / 2;
  const span = (gx: OverlayGfx, z: number) => gx.line([u0, z], [u1, z], { w: 2 });
  const minH = 50;
  if (!(el.cat === 'wall' && (el.profile || el.attachTop || el.attachBase))) {
    out.push({
      id, p: [um, g.z1], shape: 'tri', dir: [0, 1], drag: () => {}, overlay: (gx, cur) => cur && span(gx, cur[1]),
      drop: (cur) => {
        if (cur[1] < g.z0 + minH) { shell().toast('The top must stay above the base.', 'warn'); return; }
        const e = app.doc.el(id);
        if (e) app.doc.run('Drag Top', () => app.doc.setEl(id, topPatch(e, cur[1])));
      },
    });
  }
  out.push({
    id, p: [um, g.z0], shape: 'tri', dir: [0, -1], drag: () => {}, overlay: (gx, cur) => cur && span(gx, cur[1]),
    drop: (cur) => {
      if (cur[1] > g.z1 - minH) { shell().toast('The base must stay below the top.', 'warn'); return; }
      const e = app.doc.el(id);
      if (e) app.doc.run('Drag Base', () => app.doc.setEl(id, basePatch(e, cur[1], g)));
    },
  });
  // ends of a straight wall that runs along the view
  if (el.cat === 'wall' && !g.arc && hasEnds(el) && Math.abs(G.dot(g.d, F.geo.d)) > 0.995) {
    const zm = (g.z0 + g.z1) / 2;
    for (const k of ['a', 'b'] as const) {
      const u = F.U(el[k]);
      const other = F.U(el[k === 'a' ? 'b' : 'a']);
      out.push({
        id, p: [u, zm], shape: 'tri', dir: [u >= other ? 1 : -1, 0], drag: () => {},
        overlay: (gx, cur) => cur && gx.line([cur[0], g.z0], [cur[0], g.z1], { w: 2 }),
        drop: (cur) => app.doc.run('Drag Wall End', () => dragWallEnd(id, k, G.add(el[k], G.mul(F.geo.d, cur[0] - u)))),
      });
    }
  }
  return out;
}

// Editable temporary dimensions in sections: sill height, wall height, level spacing.
function sectionTempDims(id: string, el: ElementRecord, v: ViewController): TempDim[] {
  const F = sectionFrame(v);
  const doc = app.doc;
  const g = app.regen.get(id);
  const out: TempDim[] = [];
  if (!F) return out;
  if ((el.cat === 'door' || el.cat === 'window' || el.cat === 'opening') && g?.c) {
    const host = doc.el(el.hostId as string | undefined);
    const lz = doc.elev(host?.baseLevel);
    const half = (Math.abs(G.dot(g.d, F.geo.d)) * (g.w || 0)) / 2;
    const u = F.U(g.c) - half;
    const sill = el.sill || 0;
    if (sill > 1) out.push({ a: [u, lz], b: [u, lz + sill], value: sill, label: 'Sill ', apply: (val) => doc.setEl(id, { sill: val }) });
    const h = g.h || 0;
    if (h > 0) out.push({ a: [u, lz + (el.sill || 0) + h], b: [u, lz], value: (el.sill || 0) + h, label: 'Head ', offset: 46, apply: (val) => { if (val > h) doc.setEl(id, { sill: val - h }); } });
  } else if ((el.cat === 'wall' || el.cat === 'column' || el.cat === 'acolumn') && g && !g.curtain) {
    if (el.cat === 'wall' && (el.profile || el.attachTop || el.attachBase)) return out;
    const us = (el.cat === 'wall' ? g.poly : g.outer).map(F.U);
    const u = Math.max(Math.min(...us), 0);
    out.push({ a: [u, g.z1], b: [u, g.z0], value: g.z1 - g.z0, label: 'H ', apply: (val) => { if (val >= 50) doc.setEl(id, topPatch(el, g.z0 + val)); } });
  } else if (el.cat === 'level') {
    const below = doc.levelBelow(id);
    if (below) {
      const u = F.geo.L + (v.view?.scale || 100) * 3;
      const z = el.elevation ?? 0;
      out.push({ a: [u, z], b: [u, below.elevation], value: z - below.elevation, label: '', apply: (val) => { if (val > 0) doc.setEl(id, { elevation: below.elevation + val }); } });
    }
  }
  return out;
}

function sectionGrips(view: ViewRecord, v: ViewController): Grip[] {
  const geo = sectionGeometry(app.doc, app.regen, view);
  if (!geo) return [];
  const id = view.id;
  const out: Grip[] = [];
  const setAB = (a: PointLike, b: PointLike) => app.doc.run('Change Section', () => app.doc.patch('views', id, { a, b, auto: false }));
  out.push({ id, p: geo.a, drop: (cur) => setAB(cur, geo.b), overlay: (g, cur) => cur && g.line(cur, geo.b, { w: 2 }) });
  out.push({ id, p: geo.b, drop: (cur) => setAB(geo.a, cur), overlay: (g, cur) => cur && g.line(geo.a, cur, { w: 2 }) });
  const mid = G.mid(geo.a, geo.b);
  out.push({ id, shape: 'tri', dir: geo.look, p: G.add(mid, G.mul(geo.look, geo.depth)), drop: (cur) => app.doc.run('Section Depth', () => app.doc.patch('views', id, { depth: Math.max(500, G.dot(G.sub(cur, geo.a), geo.look)), auto: false })), overlay: (g, cur) => cur && g.line(geo.a, G.add(geo.a, G.mul(geo.look, G.dot(G.sub(cur, geo.a), geo.look))), { dash: [4, 3] }) });
  out.push({ id, flip: true, p: G.sub(mid, G.mul(geo.look, 20 / v.k)), dir: geo.look, click: () => setAB(geo.b, geo.a) });
  return out;
}

// Walls connected end to end with the given wall.
export function wallChain(id: string) {
  const walls = app.doc.byCat('wall');
  const set = new Set([id]);
  const queue = [id];
  while (queue.length) {
    const w = app.doc.el(queue.pop());
    if (!w || !hasEnds(w)) continue;
    for (const o of walls) {
      if (set.has(o.id) || !hasEnds(o)) continue;
      if ([w.a, w.b].some((p) => G.eq(p, o.a, 2) || G.eq(p, o.b, 2))) { set.add(o.id); queue.push(o.id); }
    }
  }
  return set;
}

// ---------------------------------------------------------------- temporary dimensions
export function tempDims(id: string, v: ViewController): TempDim[] {
  if (v.kind === 'section') { const el = app.doc.el(id); return el && !el.pinned ? sectionTempDims(id, el, v) : []; }
  if (v.kind !== 'plan') return [];
  return planDims(id);
}

// Elements placed at a point: dimensioned to the nearest grids (and, except structural
// columns, walls on their level) in up to two directions. MEP components too (mepComponent:
// their classes say their discipline and no run), and the classes that say so (pointDims in
// categories.register).
const POINT_DIM_CATS = new Set(['column', 'acolumn', 'furniture', 'footing']);
const pointDims = (cat: string) => POINT_DIM_CATS.has(cat) || mepComponent(cat) || !!categories.get(cat)?.pointDims;

// Plan temporary dimensions of an element: { a, b (plan points), value, label, offset, apply },
// shared by plan views and (lifted to 3D) by 3D views.
function planDims(id: string): TempDim[] {
  const doc = app.doc, regen = app.regen;
  const el = doc.el(id);
  if (!el || el.pinned) return [];
  const out: TempDim[] = [];
  if (el.cat === 'wall') wallDims(doc, regen, el, id, out);
  else if (el.cat === 'door' || el.cat === 'window' || el.cat === 'opening') insertDims(doc, regen, el, id, out);
  else if (el.p && pointDims(el.cat)) placedDims(doc, regen, el, el.p, out);
  else if (el.cat === 'beam' && el.a && el.b) beamDims(doc, id, el.a, el.b, out);
  else if (el.cat === 'grid') gridDims(doc, regen, el, id, out);
  return out;
}

// A wall's: its radius when curved, else how far it is from the nearest wall or grid in line with it, each side.
function wallDims(doc: Doc, regen: Regen, el: ElementRecord, id: string, out: TempDim[]) {
  const g = regen.get(id);
  if (!g || !hasEnds(el)) return;
  if (g.arc) {
    // radius of the location line, editable: keeps the end points and the arc's side
    const A = g.arc;
    const mloc = G.add(A.c, G.fromAngle(A.a0 + A.sweep / 2, A.R));
    const ch = G.dist(el.a, el.b);
    out.push({
      a: A.c, b: mloc, value: A.R, offset: 0, label: 'R ',
      apply: (val) => {
        if (val < ch / 2 + 1) { shell().toast(`The radius must be more than half the chord (${Math.round(ch / 2)}).`, 'err'); return; }
        const theta = 2 * Math.asin(ch / (2 * val));
        const sweep: number = A.sweep;
        const minor = Math.abs(sweep) <= Math.PI + 1e-9;
        const inc = minor ? theta : Math.PI * 2 - theta;
        doc.setEl(id, { bulge: Math.sign(el.bulge || sweep) * Math.tan(inc / 4) });
      },
    });
    return;
  }
  const c0 = g.center[0];
  const best: { pos: { s: number, um: number } | null, neg: { s: number, um: number } | null } = { pos: null, neg: null };
  const consider = (pa: PointLike, pb: PointLike, kind: string) => {
    const dd = G.norm(G.sub(pb, pa));
    if (Math.abs(G.cross(dd, g.d)) > 0.01) return;
    const s = G.dot(G.sub(pa, c0), g.n);
    if (Math.abs(s) < 1) return;
    // overlap along the wall
    const u0 = G.dot(G.sub(pa, c0), g.d), u1 = G.dot(G.sub(pb, c0), g.d);
    const lo = Math.max(Math.min(u0, u1), 0), hi = Math.min(Math.max(u0, u1), g.L);
    if (hi < lo - 1 && kind !== 'grid') return;
    const um = hi >= lo ? (lo + hi) / 2 : g.L / 2;
    const key = s > 0 ? 'pos' : 'neg';
    if (!best[key] || Math.abs(s) < Math.abs(best[key].s)) best[key] = { s, um };
  };
  for (const w of doc.byCat('wall')) {
    if (w.id === id || w.baseLevel !== el.baseLevel) continue;
    const wg = regen.get(w.id);
    if (wg && !wg.arc) consider(wg.center[0], wg.center[1], 'wall');
  }
  for (const gr of doc.byCat('grid')) if (hasEnds(gr)) consider(gr.a, gr.b, 'grid');
  for (const k of ['pos', 'neg'] as const) {
    const b = best[k];
    if (!b) continue;
    const a = G.add(c0, G.mul(g.d, b.um));
    const q = G.add(a, G.mul(g.n, b.s));
    out.push({ a, b: q, value: Math.abs(b.s), offset: 0, apply: (val) => moveElements([id], G.mul(g.n, b.s - Math.sign(b.s) * val)) });
  }
}

// A door's, a window's or an opening's: how far it is from the ends of its wall, or from the walls that cross it.
function insertDims(doc: Doc, regen: Regen, el: ElementRecord, id: string, out: TempDim[]) {
  const g = regen.get(id);
  const hg = regen.get<WallGeo>(el.hostId as string);
  if (!g || !hg || el.t === undefined) return;
  const along = el.t;
  const cuts = [0, hg.L];
  for (const w of hg.arc ? [] : doc.byCat('wall')) {
    if (w.id === el.hostId) continue;
    const wg = regen.get(w.id);
    if (!wg || wg.arc) continue;
    const X = G.segSeg(hg.center[0], hg.center[1], ...extendSeg(wg.center[0], wg.center[1], wg.T), 1e-6);
    if (X) cuts.push(X.t * hg.L + G.dot(G.sub(hg.center[0], hg.a), hg.d));
  }
  let lo = -Infinity, hi = Infinity;
  for (const u of cuts) {
    if (u < along - g.w / 2 + 0.5 && u > lo) lo = u;
    if (u > along + g.w / 2 - 0.5 && u < hi) hi = u;
  }
  const at = (u: number) => wallFrame(hg, u).p;
  if (Number.isFinite(lo)) out.push({ a: at(lo), b: at(along), value: along - lo, offset: 20, apply: (val) => doc.setEl(id, { t: lo + val }) });
  if (Number.isFinite(hi)) out.push({ a: at(along), b: at(hi), value: hi - along, offset: 20, apply: (val) => doc.setEl(id, { t: hi - val }) });
}

// An element at a point (pointDims): how far it is from the two nearest grids, or walls alongside it, that run different ways.
function placedDims(doc: Doc, regen: Regen, el: ElementRecord, p: PointLike, out: TempDim[]) {
  const id = el.id;
  const lines: { a: PointLike; b: PointLike; seg?: boolean }[] = doc.byCat('grid').filter(hasEnds).map((gr) => ({ a: gr.a, b: gr.b }));
  if (el.cat !== 'column') {
    const lv = el.levelId || el.baseLevel;
    for (const w of doc.byCat('wall')) {
      const wg = w.baseLevel === lv && regen.get(w.id);
      if (wg && !wg.arc) lines.push({ a: wg.center[0], b: wg.center[1], seg: true });
    }
  }
  const picks: { d: number, foot: PointLike, dirv: PointLike }[] = [];
  for (const ln of lines) {
    const pr = G.projectOnLine(p, ln.a, ln.b);
    if (ln.seg && (pr.t < -0.02 || pr.t > 1.02)) continue; // walls only alongside the element
    const dd = G.dist(pr.p, p);
    const dirv = G.norm(G.sub(ln.b, ln.a));
    if (picks.some((q) => Math.abs(G.cross(q.dirv, dirv)) < 0.2 && q.d <= dd)) continue;
    for (let i = picks.length - 1; i >= 0; i--) if (Math.abs(G.cross(picks[i].dirv, dirv)) < 0.2 && picks[i].d > dd) picks.splice(i, 1);
    picks.push({ d: dd, foot: pr.p, dirv });
  }
  picks.sort((x, y) => x.d - y.d);
  for (const pk of picks.slice(0, 2)) {
    if (pk.d < 0.5) continue;
    const nrm = G.norm(G.sub(p, pk.foot));
    out.push({ a: pk.foot, b: p, value: pk.d, offset: 14, apply: (val) => moveElements([id], G.mul(nrm, val - pk.d)) });
  }
}

// A beam's: its length in plan; changing it moves the end.
function beamDims(doc: Doc, id: string, a: PointLike, b: PointLike, out: TempDim[]) {
  const L = G.dist(a, b);
  const dd = G.norm(G.sub(b, a));
  if (L > 1) out.push({ a, b, value: L, offset: 20, label: 'L ', apply: (val) => { if (val > 10) doc.setEl(id, { b: G.add(a, G.mul(dd, val)) }); } });
}

// A grid's: how far it is from the nearest grid in line with it, each side.
function gridDims(doc: Doc, _regen: Regen, el: ElementRecord, id: string, out: TempDim[]) {
  if (!hasEnds(el)) return;
  const dd = G.norm(G.sub(el.b, el.a));
  const n = G.perp(dd);
  const best: { pos?: number, neg?: number } = {};
  for (const gr of doc.byCat('grid')) {
    if (gr.id === id || !hasEnds(gr)) continue;
    const od = G.norm(G.sub(gr.b, gr.a));
    if (Math.abs(G.cross(od, dd)) > 0.01) continue;
    const s = G.dot(G.sub(gr.a, el.a), n);
    const k = s > 0 ? 'pos' : 'neg';
    const was = best[k];
    if (!was || Math.abs(s) < Math.abs(was)) best[k] = s;
  }
  for (const k of ['pos', 'neg'] as const) {
    const s = best[k];
    if (s == null) continue;
    const a = G.lerp(el.a, el.b, 0.15);
    out.push({ a, b: G.add(a, G.mul(n, s)), value: Math.abs(s), offset: 0, apply: (val) => moveElements([id], G.mul(n, s - Math.sign(s) * val)) });
  }
}


// Temporary dimensions in a 3D view: the plan ones lifted to where they can be seen (wall and
// column tops, an insert's sill on the wall face toward the camera, the bottom of components),
// plus heights, offsets and the elevation of horizontal runs. Points are [x, y, z]; `away` is a
// point of the element the dimension is drawn clear of.
export function tempDims3d(id: string, v: Pick<View3dController, 'camPos'>): TempDim[] {
  const doc = app.doc, regen = app.regen;
  const el = doc.el(id);
  const g = el && !el.pinned && regen.get(id);
  if (!g) return [];
  const cam = v.camPos ? [v.camPos.x * 1000, v.camPos.y * 1000] : null;
  const nearer = (p: PointLike, q: PointLike) => (cam && G.dist(q, cam) < G.dist(p, cam) ? q : p);
  const at = (p: PointLike, z: number) => [p[0], p[1], z];
  const plan = planDims(id);
  const lifted = (z: number, away: PointLike | null, face = (p: PointLike) => p) => plan.map((td) => ({ ...td, a: at(face(td.a), z), b: at(face(td.b), z), away }));
  const signed = (v0: number, set: (x: number) => object) => { const s = v0 < 0 ? -1 : 1; return (val: number) => doc.setEl(id, set(s * val)); };
  const out: TempDim[] = [];
  const c: Dims3d = { doc, regen, el, g, id, cam, plan, out, nearer, at, lifted, signed };
  switch (el.cat) {
    case 'wall': wallDims3d(c); break;
    case 'door': case 'window': case 'opening': insertDims3d(c); break;
    case 'column': case 'acolumn': columnDims3d(c); break;
    case 'beam': beamDims3d(c); break;
    case 'floor': case 'ceiling': case 'roof': slabDims3d(c); break;
    default: otherDims3d(c);
  }
  return out;
}

/** What the 3D temporary dimensions of an element are worked out with (tempDims3d): the element and its geometry,
 * the camera's plan position, the plan dimensions, and helpers to place, lift and apply them; `out` takes them. */
interface Dims3d {
  doc: Doc; regen: Regen; el: ElementRecord; g: Geo; id: string; cam: number[] | null; plan: TempDim[]; out: TempDim[];
  nearer(p: PointLike, q: PointLike): PointLike;
  at(p: PointLike, z: number): number[];
  lifted(z: number, away: PointLike | null, face?: (p: PointLike) => PointLike): TempDim[];
  signed(v0: number, set: (x: number) => object): (val: number) => void;
}

// A wall's: the plan ones along its top, and its height at the end nearer the camera.
function wallDims3d(c: Dims3d) {
  const { doc, el, g, id, nearer, at, lifted, out } = c;
  const mid = wallFrame(g as WallGeo, g.L * 0.5).p;
  out.push(...lifted(g.z1, null).map((td) => ({ ...td, offset: td.offset || 0 })));
  if (!g.curtain && !el.profile && !el.attachTop && !el.attachBase && hasEnds(el)) {
    const end = nearer(el.a, el.b);
    out.push({ a: at(end, g.z0), b: at(end, g.z1), value: g.z1 - g.z0, label: 'H ', away: at(mid, (g.z0 + g.z1) / 2), apply: (val) => { if (val >= 50) doc.setEl(id, topPatch(el, g.z0 + val)); } });
  }
}

// A door's, a window's or an opening's: on the wall face toward the camera, along its bottom; its sill and head.
function insertDims3d(c: Dims3d) {
  const { doc, regen, el, g, id, cam, at, lifted, out } = c;
  const hg = regen.get<WallGeo>(el.hostId as string);
  if (!hg || el.t === undefined) return;
  const along = el.t;
  // on the wall face toward the camera, along the bottom of the opening
  const fr = wallFrame(hg, along);
  const side = cam && G.dot(fr.n, G.sub(cam, fr.p)) < 0 ? -1 : 1;
  const face = (p: PointLike) => G.add(p, G.mul(wallFrame(hg, wallProject(hg, p).u).n, (side * hg.T) / 2));
  const lz = doc.elev(doc.el(el.hostId as string)?.baseLevel);
  const sill = el.sill ?? 0;
  const ctr = at(face(fr.p), g.z0 + g.h / 2);
  out.push(...lifted(g.z0, ctr, face));
  const jamb = (u: number) => face(wallFrame(hg, u).p);
  if (sill > 1) out.push({ a: at(jamb(along - g.w / 2), lz), b: at(jamb(along - g.w / 2), lz + sill), value: sill, label: 'Sill ', away: ctr, apply: (val) => doc.setEl(id, { sill: val }) });
  if (g.h > 0) out.push({ a: at(jamb(along + g.w / 2), lz), b: at(jamb(along + g.w / 2), lz + sill + g.h), value: sill + g.h, label: 'Head ', away: ctr, apply: (val) => { if (val > g.h) doc.setEl(id, { sill: val - g.h }); } });
}

// A column's: the plan ones at its top, and its height at the corner nearest the camera.
function columnDims3d(c: Dims3d) {
  const { doc, el, g, id, cam, at, lifted, out } = c;
  if (!hasPoint(el)) return;
  out.push(...lifted(g.z1, at(el.p, g.z1)));
  if (!el.attachTop) {
    const corner = g.outer.reduce((best: PointLike, q: PointLike) => (cam && G.dist(q, cam) < G.dist(best, cam) ? q : best), g.outer[0]);
    out.push({ a: at(corner, g.z0), b: at(corner, g.z1), value: g.z1 - g.z0, label: 'H ', away: at(el.p, (g.z0 + g.z1) / 2), apply: (val) => { if (val >= 50) doc.setEl(id, topPatch(el, g.z0 + val)); } });
  }
}

// A beam's or a brace's: its length, its offset when level, a brace's rise.
function beamDims3d(c: Dims3d) {
  const { doc, el, g, id, at, plan, signed, out } = c;
  const lz = doc.elev(el.levelId);
  const off = el.offA ?? 0;
  const zA = lz + off, zB = doc.elev(el.levelB || el.levelId) + (el.offB ?? off);
  const sloped = Math.abs(zB - zA) > 1;
  // length along the top (beams) or at the foot (braces)
  out.push(...plan.map((td) => ({ ...td, a: at(td.a, zA), b: at(td.b, zA), away: at(G.mid(g.axisA, g.axisB), zA - (g.prof?.depth || 300)) })));
  if (!sloped && Math.abs(off) > 1) {
    const m = G.mid(g.axisA, g.axisB);
    out.push({ a: at(m, lz), b: at(m, lz + off), value: Math.abs(off), label: 'Offset ', apply: signed(off, (x) => ({ offA: x, offB: x })) });
  }
  if (sloped && hasEnds(el)) {
    // a brace: how far its top end rises above its foot, at the top end
    const lzB = doc.elev(el.levelB || el.levelId);
    out.push({ a: at(el.b, zA), b: at(el.b, zB), value: Math.abs(zB - zA), label: 'Rise ', away: at(el.a, zA), apply: (val) => { if (val > 1) doc.setEl(id, { offB: zA + Math.sign(zB - zA) * val - lzB }); } });
  }
}

// A floor's, a ceiling's or a roof's: its height above its storey, at the corner nearest the camera.
function slabDims3d(c: Dims3d) {
  const { doc, el, cam, at, signed, out } = c;
  // height of the top (floors), the ceiling, or the roof's base above the level
  const key = el.cat === 'roof' ? 'baseOffset' : 'offset';
  const off = el[key] ?? 0;
  if (Math.abs(off) < 1) return;
  const lz = doc.elev(el.levelId);
  const boundary = el.boundary;
  if (!boundary?.length) return;
  const corner = boundary.reduce((best: PointLike, q: PointLike) => (cam && G.dist(q, cam) < G.dist(best, cam) ? q : best), boundary[0]);
  const ctr = G.polyCentroid(boundary);
  out.push({ a: at(corner, lz), b: at(corner, lz + off), value: Math.abs(off), label: el.cat === 'ceiling' ? 'H ' : 'Offset ', away: at(ctr, lz + off), apply: signed(off, (x) => ({ [key]: x })) });
}

// Any other: an MEP run's elevation, a stair's or a ramp's width and height, or an element at a point's plan ones and offset.
function otherDims3d(c: Dims3d) {
  const { doc, el, g, id, cam, at, lifted, signed, out } = c;
  if (mepRun(el.cat)) { // an MEP run (its class says how it runs): its elevation, where it is level
    const lz = doc.elev(el.levelId);
    if (g.vertical || Math.abs(g.A[2] - g.B[2]) > 1) return;
    const off = g.A[2] - lz;
    if (Math.abs(off) > 1) {
      const m = G.mid(g.A, g.B);
      out.push({ a: at(m, lz), b: at(m, g.A[2]), value: Math.abs(off), label: 'Elev ', apply: signed(off, (x) => ({ offA: x, offB: x })) });
    }
    return;
  }
  if (el.runs?.[0]?.a) { // drawn as runs (a stair, a ramp): its width, and its height when it has no top storey
    const r0 = el.runs[0];
    const d = G.norm(G.sub(r0.b, r0.a)), n = G.perp(d);
    const w = el.width || doc.type(el.typeId)?.width || 1200;
    const z0 = g.z0 ?? doc.elev(el.baseLevel) + (el.baseOffset || 0);
    const z1 = g.z1 ?? z0 + (el.height || 3000);
    const side = cam && G.dot(n, G.sub(cam, r0.a)) < 0 ? -1 : 1;
    const edge = G.add(r0.a, G.mul(n, (side * w) / 2));
    out.push({ a: at(G.add(r0.a, G.mul(n, -w / 2)), z0), b: at(G.add(r0.a, G.mul(n, w / 2)), z0), value: w, label: 'W ', away: at(G.add(r0.a, G.mul(d, 300)), z0), apply: (val) => { if (val >= 300) doc.setEl(id, { width: val }); } });
    if (!el.topLevel) out.push({ a: at(edge, z0), b: at(edge, z1), value: z1 - z0, label: 'H ', away: at(G.add(r0.a, G.mul(d, 300)), (z0 + z1) / 2), apply: (val) => { if (val >= 300) doc.setEl(id, { height: val }); } });
    return;
  }
  if (!pointDims(el.cat) || !hasPoint(el)) return;
  const zTop = el.cat === 'footing' || categories.get(el.cat)?.pointDims === 'top'; // (dimensioned at its top)
  const z = zTop ? g.z1 : g.zBase ?? g.z0;
  out.push(...lifted(z, at(el.p, z)));
  if (el.cat === 'furniture' || mepComponent(el.cat)) {
    const lz = doc.elev(el.levelId);
    const off = el.offset ?? doc.type(el.typeId)?.offset ?? 0;
    if (Math.abs(off) > 1) out.push({ a: at(el.p, lz), b: at(el.p, lz + off), value: Math.abs(off), label: 'Offset ', apply: signed(off, (x) => ({ offset: x })) });
  }
}


function extendSeg(a: PointLike, b: PointLike, by: number): [PointLike, PointLike] {
  const d = G.norm(G.sub(b, a));
  return [G.sub(a, G.mul(d, by)), G.add(b, G.mul(d, by))];
}

// ---------------------------------------------------------------- types
/** A control of the one selected element in a view: a grip to drag, or a control to click (a flip, a join, the pin, a grid's bubble). */
export interface Grip {
  /** The element (or the view) it belongs to. */
  id: string;
  /** Where it is, [x, y] in the view's coordinates. */
  p: PointLike;
  /** How a grip is drawn: a dot, or a triangle ('tri') pointing along dir; a flip control's arrows point along dir too. */
  shape?: string;
  dir?: PointLike;
  /** What the status bar says over it. */
  hint?: string;
  /** A control: what a click does. */
  click?(): void;
  /** A grip: while it is dragged to cur, what is drawn meanwhile, and the drop. */
  drag?(cur: Point2, e: PointerInput): void;
  overlay?(g: OverlayGfx, cur: Point2 | null | undefined): void;
  drop?(cur: Point2, e: PointerInput): void;
  /** Which control it is: a flip, a wall end's join (joined or not), the pin, a lock (locked or not), equal spacing, or a box (on or not). */
  flip?: boolean;
  join?: boolean;
  joined?: boolean;
  pin?: boolean;
  lock?: boolean;
  locked?: boolean;
  eqT?: boolean;
  box?: boolean;
  on?: boolean;
}

/** A drag under way in the select tool: a selection window (screen pixels), a move of the selection, or a grip. */
type SelectDrag =
  | { kind: 'box', a: PointLike, start?: undefined, ignore?: undefined }
  | { kind: 'move', start: Point2, ids: string[], ignore: Set<string>, delta: PointLike }
  | { kind: 'grip', grip: Grip, start: PointLike, ignore: Set<string>, cur?: Point2 };

/** A temporary dimension of the selected element: from a to b (plan [x, y], or [x, y, z] in 3D), its value and label, and what a new value typed in it does. */
export interface TempDim {
  a: PointLike;
  b: PointLike;
  value: number;
  label?: string;
  /** How far from the element it is drawn, in screen pixels. */
  offset?: number;
  /** In 3D: a point of the element the dimension is drawn clear of. */
  away?: PointLike | null;
  apply(val: number): void;
}
