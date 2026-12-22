// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Profiles: named closed 2D sections in millimetres (an outline and
// optional holes) kept in the project as types of class 'profile' and saved with it. Railing
// types sweep them as rails and extrude them as balusters, facades as their bars, slabs as their
// edges, and other plugins' classes as they say (typeProfiles in categories.register). Changing a
// profile is a type change, so everything that uses it regenerates.
//
// A profile type: { id, cat: 'profile', family, name, usage, outer: [[x, y]...], holes: [[[x, y]...]],
//   preset?: { kind, ...params } } with the outline counter-clockwise and holes clockwise.
// Insertion point (the origin) by usage: rails hang from it (top centre: the railing's rail
// height is the top of the rail); balusters are a plan section centred on it; generic profiles are
// centred; a plugin's usage says its own (profileUsages).
import * as G from '../../src/core/geom.js';
import { parseDXF } from '../../src/io/dxf.js';
import { listed, keyed } from '../../src/plugin.js';
import { categories } from '../../src/kernel/api.js';
                                                              
                                                                        

// ---------------------------------------------------------------- profiles, as types
/** A closed section in mm: its outline, anticlockwise, and its holes, clockwise. */
                                                                 
/** A section as the shape helpers read it: its outline and holes where it has them (a profile type has them). */
                                                                                                                  
/** The preset a profile was made from: its kind (presetOf) and its sizes, by their keys. */
                                                                               
/**
 * A preset: its sizes ([key, label, default]), and the section it makes from them. One made for a usage alone (usage)
 * is offered for that usage and generic profiles, and keeps its own insertion point.
 */
                                                                                                                                                                                            
/**
 * A usage profiles are made for: its label, the family its profiles are in, the insertion point (an ANCHORS key) its
 * presets are made around, what the Profile Editor says at the origin and which way is out, the preset (and sizes) a
 * new profile of it starts from, and its place in the lists.
 */
                                                                                                                                                                                             
/** A profile: a type of class 'profile' (this module's header says what it holds). */
                                                                                                                                                                         
/** A profile's fields, as it is made or changed. */
                                                                                                                                          
/** What a plugin adds to a kit (profileContent.add): its types, in order, and the type each class starts with. */
                                                                                                                 
/** A project's JSON as it is saved: its meta records by id (the plugin API's ProjectJson lists them). */
                                                                                
/** A rail of a railing type: its name, height and offset, and its profile. */
                                                                              

// The usages of this plugin's own; other plugins add theirs (profileUsages.register(id, usage)).
// 'bar': a glazed facade's profile bars (x across the face, y through it, centred on the grid line);
// 'edge': Edge Profiles on slab edges (x away from the slab, y up, origin on the edge) (plugins/arch-slabs)
const OWN_USAGES                               = {
  rail: { label: 'Railing Rail', family: 'Rail Profile', anchor: 'top', hint: ['Railing height (top of rail)', 'Profile hangs below'], start: ['round'], order: 10 },
  baluster: { label: 'Railing Baluster', family: 'Baluster Profile', anchor: 'center', hint: ['Plan section: x along the path', 'Left of the path ↑'], start: ['rect', { w: 20, h: 20 }], order: 20 },
  bar: { label: 'Profile Bar', family: 'Bar Profile', anchor: 'center', start: ['rect'], order: 40 },
  edge: { label: 'Edge Profile', family: 'Edge Section', anchor: 'bottomRight', start: ['rect'], order: 50 },
  generic: { label: 'Generic', family: 'Generic Profile', anchor: 'center', hint: ['Insertion point', ''], start: ['round'], order: 90 },
};
export const profileUsages = keyed              ('profiles.usages');
/** A usage: this plugin's own, or one a plugin added; undefined for one no loaded plugin brings. */
export const usageOf = (u                    )                           => (u ? OWN_USAGES[u] ?? profileUsages.get(u) : undefined);
/** Every usage, in order: [id, usage]. */
export function usageList()                           {
  return [...Object.entries(OWN_USAGES), ...profileUsages.entries()].sort(([, a], [, b]) => (a.order ?? 100) - (b.order ?? 100));
}
export const usageLabel = (u                    ) => usageOf(u)?.label || 'Generic';
/** The family a usage's profiles are in (a usage no loaded plugin brings: its profiles' own, else generic). */
export const usageFamily = (u                    ) => usageOf(u)?.family || 'Generic Profile';

