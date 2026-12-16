// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Connect Top/Bottom: the selected walls' tops run under, or their bottoms stand on, the roof, slab
// or ceiling clicked next. Where a wall is not under (or over) it, the wall keeps its own top
// (bottom); where it crosses the element's edge, its height steps there. A connected wall follows
// the element as it changes (attachProfile in src/geometry/regen.js).
import { app } from '../../src/plugin.js';
import { Tool, opt } from '../../src/plugin/tools.js';
import { catLabel } from '../../src/plugin/model.js';
import { shell } from '../../src/plugin/ui.js';
import type { ElementRec } from '../../src/plugin/model.js';
import type { PointerInput } from '../../src/plugin-api/tools.js';
import type { ViewController } from '../../src/plugin/tools.js';

export const CONNECT_TO = new Set(['roof', 'floor', 'ceiling']);

export class ConnectTool extends Tool {
  declare cursor: string;
  /** The end it connects: the walls' tops ('top') or their bottoms ('base'). */
  declare end: 'top' | 'base';
  declare label: string;
  declare name: string;
  /** The walls it connects, by id. */
  declare walls: string[];
  constructor(walls: string[], end: 'top' | 'base' = 'top') {
    super();
    this.name = 'connectTop';
    this.label = 'Connect Top/Bottom';
    this.walls = walls;
    this.end = end;
    this.cursor = 'pointer';
  }

  wantsSnap() { return false; }

  text() {
    const n = this.walls.length;
    return `Connect ${this.end === 'top' ? 'Top' : 'Bottom'}: click the roof, slab or ceiling that ${n === 1 ? 'the wall\'s' : `the ${n} walls'`} ${this.end === 'top' ? 'top runs under' : 'bottom stands on'} (in a ceiling plan for a ceiling). Esc stops.`;
  }

  start() { this.setPrompt(this.text()); }

  options() {
    return [opt.select('Connect:', this.end, [['top', 'Top'], ['base', 'Bottom']], (v: 'top' | 'base') => { this.end = v; this.setPrompt(this.text()); }, { name: 'Connect' })];
  }

  target(id: string): ElementRec | null { const el = app.doc.el(id); return el && CONNECT_TO.has(el.cat) ? el : null; }

  hit(e: PointerInput, v: ViewController) { return v.hitTest?.(e.sx, e.sy, { filter: (it) => CONNECT_TO.has(it.cat) })?.[0] || null; }

  onMove(e: PointerInput, v: ViewController) {
    const id = this.hit(e, v)?.id || null;
    if (v.hover !== id) { v.hover = id; this.redraw(); }
  }

  onDown(e: PointerInput, v: ViewController) {
    const h = this.hit(e, v);
    if (h) this.connect(h.id);
    else shell().toast('Click the edge of a roof, slab or ceiling.', 'warn');
  }

  // in a 3D view, what was clicked: the first roof, slab or ceiling under the pointer
  onPick3d(ids: string[]) {
    const id = ids.find((x) => this.target(x));
    if (id) this.connect(id);
    else shell().toast('Click a roof, slab or ceiling.', 'warn');
  }

  connect(id: string) {
    const t = this.target(id);
    if (!t) return;
    const key = this.end === 'top' ? 'attachTop' : 'attachBase';
    const walls = this.walls.filter((w) => app.doc.el(w)?.cat === 'wall');
    app.doc.run(this.end === 'top' ? 'Connect Top' : 'Connect Bottom', () => {
      for (const w of walls) app.doc.setEl(w, { [key]: id });
    });
    const n = walls.length;
    shell().toast(`${n === 1 ? 'The wall\'s' : `${n} walls'`} ${this.end === 'top' ? 'top runs under' : 'bottom stands on'} the ${catLabel(t.cat, false).toLowerCase()} now.`);
    this.exit();
    shell().setSelection(walls);
  }
}

/** Connect Top/Bottom: with walls selected, the tool that asks what to connect them to. */
export function startConnect(ids: string[]) {
  const walls = ids.filter((id) => app.doc.el(id)?.cat === 'wall');
  if (!walls.length) { shell().toast('Select walls first.', 'warn'); return; }
  if (![...CONNECT_TO].some((c) => app.doc.byCat(c).length)) { shell().toast('There is no roof, slab or ceiling to connect to.', 'warn'); return; }
  shell().setTool(new ConnectTool(walls));
}
