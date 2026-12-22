// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Built-in names that were renamed. A project saved before opens with the new ones (Doc.load
// calls migrateNames): only built-in names are changed, and only while a record still carries the
// old built-in name, so a name the user gave is never touched. Storey names are the user's and
// stay as they are.
                                           

// Class labels objects saved before carry, and what they are called now.
export const OLD_CATEGORY_LABELS = {
  Casework: 'Built-in Furniture', 'Generic Models': 'Generic Objects', 'Plumbing Fixtures': 'Sanitary Fixtures',
  'Specialty Equipment': 'Equipment', 'Lighting Fixtures': 'Light Fixtures', 'Decorative Columns': 'Pillars',
};
// (a table is looked up by its own keys only: a name from a file such as 'constructor' finds nothing)
const own =    (table                                         , key                           )                => (table && key != null && Object.hasOwn(table, key) ? table[key] : undefined);
export const classLabel = (label        )         => own(OLD_CATEGORY_LABELS, label) || label;

// Property groups objects saved before carry, and what they are called now.
export const OLD_PARAM_GROUPS = {
  Constraints: 'Placement', 'Identity Data': 'Identification', 'Materials and Finishes': 'Materials', 'Geometric Position': 'Position', 'Calculation Rules': 'Design Rules',
};
/** An object's properties with the property groups named as they are now (a new array when any changed). */
export function withNewGroups   (params   )    {
  if (!Array.isArray(params) || !params.some((p) => own(OLD_PARAM_GROUPS, p?.group))) return params;
  // (the same list, its old groups renamed)
  return params.map((p) => (own(OLD_PARAM_GROUPS, p?.group) ? { ...p, group: own(OLD_PARAM_GROUPS, p.group) } : p))     ;
}

// Object names of the built-in (non-library) types, by class: old -> new. A type's object name is
// never typed by the user (library objects carry their own name and a familyId).
export const OLD_FAMILIES = {
  wall: { 'Basic Wall': 'Wall', 'Curtain Wall': 'Glazed Facade' },
  floor: { Floor: 'Slab' },
  roof: { 'Basic Roof': 'Roof' },
  ceiling: { 'Compound Ceiling': 'Ceiling' },
  door: { 'Cased Opening': 'Framed Opening' },
  column: { 'Concrete-Rectangular-Column': 'Concrete Column - Rectangular', 'Concrete-Round-Column': 'Concrete Column - Round', 'W-Wide Flange-Column': 'Steel Column - W Shape' },
  acolumn: {
    'Rectangular Column': 'Pillar - Rectangular', 'Round Column': 'Pillar - Round',
    'Decorative Column - Rectangular': 'Pillar - Rectangular', 'Decorative Column - Round': 'Pillar - Round',
  },
  beam: {
    'Concrete-Rectangular Beam': 'Concrete Beam - Rectangular', 'W-Wide Flange': 'Steel Beam - W Shape', 'C-Channel': 'Steel Beam - C Channel',
    'L-Angle': 'Steel Beam - L Angle', 'HSS-Square': 'Steel Beam - Square Hollow',
  },
  footing: { 'Footing-Rectangular': 'Pad Footing - Rectangular', 'Wall Foundation': 'Strip Footing', 'Foundation Slab': 'Raft' },
  stair: { 'Cast-In-Place Stair': 'Concrete Stair', 'Assembled Stair': 'Stringer Stair' },
  modeltext: { 'Model Text': '3D Text' },
  pipe: { 'Pipe Types': 'Pipe' },
  cableTray: { 'Cable Tray with Fittings': 'Cable Tray' },
  conduit: { 'Conduit with Fittings': 'Conduit' },
  topo: { Toposolid: 'Terrain' },
  group: { 'Model Group': 'Group' },
};

// Built-in type names that changed, by the type's built-in id: [old, new].
export const OLD_TYPE_NAMES = {
  'wt-cw2': ['Curtain Wall - 1200 x 3000', 'Glazed Facade - 1200 x 3000'],
  'fd-wall600': ['Bearing Footing - 600 x 300', '600 x 300mm'],
  'fd-wall900': ['Bearing Footing - 900 x 300', '900 x 300mm'],
};

// Built-in material names that changed, by id: [old, new].
export const OLD_MATERIAL_NAMES = {
  'm-stud': ['Metal Stud Layer', 'Metal Studs'],
};

// The 3D view a new project starts with.
export const VIEW_3D_NAME = '3D View';
const OLD_VIEW_3D_NAME = '{3D}';

/** A type's object name as it is called now. */
export const newFamilyName = (cat        , family        )         => own(own(OLD_FAMILIES, cat), family) || family;

/** The object names a lookup should accept for `family`: itself and the old names it replaced. */
export function familyAliases(cat        , family        )           {
  const out = [family];
  for (const [old, now] of Object.entries(own(OLD_FAMILIES, cat) || {})) if (now === family) out.push(old);
  return out;
}

/** "Basic Wall - Generic - 200mm" -> "Wall - Generic - 200mm": a type label that starts with an old object name. */
export function withNewFamily(cat        , text                           )         {
  const s = String(text ?? '');
  for (const [old, now] of Object.entries(own(OLD_FAMILIES, cat) || {})) {
    if (s.toLowerCase().startsWith(old.toLowerCase()) && !/[a-z0-9]/i.test(s.charAt(old.length))) return now + s.slice(old.length);
  }
  return s;
}

/** Is `name` the 3D view a project starts with (named now or as before)? */
export const isDefault3DName = (name        )          => name === VIEW_3D_NAME || name === OLD_VIEW_3D_NAME;

/** The collections whose built-in names migrateNames renames, as the Doc holds them (Maps of records by id). */
                                                                                                       

/**
 * Renames, in place, the built-in names a project saved before still carries. `c` is the Doc's
 * collections (Maps). Returns how many records changed.
 */
export function migrateNames(c                  )         {
  let n = 0;
  const set = (coll                        , id        , rec     , patch                              ) => {
    (c[coll]                    ).set(id, { ...rec, ...patch });
    n++;
  };
  for (const [id, t] of c.types || []) {
    if (!t || t.familyId) continue; // library objects keep the names they were given
    const patch                                     = {};
    const fam = own(own(OLD_FAMILIES, t.cat), t.family);
    if (fam) patch.family = fam;
    const nm = own(OLD_TYPE_NAMES, id);
    if (nm && t.name === nm[0]) patch.name = nm[1];
    if (Object.keys(patch).length) set('types', id, t, patch);
  }
  for (const [id, m] of c.materials || []) {
    const nm = own(OLD_MATERIAL_NAMES, id);
    if (nm && m?.name === nm[0]) set('materials', id, m, { name: nm[1] });
  }
  for (const [id, v] of c.views || []) {
    if (v?.kind === '3d' && v.name === OLD_VIEW_3D_NAME) set('views', id, v, { name: VIEW_3D_NAME });
  }
  for (const [id, f] of c.families || []) {
    if (!f) continue;
    const patch                                          = {};
    // a library object's class label (a custom object's `category` is a class key, not a label)
    if (!f.inplace && own(OLD_CATEGORY_LABELS, f.category)) patch.category = own(OLD_CATEGORY_LABELS, f.category);
    // its properties' groups (the built-in group names; a group the user made up is kept)
    const params = withNewGroups(f.params);
    if (params !== f.params) patch.params = params;
    if (Object.keys(patch).length) set('families', id, f, patch);
  }
  return n;
}