const r2 = (v        ) => Math.round(v * 100) / 100;
const fin = (v        ) => Number.isFinite(v);
const segsFor = (r        ) => Math.max(24, Math.min(64, Math.round(r * 1.2)));

function circle(r        , n = segsFor(r), cx = 0, cy = 0) {
  const out             = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return out;
}
function ellipse(rx        , ry        , n = segsFor(Math.max(rx, ry))) {
  const out             = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; out.push([Math.cos(a) * rx, Math.sin(a) * ry]); }
  return out;
}
const rect = (x0        , y0        , x1        , y1        ) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

// Presets to start a profile from, this plugin's own; other plugins add theirs (profilePresets.register(kind, preset)).
// They are made around the insertion point of the profile's usage, unless made for one usage alone.
const OWN_PRESETS                         = {
  rect: { label: 'Rectangle', params: [['w', 'Width', 50], ['h', 'Height', 50]], make: ({ w, h }) => ({ outer: rect(-w / 2, -h / 2, w / 2, h / 2) }) },
  round: { label: 'Round', params: [['d', 'Diameter', 50]], make: ({ d }) => ({ outer: circle(d / 2) }) },
  tube: { label: 'Round tube (hollow)', params: [['d', 'Diameter', 48.3], ['t', 'Wall thickness', 3.2]], make: ({ d, t }) => ({ outer: circle(d / 2), holes: d / 2 - t > 1 ? [circle(d / 2 - t).reverse()] : [] }) },
  rhs: { label: 'Rectangular hollow', params: [['w', 'Width', 50], ['h', 'Height', 30], ['t', 'Wall thickness', 3]], make: ({ w, h, t }) => ({ outer: rect(-w * 0.5, -h / 2, w / 2, h / 2), holes: w > 2 * t + 1 && h > 2 * t + 1 ? [rect(-w / 2 + t, -h / 2 + t, w / 2 - t, h / 2 - t).reverse()] : [] }) },
  chamfer: {
    label: 'Chamfered rectangle', params: [['w', 'Width', 150], ['h', 'Height', 150], ['c', 'Chamfer', 20]],
    make: ({ w, h, c }) => {
      const x = w / 2, y = h / 2, k = G.clamp(c, 0, Math.min(x, y) * 0.99);
      return { outer: [[-x + k, -y], [x - k, -y], [x, -y + k], [x, y - k], [x - k, y], [-x + k, y], [-x, y - k], [-x, -y + k]] };
    },
  },
  oval: { label: 'Oval handrail', params: [['w', 'Width', 60], ['h', 'Height', 40]], make: ({ w, h }) => ({ outer: ellipse(w / 2, h / 2) }) },
  mushroom: {
    label: 'Mushroom handrail', params: [['w', 'Width', 70], ['h', 'Height', 50], ['n', 'Neck width', 30]],
    make: ({ w, h, n }) => {
      const hw = w / 2, hn = G.clamp(n, 4, w * 0.9) / 2;
      const y0 = h / 2 - 0.55 * h, lip = 0.1 * h, yn = y0 - lip - h * 0.12;
      const dome = [];
      const N = 20;
      for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI; dome.push([Math.cos(a) * hw, y0 + Math.sin(a) * 0.55 * h]); }
      return { outer: [[-hn, -h / 2], [hn, -h / 2], [hn, yn], [hw, y0 - lip], ...dome, [-hw, y0 - lip], [-hn, yn]] };
    },
  },
};

export const profilePresets = keyed        ('profiles.presets');
/** A preset: this plugin's own, or one a plugin added; undefined for one no loaded plugin brings. */
export const presetOf = (kind                    )                     => (kind ? OWN_PRESETS[kind] ?? profilePresets.get(kind) : undefined);
/** The presets offered for a usage, in order: [kind, preset]. */
export const presetsFor = (usage        )                     => [...Object.entries(OWN_PRESETS), ...profilePresets.entries()]
  .filter(([, d]) => !d.usage || d.usage === usage || usage === 'generic');
export const presetDefaults = (kind        ) => Object.fromEntries((presetOf(kind)?.params || []).map(([k, , v]) => [k, v]));

