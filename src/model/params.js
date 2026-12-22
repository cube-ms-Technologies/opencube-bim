// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Parameter definitions for the Properties palette, Type Properties and schedules.
// get(el, ctx) returns the raw value; set(v, el, ctx) returns a patch (or null when read-only).
import * as G from '../core/geom.js';
import { app } from '../ctx.js';
import { params, paramsForAll, paramsForViews, categories, viewKinds, objectRuntime, viewWorkPlane, keynoteLists, keynoteChoices } from '../kernel/api.js';
import { lineStyleOf, lineStyleOptions } from './lines.js';
import { openingViewId, setOpeningView } from './openingView.js';
import { hostOf } from './hosts.js';
// Colour Fill (colourFill.js reads FIELD_DEFS only inside functions)
import { colourFillParams, FILL_LEGEND_INSTANCE } from './colourFill.js';
import { CLIP_ZONE_INSTANCE } from './viewLinks.js'; // Clip Zones (View Standards, parts, Temporary Settings: same module)
                                                                                                                                                     
                                                  
                                    
                                          
                                              
import { hasEnds } from './fields.js';

/** What a property and a schedule column read besides the record: the project and the geometry worked out from it. */
                           
           
               
                                                                          
                                
 
/** A choice of a property of kind 'enum': its value and its label. */
                                                             
/**
 * A row of Properties or Type Settings, for a record R (an element, a type or a view). Its kind says
 * how it shows and what its value is ('len', 'area', 'vol', 'angle' and 'num' a number, 'bool' a
 * boolean, 'text', 'enum', 'level' and 'material' a string, 'ro' shown only, 'button' a button);
 * plugins add kinds of their own (params.inputs) and fields their kinds read.
 */
                                           
              
                
                
               
                               
                                   
                                                                                            
                                                                                                                                              
                                                
                                                                                                                            
                                                           
                                             
                                  
                                   
                            
                     
                                                                  
                
                                
                  
                                                                                                   
                  
                                                    
                                    
                                           
                           
 
/** A column a schedule can have (and a field filters and colour fills read): its label, the kind of its value, how it is read, and the field an edit of it writes. */
                           
                
                
                                               
                
                           
 
// A profile's outline, with its holes (a column's or a beam's section).
                                                 

const lenP = (key        , label        , group        , extra                 = {})        => ({ key, label, group, kind: 'len', get: (e) => e[key] ?? 0, set: (v) => ({ [key]: v }), ...extra });
const textP = (key        , label        , group = 'Identification')        => ({ key, label, group, kind: 'text', get: (e) => e[key] ?? '', set: (v) => ({ [key]: v }) });
const boolP = (key        , label        , group        , def = false)        => ({ key, label, group, kind: 'bool', get: (e) => e[key] ?? def, set: (v) => ({ [key]: v }) });
const ro = (key        , label        , group        , get                                            , kind = 'ro')        => ({ key, label, group, kind, get, readonly: true });
const levelP = (key        , label        , group        , opts                 = {})        => ({ key, label, group, kind: 'level', none: opts.none, get: (e) => e[key] ?? null, set: (v) => ({ [key]: v || null }), ...opts });
const angleP = (key        , label        , group        )        => ({ key, label, group, kind: 'angle', get: (e) => e[key] || 0, set: (v) => ({ [key]: v }) });

// The Keynote row of an element, and of a type (Identification): empty means the type's, or the
// material's, keynote applies. Its choices are the project's keynote list, which a plugin brings
// (keynotes.list in src/kernel/api.js); where none does, the row is not shown. (Asked without a
// project, as Type Settings asks, they are the open project's.)
const keynoteRow = ()                                    => ({
  key: 'keynote', label: 'Keynote', group: 'Identification', kind: 'enum',
  options: (c) => (keynoteChoices((c?.doc ?? app.doc)             )                   ) || [['', 'None']], get: (x) => x.keynote || '', set: (v) => ({ keynote: v || undefined }),
  when: () => keynoteLists.has('list'),
});
const KEYNOTE_P = keynoteRow(), KEYNOTE_TYPE_P = keynoteRow();

const IDENT = [textP('mark', 'Mark'), textP('comments', 'Comments'), KEYNOTE_P];

// Detail and model lines: the line style (Manage > Line Styles); choosing one replaces an older
// line's own weight, pattern and colour.
export const LINE_STYLE_P        = {
  key: 'lineStyle', label: 'Line Style', group: 'Graphics', kind: 'enum',
  options: (c) => lineStyleOptions(c?.doc), get: (e, c) => lineStyleOf(c?.doc, e),
  set: (v) => ({ lineStyle: v, weight: undefined, dash: undefined, color: undefined }),
};

