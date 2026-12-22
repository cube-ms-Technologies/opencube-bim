// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The IFC project file (docs/IFC-PROJECT-FILE.md). Where an edition saves projects as IFC, Save writes
// the export's IFC4 file, so any IFC tool sees the model, plus the property sets that rebuild the
// project on opening: each element's record on its entity (openCUBE_Element, or its class's own sets
// via ifc.psets.register), the other records and plugin extras on the IfcProject, openCUBE_Written on
// entities that are no one element's (so they are not read back as foreign), and objects as IFC types.
// Long texts are split into parts of at most PART characters as written, since IFC readers such as
// web-ifc keep a string's length in 16 bits.
import { ifcPsets, objectRuntime } from '../../src/kernel/api.js';
import { psetName, label, ident, bool, T, I } from '../../src/plugin/io.js';
                                                                              
                                                                 
                                                                   

/** A property of an object (its definition's params): its name, its kind and the formula that works it out, if any. */
                                                                        

export const PROJECT_FORMAT = 'openCUBE project';
export const PROJECT_VERSION = 1;
export const PART = 60_000; // characters of one property's text as written (escapes included)

const text = (s        ) => T('IFCTEXT', s);
const int = (n        ) => T('IFCINTEGER', I(n));

/** A text in pieces of at most `max` characters as STEP writes them (a quote or backslash doubled, any other character outside ASCII escaped). */
export function splitText(s        , max = PART) {
  const parts           = [];
  let start = 0, n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    const pair = c >= 0xd800 && c <= 0xdbff && i + 1 < s.length;
    const len = pair ? 16 : c === 39 || c === 92 ? 2 : c >= 32 && c <= 126 ? 1 : 12;
    if (n + len > max && i > start) { parts.push(s.slice(start, i)); start = i; n = 0; }
    n += len;
    if (pair) i++;
  }
  parts.push(s.slice(start));
  return parts;
}

/** A text as properties: `name` where it fits in one, else `${name}Parts` and `${name}1`, `${name}2`... */
export function textProps(name        , s        ) {
  // (the texts are JSON, where U+FEFF can only be inside a string: written as its escape, it never starts
  // a part, where a reader would drop it as a byte order mark)
  s = s.replace(/\uFEFF/g, '\\ufeff');
  const parts = splitText(s);
  if (parts.length === 1) return { [name]: text(s) };
  const out                                = { [`${name}Parts`]: int(parts.length) };
  parts.forEach((p, i) => { out[`${name}${i + 1}`] = text(p); });
  return out;
}

// ------------------------------------------------------------------ objects as IFC types
// the IFC type a type made from an object is written as (the writer's TYPE_CLASS key)
const OBJECT_KIND                            = { furniture: 'furniture', door: 'door', window: 'window' };

// a property's value as IFC types it
function propValue(p             , v         )            {
  if (v === undefined || v === null || v === '') return null;
  switch (p.kind) {
    case 'len': return Number.isFinite(Number(v)) ? T('IFCLENGTHMEASURE', Number(v)) : null;
    case 'angle': return Number.isFinite(Number(v)) ? T('IFCPLANEANGLEMEASURE', (Number(v) * Math.PI) / 180) : null; // (kept in degrees; the file's unit is the radian)
    case 'num': return Number.isFinite(Number(v)) ? T('IFCREAL', Number(v)) : null;
    case 'bool': return bool(v === true || v === 'true' || v === 1);
    default: return label(String(v));
  }
}

// the properties a formula uses: a name as written, alone or in brackets ([Frame Width]), the
// longest names first, as the formula language reads them (plugins/families-runtime/expr.js)
const idChar = (c                    ) => !!c && /[A-Za-z0-9_\u00c0-\uffff]/.test(c);
function usedBy(formula        , params               , self        ) {
  let f = String(formula).replace(/"[^"]*"/g, (q) => ' '.repeat(q.length)); // (not inside a text)
  const used                = [];
  for (const q of [...params].sort((a, b) => b.name.length - a.name.length)) {
    let hit = false;
    for (let i = f.indexOf(q.name); i >= 0; i = f.indexOf(q.name, i + 1)) {
      if (idChar(f[i - 1]) || idChar(f[i + q.name.length])) continue;
      hit = true;
      f = f.slice(0, i) + ' '.repeat(q.name.length) + f.slice(i + q.name.length);
    }
    if (hit && q.name !== self) used.push(q);
  }
  return params.filter((q) => used.includes(q));
}

function propertySet(S                , gid                  , oh         , seed        , name        , props                               ) {
  const list = Object.entries(props).filter(([, v]) => v !== undefined && v !== null);
  return S.add('IFCPROPERTYSET', gid(seed), oh, name, null, list.map(([k, v]) => S.add('IFCPROPERTYSINGLEVALUE', k, null, v, null)));
}