// Insertion points: translate a shape so the chosen point of its bounding box is the origin.
export const ANCHORS                     = [['center', 'Centre'], ['top', 'Top centre'], ['bottom', 'Bottom centre'], ['bottomLeft', 'Bottom left'], ['topLeft', 'Top left'], ['bottomRight', 'Bottom right'], ['topRight', 'Top right']];
export function anchorShape(shape       , anchor        )        {
  const b = shapeBox(shape);
  if (!b) return shape;
  const ax = ({ center: (b.minX + b.maxX) / 2, top: (b.minX + b.maxX) / 2, bottom: (b.minX + b.maxX) / 2, bottomLeft: b.minX, topLeft: b.minX, bottomRight: b.maxX, topRight: b.maxX }                                      )[anchor];
  const ay = ({ center: (b.minY + b.maxY) / 2, top: b.maxY, bottom: b.minY, bottomLeft: b.minY, topLeft: b.maxY, bottomRight: b.minY, topRight: b.maxY }                          )[anchor];
  if (ax == null) return shape;
  return translateShape(shape, -ax, -ay);
}
export const defaultAnchor = (usage        ) => usageOf(usage)?.anchor || 'center';

// A preset's shape at the insertion point its usage expects (a preset made for one usage keeps its own).
export function presetShape(kind        , params                                  = {}, usage = 'generic')               {
  const P = presetOf(kind);
  if (!P) return null;
  const p = { ...presetDefaults(kind) };
  for (const [k, v] of Object.entries(params)) if (fin(+v)) p[k] = +v;
  const s = P.make(p);
  const shape = normalizeShape({ outer: s.outer, holes: s.holes || [] });
  return P.usage ? shape : anchorShape(shape, defaultAnchor(usage));
}

// ---------------------------------------------------------------- shape helpers
export function translateShape(s       , dx        , dy        )        {
  const t = (r            ) => r.map((p) => [r2(p[0] + dx), r2(p[1] + dy)]);
  return { ...s, outer: t(s.outer), holes: (s.holes || []).map(t) };
}
export function mirrorShape(s       , axis = 'x') {
  const f = axis === 'x' ? (p          ) => [r2(-p[0]), p[1]] : (p          ) => [p[0], r2(-p[1])];
  return normalizeShape({ ...s, outer: s.outer.map(f), holes: (s.holes || []).map((h) => h.map(f)) });
}
export function shapeBox(s                            )                                           {
  if (!s?.outer?.length) return null;
  const b = G.bbox(s.outer);
  return { ...b, w: b.maxX - b.minX, h: b.maxY - b.minY };
}
export const shapeArea = (s                            ) => (s?.outer ? Math.abs(G.polyArea(s.outer)) - (s.holes || []).reduce((a, h) => a + Math.abs(G.polyArea(h)), 0) : 0);
export const shapePerimeter = (s                            ) => (s?.outer ? G.polyPerimeter(s.outer) + (s.holes || []).reduce((a, h) => a + G.polyPerimeter(h), 0) : 0);

// Clean rings (finite, rounded to 0.01 mm, no repeated points), outline CCW and holes CW.
export function normalizeShape(s                            )        {
  const clean = (r                                         ) => {
    const out             = [];
    for (const p of r || []) {
      if (!p || !fin(+p[0]) || !fin(+p[1])) continue;
      const q = [r2(+p[0]), r2(+p[1])];
      if (!out.length || G.dist(out[out.length - 1], q) > 0.01) out.push(q);
    }
    while (out.length > 1 && G.dist(out[0], out[out.length - 1]) <= 0.01) out.pop();
    return out;
  };
  const outer = clean(s?.outer);
  const holes = (s?.holes || []).map(clean).filter((h) => h.length >= 3);
  return { outer: outer.length >= 3 ? G.ccw(outer) : outer, holes: holes.map((h) => G.cw(h)) };
}

function ringCrosses(r                      , closed = true) {
  const n = r.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (j === i + 1 || (closed && i === 0 && j === n - 1)) continue;
    const h = G.segSeg(r[i], r[(i + 1) % n], r[j], r[(j + 1) % n]);
    if (h) return true;
  }
  return false;
}
function ringsCross(a                      , b                      ) {
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) {
    if (G.segSeg(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length])) return true;
  }
  return false;
}

