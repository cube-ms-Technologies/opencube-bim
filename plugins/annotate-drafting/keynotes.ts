// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Keynotes: the Keynote List, one meta record per key, 'keynote:<key>' { key, text, parent }
// (src/model/records.js), so it is undone with the project and two people changing different keys
// both keep theirs; the Keynote property; and what a keynote annotation shows (its element's key,
// else its type's, else its material's; for a free keynote, the key picked from the list).
import { app } from '../../src/plugin.js';
import { items, setItems } from '../../src/plugin/model.js';
import { viewKinds } from '../../src/plugin/views.js';
import type { Param } from '../../src/plugin/model.js';
import type { Doc, ElementRecord, ViewRecord } from '../../src/plugin-api/declared.js';

/** A key of the Keynote List: the key, its text, and the key it sits under ('' for none). */
export interface Keynote { key: string; text: string; parent: string }

/** A key as it is typed or read from a file, before cleanKeynotes. */
export interface KeynoteIn { key?: unknown; text?: unknown; parent?: unknown }

/** A row of a keynote legend: a key and its text, or a heading (the key others sit under). */
export interface KeynoteRow { key: string; text: string; heading: boolean }

const KEY = 'keynote';
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export const compareKeys = (a: unknown, b: unknown) => collator.compare(String(a ?? ''), String(b ?? ''));

/** The project's keynotes, sorted by key: [{ key, text, parent }]. */
export function keynoteList(doc: Doc | null | undefined): Keynote[] {
  return (doc?.c?.meta ? items(doc, KEY) : []).map(({ id, ...k }) => k as Keynote).sort((a, b) => compareKeys(a.key, b.key));
}

export function keynoteMap(doc: Doc | null | undefined) {
  const m = new Map<string, Keynote>();
  for (const k of keynoteList(doc)) m.set(String(k.key), k);
  return m;
}

/** Cleans a list: keys trimmed, blank and repeated keys dropped (the first one is kept), parents that are not keys cleared. */
export function cleanKeynotes(list: readonly KeynoteIn[] | null | undefined) {
  const seen = new Set<string>();
  const out: Keynote[] = [];
  for (const it of list || []) {
    const key = String(it?.key ?? '').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ key, text: String(it.text ?? '').trim(), parent: String(it.parent ?? '').trim() });
  }
  for (const it of out) if (it.parent && (!seen.has(it.parent) || it.parent === it.key)) it.parent = '';
  return out.sort((a, b) => compareKeys(a.key, b.key));
}

/** Replaces the project's list (inside a transaction). */
export function setKeynoteList(doc: Doc, list: readonly KeynoteIn[]) {
  setItems(doc, KEY, cleanKeynotes(list).map((k) => ({ id: k.key, ...k })));
}

/** Adds or replaces keys from `list`, keeping the others. */
export function mergeKeynotes(doc: Doc, list: readonly KeynoteIn[]) {
  const m = keynoteMap(doc);
  for (const it of cleanKeynotes(list)) m.set(it.key, it);
  setKeynoteList(doc, [...m.values()]);
}

/**
 * Keys renamed in the list ({ old: new }) are renamed where they are used: elements, types,
 * materials and free keynotes (inside a transaction).
 */
export function renameKeynoteRefs(doc: Doc, renames: { [old: string]: string } | null | undefined) {
  const map = new Map(Object.entries(renames || {}).filter(([a, b]) => a && b && a !== b));
  if (!map.size) return 0;
  let n = 0;
  for (const e of [...doc.elements()]) {
    if (e.keynote && map.has(e.keynote)) { doc.setEl(e.id, { keynote: map.get(e.keynote) }); n++; }
    if (e.cat === 'keynote' && e.key && map.has(e.key)) { doc.setEl(e.id, { key: map.get(e.key) }); n++; }
  }
  for (const coll of ['types', 'materials'] as const) {
    for (const t of [...doc.c[coll].values()]) if (t.keynote && map.has(t.keynote)) { doc.patch(coll, t.id, { keynote: map.get(t.keynote) }); n++; }
  }
  return n;
}

/** How many elements, types, materials and keynotes use each key. */
export function keynoteUses(doc: Doc) {
  const m = new Map<string, number>();
  const add = (k: string | null | undefined) => { if (k) m.set(k, (m.get(k) || 0) + 1); };
  for (const e of doc.elements()) { add(e.keynote); if (e.cat === 'keynote') add(noteKey(doc, e)); }
  for (const t of doc.c.types.values()) add(t.keynote);
  for (const x of doc.c.materials.values()) add(x.keynote);
  return m;
}

