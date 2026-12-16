// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A tag in a plan: the label of an element, as its class says it (tagContent), in a box, a hexagon
// or as plain lines of text, with its leader. A tag belongs to the plan it was placed in.
import * as G from '../../src/core/geom.js';
import { CATS, filterHidden } from '../../src/plugin/model.js';
import { tagContent } from '../../src/plugin/views.js';
import { drawTagLeader } from '../annotate-drafting/public.js';
import type { Vec2 } from '../../src/core/geom.js';
import type { Regen as ModelRegen } from '../../src/plugin/geometry.js';
import type { Doc as ModelDoc } from '../../src/plugin/model.js';
import type { Doc, ElementRecord, Regen, ViewRecord } from '../../src/plugin-api/declared.js';

/** An item a tag draws (src/views/display.js): what it draws (t), its element, and its kind's own fields. */
export interface TagItem { id: string | null; cat: string; t: string; z: number; [field: string]: unknown }
/** Where a tag's items go. */
export type Push = (it: TagItem) => void;
/** Paper millimetres in the view's millimetres. */
export type Paper = (mm: number) => number;
/** What an annotation's drawing is given besides the element (annotations.register in src/kernel/api.js), as a tag reads it. */
export interface TagArgs { regen: Regen; view: ViewRecord; kind: string }

const BLACK = '#000000';

function drawTag(doc: Doc, regen: Regen, el: ElementRecord, _view: ViewRecord, push: Push, paper: Paper) {
  const c = tagContent(doc as ModelDoc, regen as ModelRegen, el);
  if (!c) return;
  const id = el.id;
  const p = G.add(c.anchor, el.off || [0, 0]);
  const size = paper(2.2);
  drawTagLeader(el, c, p, size, push, paper); // elbow, free arrow end and arrowhead (notes.js)
  if (c.shape === 'none') {
    c.lines.forEach((ln, i) => {
      const yoff = (i - (c.lines.length - 1) / 2) * size * 1.35;
      const pp = G.add(p, G.mul(G.perp(G.fromAngle(c.rot)), -yoff));
      const head = i === 0 && !!c.bold;
      const font = { size: head ? 1.15 * size : size, bold: head, color: BLACK };
      push({ id, cat: 'tag', t: 'text', p: pp, text: ln, ...font, rot: c.rot, align: 'center', base: 'middle', z: 93, pick: 'area' });
    });
  } else {
    const txt = c.lines[0];
    const wbox = Math.max(size * 2.2, size * 0.75 * txt.length + size);
    const hbox = size * 1.8;
    let pts: Vec2[];
    if (c.shape === 'hex') {
      const a = wbox / 2, b = hbox / 2;
      pts = [[-a - b * 0.6, 0], [-a, b], [a, b], [a + b * 0.6, 0], [a, -b], [-a, -b]].map((q) => G.add(p, q));
    } else {
      pts = G.rectPoly([p[0] - wbox / 2, p[1] - hbox / 2], [p[0] + wbox / 2, p[1] + hbox / 2]);
    }
    push({ id, cat: 'tag', t: 'poly', pts, fill: '#ffffff', stroke: BLACK, w: 'thin', z: 92, pick: 'area' });
    push({ id, cat: 'tag', t: 'text', p, text: txt, size, align: 'center', base: 'middle', color: BLACK, z: 93, pick: 'none' });
  }
}

/** A tag as an annotation that draws itself (annotations.register): in plans, and not the tag of an element the view's phase or filters hide. */
/** What a class says of a tag of one of its elements (CategoryDef.tag), as far as a new tag needs it. */
interface TagReading { off?(scale: number): number[] }

/** Where a new tag of an element sits from its anchor, as its class says, at a view's scale (1:100 when it has none). */
export function newTagOff(doc: Doc, regen: Regen, el: ElementRecord, scale: number | undefined): number[] {
  const type = el.typeId ? doc.type(el.typeId) : null;
  const says = CATS[el.cat]?.tag?.(el, regen.get(el.id), { doc, type }) as TagReading | undefined;
  return says?.off?.(scale || 100) || [0, 0];
}

export function drawTagIn(doc: Doc, el: ElementRecord, push: Push, paper: Paper, { regen, view, kind }: TagArgs) {
  if (kind === 'plan' && !filterHidden(view)?.has(el.hostId as string)) drawTag(doc, regen, el, view, push, paper);
}

/** What a tag's drawing in a plan reads besides the tag: whether the view hides its element, and what the element's class says of it. */
export function tagReads(doc: Doc, el: ElementRecord, { regen, view }: Pick<TagArgs, 'regen' | 'view'>) {
  if (filterHidden(view)?.has(el.hostId as string)) return false;
  const c = tagContent(doc as ModelDoc, regen as ModelRegen, el);
  if (!c) return null;
  const out: { [key: string]: unknown } = {};
  for (const k in c) if (typeof c[k as keyof typeof c] !== 'function') out[k] = c[k as keyof typeof c]; // (not where a new tag would go: off(scale))
  return out;
}