// null when the shape is a valid closed section, else what is wrong with it.
export function validateShape(s         )                {
  const sh = normalizeShape(s);
  if (sh.outer.length < 3) return 'The outline needs at least three points.';
  if (ringCrosses(sh.outer)) return 'The outline crosses itself.';
  if (!(Math.abs(G.polyArea(sh.outer)) > 1)) return 'The outline has no area.';
  for (let i = 0; i < sh.holes.length; i++) {
    const h = sh.holes[i];
    if (ringCrosses(h)) return `Hole ${i + 1} crosses itself.`;
    if (!h.every((p) => G.pointInPoly(p, sh.outer)) || ringsCross(h, sh.outer)) return `Hole ${i + 1} is not inside the outline.`;
    for (let j = 0; j < i; j++) if (ringsCross(h, sh.holes[j]) || G.pointInPoly(h[0], sh.holes[j]) || G.pointInPoly(sh.holes[j][0], h)) return `Holes ${j + 1} and ${i + 1} overlap.`;
  }
  if (!(shapeArea(sh) > 1)) return 'The holes leave no material.';
  return null;
}

// ---------------------------------------------------------------- built-in profiles and types
/** A built-in profile made from a preset (a plugin's, once it has added the preset and the usage). */
export function presetProfile(id        , usage        , name        , kind        , params                         = {})              {
  const s = presetShape(kind, params, usage);
  if (!s) throw new Error(`There is no profile preset ${kind}`);
  return { id, cat: 'profile', family: usageFamily(usage), name, usage, outer: s.outer, holes: s.holes, preset: { kind, ...presetDefaults(kind), ...params } };
}
const P = presetProfile;

export const PROFILE_TYPES = [
  P('pf-rail-round50', 'rail', 'Round 50mm', 'round', { d: 50 }),
  P('pf-rail-tube42', 'rail', 'Round Tube 42.4 x 2.6mm', 'tube', { d: 42.4, t: 2.6 }),
  P('pf-rail-rect50x30', 'rail', 'Rectangular 50 x 30mm', 'rect', { w: 50, h: 30 }),
  P('pf-rail-oval', 'rail', 'Oval 60 x 40mm', 'oval', { w: 60, h: 40 }),
  P('pf-rail-mushroom', 'rail', 'Mushroom 70 x 50mm', 'mushroom', { w: 70, h: 50, n: 30 }),
  P('pf-bal-sq20', 'baluster', 'Square 20mm', 'rect', { w: 20, h: 20 }),
  P('pf-bal-round25', 'baluster', 'Round 25mm', 'round', { d: 25 }),
  P('pf-bal-flat40x12', 'baluster', 'Flat Bar 40 x 12mm', 'rect', { w: 40, h: 12 }),
];

/** A built-in profile from a shape, as a plugin adds one to a kit (a profile bar, an edge section). */
export function profileType(id        , usage        , family        , name        , shape         , preset                        = null)              {
  const s = normalizeShape(shape);
  return { id, cat: 'profile', family, name, usage, outer: s.outer, holes: s.holes, ...(preset ? { preset } : {}) };
}

// ---------------------------------------------------------------- the kits
// Two sets of built-in types are loaded into a project the first time something needs them, each
// whole, by one call, and remembered by one setting of this plugin, in its own record
// 'profiles.settings' (a project that has a kit, or removed some of it later, is left alone):
//   'profiles'   profiles, profile railings, and what other plugins add           (profilesLoaded)
//   'envelope'   profile bars, edge sections, Edge Profile types, the facade type  (envelopeKit)
// What is in a kit is what plugins add to it, lowest order first (the order its types are added
// to the project in):
//   profileContent.add({ kit, order, types, defaults: { cat: typeId } })
// defaults: the type a class starts with; set when the project has none for the class (also in a
// project that has the kit already).
export const profileContent = listed         ('profiles.content');
const KITS                                                = { profiles: ['profilesLoaded', 'Load Profiles'], envelope: ['envelopeKit', 'Load Facade and Edge Profiles'] };
export const PROFILES_SETTINGS = 'profiles.settings';

/** A project saved before its kit flags were this plugin's own (schema 1): moved out of the project's settings (plugin migrate). */
export function migrateKitFlags(json              ) {
  for (const src of ['project.settings', 'settings']) {
    const meta = json.meta, r = meta?.[src];
    if (!meta || !r || !Object.values(KITS).some(([f]) => f in r)) continue;
    const moved                          = {}, rest                          = {};
    for (const [k, v] of Object.entries(r)) (Object.values(KITS).some(([f]) => f === k) ? moved : rest)[k] = v;
    meta[src] = rest;
    meta[PROFILES_SETTINGS] = { ...(meta[PROFILES_SETTINGS] || {}), id: PROFILES_SETTINGS, ...moved };
  }
}

