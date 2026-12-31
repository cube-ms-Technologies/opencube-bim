// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the viewer's details say of an element (src/ui/mobile/details.js): what it is, two or three key figures, and all
// that Properties would show of it, as plain text to read. Every value may come from a file that someone else made: this
// gives text, and what shows it puts it on the page as text.
import { app } from '../../ctx.js';
import { fmtAngle, fmtArea, fmtLen, fmtVolume, isImperial } from '../../core/units.js';
import { categories, nested, objectRuntime } from '../../kernel/api.js';
import { catLabel } from '../../model/categories.js';
import { isForeign, plainValues, requiresLabel } from '../../model/foreign.js';
import { INSTANCE, typeParams } from '../../model/params.js';
import { materialsOf } from '../hovercard.js';
import type { ElementRec, TypeRec } from '../../model/doc.js';
import type { Param, ParamCtx } from '../../model/params.js';
import type { ElementRecord, NestedDef } from '../../plugin-api/declared.js';

type Row = [label: string, value: string];
export interface Facts {
  /** Its class ("Wall"), or a room's own name, and its type. */
  title: string;
  sub: string;
  figures: Row[];
  groups: { title: string; rows: Row[] }[];
}

/** What is read of an element's shape: a wall's length and thickness (mm), and an area (mm2). */
interface Shape { L: number; T: number; area?: number }
/** An element inside one that holds others, and the card of it, as its holder gives them (nested.register). */
interface Inner { rows?: Row[]; type?: string; name?: string; label?: string; mark?: string; materials?: string[] }
interface HeldCard { category?: string; type?: string; rows?: Row[] }

const FIGURES = 3;
const LAST = ['Phasing', 'Graphics', 'Identification']; // (groups that say the least, after the rest)
// figures that a class gives as bare numbers of the project's length unit (metrics in categories.register)
const IS_LENGTH = /^(length|width|height|thickness|depth|diameter|perimeter|span|riser|going|tread|rise|run)$/i;

const long = (mm: number) => fmtLen(mm, { suffix: true });
/** The layers a type is built up of. */
const layersOf = (t: TypeRec | undefined) => (t?.layers || []) as { mat?: string; fn?: string; thk?: number }[];
/** A figure that is a bare number of a length, with its unit. */
const withUnit = ([label, value]: Row): Row => {
  const bare = !isImperial() && IS_LENGTH.test(label) && /^-?[\d.,]+$/.test(value);
  return [label, bare ? `${value} ${long(0).replace(/^[\d.,\s]+/, '')}` : value];
};
const plain = (v: unknown): string => {
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 100) / 100) : '';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'string') return v.trim();
  const name = (v as { name?: unknown } | null | undefined)?.name;
  return typeof name === 'string' ? name : '';
};

/** A property's value as text ('' for none). */
function textOf(p: Param, x: ElementRec | TypeRec, c: ParamCtx): string {
  try {
    if (p.kind === 'button' || (p.when && !p.when(x as ElementRecord, c))) return '';
    const v = p.get?.(x as ElementRecord, c);
    if (v == null || v === '') return '';
    const n = Number(v);
    switch (p.kind) {
      case 'len': return Number.isFinite(n) ? long(n) : '';
      case 'area': return n ? fmtArea(n) : '';
      case 'vol': return n ? fmtVolume(n) : '';
      case 'angle': return Number.isFinite(n) ? fmtAngle(n) : '';
      case 'level': return app.doc.level(String(v))?.name || '';
      case 'material': return app.doc.mat(String(v))?.name || '';
      case 'profile': return app.doc.type(String(v))?.name || '';
      case 'enum': return plain(p.options?.(c).find((o) => o[0] === v)?.[1] ?? v);
      default: return plain(v);
    }
  } catch { return ''; } // (a record from a file may lack what the property reads)
}

/** The storey an element is on, or its host's. */
function storeyOf(el: ElementRec): string {
  const seen = new Set<string>();
  for (let e: ElementRec | undefined = el; e && !seen.has(e.id); e = app.doc.el(e.hostId as string)) {
    seen.add(e.id);
    const name = app.doc.level((e.levelId || e.baseLevel) as string)?.name;
    if (name) return name;
  }
  return '';
}

/** The type as one says it: its family too, where that is more than a word for the class. */
function typeName(el: ElementRec, t: TypeRec | undefined): string {
  if (!t) return el.name || '';
  const family = t.layers || !t.family || t.family === t.name || t.family === catLabel(el.cat, false) ? '' : `${t.family}: `;
  return `${family}${t.name || ''}`;
}

