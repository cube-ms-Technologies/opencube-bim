// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Colour Fill: the elements of a class filled in plans by the value of one of their properties or
// by ranges of a number, each value or range with its own colour, explained by a Colour Fill Legend
// placed in the view (src/views/fillLegend.js). The classes that can be coloured are what plugins
// register (colourFill.subject in src/kernel/api.js), each with its properties and ready-made fills.
//
// Each colour fill is a meta record of its own, 'colourFill:<id>' (./records.js):
//   { id, name, title, cat: a subject's class, by: fieldKey,
//     mode: 'value'|'range', colors: { [value]: '#rrggbb' }, hidden: [value], ranges: [{ from, to, color }] }
// Range bounds are in the field's own units (mm, mm², mm³, W, L/s); `from` is included, `to` is not,
// and either may be null (open). A value with no colour of its own gets one from the palette, or
// from its subject (spaces by services zone take the zone's colour).
// A plan view picks one with view.colorScheme: 'none', the id of a subject's automatic fill
// ('name': rooms by name) or a colour fill's id.
//
// params.js and this module import each other; neither uses the other at load time.
import { FIELD_DEFS } from './params.js';
import { SCHEDULE_FIELDS } from './views.js';
import { fmtLen, fmtArea, fmtVolume, isImperial } from '../core/units.js';
import { fillSubjects } from '../kernel/api.js';
import { app } from '../ctx.js';
import { items, setItems } from './records.js';
                                                                                             
                                                  
                                    
                                                           

/** A range of a colour fill: from (included) to (not included), either of them open (null), and its colour. */
                                                                                    
/** A colour fill, as its record keeps it: the class it colours, the field it colours by, its colours by value (mode 'value') or its ranges (mode 'range'), and the values it leaves unfilled. */
                             
             
               
                 
              
             
                
                                  
                    
                       
 
/** What a ready-made colour fill makes, as its class registers it (steps: where its ranges start). */
                                                                           
/** A ready-made colour fill: its id, its label, and what it makes, with the class it colours. */
                                                                                         
/** A row of a colour fill's legend: its label and colour, and how many of the elements it holds and their area (mm²). */
                                                                                                                                                

// the classes that can be coloured, lowest order first: [cat, what it registered]
const subjects = () => fillSubjects.entries().sort((a, b) => (a[1].order ?? 100) - (b[1].order ?? 100));
/** [cat, label] of the classes a colour fill can colour. */
export const fillCats = ()                                 => subjects().map(([cat, d]) => [cat, d.label]);
// a subject's fill that needs no record (Rooms by Name), by the id a view's colorScheme has for it
const automatic = (id                           ) => {
  const hit = id && subjects().find(([, d]) => d.automatic?.id === id);
  const auto = hit ? hit[1].automatic : undefined;
  return hit && auto ? { cat: hit[0], ...auto } : null;
};
export const PALETTE = ['#f2a7a1', '#f6c98e', '#f1e08b', '#bfe29b', '#93d6b5', '#8fd0df', '#9ebdf0', '#b9a8ec', '#e2a7d6', '#d8c1a4', '#c6d79f', '#a7c6d9', '#efb7c6', '#c0c1e8', '#e7cf9f', '#9fd0c1'];
const NUM_KINDS = new Set(['len', 'area', 'vol', 'qty', 'num', 'count', 'mass']);
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

// ---------------------------------------------------------------- the project's colour fills
export const fills = (doc                        )               => (doc?.c?.meta ? items(doc, 'colourFill')                 : []);
export const fillById = (doc                        , id                           )                    => fills(doc).find((f) => f.id === id) || null;
export const catName = (cat        )         => fillSubjects.get(cat)?.label || cat;