/** Load a kit into the project once; inside the caller's transaction or its own. True when it changed the project. */
export function ensureKit(doc     , kit        ) {
  const K = KITS[kit];
  if (!K || !doc.hasSettings()) return false;
  const [flag, label] = K;
  const parts = profileContent.all().filter((c) => c.kit === kit).map((c, i)                    => [c, i]).sort(([a, i], [b, j]) => (a.order ?? 100) - (b.order ?? 100) || i - j).map(([c]) => c);
  const defaults = Object.assign({}, ...parts.map((c) => c.defaults || {}));
  const loaded = !!doc.c.meta.get(PROFILES_SETTINGS)?.[flag];
  const missing = Object.keys(defaults).filter((cat) => !doc.settings?.defaults?.[cat]);
  if (loaded && !missing.length) return false;
  const apply = () => {
    if (!loaded) for (const t of parts.flatMap((c) => c.types || [])) if (!doc.c.types.has(t.id)) doc.add('types', structuredClone(t));
    const set                         = {};
    for (const cat of missing) { const id = doc.type(defaults[cat]) ? defaults[cat] : doc.typesOf(cat)[0]?.id; if (id) set[cat] = id; }
    if (!loaded) doc.patchMeta(PROFILES_SETTINGS, { [flag]: true });
    if (Object.keys(set).length) doc.patch('meta', 'settings', { defaults: { ...(doc.settings.defaults || {}), ...set } });
  };
  if (doc.tx) apply(); else doc.run(label, apply);
  return true;
}
/** The built-in profiles and profile railings, and what other plugins add to the kit. */
export const ensureProfiles = (doc     ) => ensureKit(doc, 'profiles');
/** The built-in profile bars, edge sections, Edge Profile types and the facade type. */
export const ensureEnvelopeKit = (doc     ) => ensureKit(doc, 'envelope');

// ---------------------------------------------------------------- lookups and references
// Profiles a picker for `usage` offers: that usage's and the generic ones.
export const profilesOf = (doc     , usage         ) => doc.typesOf('profile').filter((t) => !usage || t.usage === usage || t.usage === 'generic' || !t.usage);

export function profileShape(doc     , id                           )                                                {
  const t = id ? doc.type(id) : undefined, outer = t?.outer;
  if (t?.cat !== 'profile' || !outer || outer.length < 3) return null;
  return { id: t.id, name: t.name, outer, holes: t.holes || [] };
}

export const squareShape = (s        )        => ({ outer: [[-s / 2, -s / 2], [s / 2, -s / 2], [s / 2, s / 2], [-s / 2, s / 2]], holes: [] });

// The sections of a railing type built on profiles, or null for a round-rail type without any
// (which keeps its original rail and balusters). A rail without a profile takes the top rail's.
export function railingProfiles(doc     , t                                        ) {
  if (!t || !(t.topRailProfile || t.balProfile || t.rails?.length)) return null;
  const top = profileShape(doc, t.topRailProfile);
  const topSize = t.railDia || 50;
  return {
    top, topSize,
    rails: (t.rails || []).filter((r         ) => r && r.h > 0).map((r         ) => ({ name: r.name || 'Rail', h: +r.h, off: Number(r.off) || 0, shape: profileShape(doc, r.profile) || top || squareShape(topSize) })),
    bal: profileShape(doc, t.balProfile), balSize: t.balSize || 20, balSpacing: t.balSpacing || 0, glass: !!t.glass,
  };
}

// The fields of a type that hold a profile: what its class says (typeProfiles in categories.register), each
// 'field', or 'outer.field' for that field of an object or of each item of a list. A type whose class no loaded
// plugin brings (a project from an edition with more) may hold one in any field: each of its fields, and each
// field of an object or list in one, is taken as one, so that its profiles are kept, and replaced, all the same.
/** What this plugin reads of a class (categories.register): the fields of its types that hold a profile, and whether they need one. */
                                                                                        
