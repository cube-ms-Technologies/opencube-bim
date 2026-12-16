// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The tool that places a door, a window or a wall opening in a wall: it follows the wall under the
// cursor, previews the element there, numbers a door, and tags it where tags are loaded.
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { Tool, opt } from '../../src/plugin/tools.js';
import { viewRange } from '../../src/plugin/views.js';
import { wallFrame, wallProject } from '../../src/plugin/geometry.js';
import { nextMark } from '../../src/plugin/model.js';
import { fmtLen } from '../../src/core/units.js';
import { drawHosted } from './plan.js';
import { paintItem } from '../../src/views/painter.js';
import { categories } from '../../src/kernel/api.js';
import { TAG_OFF } from '../../src/views/annotations.js';
import { shell } from '../../src/plugin/ui.js';
import type { Vec2 } from '../../src/core/geom.js';
import type { WallGeo } from '../../src/plugin/geometry.js';
import type { DraftOf } from '../../src/plugin/model.js';
import type { ElementRecord, TypeRecord } from '../../src/plugin-api/declared.js';
import type { PointerInput } from '../../src/plugin-api/tools.js';
import type { OverlayGfx, ViewController } from '../../src/plugin/tools.js';
import type { Item, Push } from '../../src/plugin/views.js';
import type { InsertShape } from './geom.js';

/** Where the insert would go: the wall under the cursor and its geometry, the distance along it and the side it faces, or why it cannot go there. */
interface Located { w: ElementRecord; g: WallGeo; t: number; flipFacing?: boolean; error: string | null }
/** The wall nearest the cursor: its geometry, how far the cursor is from it, where along it, and to which side. */
interface Near { w: ElementRecord; g: WallGeo; d: number; u: number; off: number }
function previewItems(fn: (push: Push, pt: () => void) => void) {
  const items: Item[] = [];
  fn((it) => items.push(it), () => {});
  return items;
}