/** The Colour Fill choices of a plan view: None, the automatic fills (Rooms by Name), then the project's. */
export function fillOptions(doc                        )           {
  return [['none', 'None'], ...subjects().flatMap(([, d])           => (d.automatic ? [[d.automatic.id, d.automatic.label]] : [])), ...fills(doc).map((f)         => [f.id, `${f.name} (${catName(f.cat)})`])];
}
/** The view properties: which colour fill, and the button to the Colour Fills dialog. */
export function colourFillParams()                      {
  return [
    { key: 'colorScheme', label: 'Colour Fill', group: 'Graphics', kind: 'enum', options: (c) => fillOptions(c?.doc || app.doc), get: (x) => x.colorScheme || 'none', set: (val) => ({ colorScheme: val }) },
    { key: 'colourFillsBtn', label: 'Colour Fills', group: 'Graphics', kind: 'button', button: 'Edit...', action: 'cmd:colourFills' },
  ];
}

// ---------------------------------------------------------------- a legend's properties
/** The properties of a Colour Fill legend placed in a plan (src/views/fillLegend.js). */
export const FILL_LEGEND_INSTANCE          = [
  {
    key: 'fill', label: 'Colour Fill', group: 'Identification', kind: 'enum',
    options: (c) => [['', "The view's own"], ...fills(c?.doc || app.doc).map((f)         => [f.id, f.name])],
    get: (e) => e.fill || '', set: (v) => ({ fill: v || undefined }),
  },
  { key: 'showCount', label: 'Show How Many', group: 'Graphics', kind: 'bool', get: (e) => !!e.showCount, set: (v) => ({ showCount: v || undefined }) },
  { key: 'showArea', label: 'Show Total Area', group: 'Graphics', kind: 'bool', get: (e) => !!e.showArea, set: (v) => ({ showArea: v || undefined }) },
  { key: 'allStoreys', label: 'Values of All Storeys', group: 'Graphics', kind: 'bool', get: (e) => !!e.allStoreys, set: (v) => ({ allStoreys: v || undefined }) },
];

// ---------------------------------------------------------------- fields to colour by
/** [key, label] of the properties a class can be coloured by. */
export function fillFields(cat        )                                 {
  const keys = [...new Set        ([...(fillSubjects.get(cat)?.fields || []), ...((SCHEDULE_FIELDS                            )[cat] || [])])].filter((k) => k !== 'count' && FIELD_DEFS[k]);
  return keys.map((k) => [k, FIELD_DEFS[k].label]);
}
export const fieldKind = (key        )         => FIELD_DEFS[key]?.kind || 'text';
export const isNumeric = (key        )          => NUM_KINDS.has(fieldKind(key)) || fillSubjects.values().some((d) => d.numeric?.includes(key));

export function fillValue(c          , el               , key        )          {
  const f = FIELD_DEFS[key];
  if (!f) return '';
  try { return f.get(el, c); } catch { return ''; }
}
export const valueKey = (v         )         => (v == null || (typeof v === 'number' && !Number.isFinite(v)) ? '' : String(v).trim());

// display units for numbers typed in the dialog (area m² or SF, volume m³ or CF, lengths in project units)
export function unitFactor(key        )         {
  const k = fieldKind(key);
  if (k === 'area') return isImperial() ? 92903.04 : 1e6;
  if (k === 'vol') return isImperial() ? 28316846.6 : 1e9;
  return 1;
}
export function unitName(key        )         {
  const k = fieldKind(key);
  if (k === 'area') return isImperial() ? 'SF' : 'm²';
  if (k === 'vol') return isImperial() ? 'CF' : 'm³';
  if (k === 'len') return 'project units';
  return '';
}
export function fmtValue(key        , v         )         {
  if (v == null || v === '') return '';
  const k = fieldKind(key);
  if (k === 'area') return fmtArea(v          );
  if (k === 'vol') return fmtVolume(v          );
  if (k === 'len') return fmtLen(v          );
  return typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v);
}
export function rangeLabel(key        , r           )         {
  if (r.from == null && r.to == null) return 'Any';
  if (r.from == null) return `Under ${fmtValue(key, r.to)}`;
  if (r.to == null) return `${fmtValue(key, r.from)} and over`;
  return `${fmtValue(key, r.from)} to ${fmtValue(key, r.to)}`;
}