// ---------------------------------------------------------------- files
function splitCSV(line: string, sep: string) {
  const out: string[] = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch;
    } else if (ch === '"' && cur.trim() === '') { q = true; cur = ''; } else if (ch === sep) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

/**
 * Reads a keynote file: one keynote per line as key, text and (optionally) the parent key,
 * separated by tabs, or by commas or semicolons (CSV, quotes allowed). Blank lines, lines starting
 * with # or // and a first line of column names are skipped.
 */
export function parseKeynoteText(src: unknown) {
  const lines = String(src || '').replace(/^﻿/, '').split(/\r\n|\n|\r/);
  const sample = lines.filter((l) => l.trim()).slice(0, 20).join('\n');
  const sep = sample.includes('\t') ? '\t' : (sample.match(/;/g) || []).length > (sample.match(/,/g) || []).length ? ';' : ',';
  const out: Keynote[] = [];
  lines.forEach((raw, i) => {
    const line = raw.trimEnd();
    if (!line.trim() || /^\s*(#|\/\/)/.test(line)) return;
    const cols = sep === '\t' ? line.split('\t').map((s) => s.trim()) : splitCSV(line, sep);
    if (i === 0 || !out.length) {
      if (/^(key|keynote|code|number|no\.?)$/i.test(cols[0] || '') && /^(text|description|note|keynote text)?$/i.test(cols[1] || '')) return; // column names
    }
    if (!cols[0]) return;
    out.push({ key: cols[0], text: cols[1] || '', parent: cols[2] || '' });
  });
  return cleanKeynotes(out);
}

/** The list as a tab-separated file (key, text, parent), which parseKeynoteText reads back. */
export function keynoteFileText(list: readonly Keynote[]) {
  const clean = (s: unknown) => String(s ?? '').replace(/[\t\r\n]+/g, ' ');
  return `${list.map((k) => [k.key, k.text, k.parent || ''].map(clean).join('\t')).join('\r\n')}\r\n`;
}

// ---------------------------------------------------------------- elements, types and materials
/** The main material of an element (its own, its type's, or its type's core layer). */
export function mainMaterialId(doc: Doc, el: ElementRecord | null | undefined) {
  const t = el?.typeId ? doc.type(el.typeId) : null;
  const layer = t?.layers?.find((l: { core?: boolean }) => l.core) || t?.layers?.[0];
  return el?.mat || t?.mat || layer?.mat || t?.leafMat || t?.frameMat || null;
}

/** An element's keynote: { key, from: 'element' | 'type' | 'material' | '' }. source 'material' looks at the material only. */
export function elementKeynote(doc: Doc, el: ElementRecord | null | undefined, source = 'auto'): { key: string; from: string } {
  if (!el) return { key: '', from: '' };
  const matKey = () => { const id = mainMaterialId(doc, el); const m = id ? doc.c.materials.get(id) : null; return m?.keynote || ''; };
  if (source === 'material') { const k = matKey(); return { key: k, from: k ? 'material' : '' }; }
  if (el.keynote) return { key: el.keynote, from: 'element' };
  const t = el.typeId ? doc.type(el.typeId) : null;
  if (t?.keynote) return { key: t.keynote, from: 'type' };
  const k = matKey();
  return { key: k, from: k ? 'material' : '' };
}

/** The key a keynote annotation shows ('' when it has none yet). */
export function noteKey(doc: Doc, note: ElementRecord | null | undefined): string {
  if (!note) return '';
  if (note.hostId) return elementKeynote(doc, doc.el(note.hostId as string), note.source || 'auto').key || '';
  return note.key || '';
}

export function keynoteText(doc: Doc, key: unknown) { return keynoteMap(doc).get(String(key))?.text || ''; }

/** What a keynote annotation reads: { key, text, show } ('key', 'keytext' or 'text'). */
export function noteContent(doc: Doc, note: ElementRecord) {
  const key = noteKey(doc, note);
  const text = key ? keynoteText(doc, key) : '';
  const show = note.show || 'key';
  return { key: key || '?', text, show };
}

// ---------------------------------------------------------------- legends
/** Keys used by keynote annotations in the given views (all views when viewIds is null), sorted. */
export function usedKeynotes(doc: Doc, viewIds: readonly string[] | null = null) {
  const set = viewIds ? new Set<string | undefined>(viewIds) : null;
  const keys = new Set<string>();
  for (const e of doc.elements()) {
    if (e.cat !== 'keynote' || (set && !set.has(e.viewId))) continue;
    const k = noteKey(doc, e);
    if (k) keys.add(k);
  }
  return [...keys].sort(compareKeys);
}

/**
 * Views whose keynotes a legend lists: every view (scope 'project'), or those on the sheets the legend is placed on
 * (scope 'sheet': the views a view of a kind that holds views has on it, where the legend is one of them).
 */
export function legendViewIds(doc: Doc, legend: ViewRecord): string[] | null {
  if ((legend.keynoteScope || 'project') !== 'sheet') return null;
  const ids = new Set<string>();
  for (const s of doc.c.views.values()) {
    const on = viewKinds.get(s.kind)?.holds?.(s, doc);
    if (!on?.includes(legend.id)) continue;
    ids.add(s.id);
    for (const id of on) ids.add(id);
  }
  return [...ids];
}

/** The choices of a keynote legend's scope: the project, and the sheets it is on where a plugin brings a kind that holds views. */
export function keynoteScopes(): [value: string, label: string][] {
  const ex = viewKinds.values().find((d) => d.holds && d.explorer)?.explorer;
  return [['project', 'All in the Project'], ...(ex ? [['sheet', `On Its ${ex.folder}`] as [string, string]] : [])];
}

/**
 * Rows of a keynote legend: each used key with its text, under a heading row for the key it is
 * grouped under (when that key is in the list). [{ key, text, heading }]
 */
export function keynoteLegendRows(doc: Doc, keys: string[]) {
  const m = keynoteMap(doc);
  const rows: KeynoteRow[] = [];
  let lastParent: string | null = null;
  // in key order of their group (the parent's key, or their own at the top level), the group's own key first
  const byParent = keys.map((k) => ({ k, p: m.get(k)?.parent || '' }))
    .sort((a, b) => compareKeys(a.p || a.k, b.p || b.k) || (a.p ? 1 : 0) - (b.p ? 1 : 0) || compareKeys(a.k, b.k));
  for (const { k, p } of byParent) {
    const head = p && p !== lastParent && !keys.includes(p) ? m.get(p) : undefined;
    if (head) rows.push({ key: p, text: head.text, heading: true });
    lastParent = p;
    rows.push({ key: k, text: m.get(k)?.text || (m.has(k) ? '' : '(not in the Keynote List)'), heading: false });
  }
  return rows;
}

// ---------------------------------------------------------------- properties
/** Choices for a Keynote property: none, then every key with its text. */
export function keynoteOptions(doc?: Doc | null): [key: string, label: string][] {
  const d = doc || app.doc;
  const list = d ? keynoteList(d) : [];
  return [['', 'None'], ...list.map((k): [string, string] => [k.key, `${k.key}${k.text ? `  ${k.text.length > 48 ? `${k.text.slice(0, 47)}...` : k.text}` : ''}`])];
}

export const KEYNOTE_SHOW: [show: string, label: string][] = [['key', 'Key'], ['keytext', 'Key and Text'], ['text', 'Text']];

/** Properties of a keynote annotation. */
export const KEYNOTE_INSTANCE: Param[] = [
  {
    key: 'key', label: 'Keynote', group: 'Text', kind: 'enum',
    options: (c) => keynoteOptions(c?.doc as Doc | undefined), get: (e, c) => (e.hostId ? noteKey((c?.doc || app.doc) as Doc, e) : e.key || ''),
    set: (v, e) => (e.hostId ? null : { key: v || undefined }), readonlyIf: (e: ElementRecord) => !!e.hostId,
  },
  {
    key: 'from', label: 'Taken From', group: 'Text', kind: 'ro', readonly: true,
    get: (e, c) => { if (!e.hostId) return 'Keynote List (free keynote)'; const d = (c?.doc || app.doc) as Doc; const r = elementKeynote(d, d.el(e.hostId as string), e.source || 'auto'); return r.from ? ({ element: 'The element', type: 'Its type', material: 'Its material' } as { [from: string]: string })[r.from] : 'Nothing yet: set a Keynote on the element, its type or material'; },
  },
  { key: 'show', label: 'Show', group: 'Text', kind: 'enum', options: () => KEYNOTE_SHOW, get: (e) => e.show || 'key', set: (v) => ({ show: v }) },
  { key: 'size', label: 'Text Size (paper mm)', group: 'Text', kind: 'num', get: (e) => e.size || 2.5, set: (v) => (v > 0.5 ? { size: v } : null) },
];