const classOf = (cat        )                           => categories.get(cat);
function profilePaths(t            )           {
  const def = classOf(t.cat);
  if (def) return def.typeProfiles || [];
  const inner = (v         ) => (Array.isArray(v) ? v : [v]).filter((x) => x && typeof x === 'object').flatMap((x) => Object.keys(x          ));
  return Object.entries(t).flatMap(([k, v]) => (k === 'id' ? [] : typeof v === 'string' ? [k] : [...new Set(inner(v))].map((f) => `${k}.${f}`)));
}
const valuesAt = (t            , path        ) => {
  const [a, b] = path.split('.');
  return !b ? [t[a]] : (Array.isArray(t[a]) ? t[a] : [t[a]]).map((x) => x?.[b]);
};

// Profile ids a type refers to ('none': no profile, as a facade's bar can say).
export function profileRefs(t                               ) {
  const out           = [];
  if (!t) return out;
  for (const path of profilePaths(t)) for (const id of valuesAt(t, path)) if (id && id !== 'none') out.push(id);
  return out;
}
export const profileUsers = (doc     , pid        )               => [...doc.c.types.values()].filter((t) => profileRefs(t).includes(pid));
// Elements whose geometry depends on the profile (through their type).
export function profileElements(doc     , pid        ) {
  const types = new Set                    (profileUsers(doc, pid).map((t) => t.id));
  return [...doc.elements()].filter((e) => types.has(e.typeId));
}
// The classes whose types use the profile and need one (needsProfile in categories.register), by
// name: it cannot go without a replacement while any does. A class no loaded plugin brings is taken to need one.
export function profileNeededBy(doc     , pid        )           {
  const out = new Set        ();
  for (const t of profileUsers(doc, pid)) {
    const def = classOf(t.cat);
    if (!def || def.needsProfile) out.add(def?.one || t.family || t.cat);
  }
  return [...out];
}
export const profileNeedsReplacement = (doc     , pid        ) => profileNeededBy(doc, pid).length > 0;

// Point every type at newId instead of pid (null: back to each type's own default shape).
// Inside a transaction.
export function replaceProfile(doc     , pid        , newId               ) {
  const v = newId || undefined;
  for (const t of profileUsers(doc, pid)) {
    const patch                          = {};
    for (const path of profilePaths(t)) {
      const [a, b] = path.split('.');
      // (two fields of one object or list: on what is patched so far)
      const cur = (a in patch ? patch[a] : t[a])                                                                                      ;
      if (!b) { if (cur === pid) patch[a] = v; } else if (Array.isArray(cur)) { if (cur.some((x) => x?.[b] === pid)) patch[a] = cur.map((x) => (x?.[b] === pid ? { ...x, [b]: v } : x)); } else if (typeof cur === 'object' && cur?.[b] === pid) patch[a] = { ...cur, [b]: v };
    }
    doc.patch('types', t.id, patch);
  }
}

// Delete a profile, re-pointing its users at a replacement first. Inside a transaction.
export function deleteProfile(doc     , pid        , replacementId                = null) {
  if (replacementId === pid) throw new Error('A profile cannot replace itself.');
  const needed = replacementId ? [] : profileNeededBy(doc, pid);
  if (needed.length) throw new Error(`${needed.join(', ')} types use this profile: choose a replacement.`);
  replaceProfile(doc, pid, replacementId);
  doc.remove('types', pid);
}

// A new profile type (inside a transaction); returns it.
export function addProfile(doc     , { name, usage = 'generic', outer, holes = [], preset = null }               )              {
  const sh = normalizeShape({ outer, holes });
  const err = validateShape(sh);
  if (err) throw new Error(err);
  const used = new Set(doc.typesOf('profile').map((t) => t.name));
  let nm = String(name || 'Profile').trim() || 'Profile';
  for (let i = 2; used.has(nm); i++) nm = `${String(name || 'Profile').trim()} ${i}`;
  return doc.add('types', { id: doc.newId('pf'), cat: 'profile', family: usageFamily(usage), name: nm, usage, outer: sh.outer, holes: sh.holes, ...(preset ? { preset } : {}) });
}

// Change a profile's shape, name or usage (inside a transaction).
export function updateProfile(doc     , id        , { name, usage, outer, holes, preset }               ) {
  const t = doc.type(id);
  if (t?.cat !== 'profile') return null;
  const patch                          = {};
  if (name != null) patch.name = String(name).trim() || t.name;
  if (usage) { patch.usage = usage; patch.family = usageFamily(usage); }
  if (outer) {
    const sh = normalizeShape({ outer, holes: holes || [] });
    const err = validateShape(sh);
    if (err) throw new Error(err);
    patch.outer = sh.outer; patch.holes = sh.holes;
  }
  if (preset !== undefined) patch.preset = preset || undefined;
  return doc.patch('types', id, patch);
}