// Length along the wall's centre line (arc length for curved walls).
function wallLen(e               , c           )         { return c?.regen.get(e.id)?.L ?? (hasEnds(e) ? G.dist(e.a, e.b) : 0); }

// The properties of the kernel's own classes (src/builtin.js registers them; INSTANCE at the end
// of this file is what is registered).
export const BUILTIN_INSTANCE                          = {
  level: [
    { key: 'elevation', label: 'Elevation', group: 'Placement', kind: 'len', get: (e) => e.elevation, set: (v) => ({ elevation: v }) },
    textP('name', 'Name', 'Identification'),
    boolP('story', 'Building Storey', 'Identification', true),
  ],
};
BUILTIN_INSTANCE.clipZone = CLIP_ZONE_INSTANCE; // Clip Zones (src/model/viewLinks.js)
BUILTIN_INSTANCE.fillLegend = FILL_LEGEND_INSTANCE; // Colour Fill legends (src/model/colourFill.js)

// ---------------------------------------------------------------- type parameters
// (exported for the type settings plugins register)
// (min: the least value the setting takes; a value below it is refused, as one that is not a number is)
export const tLen = (key        , label        , group = 'Dimensions', { min = -Infinity }                   = {})                    => ({ key, label, group, kind: 'len', get: (t) => t[key] ?? 0, set: (v) => (Number.isFinite(+v) && +v >= min ? { [key]: v } : null) });
export const tMat = (key        , label        )                    => ({ key, label, group: 'Materials', kind: 'material', get: (t) => t[key], set: (v) => ({ [key]: v }) });
export const tText = (key        , label        , group = 'Identification')                    => ({ key, label, group, kind: 'text', get: (t) => t[key] ?? '', set: (v) => ({ [key]: v }) });
export const TYPE_IDENT                      = [tText('typeMark', 'Type Mark'), tText('description', 'Description'), tText('fireRating', 'Fire Rating'), { key: 'cost', label: 'Cost', group: 'Identification', kind: 'num', get: (t) => t.cost || 0, set: (v) => ({ cost: v }) }, KEYNOTE_TYPE_P];

/** The settings of a type: from what its class registered (params.register(cat, { type })). */
export function typeParams(t                               , doc           )                {
  if (!t) return [];
  if (t.familyId) return [...(objectRuntime()?.typeParams?.(t, doc) || []), ...TYPE_IDENT]; // a type made from an object (objects.runtime)
  // (kinds of type no class registered, a duct system say, go to whatever params.forAll({ type }) gave)
  const own = params.get(t.cat)?.type || paramsForAll.all().find((d) => d.type)?.type;
  return own ? own(t, doc) : TYPE_IDENT;
}

// The type settings of the kernel's own classes.
export function builtinTypeParams(t                               , doc           )                {
  if (!t) return [];
  if (t.familyId) return [...(objectRuntime()?.typeParams?.(t, doc) || []), ...TYPE_IDENT]; // a type made from an object (objects.runtime)
  return TYPE_IDENT;
}

