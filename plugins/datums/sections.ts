// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Datums in sections and elevations: the storeys, each a line across the view with its name and
// elevation at both ends (sectionDisplay.register('levels', { order: 10 })), and the grids that
// cross the view (sectionDisplay.register('grids', { order: 20 })).
import * as G from '../../src/core/geom.js';
import { elementShown } from '../../src/plugin/views.js';
import type { Doc } from '../../src/plugin/model.js';
import { fmtElev } from '../../src/core/units.js';

import type { PointLike, Vec2 } from '../../src/core/geom.js';
import type { ViewRecord } from '../../src/plugin-api/declared.js';
import type { Temp } from '../../src/plugin/views.js';
import { hasEnds } from '../../src/plugin/model.js';

/** An item of a section's display list, in its coordinates (u along the line, z up). */
interface SectionItem { id: string; cat: string; t: string; [field: string]: unknown }

/** What a pass of a section draws with (sectionDisplay.register; plugins/views-sections/sectionView.js, buildSection). */
interface SectionContext {
  doc: Doc;
  view: ViewRecord;
  /** What the pointer snaps to: segments, each of an element. */
  snaps: { segs: { a: PointLike; b: PointLike; id: string }[] };
  /** Paper millimetres in view millimetres. */
  paper: (mm: number) => number;
  push: (it: SectionItem) => void;
  /** Elements hidden or isolated for now (Temporary Hide/Isolate). */
  temp: Temp | null | undefined;
  /** The section's line in plan: from a, along d. */
  a: Vec2;
  d: Vec2;
  /** Its extent: u0 to u1 along it, zMin to zMax up. */
  u0: number;
  u1: number;
  zMin: number;
  zMax: number;
}

const BLACK = '#000000';

/** Storeys: a line across the view at each one's elevation, with its name and elevation at both ends. */
export function sectionLevels(ctx: SectionContext) {
  const { doc, view, snaps, paper, push, temp, u0, u1, zMin, zMax } = ctx;
  const ext = paper(8);
  for (const lv of doc.levels()) {
    if (!elementShown(view, lv, temp)) continue;
    const z = lv.elevation;
    if (z < zMin - 1 || z > zMax + 1) continue;
    const la: Vec2 = [u0 - ext, z], lb: Vec2 = [u1 + ext, z];
    push({ id: lv.id, cat: 'level', t: 'line', a: la, b: lb, stroke: '#1d1d1d', w: 'thin', dash: 'center', z: 80, pick: 'edge' });
    for (const [end, sgn] of [[lb, 1], [la, -1]] as [Vec2, number][]) {
      const r = paper(1.6);
      const c: Vec2 = [end[0] + sgn * r, z];
      push({ id: lv.id, cat: 'level', t: 'circle', c, r, stroke: BLACK, fill: '#ffffff', w: 'proj', z: 81, pick: 'area' });
      push({ id: lv.id, cat: 'level', t: 'poly', pts: [c, [c[0] + r, z], [c[0], z + r]], fill: BLACK, z: 82, pick: 'none' });
      push({ id: lv.id, cat: 'level', t: 'poly', pts: [c, [c[0] - r, z], [c[0], z - r]], fill: BLACK, z: 82, pick: 'none' });
      const tx = c[0] + sgn * r * 1.6;
      push({ id: lv.id, cat: 'level', t: 'text', p: [tx, z + paper(0.8)], text: lv.name, size: paper(2.5), align: sgn > 0 ? 'left' : 'right', base: 'bottom', color: BLACK, z: 83, pick: 'area', levelLabel: 'name' });
      push({ id: lv.id, cat: 'level', t: 'text', p: [tx, z - paper(0.8)], text: fmtElev(z), size: paper(2.2), align: sgn > 0 ? 'left' : 'right', base: 'top', color: BLACK, z: 83, pick: 'area', levelLabel: 'elev' });
    }
    snaps.segs.push({ a: la, b: lb, id: lv.id });
  }
}

/** Grids that cross the section: a line up through the view at each, with its bubble on top. */
export function sectionGrids(ctx: SectionContext) {
  const { doc, view, snaps, paper, push, temp, a, d, u0, u1, zMin, zMax } = ctx;
  for (const gr of doc.byCat('grid')) {
    if (!elementShown(view, gr, temp) || !hasEnds(gr)) continue;
    const gd = G.norm(G.sub(gr.b, gr.a));
    if (Math.abs(G.cross(gd, d)) < 0.35) continue;
    const X = G.lineLine(a, G.add(a, d), gr.a, gr.b);
    if (!X) continue;
    const u = G.dot(G.sub(X, a), d);
    if (u < u0 - paper(5) || u > u1 + paper(5)) continue;
    const r = paper(4);
    const top = zMax + paper(3);
    push({ id: gr.id, cat: 'grid', t: 'line', a: [u, zMin - paper(2)], b: [u, top], stroke: '#1d1d1d', w: 'thin', dash: 'center', z: 78, pick: 'edge' });
    push({ id: gr.id, cat: 'grid', t: 'circle', c: [u, top + r], r, stroke: BLACK, fill: '#ffffff', w: 'proj', z: 79, pick: 'area' });
    push({ id: gr.id, cat: 'grid', t: 'text', p: [u, top + r], text: gr.name || '', size: paper(3.5), align: 'center', base: 'middle', color: BLACK, z: 79, pick: 'none' });
    snaps.segs.push({ a: [u, zMin], b: [u, zMax], id: gr.id });
  }
}
