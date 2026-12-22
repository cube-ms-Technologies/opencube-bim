// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Civil content: terrain's types and materials, and what other civil plugins add to them
// (civilContent.add). A project without it gets it the first time a civil tool runs.
import { app, listed } from '../../src/plugin.js';
                                                                                        

/** What a civil plugin brings to a project (civilContent.add): its materials and types, and the type each of its classes starts with. */
                                                                                                                                         

export const CIVIL_MATERIALS                   = [
  { id: 'm-grass', name: 'Site - Grass', color: '#8daa62', cut: 'earth', cls: 'Earth' },
];


export const CIVIL_TYPES               = [
  // terrain
  { id: 'topo-earth', cat: 'topo', family: 'Terrain', name: 'Existing Ground - 3000mm', mat: 'm-earth', topMat: 'm-grass', thk: 3000, contour: 500, majorEvery: 5 },
];

export const CIVIL_DEFAULT_TYPES                            = { topo: 'topo-earth' };

// What a civil plugin brings to a project: civilContent.add({ order, materials, types, defaults }),
// where defaults is the type each of its classes starts with. Content goes into a project in the
// order given, whichever plugin was loaded first.
export const civilContent = listed              ('civil.content');
const content = () => civilContent.all().sort((a, b) => a.order - b.order);
export const civilMaterials = () => content().flatMap((c) => c.materials || []);
export const civilTypes = () => content().flatMap((c) => c.types || []);
export const civilDefaultTypes = ()                            => Object.assign({}, ...content().map((c) => c.defaults || {}));

// Add any missing civil materials, types and defaults (inside the caller's transaction or its own).
export function ensureCivil(doc      = app.doc) {
  const materials = civilMaterials(), types = civilTypes(), defaults = civilDefaultTypes();
  const missing = types.some((t) => !doc.c.types.has(t.id)) || materials.some((m) => !doc.c.materials.has(m.id));
  const defaultsMissing = Object.keys(defaults).some((c) => !doc.settings?.defaults?.[c]);
  if (!missing && !defaultsMissing) return false;
  const apply = () => {
    for (const m of materials) if (!doc.c.materials.has(m.id)) doc.add('materials', { ...m });
    for (const t of types) if (!doc.c.types.has(t.id)) doc.add('types', structuredClone(t));
    if (defaultsMissing) doc.patch('meta', 'settings', { defaults: { ...defaults, ...(doc.settings.defaults || {}) } });
  };
  if (doc.tx) apply(); else doc.run('Load Civil Content', apply);
  return true;
}

// Reduced level in metres, the way civil drawings label elevations.
export const rl = (z        ) => (z / 1000).toFixed(3);
