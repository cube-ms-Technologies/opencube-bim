// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Display-list items for leaders (tags, text, keynotes), keynote heads and riser numbers, in every
// kind of view and so in printing, PDF and DXF too. `paper(mm)` turns paper millimetres into view units.
import * as G from '../../src/core/geom.js';
import { noteLeaders, noteFrame, arrowItems, arrowOf, tagLeader, tagHalfSize } from './leaders.js';
import { noteContent } from './keynotes.js';
import { planRiserMarks, sectionRiserMarks } from './riserNumbers.js';

import type { PointLike } from '../../src/core/geom.js';
import type { Doc, ElementRecord, Regen, ViewRecord } from '../../src/plugin-api/declared.js';
import type { Paper, Push, SectionLine } from './draw.js';
import type { TagContent } from './leaders.js';
import type { PlanCut } from './riserNumbers.js';
import { hasPoint } from '../../src/plugin/model.js';

const BLACK = '#000000';

/** The leaders of a text note or keynote, with their arrowheads. */
export function drawLeaders(doc: Doc, el: ElementRecord, push: Push, paper: Paper, z = 95) {
  const scale = paper(1);
  const base = { id: el.id, cat: el.cat, z };
  for (const L of noteLeaders(doc, el, scale)) {
    const pts = L.elbow ? [L.end, L.elbow, L.attach] : [L.end, L.attach];
    push({ ...base, t: 'pl', pts, stroke: BLACK, w: 'thin', pick: 'edge' });
    for (const it of arrowItems(arrowOf(el), L.end, L.elbow || L.attach, scale, base)) push(it);
  }
}

/** A keynote: its key in a box, with or without its text (or the text alone), and its leaders. */
export function drawKeynote(doc: Doc, el: ElementRecord, push: Push, paper: Paper) {
  if (!hasPoint(el)) return;
  const scale = paper(1);
  const f = noteFrame(doc, el, scale);
  const c = noteContent(doc, el);
  const W = (q: PointLike) => G.add(f.p, G.rotate(q, f.rot));
  const base = { id: el.id, cat: 'keynote', z: 95 };
  const right = el.align === 'right';
  const yc = -f.h / 2;
  if (c.show !== 'text') {
    const x0 = right ? f.xb - f.keyW : f.xa, x1 = x0 + f.keyW;
    push({ ...base, t: 'poly', pts: [[x0, 0], [x1, 0], [x1, -f.h], [x0, -f.h]].map(W), fill: '#ffffff', stroke: BLACK, w: 'thin', pick: 'area' });
    push({ ...base, t: 'text', p: W([(x0 + x1) / 2, yc]), text: c.key, size: f.size, rot: f.rot, align: 'center', base: 'middle', color: BLACK, z: 96, pick: 'none' });
    if (c.show === 'keytext' && c.text) {
      const gap = f.size * 0.6;
      push({ ...base, t: 'text', p: W([right ? x0 - gap : x1 + gap, yc]), text: c.text, size: f.size, rot: f.rot, align: right ? 'right' : 'left', base: 'middle', color: BLACK, pick: 'area' });
    }
  } else {
    push({ ...base, t: 'text', p: W([right ? f.xb : f.xa, yc]), text: c.text || c.key, size: f.size, rot: f.rot, align: right ? 'right' : 'left', base: 'middle', color: BLACK, pick: 'area' });
  }
  drawLeaders(doc, el, push, paper, 95);
}

/** A tag's leader: from the element (or where its arrow was dragged), through its elbow, to the tag. */
export function drawTagLeader(el: ElementRecord, c: TagContent, head: PointLike, size: number, push: Push, paper: Paper) {
  const half = tagHalfSize(c, size);
  const L = tagLeader(el, c.anchor, head, half);
  if (!L) return;
  if (!L.free && !L.elbow && G.dist(head, c.anchor) <= size) return; // the tag sits on its element
  const base = { id: el.id, cat: 'tag', z: 92 };
  push({ ...base, t: 'pl', pts: L.elbow ? [L.end, L.elbow, L.attach] : [L.end, L.attach], stroke: BLACK, w: 'thin', pick: 'edge' });
  for (const it of arrowItems(arrowOf(el), L.end, L.elbow || L.attach, paper(1), base)) push(it);
}

/** Riser numbers of a stair in a plan (opts.cut) or a section (opts.geo). */
export function drawRiserNumbers(regen: Regen, el: ElementRecord, view: ViewRecord, push: Push, paper: Paper, opts: { cut?: PlanCut | null; geo?: SectionLine } = {}) {
  const g = el.hostId ? regen.get(el.hostId as string) : null;
  if (!g?.runs) return;
  const size = paper(el.size || 2);
  const base = { id: el.id, cat: 'riserNum', t: 'text', size, color: BLACK, z: 94, pick: 'area' };
  if (view.kind === 'section') {
    if (!opts.geo) return;
    for (const m of sectionRiserMarks(el, g, opts.geo, paper(1))) push({ ...base, p: m.p, text: String(m.n), align: 'center', base: 'bottom' });
  } else {
    for (const m of planRiserMarks(el, g, opts.cut || null)) push({ ...base, p: m.p, text: String(m.n), rot: m.rot, align: 'center', base: 'middle' });
  }
}
