// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// MEP content: the materials every discipline uses, and what each plugin of MEP adds (a
// discipline its run types and component types, mep-system-assignment the system types with
// their materials). A project without it gets it the first time an MEP tool runs.
import { app, listed } from '../../src/plugin.js';
import { categories } from '../../src/kernel/api.js';
import type { Doc, MaterialRecord, TypeRecord } from '../../src/plugin-api/declared.js';
import type { Vec3 } from '../../src/plugin/geometry.js';
import type { MEPClassDef, MEPSection, SectionShape } from './classes.js';

// The classes of MEP element there are: runs (ducts, pipes, trays, conduits) and components. Each
// is brought by the plugin of its discipline (mepClass in classes.js fills these).
export const RUN_CATS = new Set<string>();
export const COMP_CATS = new Set<string>();
export const MEP_CATS = new Set<string>();
export const isMEP = (cat: string) => MEP_CATS.has(cat);

// For each class of run: the connector domain it joins ('air', 'pipe', 'tray', 'conduit'), and what its fittings are called.
export const DOMAIN_OF: { [cat: string]: string } = {};
export const FITTING_LABEL: { [cat: string]: string } = {};

// What a class says of itself (mepClass in classes.js says what each part means).
export const mepDef = (cat: string): Partial<MEPClassDef> => categories.get(cat) || {};
// The section of a class of run (run.section), and its shape for a type: 'rect', 'round' or 'channel'.
const CHANNEL: MEPSection = { shape: 'channel', w: 300, h: 100 };
export const sectionOf = (cat: string): MEPSection => mepDef(cat).run?.section || CHANNEL;
export const shapeOf = (section: MEPSection, type: Partial<TypeRecord> | null | undefined): SectionShape => (typeof section.shape === 'function' ? section.shape(type || {}) : section.shape);
/** The class of run that joins a connector domain ('air': ducts), or undefined. */
export const runOfDomain = (domain: string) => [...RUN_CATS].find((cat) => DOMAIN_OF[cat] === domain);

export const MEP_MATERIALS = [
  { id: 'm-galv', name: 'Galvanised Steel Sheet', color: '#b9c0c7', cut: 'solid', cls: 'Metal' },
  { id: 'm-copper', name: 'Copper', color: '#b87333', cut: 'solid', cls: 'Metal' },
  { id: 'm-pvc', name: 'PVC', color: '#d5d9de', cut: 'solid', cls: 'Plastic' },
  { id: 'm-equip', name: 'Equipment Casing, Painted', color: '#c9ced4', cut: 'solid', cls: 'Metal' },
  { id: 'm-porcelain', name: 'Vitreous China', color: '#f4f4f0', cut: 'solid', cls: 'Ceramic' },
  { id: 'm-lightlens', name: 'Light Diffuser', color: '#fbfaf0', cut: 'solid', cls: 'Plastic' },
  { id: 'm-device', name: 'Device Plate, White', color: '#f2f2f2', cut: 'solid', cls: 'Plastic' },
];

/** A connector of a component type, in the type's own frame: where it is, the way it points, the domain it joins ('air', 'pipe'), its system classification, its size and its name. */
export interface TypeConnector { at: Vec3; dir: Vec3; domain: string; cls: string; size: number; name: string }

// A connector of a component type, in the type's own frame: where it is, the way it points, what it joins.
export const conn = (x: number, y: number, z: number, dir: Vec3, domain: string, cls: string, size: number, name: string): TypeConnector => ({ at: [x, y, z], dir, domain, cls, size, name });
export const UP = [0, 0, 1], DOWN = [0, 0, -1];

/** What a plugin of MEP brings to a project: its types and materials, and the type each of its classes starts with. */
export interface MEPContent {
  types?: TypeRecord[];
  materials?: MaterialRecord[];
  /** The type each class starts with ({ duct: 'dut-rect' }). */
  defaults?: { [cat: string]: string };
}

// What a plugin brings to a project: mepContent.add({ types, materials, defaults }), where defaults
// is the type each of its classes starts with ({ duct: 'dut-rect' }).
export const mepContent = listed<MEPContent>('mep.content');
// Every MEP type, in one order whichever plugin was loaded first: the run types by class, the
// system types, then the component types by class.
export function mepTypes() {
  const rank = (t: TypeRecord) => (RUN_CATS.has(t.cat) ? 0 : COMP_CATS.has(t.cat) ? 2 : 1);
  const order = (t: TypeRecord) => categories.get(t.cat)?.order ?? 0;
  return mepContent.all().flatMap((c) => c.types || []).map((t, i): [TypeRecord, number] => [t, i]).sort(([a, i], [b, j]) => rank(a) - rank(b) || order(a) - order(b) || i - j).map(([t]) => t);
}
export const mepDefaultTypes = (): { [cat: string]: string } => Object.assign({}, ...mepContent.all().map((c) => c.defaults || {}));
/** Every MEP material: the shared ones, then what the plugins add. */
export const mepMaterials = (): MaterialRecord[] => [...MEP_MATERIALS, ...mepContent.all().flatMap((c) => c.materials || [])];

/** What ensureMEP reads and writes of a project: the plugin API's document, or the app's own (an import's). */
export type ContentDoc = Pick<Doc, 'c' | 'settings' | 'add' | 'patch' | 'run'> & { tx?: unknown };

// Add any missing MEP materials, types and defaults (inside the caller's transaction or its own).
export function ensureMEP(doc: ContentDoc = app.doc) {
  // (doc.mat falls back to the default material, so look in the collections themselves)
  const types = mepTypes(), defaults = mepDefaultTypes(), materials = mepMaterials();
  const missing = types.some((t) => !doc.c.types.has(t.id)) || materials.some((m) => !doc.c.materials.has(m.id));
  const defaultsMissing = Object.keys(defaults).some((c) => !doc.settings?.defaults?.[c]);
  if (!missing && !defaultsMissing) return false;
  const apply = () => {
    for (const m of materials) if (!doc.c.materials.has(m.id)) doc.add('materials', { ...m });
    for (const t of types) if (!doc.c.types.has(t.id)) doc.add('types', structuredClone(t));
    if (defaultsMissing) doc.patch('meta', 'settings', { defaults: { ...defaults, ...(doc.settings.defaults || {}) } });
  };
  if (doc.tx) apply(); else doc.run('Load MEP Content', apply);
  return true;
}