// ---------------------------------------------------------------- DXF
// The closed outline of a DXF drawing (polylines, circles, or lines and arcs end to end): the
// largest loop is the outline, loops inside it are holes. Coordinates in millimetres (from the
// file's units); a drawing far from its origin is moved to its centre.
// the most entities a drawing read as a profile has: a section is drawn with far fewer, and its outline is
// found by joining lines and arcs end to end, which takes as long as their number squared
export const PROFILE_MOST_ENTITIES = 5000;

export function shapeFromDXF(text        , opts = {}) {
  const parsed = parseDXF(text, { ...opts, maxEntities: PROFILE_MOST_ENTITIES + 1 });
  if (parsed.entities.length > PROFILE_MOST_ENTITIES) {
    return { error: `The drawing has more than ${PROFILE_MOST_ENTITIES.toLocaleString('en')} lines, arcs and outlines, far more than a profile is drawn with.`
      + ' Save the profile alone in a drawing of its own.' };
  }
  const loops               = [];
  const open               = [];
  for (const e of parsed.entities || []) {
    if (e.t === 'pl' && e.pts?.length >= 2) {
      const closed = e.closed || G.dist(e.pts[0], e.pts[e.pts.length - 1]) < 0.5;
      if (closed && e.pts.length >= 3) loops.push(e.pts.slice(0, G.dist(e.pts[0], e.pts[e.pts.length - 1]) < 0.5 ? -1 : undefined));
      else open.push(e.pts.slice());
    } else if (e.t === 'circle') loops.push(circle(e.r, segsFor(e.r), e.c[0], e.c[1]));
    else if (e.t === 'line') open.push([e.a, e.b]);
    else if (e.t === 'arc') {
      const n = Math.max(4, Math.ceil(((e.a1 - e.a0) * 180) / Math.PI / 10));
      const pts = [];
      for (let k = 0; k <= n; k++) { const a = e.a0 + ((e.a1 - e.a0) * k) / n; pts.push([e.c[0] + Math.cos(a) * e.r, e.c[1] + Math.sin(a) * e.r]); }
      open.push(pts);
    }
  }
  // chain open pieces end to end into loops
  const tol = 0.5;
  while (open.length) {
    const first = open.shift();
    if (!first) break;
    let chain = first;
    let grew = true;
    while (grew) {
      grew = false;
      for (let i = 0; i < open.length; i++) {
        const c = open[i];
        const s = chain[0], e = chain[chain.length - 1];
        if (G.dist(e, c[0]) < tol) chain = [...chain, ...c.slice(1)];
        else if (G.dist(e, c[c.length - 1]) < tol) chain = [...chain, ...c.slice(0, -1).reverse()];
        else if (G.dist(s, c[c.length - 1]) < tol) chain = [...c.slice(0, -1), ...chain];
        else if (G.dist(s, c[0]) < tol) chain = [...c.slice(1).reverse(), ...chain];
        else continue;
        open.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (chain.length >= 4 && G.dist(chain[0], chain[chain.length - 1]) < tol) loops.push(chain.slice(0, -1));
  }
  if (!loops.length) return { error: 'The drawing has no closed outline (a closed polyline, a circle, or lines and arcs that meet end to end).' };
  loops.sort((a, b) => Math.abs(G.polyArea(b)) - Math.abs(G.polyArea(a)));
  const outer = loops[0];
  const holes = loops.slice(1).filter((h) => h.every((p) => G.pointInPoly(p, outer)));
  let shape = normalizeShape({ outer, holes });
  const b = shapeBox(shape);
  if (!b) return { error: 'The drawing has no closed outline (a closed polyline, a circle, or lines and arcs that meet end to end).' };
  const size = Math.max(b.w, b.h);
  const far = Math.max(Math.abs(b.minX), Math.abs(b.maxX), Math.abs(b.minY), Math.abs(b.maxY)) > size * 2;
  if (far) shape = anchorShape(shape, 'center');
  const err = validateShape(shape);
  return { ...shape, error: err, ignored: loops.length - 1 - holes.length, units: parsed.units, moved: far };
}
