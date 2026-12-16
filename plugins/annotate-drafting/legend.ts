// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Legends: tables generated from the project and kept up to date, placeable on any number of
// sheets: drawing symbols, materials and their cut hatches, line styles, and the kinds plugins bring.
// Items are in paper mm, running right and down from (0, 0) at the top left (y negative).
import { cloudPoints, refBubble, PAT_GREY } from '../../src/views/annoDraw.js';
import { lineStyles, penWidth, patternMM, dxfLinetype, PEN_MM } from '../../src/model/lines.js';
import { legendKinds as registered } from '../../src/kernel/api.js';

import type { PointLike, Vec2 } from '../../src/core/geom.js';
import type { Doc, MaterialRec, Param, Rec } from '../../src/plugin/model.js';
import type { ViewRecord } from '../../src/plugin-api/declared.js';
import type { DraftItem } from './draw.js';

/** A legend's content in paper mm (top-left at 0,0): its items, and its width and height. */
export interface LegendLayout { items: DraftItem[]; w: number; h: number }

/** What a legend's row draws in its cell: items of the painter's kinds, which the row gives the legend's own fields. */
type LegendOut = (it: { t: string; [field: string]: unknown }) => void;

/** A row of a legend of symbols: the symbol drawn about the cell's centre c, and its description. */
interface SymbolRow { label: string; draw(c: Vec2, out: LegendOut): void }

/** The rows each legend kind of the plugin's own shares (src/model/params.js: the rows every view has). */
interface LegendRows { name: Param<ViewRecord>; opening: Param<ViewRecord>; vg: Param<ViewRecord> }

const BLACK = '#000000';
const TS = 2.2; // text size
// How a material's cut is drawn in sections (buildSection in plugins/views-sections): metal solid, glass open, else its hatch.
const CUT_FILL = (m: MaterialRec) => (m.cls === 'Metal' ? '#2e2e2e' : m.cls === 'Glass' || !m.cut || m.cut === 'none' ? null : { pat: m.cut, color: PAT_GREY });
const ROW = 6;

const T = (p: PointLike, text: unknown, extra: object = {}): DraftItem => ({ id: null, cat: 'legend', t: 'text', p, text: String(text ?? ''), size: TS, align: 'left', base: 'middle', color: BLACK, z: 6, pick: 'none', ...extra });
const L = (a: PointLike, b: PointLike, w = 'fine', extra: object = {}): DraftItem => ({ id: null, cat: 'legend', t: 'line', a, b, stroke: BLACK, w, z: 5, pick: 'none', ...extra });

// Legend kinds as [kind, label]: these three and the plugins' (legends.register in
// src/kernel/api.js), sorted by their order.
const OWN_KINDS: [kind: string, label: string, order: number][] = [['symbols', 'Symbols', 10], ['materials', 'Materials and Hatches', 20], ['lines', 'Line Styles', 30]];
export const legendKinds = () => [...OWN_KINDS, ...registered.entries().map(([kind, d]): [string, string, number] => [kind, d.label, d.order ?? 100])].sort((a, b) => a[2] - b[2]).map(([kind, label]): [kind: string, label: string] => [kind, label]);

export const legendTitle = (view: ViewRecord) => view.name || legendKinds().find(([k]) => k === view.content)?.[1] || 'Legend';

/** A table: a title, a header row and rows of text, with column widths fitted to the text. */
export function tableItems(title: string, columns: string[], rows: unknown[][]): LegendLayout {
  const pad = 1.5;
  const cw = columns.map((c, i) => Math.max(10, Math.max(c.length, ...rows.map((r) => String(r[i] ?? '').length)) * TS * 0.6 + pad * 2));
  const w = cw.reduce((s, x) => s + x, 0);
  const items: DraftItem[] = [];
  const titleH = 8;
  items.push(T([w / 2, -titleH / 2], title, { align: 'center', bold: true, size: TS * 1.25 }));
  let y = -titleH;
  const xs = [0];
  for (const c of cw) xs.push(xs[xs.length - 1] + c);
  items.push(L([0, y], [w, y], 'medium'));
  const all = [columns, ...rows];
  all.forEach((r, ri) => {
    const yc = y - ROW / 2;
    r.forEach((cell, i) => { items.push(T([xs[i] + pad, yc], cell, ri === 0 ? { bold: true } : {})); });
    y -= ROW;
    items.push(L([0, y], [w, y], ri === 0 ? 'medium' : 'fine'));
  });
  for (let i = 0; i < xs.length; i++) items.push(L([xs[i], -titleH], [xs[i], y], i === 0 || i === xs.length - 1 ? 'medium' : 'fine'));
  if (!rows.length) items.push(T([pad, y - ROW / 2], 'Nothing yet', { color: '#777777' }));
  return { items, w, h: -y + (rows.length ? 0 : ROW) };
}

