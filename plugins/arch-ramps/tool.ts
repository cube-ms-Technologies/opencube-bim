// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Ramp, drawn by its runs: click the start and the end of each run (centreline). The storeys and
// offsets set the rise and the type's Maximum Slope (1 : x) the run length it needs; each run stops
// at what is still needed and at the type's Maximum Run Length, and a landing joins each run to
// the next. Started with a ramp's id it is that ramp's Edit Sketch.
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import type { Doc } from '../../src/plugin/model.js';
import { Tool, opt, levelOptions } from '../../src/tools/tool.js';
import { fmtLen } from '../../src/core/units.js';
import { rampNeeds } from './geom.js';
import { RAMP_TYPES } from './catalog.js';
import { shell } from '../../src/plugin/ui.js';
import type { PointLike } from '../../src/core/geom.js';
import type { ElementRecord, TypeRecord } from '../../src/plugin-api/declared.js';
import type { Point2 } from '../../src/plugin-api/model.js';
import type { PointerInput } from '../../src/plugin-api/tools.js';
import type { OverlayGfx, ViewController } from '../../src/plugin/tools.js';
import type { RampNeeds, RunEnds } from './geom.js';

export function ensureRampTypes(doc: Doc = app.doc) {
  const has = doc.typesOf('ramp').length > 0;
  if (has && doc.settings.defaults?.ramp) return;
  doc.run('Load Ramp Types', () => {
    if (!has) for (const t of RAMP_TYPES) doc.add('types', structuredClone(t));
    if (!doc.settings.defaults?.ramp) doc.patch('meta', 'settings', { defaults: { ...(doc.settings.defaults || {}), ramp: doc.typesOf('ramp').find((t) => t.id === RAMP_TYPES[0].id)?.id || doc.typesOf('ramp')[0].id } });
  });
}

const railsOf = (id: string | null) => app.doc.byCat('railing').filter((r: ElementRecord) => r.hostId === id);

export class RampTool extends Tool {
  declare acceptsLength: boolean;
  /** Whether the top storey still follows the base storey (not chosen in Tool Options). */
  declare autoTop: boolean;
  declare baseOffset: number;
  declare drawsIn3d: boolean;
  /** The ramp whose sketch this edits, or null for a new ramp. */
  declare editId: string | null;
  /** The ramp's height when it has no top storey. */
  declare height: number;
  declare in3d: boolean;
  declare label: string;
  /** The base storey. */
  declare levelId: string;
  declare name: string;
  /** Railings on both sides: true or false, or null for as the type says. */
  declare railings: boolean | null;
  /** The runs drawn. */
  declare runs: RunEnds[];
  /** The start of the run being drawn, or null. */
  declare start0: Point2 | null;
  /** The top storey ('' for none: a fixed height), undefined until the tool starts. */
  declare topLevel: string | null | undefined;
  declare topOffset: number;
  declare typeCat: string | null;
  /** The ramp's width, or null for its type's. */
  declare width: number | null;
  constructor(editId: string | null = null) {
    super();
    this.name = 'ramp';
    this.label = 'Ramp';
    this.editId = editId;
    this.typeCat = editId ? null : 'ramp';
    this.runs = [];
    this.start0 = null;
    this.railings = null; // null: as the type says
    this.topLevel = undefined;
    this.topOffset = 0;
    this.baseOffset = 0;
    this.height = 600;
    this.width = null;
    this.acceptsLength = true;
    this.in3d = true; this.drawsIn3d = true;
    const el = editId ? app.doc.el(editId) : null;
    if (el) {
      if (el.baseLevel) this.levelId = el.baseLevel;
      this.baseOffset = el.baseOffset || 0;
      this.topLevel = el.topLevel || '';
      this.topOffset = el.topOffset || 0;
      this.height = el.height ?? 600;
      this.width = el.width || null;
      this.runs = (el.runs || []).map((r: RunEnds) => ({ a: [...r.a], b: [...r.b] }));
      this.railings = railsOf(editId).length > 0;
    }
  }

  get type(): Partial<TypeRecord> {
    const id = this.editId ? app.doc.el(this.editId)?.typeId : shell().toolType('ramp');
    return app.doc.type(id) || app.doc.defaultType('ramp') || {};
  }
  railingsOn() { return this.railings ?? this.type.railings !== false; }

  start() {
    ensureRampTypes(app.doc);
    if (this.editId) {
      if (!app.doc.el(this.editId)) { this.exit(); return; }
      this.prompt0();
      return;
    }
    const lv = this.planLevel();
    if (!lv) { this.exit(); return; }
    this.levelId = lv;
    if (this.topLevel === undefined) { this.topLevel = app.doc.levelAbove(lv)?.id || ''; this.autoTop = true; }
    this.prompt0();
  }
  // Runs lie on the base storey; a new storey (3D Tool Options, another plan) applies until the
  // first run is drawn.
  planeLevel() { return this.levelId; }
  levelChanged(v: ViewController | null | undefined) {
    const lv = this.levelOf(v);
    if (this.editId || !lv || this.runs.length || this.start0) return;
    this.levelId = lv;
    if (this.autoTop) this.topLevel = app.doc.levelAbove(lv)?.id || '';
    this.prompt0();
  }