/**
 * Before the passes write the types: the property sets of the IFC type of each type made from an
 * object (ifc.typePsets, which the writer gives a type when it writes it). json: the project as saved.
 */
export function prepareObjects(ifc           , { json }                ) {
  const { doc, S, gid, oh, typePsets } = ifc;
  ifc.shared.objects = new Set();
  const rows = (t            ) => new Map((objectRuntime()?.typeParams?.(t, doc) || []).map((r) => [r.key, r]));
  for (const fam of doc.c.families.values()) {
    if (fam.inplace || !OBJECT_KIND[fam.cat]) continue; // (a custom object is its element's own: it goes with the element)
    // (its class's plugin gives its IFC type: where that plugin is not loaded, the object stays in the project's data)
    if (!ifc.TYPE_CLASS[OBJECT_KIND[fam.cat]]) continue;
    const types = [...doc.c.types.values()].filter((t) => t.familyId === fam.id);
    if (!types.length) continue;
    const params = fam.params || [];
    types.forEach((t, i) => {
      // the object's properties with this type's values (the value stored with the type, else what its row shows)
      const r = rows(t);
      const ents = new Map                 ();
      for (const p of params) {
        let v = t.values?.[p.name];
        const fp = r.get(`fp:${p.name}`);
      if (v === undefined && fp) { v = fp.get(t); if (p.kind === 'angle' && Number.isFinite(v)) v = (v * 180) / Math.PI; }
        ents.set(p.name, S.add('IFCPROPERTYSINGLEVALUE', p.name, null, propValue(p, v), null));
      }
      const set = S.add('IFCPROPERTYSET', gid(`${t.id}|objectprops`), oh, psetName('ObjectProperties'), null, [...ents.values()]);
      // each formula, as what it makes of the properties it uses
      for (const p of params) {
        const formula = p.formula && String(p.formula).trim();
        if (!formula) continue;
        for (const q of usedBy(formula, params, p.name)) S.add('IFCPROPERTYDEPENDENCYRELATIONSHIP', p.name, null, ents.get(q.name), ents.get(p.name), formula);
      }
      const object = propertySet(S, gid, oh, `${t.id}|object`, psetName('Object'), { ObjectId: ident(fam.id), ...(i === 0 ? textProps('Record', JSON.stringify(json.families?.[fam.id] || fam)) : {}) });
      typePsets.set(t.id, [set, object]);
    });
    ifc.shared.objects.add(fam.id);
  }
}

/**
 * What the project file adds to the export (ifc: what the writer hands its passes): json is the
 * project as Save saves it (doc.toJSON with its shapes), extras what plugins keep in the file.
 * Returns how many elements went on their entities.
 */
export function writeProject(ifc           , { json, extras = {} }                ) {
  const { doc, pset, project, entOf, productOf } = ifc;
  const rest                                                                                                                    = { ...json, elements: { ...(json.elements || {}) }, families: { ...(json.families || {}) } };
  // every type made from an object is written as its IFC type, placed or not; the object is on the first
  for (const typeId of ifc.typePsets?.keys() || []) {
    const t = doc.type(typeId);
    if (t && !ifc.typeRels.has(`${typeId}|${OBJECT_KIND[t.cat]}`)) ifc.typeOf(typeId, OBJECT_KIND[t.cat], null);
  }
  for (const id of ifc.shared.objects || []) rest.families[id] = null; // (its place in the project's order; the object is on its IFC type)
  let carried = 0;
  for (const el of doc.elements()) {
    const ent = entOf.get(el.id) || productOf.get(el.id)?.ent;
    const record = json.elements?.[el.id];
    if (!ent || !record) continue;
    const def = ifcPsets.get(el.cat);
    const head = { ElementId: ident(el.id), Class: label(el.cat) };
    if (def?.write) {
      for (const [name, props] of Object.entries(def.write(record, { doc }) || {})) pset(ent, psetName(name), props);
      pset(ent, psetName('Element'), head);
    } else pset(ent, psetName('Element'), { ...head, ...textProps('Record', JSON.stringify(record)) });
    rest.elements[el.id] = null; // (its place in the project's order; the record is on its entity)
    carried++;
  }
  for (const ent of ifc.written || []) pset(ent, psetName('Written'), { By: label(PROJECT_FORMAT) });
  pset(project, psetName('Project'), { Format: label(PROJECT_FORMAT), Version: int(PROJECT_VERSION), Elements: int(carried), ...textProps('Data', JSON.stringify(rest)) });
  for (const [id, data] of Object.entries(extras)) pset(project, psetName('ProjectExtra'), { Id: ident(id), ...textProps('Data', JSON.stringify(data)) });
  return carried;
}