// Rows of a symbol drawn in a cell at the left and its description to the right.
function symbolRows(title: string, rows: SymbolRow[]): LegendLayout {
  const items: DraftItem[] = [];
  const sw = 34, lw = 70, rh = 14, titleH = 8;
  items.push(T([(sw + lw) / 2, -titleH / 2], title, { align: 'center', bold: true, size: TS * 1.25 }));
  let y = -titleH;
  items.push(L([0, y], [sw + lw, y], 'medium'));
  for (const r of rows) {
    const c: Vec2 = [sw / 2, y - rh / 2];
    r.draw(c, (it) => items.push({ id: null, cat: 'legend', z: 6, pick: 'none', ...it }));
    items.push(T([sw + 2, c[1]], r.label));
    y -= rh;
    items.push(L([0, y], [sw + lw, y], 'fine'));
  }
  items.push(L([0, -titleH], [0, y], 'medium'), L([sw, -titleH], [sw, y], 'fine'), L([sw + lw, -titleH], [sw + lw, y], 'medium'));
  return { items, w: sw + lw, h: -y };
}

const paper1 = (mm: number) => mm;

function symbolsLegend(view: ViewRecord) {
  const push = (out: LegendOut) => (it: { t: string; [field: string]: unknown }) => out(it);
  const rows: SymbolRow[] = [
    { label: 'Grid line and grid bubble', draw: (c, out) => { out({ t: 'line', a: [c[0] - 13, c[1]], b: [c[0] + 6, c[1]], stroke: BLACK, w: 'thin', dash: 'center' }); out({ t: 'circle', c: [c[0] + 10, c[1]], r: 4, stroke: BLACK, fill: '#ffffff', w: 'proj' }); out(T([c[0] + 10, c[1]], 'A', { align: 'center', size: 3.5 })); } },
    { label: 'Storey: name and height', draw: (c, out) => { out({ t: 'line', a: [c[0] - 14, c[1] - 2], b: [c[0] + 6, c[1] - 2], stroke: BLACK, w: 'thin', dash: 'center' }); const k = [c[0] + 7.6, c[1] - 2], r = 1.6; out({ t: 'circle', c: k, r, stroke: BLACK, fill: '#ffffff', w: 'proj' }); out({ t: 'poly', pts: [k, [k[0] + r, k[1]], [k[0], k[1] + r]], fill: BLACK }); out({ t: 'poly', pts: [k, [k[0] - r, k[1]], [k[0], k[1] - r]], fill: BLACK }); out(T([c[0] - 14, c[1] + 2], 'Storey 1  +0.000', { size: 2 })); } },
    { label: 'Section marker: view / sheet', draw: (c, out) => { out({ t: 'line', a: [c[0] - 14, c[1]], b: [c[0] + 4, c[1]], stroke: BLACK, w: 'medium', dash: 'center' }); out({ t: 'poly', pts: [[c[0] + 9, c[1] - 8.5], [c[0] + 8, c[1]], [c[0] + 14, c[1]]], fill: '#1d1d1d' }); refBubble(push(out), null, [c[0] + 9, c[1]], 5, { view: '1', sheet: 'A301' }, '', paper1); } },
    { label: 'Elevation marker: view / sheet', draw: (c, out) => { out({ t: 'poly', pts: [[c[0] - 4.75, c[1]], [c[0], c[1] - 8], [c[0] + 4.75, c[1]]], fill: '#1d1d1d' }); refBubble(push(out), null, c, 5, { view: '2', sheet: 'A201' }, '', paper1); } },
    { label: 'Detail view boundary and reference', draw: (c, out) => { out({ t: 'pl', pts: [[c[0] - 14, c[1] - 5], [c[0] - 2, c[1] - 5], [c[0] - 2, c[1] + 3], [c[0] - 14, c[1] + 3]], closed: true, stroke: BLACK, w: 'medium' }); out({ t: 'line', a: [c[0] - 2, c[1] + 3], b: [c[0] + 5.5, c[1] + 3], stroke: BLACK, w: 'thin' }); refBubble(push(out), null, [c[0] + 10, c[1] + 1], 4.5, { view: '3', sheet: 'A501' }, '', paper1); } },
    { label: 'Spot height', draw: (c, out) => out({ t: 'spot', p: [c[0] - 8, c[1] - 3], text: '+3.000', size: 2.2, r: 1.5 }) },
    { label: 'Slope indicator (down the slope)', draw: (c, out) => { out({ t: 'line', a: [c[0] - 10, c[1] - 1], b: [c[0] + 10, c[1] - 1], stroke: BLACK, w: 'thin' }); out({ t: 'poly', pts: [[c[0] + 10, c[1] - 1], [c[0] + 8, c[1] - 0.2], [c[0] + 8, c[1] - 1.8]], fill: BLACK }); out(T([c[0], c[1] + 1.5], '1 : 12.0', { align: 'center' })); } },
    { label: 'Coordinate label (northing, easting)', draw: (c, out) => { out({ t: 'circle', c: [c[0] - 12, c[1] - 4], r: 0.6, fill: BLACK }); out({ t: 'pl', pts: [[c[0] - 12, c[1] - 4], [c[0] - 6, c[1] + 2], [c[0] + 14, c[1] + 2]], stroke: BLACK, w: 'thin' }); out(T([c[0] - 5, c[1] + 0.2], 'N 1234.500', { size: 1.8, base: 'top' })); out(T([c[0] - 5, c[1] - 2.3], 'E 567.250', { size: 1.8, base: 'top' })); } },
    { label: 'Revision cloud and revision tag', draw: (c, out) => { out({ t: 'pl', pts: cloudPoints([[c[0] - 13, c[1] - 4], [c[0] + 5, c[1] - 4], [c[0] + 5, c[1] + 4], [c[0] - 13, c[1] + 4]], 4), closed: true, stroke: BLACK, w: 'medium' }); const s = 6, h = (s * Math.sqrt(3)) / 2, tc = [c[0] + 10, c[1] + 1]; out({ t: 'poly', pts: [[tc[0] - s / 2, tc[1] - h / 3], [tc[0] + s / 2, tc[1] - h / 3], [tc[0], tc[1] + (2 * h) / 3]], fill: '#ffffff', stroke: BLACK, w: 'thin' }); out(T(tc, 'P02', { align: 'center', size: 1.8, bold: true })); } },
    { label: 'Door tag', draw: (c, out) => { out({ t: 'poly', pts: [[c[0] - 5, c[1] - 2], [c[0] + 5, c[1] - 2], [c[0] + 5, c[1] + 2], [c[0] - 5, c[1] + 2]], fill: '#ffffff', stroke: BLACK, w: 'thin' }); out(T(c, 'D1', { align: 'center' })); } },
    { label: 'Room tag: name, number, area', draw: (c, out) => { out(T([c[0], c[1] + 2.4], 'OFFICE', { align: 'center', bold: true })); out(T([c[0], c[1] - 0.6], '101', { align: 'center' })); out(T([c[0], c[1] - 3.4], '24.50 m²', { align: 'center', size: 1.9 })); } },
  ];
  return symbolRows(view.name || 'Symbols', rows);
}