  rampEl(runs: RunEnds[]) {
    return {
      cat: 'ramp', typeId: this.type.id, baseLevel: this.levelId, baseOffset: this.baseOffset || 0,
      topLevel: this.topLevel || null, topOffset: this.topLevel ? this.topOffset || 0 : 0, height: this.topLevel ? undefined : this.height,
      width: this.width || undefined, runs: runs.map((r) => ({ a: r.a, b: r.b })),
    };
  }
  needs(extra: RunEnds | null = null): RampNeeds { return rampNeeds(app.doc, this.rampEl([]), extra ? [...this.runs, extra] : this.runs); }

  // Where a run from a toward p ends: no longer than still needed nor than the type allows.
  runEnd(a: PointLike, p: PointLike, L = G.dist(a, p)) {
    const n = this.needs();
    const len = Math.min(Math.round(L), n.remaining, n.maxRun);
    return G.add(a, G.mul(G.norm(G.sub(p, a)), len));
  }

  prompt0() {
    const n = this.needs();
    const f = (x: number) => fmtLen(x);
    const lim = Number.isFinite(n.maxRun) ? ` Runs go up to ${f(n.maxRun)} between landings.` : '';
    if (this.start0) this.setPrompt(`Click the end of the run. ${f(n.placed)} of ${f(n.need)} placed, ${f(n.remaining)} remaining.${lim}`);
    else if (this.runs.length) this.setPrompt(n.remaining > 0.5 ? `${f(n.placed)} of ${f(n.need)} placed, ${f(n.remaining)} remaining. Click the start of the next run (a landing joins them), or Finish.` : 'The ramp reaches the top. Finish, or Esc to take the last run off.');
    else this.setPrompt(`Click the start of the first run (centreline). A rise of ${f(n.H)} at 1 : ${n.x} needs ${f(n.need)} of run.${lim}`);
  }

  options() {
    const ch = (fn: (v: number) => void) => (v: number) => { fn(v); this.prompt0(); this.redraw(); };
    return [
      opt.len('Base Offset:', this.baseOffset, ch((v) => { this.baseOffset = v; })),
      opt.select('Top Storey:', this.topLevel || '', levelOptions('Fixed height'), (v: string) => { this.topLevel = v; this.autoTop = false; shell().refreshOptions(); this.prompt0(); this.redraw(); }),
      ...(this.topLevel ? [opt.len('Top Offset:', this.topOffset, ch((v) => { this.topOffset = v; }))] : [opt.len('Height:', this.height, ch((v) => { if (v > 0) this.height = v; }))]),
      opt.len('Width:', this.width || this.type.width || 1200, ch((v) => { if (v >= 100) this.width = v; })),
      opt.check('Railings', this.railingsOn(), (v: boolean) => { this.railings = v; this.redraw(); }),
      opt.sep(),
      opt.button('✓ Finish', () => this.finishRamp(), { cls: 'ob-ok' }),
      opt.button('✗ Cancel', () => this.cancel(), { cls: 'ob-cancel' }),
    ];
  }
  contextTab() {
    return {
      title: this.editId ? 'Selected: Ramps > Edit Sketch' : 'Sketch: Ramp',
      panels: [{ title: 'Mode', items: [{ big: true, label: 'Finish', icon: 'finish', run: () => this.finishRamp() }, { big: true, label: 'Cancel', icon: 'cancel', run: () => this.cancel() }] }],
    };
  }
  cancel() { this.runs = []; this.start0 = null; this.exit(); }

  snapRef() { return this.start0; }
  escape() {
    if (this.start0) { this.start0 = null; this.prompt0(); this.redraw(); return true; }
    if (this.runs.length) { this.runs.pop(); this.prompt0(); this.redraw(); return true; }
    return false;
  }
  onDown(e: PointerInput) {
    if (!this.start0) {
      if (this.needs().remaining <= 0.5) { shell().toast('The ramp already reaches the top: Finish, or Esc to take the last run off.', 'warn'); return; }
      this.start0 = e.p; this.prompt0(); return;
    }
    if (G.dist(this.start0, e.p) < 100) return;
    this.addRun(this.start0, this.runEnd(this.start0, e.p));
  }
  onLength(L: number) {
    const v = this.view;
    if (!this.start0 || !v?.cursor || G.dist(this.start0, v.cursor) < 1) return;
    this.addRun(this.start0, this.runEnd(this.start0, v.cursor, L));
  }
  addRun(a: PointLike, b: PointLike) {
    if (G.dist(a, b) < 1) return;
    this.runs.push({ a, b });
    this.start0 = null;
    if (this.needs().remaining <= 0.5) { this.finishRamp(); return; }
    this.prompt0();
    this.redraw();
  }
  onMove() { if (this.start0) this.prompt0(); this.redraw(); }

