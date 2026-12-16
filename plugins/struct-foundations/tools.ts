// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Pad Footing: placed at a point, or under every column. Strip Footing: under the walls clicked.
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { Tool, opt, PointTool } from '../../src/plugin/tools.js';
import { shell } from '../../src/plugin/ui.js';
import type { Vec2 } from '../../src/core/geom.js';
import type { ElementRecord, TypeRecord } from '../../src/plugin-api/declared.js';
import type { PointerInput } from '../../src/plugin-api/tools.js';
import type { ViewController } from '../../src/plugin/tools.js';
import { hasPoint } from '../../src/plugin/model.js';

export class FootingTool extends PointTool {
  declare typeCat: string;
  constructor() { super('footing', 'Pad Footing'); this.typeCat = 'footing'; }
  get type(): TypeRecord | undefined {
    const t = app.doc.type(shell().toolType('footing'));
    return t && (t.form || 'isolated') === 'isolated' ? t : app.doc.typesOf('footing').find((x: TypeRecord) => (x.form || 'isolated') === 'isolated');
  }
  options() { return [opt.button('At Columns', () => this.atColumns())]; }
  footprint(p: Vec2) {
    const t = this.type, w = (t?.w ?? 0) / 2, l = (t?.l ?? 0) / 2;
    return [[-w, -l], [w, -l], [w, l], [-w, l]].map((q) => G.add(G.rotate(q, this.rot), p));
  }
  props(p: Vec2, v: ViewController | null | undefined, offset = 0, levelId: string | null = this.levelOf(v)) {
    return this.type && levelId ? { cat: 'footing', typeId: this.type.id, p, rot: this.rot, levelId, offset, mark: '' } : null;
  }
  create(p: Vec2, v: ViewController | null | undefined, offset?: number, levelId?: string) { const el = this.props(p, v, offset, levelId); return el && app.doc.addEl(el); }
  atColumns() {
    const v = this.view;
    let cols = [...app.selection].map((id) => app.doc.el(id)).filter((e): e is ElementRecord => e?.cat === 'column');
    if (!cols.length) {
      // columns that start at or below this level
      const lv = app.doc.elev(this.levelOf(v));
      cols = app.doc.byCat('column').filter((c: ElementRecord) => { const g = app.regen.get(c.id); return g && Math.abs(g.z0 - lv) < 3000; });
      const z0 = (c: ElementRecord) => app.regen.get(c.id)?.z0 ?? Infinity;
      const minZ = Math.min(...cols.map(z0));
      cols = cols.filter((c: ElementRecord) => Math.abs(z0(c) - minZ) < 1);
    }
    const existing = app.doc.byCat('footing');
    let n = 0;
    app.doc.run('Footings at Columns', () => {
      for (const c of cols) {
        const cg = app.regen.get(c.id);
        if (!cg || !hasPoint(c) || existing.some((f: ElementRecord) => f.p && G.eq(f.p, c.p, 5))) continue;
        this.create(c.p, v, cg.z0 - app.doc.elev(c.baseLevel), c.baseLevel);
        n++;
      }
    });
    shell().toast(n ? `${n} footings placed under columns.` : 'Every column already has a footing.');
  }
}

export class WallFootingTool extends Tool {
  declare cursor: string;
  declare label: string;
  declare name: string;
  declare typeCat: string;
  constructor() { super(); this.name = 'wallFooting'; this.label = 'Strip Footing'; this.typeCat = 'footing'; this.cursor = 'pointer'; }
  wantsSnap() { return false; }
  get type(): TypeRecord | undefined {
    const t = app.doc.type(shell().toolType('footing'));
    return t?.form === 'wall' ? t : app.doc.typesOf('footing').find((x: TypeRecord) => x.form === 'wall');
  }
  start() { this.setPrompt('Click walls to add a strip footing under each. Select several walls first and press Finish to do them together.'); }
  options() { return [opt.button('Under Selected Walls', () => this.selected())]; }
  onMove(e: PointerInput, v: ViewController) { const h = v.hitTest(e.sx, e.sy, { filter: (it) => it.cat === 'wall' })[0]; v.hover = h?.id || null; }
  onDown(e: PointerInput, v: ViewController) {
    const h = v.hitTest(e.sx, e.sy, { filter: (it) => it.cat === 'wall' })[0];
    if (!h?.id) return;
    this.make([h.id]);
  }
  selected() { this.make([...app.selection].filter((id) => app.doc.el(id)?.cat === 'wall')); }
  make(ids: string[]) {
    const have = new Set(app.doc.byCat('footing').map((f: ElementRecord) => f.hostId).filter(Boolean));
    const todo = ids.filter((id) => !have.has(id));
    if (!todo.length) { shell().toast('Those walls already have footings.', 'warn'); return; }
    const type = this.type;
    if (!type) { shell().toast('There is no strip footing type to place.', 'warn'); return; }
    app.doc.run('Strip Footing', () => { for (const id of todo) app.doc.addEl({ cat: 'footing', typeId: type.id, hostId: id, offset: 0 }); });
  }
}