function materialsLegend(doc: Doc, view: ViewRecord) {
  const used = new Set<string>();
  const scan = (o: Rec | null | undefined) => {
    if (!o || typeof o !== 'object') return;
    for (const k of ['mat', 'material', 'matId']) if (typeof o[k] === 'string') used.add(o[k]);
    for (const l of (o.layers as { mat?: unknown }[] | undefined) || []) if (l && typeof l.mat === 'string') used.add(l.mat);
  };
  for (const t of doc.c.types.values()) scan(t);
  for (const e of doc.elements()) scan(e);
  let mats = [...doc.c.materials.values()].filter((m) => used.has(m.id));
  if (!mats.length) mats = [...doc.c.materials.values()];
  mats.sort((a, b) => String(a.cls || '').localeCompare(String(b.cls || '')) || String(a.name).localeCompare(String(b.name)));
  const rows = mats.map((m) => ({
    label: `${m.name}${m.cls ? ` (${m.cls})` : ''}`,
    draw: (c: Vec2, out: LegendOut) => {
      const pts = [[c[0] - 12, c[1] - 4], [c[0] + 12, c[1] - 4], [c[0] + 12, c[1] + 4], [c[0] - 12, c[1] + 4]];
      const fill = CUT_FILL(m);
      out({ t: 'shapes', shapes: [{ outer: pts, holes: [] }], fill, stroke: BLACK, w: 'thin' });
    },
  }));
  return symbolRows(view.name || 'Materials and Hatches', rows);
}

function linesLegend(doc: Doc, view: ViewRecord) {
  const rows = lineStyles(doc).map((s) => ({
    label: `${s.name}  (${PEN_MM[(s.pen || 1) - 1] ?? ''} mm)`,
    draw: (c: Vec2, out: LegendOut) => out({ t: 'line', a: [c[0] - 13, c[1]], b: [c[0] + 13, c[1]], stroke: s.color || BLACK, w: penWidth(s.pen), dashMM: patternMM(doc, s.pattern, 1), lt: dxfLinetype(doc, s.pattern), xc: true }),
  }));
  return symbolRows(view.name || 'Line Styles', rows);
}

/** The legend's content as { items, w, h } in paper mm (top-left at 0,0). */
export function legendLayout(doc: Doc, view: ViewRecord): LegendLayout {
  const own = registered.get(view.content); // a kind a plugin brings
  if (own) return own.layout(doc, view);
  switch (view.content) {
    case 'materials': return materialsLegend(doc, view);
    case 'lines': return linesLegend(doc, view);
    default: return symbolsLegend(view);
  }
}

/** A legend's own properties: its content, what its kind of legend adds (legends.register: params), Graphic Settings. */
export const legendViewParams = (view: ViewRecord, { name, opening, vg }: LegendRows): Param<ViewRecord>[] => [
  { key: 'content', label: 'Content', group: 'Other', kind: 'enum', options: () => legendKinds(), get: (x) => x.content || 'symbols', set: (val) => ({ content: val }) },
  ...(registered.get(view.content)?.params?.(view) || []) as Param<ViewRecord>[],
  vg,
  name, opening,
];