  // The ramp as drawn so far (with the pending run to the cursor) and its railings, for the 3D
  // preview; editing, it stands in for the ramp and the railings being edited.
  ghosts(v: ViewController) {
    const runs = [...this.runs];
    if (this.start0 && v.cursor && G.dist(this.start0, v.cursor) > 100) runs.push({ a: this.start0, b: this.runEnd(this.start0, v.cursor) });
    if (!runs.length) return [];
    const ramp = { ...this.rampEl(runs), id: '__ramp', partial: true, ...(this.editId ? { replaces: this.editId } : {}) };
    const old = this.editId ? railsOf(this.editId) : [];
    const rails = this.railingsOn() ? ['left', 'right'].map((side, i) => ({ cat: 'railing', typeId: old[i]?.typeId || app.doc.defaultType('railing')?.id, hostId: '__ramp', side, levelId: this.levelId, ...(old[i] ? { replaces: old[i].id } : {}) })) : [];
    return [ramp, ...rails];
  }

  drawOverlay(g: OverlayGfx, v: ViewController) {
    const w = this.width || this.type.width || 1200;
    const drawRun = (a: PointLike, b: PointLike, color: string) => {
      const d = G.norm(G.sub(b, a)), n = G.perp(d), L = G.dist(a, b);
      const P = (u: number, s: number) => G.add(G.add(a, G.mul(d, u)), G.mul(n, (s * w) / 2));
      g.pl([P(0, -1), P(L, -1), P(L, 1), P(0, 1)], true, { color, w: 1.4, fill: 'rgba(31,111,229,0.06)' });
      g.line(a, b, { color, w: 0.8, dash: [6, 3] });
      const ah = Math.min(L * 0.3, 14 / v.k);
      g.pl([G.add(G.sub(b, G.mul(d, ah)), G.mul(n, ah * 0.4)), b, G.sub(G.sub(b, G.mul(d, ah)), G.mul(n, 0.4 * ah))], false, { color, w: 1 });
    };
    for (const r of this.runs) drawRun(r.a, r.b, '#1f6fe5');
    for (let i = 0; i + 1 < this.runs.length; i++) {
      const r = this.runs[i], q = this.runs[i + 1];
      const rn = G.perp(G.norm(G.sub(r.b, r.a))), qn = G.perp(G.norm(G.sub(q.b, q.a)));
      const pts = [G.add(r.b, G.mul(rn, w / 2)), G.add(r.b, G.mul(rn, -w / 2)), G.add(q.a, G.mul(qn, w / 2)), G.add(q.a, G.mul(qn, -w / 2))];
      if (G.dist(r.b, q.a) > 1) g.pl(G.convexHull(pts), true, { color: '#1f6fe5', w: 1 });
    }
    if (this.start0 && v.cursor && G.dist(this.start0, v.cursor) > 1) {
      const b = this.runEnd(this.start0, v.cursor);
      const L = G.dist(this.start0, b);
      if (L < 1) return;
      drawRun(this.start0, b, '#3d8bff');
      const n = this.needs({ a: this.start0, b });
      const d = G.norm(G.sub(b, this.start0));
      g.text(G.add(b, G.mul(G.perp(d), w / 2 + 30 / v.k)), `Run ${fmtLen(L)} · ${fmtLen(n.placed)} of ${fmtLen(n.need)} placed · ${fmtLen(n.remaining)} remaining`, { px: 11.5, bg: 'rgba(255,255,255,.9)' });
    }
  }

  finishRamp() {
    if (!this.runs.length) { shell().toast('Draw at least one run first.', 'warn'); return; }
    const doc = app.doc;
    const runs = this.runs.map((r) => ({ a: [...r.a], b: [...r.b] }));
    const n = this.needs();
    // Finish gives the last run what is left, so the ramp reaches its top at the type's slope
    if (n.remaining > 0.5) {
      const r = runs[runs.length - 1];
      r.b = G.add(r.b, G.mul(G.norm(G.sub(r.b, r.a)), n.remaining));
    }
    const el = this.rampEl(runs);
    const rails = this.railingsOn();
    let id = this.editId;
    doc.run(this.editId ? 'Edit Ramp Sketch' : 'Ramp', () => {
      if (id) {
        const { runs: rr, baseOffset, topLevel, topOffset, height, width } = el;
        doc.setEl(id, { runs: rr, baseOffset, topLevel, topOffset, height, width });
      } else id = doc.addEl(el).id;
      const have = railsOf(id);
      if (rails && !have.length) {
        const rt = doc.defaultType('railing');
        if (rt) for (const side of ['left', 'right']) doc.addEl({ cat: 'railing', typeId: rt.id, hostId: id, side, levelId: this.levelId });
      } else if (!rails) for (const r of have) doc.delEl(r.id);
    });
    if (n.remaining > 0.5) shell().toast(`The last run was lengthened by ${fmtLen(n.remaining)} so the ramp reaches its top at 1 : ${n.x}.`);
    const edited = this.editId;
    this.runs = [];
    this.start0 = null;
    this.exit();
    if (edited) shell().setSelection([edited]);
  }
}
