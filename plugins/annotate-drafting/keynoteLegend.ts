// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The keynotes legend (legends.register('keynotes') in ./index.js): each key in use with its text,
// grouped under its parent, as a table in paper mm running right and down from (0, 0). It lists the
// keys used in the project, or only those on the legend's own sheets (Keynotes Listed).
import { usedKeynotes, legendViewIds, keynoteLegendRows } from './keynotes.js';

import type { PointLike } from '../../src/core/geom.js';
import type { Doc, ViewRecord } from '../../src/plugin-api/declared.js';

/** An item of a legend, in paper mm: what it draws (t), and its kind's own fields. */
interface LegendItem { id: null; cat: string; t: string; z: number; [field: string]: unknown }

const BLACK = '#000000';
const TS = 2.2, ROW = 6, PAD = 1.5, TITLE_H = 8;

const T = (p: PointLike, text: unknown, extra: object = {}): LegendItem => ({ id: null, cat: 'legend', t: 'text', p, text: String(text ?? ''), size: TS, align: 'left', base: 'middle', color: BLACK, z: 6, pick: 'none', ...extra });
const L = (a: PointLike, b: PointLike, w = 'fine'): LegendItem => ({ id: null, cat: 'legend', t: 'line', a, b, stroke: BLACK, w, z: 5, pick: 'none' });

/** The rows a keynote legend shows (see keynoteLegendRows). */
export function keynoteLegendData(doc: Doc, view: ViewRecord) {
  return keynoteLegendRows(doc, usedKeynotes(doc, legendViewIds(doc, view)));
}

export function keynotesLegend(doc: Doc, view: ViewRecord) {
  const rows = keynoteLegendData(doc, view);
  const title = view.name || 'Keynotes';
  const kw = Math.max(14, ...rows.map((r) => String(r.key).length * TS * 0.62 + PAD * 2));
  const tw = Math.max(50, ...rows.map((r) => String(r.text).length * TS * 0.58 + PAD * 2));
  const w = kw + tw;
  const items = [T([w / 2, -TITLE_H / 2], title, { align: 'center', bold: true, size: TS * 1.25 })];
  let y = -TITLE_H;
  items.push(L([0, y], [w, y], 'medium'));
  const all: { key: string; text: string; head?: boolean; heading?: boolean }[] = [{ key: 'Key', text: 'Keynote', head: true }, ...rows];
  for (const r of all) {
    const yc = y - ROW / 2;
    const bold = !!(r.head || r.heading);
    items.push(T([PAD, yc], r.key, { bold }), T([kw + PAD, yc], r.text, { bold, ...(r.text === '(not in the Keynote List)' ? { color: '#777777' } : {}) }));
    y -= ROW;
    items.push(L([0, y], [w, y], r.head ? 'medium' : 'fine'));
  }
  if (!rows.length) { items.push(T([PAD, y - ROW / 2], 'No keynotes placed yet', { color: '#777777' })); y -= ROW; }
  items.push(L([0, -TITLE_H], [0, y], 'medium'), L([kw, -TITLE_H], [kw, rows.length ? y : y + ROW], 'fine'), L([w, -TITLE_H], [w, y], 'medium'));
  if (!rows.length) items.push(L([0, y], [w, y], 'medium'));
  return { items, w, h: -y };
}