// ---------------------------------------------------------------- view parameters
const SCALES = [10, 20, 25, 50, 75, 100, 150, 200, 250, 500, 1000];
export function viewParams(v            )            {
  // with what plugins add for views (params.forViews), lowest order first. A row goes after the last
  // row of its group, else at the end: Properties makes a card of each run of rows of one group, so a
  // row appended after another group would start a second card for its own.
  const rows            = [...viewParamsOwn(v)];
  for (const more of paramsForViews.all().sort((a, b) => (a.order ?? 100) - (b.order ?? 100))) {
    for (const p of more(v) || []) {
      let at = rows.length - 1;
      while (at >= 0 && rows[at].group !== p.group) at--;
      if (at < 0) rows.push(p); else rows.splice(at + 1, 0, p);
    }
  }
  return rows;
}
function viewParamsOwn(v            )                                      {
  const name                    = { key: 'name', label: 'View Name', group: 'Identification', kind: 'text', get: (x) => x.name, set: (val) => ({ name: val }) };
  // the view the project opens on: kept in the project's settings, so it applies itself (not a view patch)
  const opening                    = { key: 'opening', label: 'Opening View', group: 'Identification', kind: 'bool', get: (x, c) => !!c?.doc && openingViewId(c.doc) === x.id, apply: (val, x, c) => setOpeningView(c.doc, val ? x.id : null) };
  const scale                    = { key: 'scale', label: 'View Scale', group: 'Graphics', kind: 'enum', options: () => SCALES.map((s) => [s, `1 : ${s}`]), get: (x) => x.scale || 100, set: (val) => ({ scale: Number(val) }) };
  const detail                    = { key: 'detail', label: 'Level of Detail', group: 'Graphics', kind: 'enum', options: () => [['coarse', 'Low'], ['medium', 'Medium'], ['fine', 'High']], get: (x) => x.detail || 'medium', set: (val) => ({ detail: val }) };
  const vg                    = { key: 'vg', label: 'Graphic Settings', group: 'Graphics', kind: 'button', button: 'Edit...', action: 'vg' };
  const style                    = { key: 'style', label: 'Visual Style', group: 'Graphics', kind: 'enum', options: () => [['wireframe', 'Wireframe'], ['hidden', 'Hidden Line'], ['shaded', 'Shaded'], ['consistent', 'Flat Colours']], get: (x) => x.style || 'shaded', set: (val) => ({ style: val }) };
  // a kind of view that says its own properties does (views.registerKind in src/kernel/api.js), with the rows views share
  const own = viewKinds.get(v.kind)?.params;
  // the rows of the view's working plane (views.workPlane): none where no plugin brings it
  const workPlane = viewWorkPlane()?.params?.() || [];
  if (own) return own(v, { name, opening, scale, detail, vg, style, workPlane });
  switch (v.kind) {
    case 'plan': return [
      scale, detail, vg,
      { key: 'coarseFill', label: 'Wall Fill at Low Detail', group: 'Graphics', kind: 'bool', get: (x) => !!x.coarseFill, set: (val) => ({ coarseFill: val }) },
      ...colourFillParams(), // Colour Fill and the Colour Fills dialog (src/model/colourFill.js)
      { key: 'underlay', label: 'Background Storey', group: 'Background', kind: 'level', none: 'None', get: (x) => x.underlay || null, set: (val) => ({ underlay: val || null }) },
      { key: 'cropOn', label: 'Clip View', group: 'Extents', kind: 'bool', get: (x) => !!x.cropOn, set: (val) => ({ cropOn: val }) },
      { key: 'cropVisible', label: 'View Clipping Visible', group: 'Extents', kind: 'bool', get: (x) => !!x.cropVisible, set: (val) => ({ cropVisible: val }) },
      { key: 'range', label: 'Plan Cut Range', group: 'Extents', kind: 'button', button: 'Edit...', action: 'viewRange' },
      { key: 'levelName', label: 'Storey', group: 'Extents', kind: 'ro', readonly: true, get: (x, c) => { return c.doc.level(x.levelId)?.name; } },
      ...workPlane,
      name,
      { key: 'discipline', label: 'Discipline', group: 'Identification', kind: 'enum', options: () => [['Architectural', 'Architectural'], ['Structural', 'Structural'], ['Coordination', 'Coordination']], get: (x) => x.discipline || 'Architectural', set: (val) => ({ discipline: val }) },
      opening,
    ];
    case '3d': return [
      detail, vg, style,
      { key: 'edges', label: 'Show Edges', group: 'Graphics', kind: 'bool', get: (x) => x.edges !== false, set: (val) => ({ edges: val }) },
      { key: 'gridsAt', label: 'Show Grids', group: 'Graphics', kind: 'enum', options: (c) => [['', 'None'], ...(c?.doc?.levels() || []).map((l               )         => [l.id, `At ${l.name}`])], get: (x) => x.gridsAt || '', set: (val) => ({ gridsAt: val || undefined }) },
      { key: 'persp', label: 'Perspective', group: 'Camera', kind: 'bool', get: (x) => !!x.persp, set: (val) => ({ persp: val }) },
      { key: 'sb', label: 'Clipping Box', group: 'Extents', kind: 'bool', get: (x) => !!x.sectionBox, set: (val, _x, c) => ({ sectionBox: val ? (c.defaultSectionBox?.() ?? null) : null }) },
      ...workPlane,
      name, opening,
    ];
    default: return [name, opening];
  }
}

// ---------------------------------------------------------------- helpers
export function levelName(c          , id                           )         { return c.doc.level(id)?.name || ''; }

