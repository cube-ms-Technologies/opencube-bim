// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Tag tool (click an element to tag it; Tag Room takes rooms only) and Tag All (every door,
// window and room in a plan that has no tag yet).
import { app } from '../../src/plugin.js';
import { CATS } from '../../src/plugin/model.js';
import { newTagOff } from './draw.js';
import { Tool, opt } from '../../src/plugin/tools.js';
import { ARROWS } from '../annotate-drafting/public.js';
import { shell } from '../../src/plugin/ui.js';
import type { ElementRecord } from '../../src/plugin-api/declared.js';
import type { PointerInput } from '../../src/plugin-api/tools.js';
import type { ViewController } from '../../src/plugin/tools.js';
import type { DisplayList, Item } from '../../src/plugin/views.js';

declare module '../../src/ctx.js' {
  interface ToolMemory {
    /** Tag: the arrowhead a new tag's leader gets. */
    tagArrow?: string;
  }
}

/** A plan's controller, as Tag All reads what it draws: its items by element. */
export type PlanController = Omit<ViewController, 'displayList'> & { displayList(): DisplayList & { byId: Map<string, Item[]> } };

// What can be tagged: an element whose class says what its tag reads (`tag` in its definition).
const taggable = (cat: string) => !!CATS[cat]?.tag;
// Where a new tag sits from its element's anchor: what the class says, at the scale of the view.
const tagOff = (el: ElementRecord, v: ViewController) => newTagOff(app.doc, app.regen, el, v.view?.scale);

export class TagTool extends Tool {
  declare arrow: string;
  declare cursor: string;
  declare label: string;
  declare leader: boolean;
  declare name: string;
  declare only: string | null;
  constructor(onlyCat: string | null = null) {
    super();
    this.name = onlyCat ? `tag-${onlyCat}` : 'tag'; this.label = onlyCat === 'room' ? 'Tag Room' : 'Tag by Layer';
    this.only = onlyCat; this.leader = false; this.cursor = 'pointer';
  }
  wantsSnap() { return false; }
  start() { this.setPrompt(this.only === 'room' ? 'Click a room to tag it.' : 'Click an element to tag it.'); }
  options() {
    // the arrowhead a new tag's leader gets (plugins/annotate-drafting/leaders.js); its arrow end and elbow drag once placed
    if (!this.arrow) this.arrow = app.toolMemory?.tagArrow || 'arrow';
    return [
      opt.check('Leader', this.leader, (v) => { this.leader = v; }),
      opt.select('Arrowhead:', this.arrow, ARROWS, (v) => { this.arrow = v; if (app.toolMemory) app.toolMemory.tagArrow = v; }),
    ];
  }
  pick(e: PointerInput, v: ViewController) {
    const hits = v.hitTest(e.sx, e.sy, { filter: (it) => (this.only ? it.cat === this.only : taggable(it.cat)) });
    return hits[0] || null;
  }
  onMove(e: PointerInput, v: ViewController) { const h = this.pick(e, v); v.hover = h?.id || null; }
  onDown(e: PointerInput, v: ViewController) {
    const h = this.pick(e, v);
    if (!h) return;
    const tagged = [...app.doc.elements()].some((t) => t.cat === 'tag' && t.viewId === v.id && t.hostId === h.id);
    if (tagged) { shell().toast('That element is already tagged in this view.', 'warn'); return; }
    const host = app.doc.el(h.id);
    if (!host) return;
    const off = tagOff(host, v);
    const arrow = this.leader ? { arrow: this.arrow || 'arrow' } : {};
    app.doc.run('Tag', () => app.doc.addEl({ cat: 'tag', viewId: v.id, hostId: h.id, off, leader: this.leader, ...arrow }));
  }
}

export function tagAll(v: PlanController | null | undefined, cats: readonly string[]) {
  if (v?.kind !== 'plan') return 0;
  const dl = v.displayList();
  const tagged = new Set([...app.doc.elements()].filter((t) => t.cat === 'tag' && t.viewId === v.id).map((t) => t.hostId));
  // not the background storey's walls (shown, but on another storey)
  const ids = [...dl.byId].filter(([id, items]) => !tagged.has(id) && items.some((it) => !it.under)).map(([id]) => id);
  const els = ids.map((id) => app.doc.el(id)).filter((e) => e !== undefined).filter((e) => cats.includes(e.cat));
  app.doc.run('Tag All', () => {
    for (const e of els) {
      app.doc.addEl({ cat: 'tag', viewId: v.id, hostId: e.id, off: tagOff(e, v) });
    }
  });
  return els.length;
}