export class HostedTool extends Tool {
  /** 'door', 'window' or 'opening'. */
  declare cat: string;
  declare drawsIn3d: boolean;
  /** A wall opening's height. */
  declare h: number;
  /** Whether a door is hinged on its other side (Space). */
  declare hand: boolean;
  declare in3d: boolean;
  declare label: string;
  /** Where the insert would go now, or null. */
  declare loc: Located | null;
  declare name: string;
  /** A wall opening's sill height. */
  declare sill: number;
  /** Whether a door or window is tagged when placed. */
  declare tag: boolean;
  declare typeCat: string | null;
  /** A wall opening's width. */
  declare w: number;
  constructor(cat: string) {
    super();
    this.cat = cat;
    this.name = cat;
    this.label = cat === 'door' ? 'Door' : cat === 'window' ? 'Window' : 'Wall Opening';
    this.typeCat = cat === 'opening' ? null : cat;
    this.tag = cat !== 'opening';
    this.hand = false;
    this.w = 1000; this.h = 2100; this.sill = 0;
    this.in3d = true; this.drawsIn3d = true;
  }
  get type(): TypeRecord | null { return this.cat === 'opening' ? null : app.doc.type(shell().toolType(this.cat)) || app.doc.defaultType(this.cat); }
  wantsSnap() { return false; }
  start() {
    if (!this.planLevel()) { this.exit(); return; }
    this.setPrompt(`Hover over a wall to place the ${this.label.toLowerCase()}. The cursor side sets the swing; Space flips the hinge side.`);
  }
  options() {
    if (this.cat === 'opening') return [opt.len('Width:', this.w, (v: number) => { this.w = v; }), opt.len('Height:', this.h, (v: number) => { this.h = v; }), opt.len('Sill:', this.sill, (v: number) => { this.sill = v; })];
    return this.view?.kind === 'plan' && categories.has('tag') ? [opt.check('Tag When Placed', this.tag, (v: boolean) => { this.tag = v; })] : []; // tags belong to plans, and to the plugin that brings them
  }
  onKey(ev: KeyboardEvent) {
    if (ev.key === ' ') { ev.preventDefault(); this.hand = !this.hand; this.redraw(); return true; }
    return false;
  }
  size() {
    const t = this.type;
    return this.cat === 'opening' || !t ? { w: this.w, h: this.h } : { w: t.w ?? this.w, h: t.h ?? this.h };
  }
  locate(e: PointerInput, v: ViewController): Located | null {
    let best: Near | null = null;
    if (v.kind === '3d') {
      // the wall under the cursor (or the wall of the door or window under it), at the hit face
      let w = (e.hitId && app.doc.el(e.hitId)) as ElementRecord | null | undefined;
      if (w?.hostId) w = app.doc.el(w.hostId as string);
      const g = w?.cat === 'wall' && app.regen.get<WallGeo>(w.id);
      if (g && e.hitRaw) { const pr = wallProject(g, e.hitRaw as Vec2); best = { w, g, d: pr.dist, u: pr.u, off: pr.off } as Near; }
    } else if (v.view) {
      const R = viewRange(app.doc, v.view);
      for (const w of app.doc.byCat('wall')) {
        const g = app.regen.get<WallGeo>(w.id);
        if (!g || g.z0 > R.cut || g.z1 < R.cut) continue;
        const pr = wallProject(g, e.raw as Vec2);
        if (pr.u < -10 || pr.u > g.L + 10) continue;
        const tol = g.T / 2 + 12 / v.k;
        if (pr.dist <= tol && (!best || pr.dist < best.d)) best = { w, g, d: pr.dist, u: pr.u, off: pr.off };
      }
    }
    if (!best) return null;
    const { w, g } = best;
    const { w: ow } = this.size();
    let t = best.u;
    // snap to the wall midpoint and keep the opening inside the wall
    if (Math.abs(t - g.L / 2) * v.k < 8) t = g.L / 2;
    t = Math.round(t);
    t = G.clamp(t, ow / 2, g.L - ow / 2);
    if (g.curtain) return { error: 'Doors and windows cannot go in a glazed facade.', w, g, t };
    const extSide = g.s; // +1 when the exterior is on the left of a->b
    const cursorExt = Math.sign(best.off) === Math.sign(extSide);
    let err = null;
    if (g.L < ow) err = 'The wall is shorter than the opening.';
    for (const o of g.openings) {
      if (t + ow / 2 > o.u0 + 1 && t - ow / 2 < o.u1 - 1) err = 'The opening would overlap another insert.';
    }
    return { w, g, t, flipFacing: this.cat === 'door' ? cursorExt : false, error: err };
  }
  onMove(e: PointerInput, v: ViewController) { this.loc = this.locate(e, v); this.redraw(); }
  // The insert at a located spot, as an element object.
  props(L: Located) {
    const t = this.type;
    const el: DraftOf<'elements'> = { cat: this.cat, hostId: L.w.id, t: L.t, flipFacing: L.flipFacing, flipHand: this.hand };
    if (this.cat === 'opening') Object.assign(el, { w: this.w, h: this.h, sill: this.sill });
    else if (t) { el.typeId = t.id; el.sill = this.cat === 'window' ? (t.sill ?? 900) : 0; }
    return el;
  }
  ghosts() { return this.loc && !this.loc.error ? [this.props(this.loc)] : []; }
  // In 3D the temporary dimensions run along the base of the wall being hovered.
  planeZ(v?: ViewController | null) { return this.loc?.g ? this.loc.g.z0 : super.planeZ(v); }
  onDown(e: PointerInput, v: ViewController) {
    const L = this.locate(e, v);
    if (!L) { shell().toast('Place it on a wall.', 'warn'); return; }
    if (L.error) { shell().toast(L.error, 'err'); return; }
    if (this.cat !== 'opening' && !this.type) { shell().toast(`There is no ${this.cat} type to place.`, 'warn'); return; }
    app.doc.run(this.label, () => {
      const el = this.props(L);
      if (this.cat === 'door') el.mark = nextMark('door');
      const added = app.doc.addEl(el);
      if (this.tag && v.kind === 'plan' && categories.has('tag')) {
        const side = G.mul(wallFrame(L.g, L.t).n, L.g.s * (L.g.T / 2 + TAG_OFF * (v.view?.scale || 100) / 100));
        app.doc.addEl({ cat: 'tag', viewId: v.id, hostId: added.id, off: this.cat === 'window' ? side : G.mul(side, -1) });
      }
    });
  }
  drawOverlay(g: OverlayGfx, v: ViewController) {
    const L = this.loc;
    if (!L) return;
    const sz = this.size();
    const t: Partial<TypeRecord> = this.type || {};
    const hg = L.g;
    const fr = wallFrame(hg, L.t);
    const c = fr.p;
    const fake: InsertShape = {
      c, d: fr.d, n: fr.n, extN: G.mul(fr.n, hg.s), T: hg.T, w: sz.w, h: sz.h, z0: hg.z0, z1: hg.z0 + sz.h, type: t,
      facing: L.flipFacing ? -1 : 1, hand: this.hand ? -1 : 1, kind: t.kind || 'opening',
    };
    const color = L.error ? '#c0392b' : '#1f6fe5';
    if (v.kind !== '3d' && v.view) {
      // in 3D the insert itself is previewed; plans draw its plan symbol
      const R = viewRange(app.doc, v.view);
      const items = previewItems((push, pt) => drawHosted({ id: 'preview', cat: this.cat }, { ...fake, z0: R.cut - 1, z1: R.cut + 1 }, push, pt, R, 'medium'));
      for (const it of items) paintItem(g.ctx, it, v.xf, { dpr: v.dpr, k: v.k * v.dpr, color, lwMul: 1.2 });
    }
    // temporary dimensions to the wall ends
    const at = (u: number) => wallFrame(hg, u).p;
    g.tempDim(at(0), at(L.t - sz.w / 2), fmtLen(L.t - sz.w / 2), { offset: 22 });
    g.tempDim(at(L.t + sz.w / 2), at(hg.L), fmtLen(hg.L - L.t - sz.w / 2), { offset: 22 });
    if (L.error) g.text(G.add(c, G.mul(hg.n, hg.T)), L.error, { px: 11, color: '#c0392b', bg: '#fff' });
  }
}