function wallArea(e               , c          )         {
  const g = c.regen.get(e.id);
  if (!g) return 0;
  if (g.shape2d) {
    // the elevation shape already has openings and profile edits cut out
    let a = 0;
    for (const sh of g.shape2d) a += Math.abs(G.polyArea(sh.outer)) - (sh.holes || []).reduce((s        , h      ) => s + Math.abs(G.polyArea(h)), 0);
    return Math.max(a, 0);
  }
  let a = g.L * (g.z1 - g.z0);
  for (const o of g.openings) a -= Math.max(0, Math.min(o.u1, g.L) - Math.max(o.u0, 0)) * Math.max(0, Math.min(o.z1, g.z1) - Math.max(o.z0, g.z0));
  return Math.max(a, 0);
}

function profileArea(prof         )         {
  let a = Math.abs(G.polyArea(prof.outer));
  for (const h of prof.holes || []) a -= Math.abs(G.polyArea(h));
  return a;
}
export function colVolume(e               , c          )         { const g = c.regen.get(e.id); return g ? profileArea(g.prof) * (g.z1 - g.z0) : 0; }
export function beamVolume(e               , c          )         { const g = c.regen.get(e.id); return g ? profileArea(g.prof) * g.L : 0; }

// Grid intersection label nearest a point, as a column's grid location ("B-3").
export function gridMark(c          , p    )         {
  const grids = c.doc.byCat('grid').filter(hasEnds);
  let best                                      = null;
  for (let i = 0; i < grids.length; i++) for (let j = i + 1; j < grids.length; j++) {
    const X = G.lineLine(grids[i].a, grids[i].b, grids[j].a, grids[j].b);
    if (!X) continue;
    const d = G.dist(X, p);
    if (!best || d < best.d) {
      const [g1, g2] = /\d/.test(grids[i].name || '') ? [grids[j], grids[i]] : [grids[i], grids[j]];
      best = { d, label: `${g1.name}-${g2.name}` };
    }
  }
  if (!best) return '';
  return best.d < 50 ? best.label : `${best.label}(${Math.round(best.d)})`;
}

// ---------------------------------------------------------------- schedule fields
// The kernel's own schedule columns.
export const BUILTIN_FIELDS                           = {
  mark: { label: 'Mark', get: (e) => e.mark || '', edit: 'mark' },
  typeMark: { label: 'Type Mark', get: (e, c) => c.doc.type(e.typeId)?.typeMark || '' },
  level: { label: 'Storey', get: (e, c) => { const h = hostOf(c.doc, e); return levelName(c, e.levelId || h?.baseLevel || h?.levelId || e.baseLevel); } },
  baseLevel: { label: 'Base Storey', get: (e, c) => levelName(c, e.baseLevel) },
  topLevel: { label: 'Top Storey', get: (e, c) => levelName(c, e.topLevel) || 'None' },
  family: { label: 'Object', get: (e, c) => c.doc.type(e.typeId)?.family || '' },
  type: { label: 'Type', get: (e, c) => c.doc.type(e.typeId)?.name || '' },
  width: { label: 'Width', kind: 'len', get: (e, c) => c.regen.get(e.id)?.w ?? c.doc.type(e.typeId)?.w },
  height: { label: 'Height', kind: 'len', get: (e, c) => heightOf(e, c) },
  sill: { label: 'Sill Height', kind: 'len', get: (e) => e.sill || 0 },
  fireRating: { label: 'Fire Rating', get: (e, c) => e.fireRating || c.doc.type(e.typeId)?.fireRating || '', edit: 'fireRating' },
  comments: { label: 'Comments', get: (e) => e.comments || '', edit: 'comments' },
  count: { label: 'Count', kind: 'count', get: () => 1 },
  number: { label: 'Number', get: (e) => e.number || '', edit: 'number' },
  name: { label: 'Name', get: (e) => e.name || '', edit: 'name' },
  area: { label: 'Area', kind: 'area', get: (e, c) => (e.cat === 'wall' ? wallArea(e, c) : c.regen.get(e.id)?.area || 0) },
  perimeter: { label: 'Perimeter', kind: 'len', get: (e, c) => c.regen.get(e.id)?.perimeter || 0 },
  volume: { label: 'Volume', kind: 'vol', get: (e, c) => volumeOf(e, c) },
  length: {
    label: 'Length', kind: 'len',
    get: (e, c) => {
      if (e.cat === 'wall') return wallLen(e, c);
      const g = c.regen.get(e.id);
      return e.cat === 'beam' ? g?.L : e.cat === 'column' ? (g ? g.z1 - g.z0 : 0) : (g?.len ?? g?.L ?? 0);
    },
  },
  thickness: { label: 'Thickness', kind: 'len', get: (e, c) => c.regen.get(e.id)?.T || 0 },
  // (as Properties shows the type's: its class says what one with none is, a wall's Exterior, a ramp's Interior)
  function: { label: 'Function', get: (e, c) => { const t = c.doc.type(e.typeId); const p = typeParams(t, c.doc             ).find((x) => x.key === 'function'); return String((p?.get ? p.get(t, c) : t?.function) || ''); } },
  material: { label: 'Material', get: (e, c) => c.doc.mat(c.doc.type(e.typeId)?.mat)?.name || '' },
  locMark: { label: 'Grid Location', get: (e, c) => gridMark(c, e.p || [0, 0]) },
};

