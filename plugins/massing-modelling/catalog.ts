// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Massing content: building functions (colour, net-to-gross, unit size, parking, energy),
// building typologies for the generators, structure systems for carbon, climate presets, and
// the project's massing settings (location, true north, functions, analysis defaults).
// A project without the materials gets them the first time a massing tool runs.
import { app, listed } from '../../src/plugin.js';
import type { Doc, MaterialRecord } from '../../src/plugin-api/declared.js';

/** A building function (FUNCTIONS): its colour and figures; far: false leaves its floors out of the FAR. */
export interface MassFunction { id: string; name: string; color: string; eff: number; unit?: number; park: number; base: number; gains: number; occ: number; parking?: boolean; far?: boolean }
/** A footprint size of a typology, in mm: length, wing length, depth, radius, a tower's inset. */
export type TypologyParam = 'L' | 'L2' | 'W' | 'R' | 'inset';
/** A typology's sizes, by parameter (mm). */
export type TypologyDims = { [P in TypologyParam]?: number };
/** A footprint generator: its name, the sizes it takes and what they start at. */
export interface Typology { label: string; params: TypologyParam[]; def: TypologyDims }
/** A structure system, with its upfront embodied carbon (kg CO2e per m² GFA). */
export interface Structure { id: string; name: string; carbon: number }
/** Materials a massing plugin brings (massingMaterials.add). */
export interface MassingMaterials { order: number; materials: MaterialRecord[] }
/** The project's massing settings with every default filled in (massingSettings). */
export interface MassingSettings {
  climate: string; lat: number; lon: number; tz: number; north: number; elevation: number;
  hdd: number; cdd: number; tSummer: number; tMean: number; rh: number; wind: { from: number; speed: number };
  structure: string; wwr: number; uWall: number; uRoof: number; uWin: number; gWin: number; ach: number; copHeat: number; copCool: number;
  grid: number; pvEff: number; pvCover: number; pvPR: number; clearness: number;
  /** The functions, the built-in ones (with their edits) first. */
  functions: MassFunction[];
  /** A function by id ('unspecified' when there is none of that id). */
  fn(id: string): MassFunction;
  /** A structure by id (the project's when none is given). */
  structureOf(id?: string): Structure;
  /** The embodied carbon of a structure (the project's when none is given), as the project sets it or by default. */
  carbonOf(id?: string): number;
  /** What else the massing plugins keep there. */
  [field: string]: unknown;
}

// Functions, as massing tools commonly list them. eff: net (rentable) area / GFA; unit: average net unit
// size (m², residential and hotel); park: parking spaces required per 100 m² GFA; base: non-HVAC
// energy (lighting, equipment, hot water) in kWh/m²·yr; gains: internal gains in W/m² while
// occupied; occ: occupied hours per day. Parking floors provide spaces (25 m² GFA per space).
export const FUNCTIONS: MassFunction[] = [
  { id: 'residential', name: 'Residential', color: '#e9b949', eff: 0.8, unit: 75, park: 1.0, base: 45, gains: 4, occ: 14 },
  { id: 'commercial', name: 'Commercial', color: '#5b8def', eff: 0.85, park: 2.0, base: 80, gains: 10, occ: 11 },
  { id: 'office', name: 'Office', color: '#4f6fd8', eff: 0.85, park: 1.5, base: 70, gains: 10, occ: 10 },
  { id: 'retail', name: 'Retail', color: '#e5735c', eff: 0.9, park: 2.5, base: 110, gains: 12, occ: 12 },
  { id: 'hotel', name: 'Hotel', color: '#a77bd4', eff: 0.7, unit: 32, park: 0.5, base: 120, gains: 6, occ: 18 },
  { id: 'community', name: 'Community', color: '#59b38a', eff: 0.8, park: 1.0, base: 60, gains: 8, occ: 10 },
  { id: 'industrial', name: 'Industrial', color: '#8c6d52', eff: 0.9, park: 0.5, base: 80, gains: 8, occ: 10 },
  { id: 'parking', name: 'Parking', color: '#9aa3ad', eff: 1, park: 0, base: 15, gains: 1, occ: 12, parking: true },
  { id: 'unspecified', name: 'Unspecified', color: '#c9ccd1', eff: 0.8, park: 0, base: 50, gains: 6, occ: 12 },
];
export const SPACE_AREA = 25; // m² of parking floor (aisles included) per space

// Footprint generators. Lengths in mm; `L` along the building's local x, `W` (depth) along y.
export const TYPOLOGIES: { [type: string]: Typology } = {
  box: { label: 'Block', params: ['L', 'W'], def: { L: 30000, W: 15000 } },
  bar: { label: 'Bar (Line Building)', params: ['L', 'W'], def: { L: 60000, W: 14000 } },
  L: { label: 'L-Shape', params: ['L', 'L2', 'W'], def: { L: 45000, L2: 35000, W: 14000 } },
  U: { label: 'U-Shape', params: ['L', 'L2', 'W'], def: { L: 50000, L2: 35000, W: 14000 } },
  courtyard: { label: 'Courtyard Block', params: ['L', 'L2', 'W'], def: { L: 50000, L2: 40000, W: 14000 } },
  tower: { label: 'Tower', params: ['L', 'W'], def: { L: 25000, W: 25000 } },
  podiumTower: { label: 'Podium and Tower', params: ['L', 'W', 'inset'], def: { L: 45000, W: 35000, inset: 9000 } },
  cylinder: { label: 'Cylinder', params: ['R'], def: { R: 12000 } },
  line: { label: 'Line Building (along a path)', params: ['W'], def: { W: 12000 } },
  house: { label: 'House', params: ['L', 'W'], def: { L: 12000, W: 9000 } },
};
export const TYPOLOGY_PARAM_LABEL: { [P in TypologyParam]: string } = { L: 'Length', L2: 'Wing Length', W: 'Depth', R: 'Radius', inset: 'Tower Inset' };

