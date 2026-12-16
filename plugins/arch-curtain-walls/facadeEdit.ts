// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Edits to a glazed facade's grid, made inside the caller's transaction (doc.run). A direction's
// lines follow the type's layout until one of them is edited; then they all become the facade's
// own (w.facade.v / .h, see ./facade.js) and stay put when the type's spacing changes.
import * as G from '../../src/core/geom.js';
import type { Regen } from '../../src/plugin/geometry.js';
import type { Doc, ElementRec } from '../../src/plugin/model.js';
import type { Doc as ApiDoc } from '../../src/plugin-api/declared.js';
import type { FacadeEdits, FacadeLayout, GridDir, OwnLine } from './facade.js';

const r1 = (v: number) => Math.round(v * 10) / 10;
export const isFacade = (doc: Pick<Doc, 'type'>, el: ElementRec | null | undefined): el is ElementRec =>
  el?.cat === 'wall' && !!el.typeId && !!doc.type(el.typeId)?.curtain;

const layoutOf = (regen: Regen, id: string): FacadeLayout | null => regen.get(id)?.facade || null;
const facadeCopy = (el: ElementRec): FacadeEdits => structuredClone(el.facade || {});

// The lines of one direction made the facade's own: those lines (fac[dir]), and a map from the keys
// shown (rule lines are 'r0', 'r1', ...) to the ids they keep.
function own(fac: FacadeEdits, F: FacadeLayout, dir: GridDir): { map: Map<string, string>; lines: OwnLine[] } {
  const had = fac[dir];
  if (Array.isArray(had)) return { lines: had, map: new Map(had.map((l): [string, string] => [String(l.id), String(l.id)])) };
  const map = new Map<string, string>();
  let n = 0;
  const lines = F.lines[dir].map((l) => { const id = `${dir}${++n}`; map.set(l.key, id); return { id, at: l.at }; });
  fac[dir] = lines;
  return { map, lines };
}

const nextId = (list: OwnLine[], dir: GridDir) => `${dir}${1 + Math.max(0, ...list.map((l) => Number(String(l.id).replace(/^\D+/, '')) || 0))}`;

function commit(doc: Doc, id: string, fac: FacadeEdits) {
  const clean = { ...fac };
  for (const k of Object.keys(clean) as (keyof FacadeEdits)[]) if (clean[k] === undefined) delete clean[k];
  doc.setEl(id, { facade: Object.keys(clean).length ? clean : undefined });
}

function begin(doc: Doc, regen: Regen, id: string) {
  const el = doc.el(id);
  if (!isFacade(doc, el)) throw new Error('Select a glazed facade.');
  const F = layoutOf(regen, id);
  if (!F) throw new Error('The facade has no grid to edit.');
  return { el, F, fac: facadeCopy(el) };
}

/** Add a grid line: dir 'v' at u along the facade, 'h' at z above the wall's base. Returns its id. */
export function addGridLine(doc: Doc, regen: Regen, id: string, dir: GridDir, at: number): string {
  const { F, fac } = begin(doc, regen, id);
  const { lines } = own(fac, F, dir);
  const lo = dir === 'v' ? Math.min(...F.shapes.flatMap((s) => s.outer.map((p) => p[0]))) : Math.min(...F.shapes.flatMap((s) => s.outer.map((p) => p[1]))) - F.base;
  const hi = dir === 'v' ? Math.max(...F.shapes.flatMap((s) => s.outer.map((p) => p[0]))) : Math.max(...F.shapes.flatMap((s) => s.outer.map((p) => p[1]))) - F.base;
  if (!(at > lo + 1 && at < hi - 1)) throw new Error('A grid line goes inside the facade.');
  if (lines.some((l) => Math.abs(l.at - at) < 1)) throw new Error('There is a grid line there already.');
  const nid = nextId(lines, dir);
  lines.push({ id: nid, at: r1(at) });
  lines.sort((a, b) => a.at - b.at);
  commit(doc, id, fac);
  return nid;
}

/** Move grid line `key` (as the layout shows it) to `at`. Returns the line's id. */
export function moveGridLine(doc: Doc, regen: Regen, id: string, dir: GridDir, key: string, at: number) {
  const { F, fac } = begin(doc, regen, id);
  const { map, lines } = own(fac, F, dir);
  const lid = map.get(String(key));
  const line = lines.find((l) => String(l.id) === lid);
  if (!line) throw new Error('That grid line is gone.');
  if (lines.some((l) => l !== line && Math.abs(l.at - at) < 1)) throw new Error('There is a grid line there already.');
  line.at = r1(at);
  lines.sort((a, b) => a.at - b.at);
  commit(doc, id, fac);
  return lid;
}

/** Remove grid line `key`. */
export function removeGridLine(doc: Doc, regen: Regen, id: string, dir: GridDir, key: string) {
  const { F, fac } = begin(doc, regen, id);
  const { map, lines } = own(fac, F, dir);
  const lid = map.get(String(key));
  fac[dir] = lines.filter((l) => String(l.id) !== lid);
  commit(doc, id, fac);
}