/** Every column a schedule can have: key -> { label, kind, get(el, ctx), edit }. Whatever is registered. */
export const FIELD_DEFS                           = {};
// The objects' runtime as these columns ask it: an object's property by its name, as a column (of the open project, where no project is given).
                                                                       
// The properties of objects as schedule fields ("fp:Width"), found on demand: the objects' runtime says what each is.
Object.setPrototypeOf(FIELD_DEFS, new Proxy(Object.prototype, {
  get: (t, k, r) => (typeof k === 'string' && k.startsWith('fp:') ? (objectRuntime()                       )?.field(k.slice(3)) : Reflect.get(t, k, r)),
}));

// What the Volume column shows: what the element's class says (volume in categories.register in src/kernel/api.js), else 0.
export function volumeOf(e               , c          )         {
  const g = c.regen.get(e.id);
  if (!g) return 0;
  const own = categories.get(e.cat)?.volume;
  return own ? own(e, g, c) : 0;
}

// What the Height column shows: what the element's class says (height in categories.register: what a room or a space
// encloses), a wall's from its foot to its top, else its own height or its type's.
function heightOf(e               , c          )                            {
  const own = categories.get(e.cat)?.height;
  if (own) return own(e, c.regen.get(e.id), c                                          );
  if (e.cat === 'wall') { const g = c.regen.get(e.id); return g ? g.z1 - g.z0 : 0; }
  return c.regen.get(e.id)?.h ?? c.doc.type(e.typeId)?.h;
}

// ---------------------------------------------------------------- what is registered
/**
 * The properties of each class's elements: cat -> [param]. Whatever plugins registered with
 * params.register(cat, { instance }), followed by what params.forAll({ instance(cat) }) adds to
 * every class (src/kernel/api.js).
 */
export const INSTANCE                          = {};
// what is added to every class, lowest order first (params.forAll({ instance, order }))
const forAllInOrder = () => paramsForAll.all().sort((a, b) => (a.order || 0) - (b.order || 0));
function refillInstance(cat        ) {
  const own = params.get(cat)?.instance                       ;
  if (!own) { delete INSTANCE[cat]; return; }
  const shared = forAllInOrder().flatMap((d) => (typeof d.instance === 'function' ? d.instance(cat) || [] : [])).filter((p) => !own.some((o       ) => o.key === p.key))           ;
  INSTANCE[cat] = shared.length ? [...own, ...shared] : own;
}
function refillFields() {
  for (const k of Object.keys(FIELD_DEFS)) delete FIELD_DEFS[k];
  const placed = [];
  for (const d of paramsForAll.all()) if (d.fields && d.fieldsAfter) placed.push(d); else Object.assign(FIELD_DEFS, d.fields);
  for (const d of params.values()) Object.assign(FIELD_DEFS, d.fields);
  // columns listed after another (params.forAll({ fields, fieldsAfter })): the order Schedule Properties offers them in
  for (const d of placed) {
    const fields = d.fields;
    if (!fields) continue;
    const all = Object.entries(FIELD_DEFS).filter(([k]) => !(k in fields));
    const at = all.findIndex(([k]) => k === d.fieldsAfter);
    all.splice(at < 0 ? all.length : at + 1, 0, ...Object.entries          (fields));
    for (const k of Object.keys(FIELD_DEFS)) delete FIELD_DEFS[k];
    for (const [k, v] of all) FIELD_DEFS[k] = v;
  }
}
params.onChange((cat        ) => { refillInstance(cat); refillFields(); });
paramsForAll.onChange(() => { for (const cat of params.keys()) refillInstance(cat); refillFields(); });
categories.onChange((cat        ) => { if (params.has(cat)) refillInstance(cat); });

// The helpers above that make a property, for the properties plugins register.
export { lenP, boolP, ro, levelP, angleP, textP, IDENT, wallLen, wallArea };