// ---------------------------------------------------------------- colours
function hashColour(key        )         {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
// rooms by name: a hue from the name
export function nameColour(name         )         {
  let h = 0;
  for (const ch of String(name || '')) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 60% 82%)`;
}
/** The colour a value (or number) takes in a colour fill, or null (no fill). */
export function colourOf(doc     , f                               , v         )                {
  if (!f) return null;
  if (f.mode === 'range') {
    const n = typeof v === 'number' ? v : Number(v);
    if (v === '' || v == null || !Number.isFinite(n)) return null;
    const r = (f.ranges || []).find((x) => (x.from == null || n >= x.from) && (x.to == null || n < x.to));
    return r?.color || null;
  }
  const key = valueKey(v);
  if (!key || f.hidden?.includes(key)) return null;
  if (f.colors?.[key]) return f.colors[key];
  return fillSubjects.get(f.cat)?.colourOf?.(doc             , f, key) || hashColour(key); // (a colour the value has of its own: a services zone's)
}
/** An element's fill in a plan view, or null. */
export function fillColour(doc     , regen       , view                               , el               )                {
  const id = view?.colorScheme;
  if (!id || id === 'none') return null;
  const auto = automatic(id);
  if (auto) return auto.cat === el.cat ? auto.colour(el) : null;
  const f = fillById(doc, id);
  if (!f || f.cat !== el.cat) return null;
  return colourOf(doc, f, fillValue({ doc, regen }, el, f.by));
}

/**
 * The rows of a colour fill's legend: [{ label, color, count, area }], for the elements of a storey
 * (levelId) or all. Values in the model each make a row (sorted); ranges make a row each.
 */
export function legendRows(doc     , regen       , f                               , opts                                                             = {})              {
  if (!f) return [];
  const c = { doc, regen };
  const els = fillElements(doc, regen, f.cat, opts.levelId);
  const auto = automatic(f.id);
  if (auto) {
    const by = new Map                   ();
    for (const el of els) { const k = valueKey(el[auto.by]); if (!k) continue; const r = by.get(k) || { label: k, color: auto.colour(el), count: 0, area: 0 }; r.count++; r.area += regen?.get(el.id)?.area || 0; by.set(k, r); }
    return [...by.values()].sort((a, b) => collator.compare(a.label, b.label));
  }
  if (f.mode === 'range') {
    const rows = (f.ranges || []).map((r) => ({ label: rangeLabel(f.by, r), color: r.color, count: 0, area: 0, r }));
    for (const el of els) {
      const n = Number(fillValue(c, el, f.by));
      const row = rows.find((x) => Number.isFinite(n) && (x.r.from == null || n >= x.r.from) && (x.r.to == null || n < x.r.to));
      if (row) { row.count++; row.area += regen?.get(el.id)?.area || 0; }
    }
    return opts.all ? rows : rows.filter((r) => r.count || !opts.used);
  }
  const by = new Map                   ();
  for (const el of els) {
    const k = valueKey(fillValue(c, el, f.by));
    if (!k) continue;
    const r = by.get(k) || { label: k, value: k, color: colourOf(doc, f, k), count: 0, area: 0, hidden: !!f.hidden?.includes(k) };
    r.count++; r.area += regen?.get(el.id)?.area || 0;
    by.set(k, r);
  }
  const rows = [...by.values()].sort((a, b) => collator.compare(a.label, b.label));
  return opts.all ? rows : rows.filter((r) => !r.hidden);
}
/** The elements a colour fill colours: those of its class on a storey, or what its subject says (zones with spaces on it). */
export function fillElements(doc     , _regen       , cat        , levelId                = null)                  {
  const els = doc.byCat(cat);
  if (!levelId) return els;
  const own = fillSubjects.get(cat)?.elements;
  return own ? own(doc             , levelId) : els.filter((e               ) => e.levelId === levelId);
}
// A pseudo colour fill for a subject's automatic one (legends of views coloured by room name).
const automaticFill = (id                           ) => { const a = automatic(id); return a ? { id: a.id, name: a.name, title: a.title, cat: a.cat, by: a.by, mode: 'value' } : null; };
export const viewFill = (doc     , view                               )                    => automaticFill(view?.colorScheme) || fillById(doc, view?.colorScheme);

// ---------------------------------------------------------------- making and saving (inside doc.run)
/** The ready-made fills, as [id, label, { cat, by, mode, steps }], in the order of their classes. */
export const fillPresets = ()               => subjects().flatMap(([cat, d]) => (d.presets || []).map(([id, label, p]                              )             => [id, label, { cat, ...p }]));
/** Ranges from start, by step, n of them, then one open above. */
export function evenRanges(start        , step        , n        )              {
  const out              = [];
  for (let i = 0; i < n; i++) out.push({ from: start + i * step, to: start + (i + 1) * step, color: PALETTE[(i * 3) % PALETTE.length] });
  out.push({ from: start + n * step, to: null, color: PALETTE[(n * 3) % PALETTE.length] });
  return out;
}
function stepsToRanges(steps          )              {
  return steps.map((s, i) => ({ from: s, to: steps[i + 1] ?? null, color: PALETTE[(i * 3 + 1) % PALETTE.length] }));
}
/** A new colour fill record (not yet saved): from a preset, or blank for a class. */
export function makeFill(doc     , regen       , preset = 'roomName', extra                      = {})                    {
  const all = fillPresets();
  const p = all.find(([k]) => k === preset) || all[0];
  if (!p) return null; // (nothing registered a class to colour)
  const { steps, ...what } = p[2];
  const used = new Set(fills(doc).map((f) => f.name));
  let name = p[1], i = 2;
  while (used.has(name)) name = `${p[1]} ${i++}`;
  const f             = { id: doc.newId('cf'), name, title: p[1].replace(/ by .*/, ''), ...what, colors: {}, hidden: [], ranges: [], ...extra };
  if (f.mode === 'range') f.ranges = stepsToRanges(steps || [0]);
  seedColours(doc, regen, f);
  return f;
}
/** Give every value in the model a palette colour of its own (kept, so it stays when values come and go). */
export function seedColours(doc     , regen       , f            )             {
  if (f.mode === 'range') return f;
  f.colors = { ...(f.colors || {}) };
  const taken = new Set(Object.values(f.colors));
  const vals = [...new Set(fillElements(doc, regen, f.cat).map((el) => valueKey(fillValue({ doc, regen }, el, f.by))).filter(Boolean))].sort((a, b) => collator.compare(a, b));
  let i = 0;
  for (const v of vals) {
    if (f.colors[v]) continue;
    const own = fillSubjects.get(f.cat)?.colourOf?.(doc             , f, v); // (a colour the value has of its own: a services zone's)
    if (own) { f.colors[v] = own; continue; }
    let col = PALETTE[i % PALETTE.length];
    for (let k = 0; k < PALETTE.length && taken.has(col); k++) col = PALETTE[(i + k) % PALETTE.length];
    f.colors[v] = col;
    taken.add(col);
    i++;
  }
  return f;
}
/** Replace the project's colour fills; views and legends that showed one that is gone show none. */
export function saveFills(doc     , list              )       {
  const clean = structuredClone(list);
  setItems(doc, 'colourFill', clean);
  const ids = new Set(clean.map((f) => f.id));
  for (const v of [...doc.c.views.values()]) {
    if (v.colorScheme && v.colorScheme !== 'none' && !automatic(v.colorScheme) && !ids.has(v.colorScheme)) doc.patch('views', v.id, { colorScheme: 'none' });
  }
}