/**
 * Remove or restore one segment of grid line `key`: the piece between the two neighbouring
 * crossings that holds `along` (z for a vertical line, u for a horizontal one, both absolute).
 * Removing it takes its profile bar away and joins the panels either side. Returns true when the
 * segment is now there, false when removed.
 */
export function toggleSegment(doc: Doc, regen: Regen, id: string, dir: GridDir, key: string, along: number): boolean {
  const { F, fac } = begin(doc, regen, id);
  const shown = F.lines[dir].find((l) => l.key === String(key));
  const seg = shown?.segs.find((s) => along >= s.a - 0.5 && along <= s.b + 0.5);
  if (!seg) throw new Error('There is no segment there.');
  const { map, lines } = own(fac, F, dir);
  const line = lines.find((l) => String(l.id) === map.get(String(key)));
  if (!line) throw new Error('That grid line is gone.');
  const rel = (x: number) => (dir === 'v' ? x - F.base : x);
  const mid = rel(seg.mid);
  const gaps = (line.gaps || []).filter((q) => Array.isArray(q));
  const inGap = (q: number[]) => mid > Math.min(q[0], q[1]) && mid < Math.max(q[0], q[1]);
  let on: boolean;
  if (gaps.some(inGap)) { line.gaps = gaps.filter((q) => !inGap(q)); on = true; }
  else { line.gaps = [...gaps, [r1(rel(seg.a)), r1(rel(seg.b))]]; on = false; }
  if (!line.gaps.length) delete line.gaps;
  commit(doc, id, fac);
  return on;
}

/** Restore every removed segment of every line. */
export function restoreSegments(doc: Doc, regen: Regen, id: string) {
  const { fac } = begin(doc, regen, id);
  for (const dir of ['v', 'h'] as const) for (const l of fac[dir] || []) delete l.gaps;
  commit(doc, id, fac);
}

/** A grid line's profile bar: undefined (the type's), 'none', or a profile's id. */
export function setLineBar(doc: Doc, regen: Regen, id: string, dir: GridDir, key: string, bar: string | undefined): string {
  const { F, fac } = begin(doc, regen, id);
  const { map, lines } = own(fac, F, dir);
  const line = lines.find((l) => String(l.id) === map.get(String(key)));
  if (!line) throw new Error('That grid line is gone.');
  if (bar) line.bar = bar; else delete line.bar;
  commit(doc, id, fac);
  return String(line.id);
}

/** Switch a grid line's profile bar off, or back to the type's. Returns true when it now has one. */
export function toggleLineBar(doc: Doc, regen: Regen, id: string, dir: GridDir, key: string): boolean {
  const { F } = begin(doc, regen, id);
  const shown = F.lines[dir].find((l) => l.key === String(key));
  const off = !shown?.shape;
  // 'on': the type's bar for this direction, or the type's rectangle where the type has none
  setLineBar(doc, regen, id, dir, key, off ? 'on' : 'none');
  return off;
}

/** Make the panel holding (u, z) (z absolute) glass, solid or empty. */
export function setPanelKind(doc: Doc, regen: Regen, id: string, u: number, z: number, kind: string): string {
  const { el, F, fac } = begin(doc, regen, id);
  const panel = F.panels.find((p) => G.pointInShape([u, z], p.shape));
  if (!panel) throw new Error('There is no facade panel there.');
  const def = doc.type(el.typeId)?.curtain?.panelKind || 'glass';
  const marks = (fac.panels || []).filter((q) => q && Array.isArray(q.p) && !G.pointInShape([q.p[0], F.base + q.p[1]], panel.shape));
  if (kind !== def) marks.push({ p: [r1(u), r1(z - F.base)], kind });
  fac.panels = marks.length ? marks : undefined;
  commit(doc, id, fac);
  return kind;
}

const CYCLE: { [kind: string]: string } = { glass: 'solid', solid: 'empty', empty: 'glass' };
/** Glass to solid to empty and round again, for the panel holding (u, z). Returns the new kind. */
export function cyclePanel(doc: Doc, regen: Regen, id: string, u: number, z: number): string {
  const F = layoutOf(regen, id);
  const panel = F?.panels.find((p) => G.pointInShape([u, z], p.shape));
  if (!panel) throw new Error('There is no facade panel there.');
  return setPanelKind(doc, regen, id, u, z, CYCLE[panel.kind] || 'glass');
}

/** A side of the border: undefined (the type's), 'none', 'on' (the type's bar even where it has none) or a profile id. */
export function setBorderBar(doc: Doc, id: string, side: string, value: string | undefined) {
  const el = doc.el(id);
  if (!el) throw new Error('Select a glazed facade.');
  const fac = facadeCopy(el);
  const edges = { ...(fac.edges || {}) };
  if (value) edges[side] = value; else delete edges[side];
  fac.edges = Object.keys(edges).length ? edges : undefined;
  commit(doc, id, fac);
}

/** The grid back to the type's layout: own lines, removed segments, panel choices and border settings go. */
export function resetFacadeGrid(doc: ApiDoc, id: string) {
  if (doc.el(id)?.facade) doc.setEl(id, { facade: undefined });
}