/** The figures that say most about an element: its class's own, else its sizes; then its storey. */
function figuresOf(el: ElementRec, t: TypeRec | undefined, sizes: Row[]): Row[] {
  const made = app.regen.get(el.id), g = made as unknown as Shape | undefined, storey = storeyOf(el);
  const out: Row[] = [];
  const add = (...rows: Row[]) => { for (const r of rows) if (r[1] && !out.some((o) => o[0] === r[0])) out.push(withUnit(r)); };
  const own = (made && categories.get(el.cat)?.metrics?.(el as ElementRecord, made)) as Row[] | { tiles?: Row[] } | undefined;
  if (el.cat === 'wall' && g) add(['Length', long(g.L)], ['Thickness', long(g.T)]);
  else if (own) add(...(Array.isArray(own) ? own : own.tiles || []));
  else if (g?.area) {
    const thick = layersOf(t).reduce((all, l) => all + (l.thk || 0), 0);
    add(['Area', fmtArea(g.area)], ['Thickness', thick ? long(thick) : '']);
  }
  add(...sizes);
  return [...out.slice(0, storey ? FIGURES - 1 : FIGURES), ...(storey ? [['Storey', storey] as Row] : [])];
}

/** What an element that holds others says of itself, or of one of them (`sub`): a linked model, and the elements in it. */
function heldFacts(el: ElementRecord, holder: NestedDef, sub: number | null): Facts {
  const from = plain(holder.source(el));
  const e = sub == null ? null : holder.inner(el, sub) as Inner | null;
  if (!e) {
    const card = holder.card(el, null, 20) as HeldCard | null;
    return { title: card?.category || holder.noun, sub: card?.type || from, figures: [], groups: [{ title: holder.noun, rows: card?.rows || [] }] };
  }
  const rows = (e.rows || []).filter((r) => r[1]);
  const about: Row[] = [
    ['Type', e.type || ''], ['Name', e.name && e.name !== e.type ? e.name : ''], ['Material', (e.materials || []).join(', ')],
    ['Mark', e.mark || ''], [holder.noun, from],
  ];
  return {
    title: e.label || holder.noun,
    sub: e.type || e.name || '',
    figures: rows.slice(0, FIGURES),
    groups: [{ title: 'Properties', rows: [...rows, ...about.filter((r) => r[1])] }],
  };
}

/** What an element is called: its class, or a room's own number and name, and its type. */
function namesOf(el: ElementRec, t: TypeRec | undefined): { title: string; sub: string } {
  const room = el.cat === 'room' ? [el.number, el.name].filter(Boolean).join(' ') : '';
  if (room) return { title: room, sub: catLabel('room', false) };
  if (el.cat === 'inplace') return { title: catLabel(el.category as string || '', false), sub: t?.family || '' };
  return { title: catLabel(el.cat, false), sub: typeName(el, t) };
}

/** What an element says, or one inside it (`sub`: a linked model's); null for nothing. */
export function factsOf(id: string, sub: number | null = null): Facts | null {
  const el = app.doc?.el(id);
  if (!el) return null;
  const holder = nested.get(el.cat);
  if (holder) return heldFacts(el as ElementRecord, holder, sub);
  if (isForeign(el)) {
    const rows = plainValues(app.doc, el).filter((r) => r[1]);
    return { title: el.name || el.mark || 'Element', sub: requiresLabel(app.doc, el), figures: [], groups: [{ title: 'Values', rows }] };
  }

  const t = app.doc.type(el.typeId) as TypeRec | undefined, c: ParamCtx = { doc: app.doc, regen: app.regen };
  const groups = new Map<string, Row[]>(), sizes: Row[] = [];
  const put = (title: string, label: string, value: string) => { if (value) groups.set(title, [...(groups.get(title) || []), [label, value]]); };
  const made = t?.familyId ? (objectRuntime()?.instanceParams?.(el as ElementRecord, app.doc) || []) as Param[] : [];
  for (const p of [...(INSTANCE[el.cat] || []), ...made]) {
    const value = textOf(p, el, c);
    put(p.group || 'Properties', p.label, value);
    const size = value && p.group === 'Dimensions' && ['len', 'area', 'vol'].includes(p.kind);
    if (size && Number(p.get?.(el as ElementRecord, c))) sizes.push([p.label, value]);
  }
  const type = `Type: ${t?.name || ''}`;
  for (const p of typeParams(t as Parameters<typeof typeParams>[0], app.doc) as unknown as Param[]) {
    const value = textOf(p, t as TypeRec, c);
    if (p.kind === 'num' && value === '0') continue; // (a cost that nobody gave)
    put(type, p.label, value);
    if (value && p.group === 'Dimensions' && p.kind === 'len') sizes.push([p.label, value]);
  }
  for (const l of layersOf(t)) put('Build-up', app.doc.mat(l.mat ?? '')?.name || l.fn || 'Layer', l.thk ? long(l.thk) : 'Membrane');
  const materials = materialsOf(el, t, app.doc);
  if (materials.length && !t?.layers) put('Materials', materials.length > 1 ? 'Made of' : 'Material', materials.join(', '));
  const rank = (title: string) => (title === type ? LAST.length : LAST.includes(title) ? LAST.length + 1 + LAST.indexOf(title) : 0);
  return {
    ...namesOf(el, t),
    figures: figuresOf(el, t, sizes),
    groups: [...groups].map(([title, rows]) => ({ title, rows })).sort((a, b) => rank(a.title) - rank(b.title)),
  };
}