export const ROOFS: [kind: string, label: string][] = [['flat', 'Flat'], ['gable', 'Gable'], ['hip', 'Hip'], ['shed', 'Shed (mono-pitch)']];

// Upfront embodied carbon (A1–A5) of the whole building per m² GFA, by structure: editable
// early-stage defaults in the range of published benchmarks, to be replaced with project data.
export const STRUCTURES: Structure[] = [
  { id: 'concrete', name: 'Reinforced concrete frame', carbon: 450 },
  { id: 'steel', name: 'Steel frame, composite floors', carbon: 420 },
  { id: 'timber', name: 'Mass timber (CLT / glulam)', carbon: 280 },
  { id: 'hybrid', name: 'Timber-concrete hybrid', carbon: 350 },
  { id: 'masonry', name: 'Load-bearing masonry', carbon: 330 },
];

// Materials a massing plugin brings to a project: massingMaterials.add({ order, materials }). They go
// in lowest order first, then a material for each function.
export const massingMaterials = listed<MassingMaterials>('massing.materials');

export const MASSING_MATERIALS: MaterialRecord[] = [
  { id: 'm-mass-roof', name: 'Mass Roof', color: '#eceef0', cut: 'solid', cls: 'Generic' },
];

export const fnMatId = (fn: string) => `m-mass-${fn}`;

// A new project's site is not set (siteSet below): its place stands at 0°, 0° and UTC, and its climate at
// moderate values (heating and cooling degree days, temperatures in °C, humidity in %), until someone enters
// the project's own. grid: kg CO2 per kWh of electricity, about the world's average.
const DEFAULTS = {
  climate: '', lat: 0, lon: 0, tz: 0, north: 0, elevation: 0,
  hdd: 1500, cdd: 1000, tSummer: 28, tMean: 15, rh: 60, wind: { from: 270, speed: 3.5 },
  structure: 'concrete', wwr: 0.4, uWall: 0.6, uRoof: 0.3, uWin: 2.0, gWin: 0.4, ach: 0.6, copHeat: 3, copCool: 3.2, grid: 0.48, pvEff: 0.2, pvCover: 0.6, pvPR: 0.8,
  clearness: 0.6,
};

/** Whether the project's site has been set (its latitude and longitude entered); until then it is "Not set". */
export const siteSet = (doc: Pick<Doc, 'settings'> | null = app.doc) => doc?.settings?.massing?.lat != null && doc?.settings?.massing?.lon != null;

// The project's massing settings with every default filled in (functions merged by id, so
// custom functions sit after the built-in ones and edited built-ins keep their edits).
export function massingSettings(doc: Pick<Doc, 'settings'> | null = app.doc): MassingSettings {
  const s = doc?.settings?.massing || {};
  const fns = new Map(FUNCTIONS.map((f) => [f.id, { ...f }]));
  for (const f of s.functions || []) fns.set(f.id, { ...(fns.get(f.id) || { eff: 0.8, park: 0, base: 50, gains: 6, occ: 12 }), ...f });
  const out = { ...DEFAULTS, ...s, wind: { ...DEFAULTS.wind, ...(s.wind || {}) } };
  out.functions = [...fns.values()];
  out.fn = (id: string) => fns.get(id) || fns.get('unspecified');
  out.structureOf = (id?: string) => STRUCTURES.find((x) => x.id === (id || out.structure)) || STRUCTURES[0];
  out.carbonOf = (id?: string) => s.carbon?.[id || out.structure] ?? out.structureOf(id).carbon;
  return out;
}

export function ensureMassing(doc: Doc = app.doc) {
  const S = massingSettings(doc);
  const mats = [...massingMaterials.all().sort((a, b) => a.order - b.order).flatMap((m) => m.materials), ...S.functions.map((f) => ({ id: fnMatId(f.id), name: `Mass - ${f.name}`, color: f.color, cut: 'solid', cls: 'Generic' }))];
  const stale = mats.filter((m) => { const cur = doc.c.materials.get(m.id); return !cur || (m.id.startsWith('m-mass-') && m.id !== 'm-mass-roof' && cur.color !== m.color); });
  if (!stale.length) return false;
  const apply = () => { for (const m of stale) { if (doc.c.materials.has(m.id)) doc.patch('materials', m.id, { color: m.color, name: m.name }); else doc.add('materials', { ...m }); } };
  if (doc.tx) apply(); else doc.run('Load Massing Content', apply);
  return true;
}
