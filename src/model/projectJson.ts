// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A project as JSON, as src/model/doc.js reads and writes it: its collections, the format it names and what
// is wrong with one a file gave, the settings records, and what a file can hold that a document cannot (a
// number no file can keep), with how big a value is for the undo history.
import { PROJECT_FORMAT, projectFormats } from '../kernel/namespace.js';
import { ringsProblem } from '../core/geom.js';
import { MOST_SURVEY_POINTS } from '../geometry/tin.js';
import type { Coll, ProjectData, Rec } from './docTypes.js';

export const COLLS: Coll[] = ['elements', 'types', 'materials', 'views', 'meta', 'families', 'files', 'assets'];

// The project's own JSON (what Doc.toJSON gives), as autosave, recent projects and a project file keep
// it. A plugin that brings a file format of its own can have JSON that names its format id read as a
// project too (acceptFormat), and so is JSON in the format an edition's earlier builds kept (the kernel's
// "formerly": src/kernel/namespace.js); either is saved under this id.
export const FORMAT = PROJECT_FORMAT;
export const ACCEPTED = new Set<string>();
/** Read project JSON that names the format id `id` as a project (a plugin's file format); returns the undo. */
export const acceptFormat = (id: string) => { ACCEPTED.add(id); return () => ACCEPTED.delete(id); };
// 2: project settings are separate records per namespace (version 1 kept them in one record).
export const FORMAT_VERSION = 2;
// where a saved project says which plugins wrote it: meta.plugins = { id, by: { [pluginId]: { version, schema } } }
export const PLUGINS_RECORD = 'plugins';
/** Whether this is a project's JSON by what it says it is (its format): projectProblem() checks the rest. */
export const isProjectJSON = (json: unknown): json is ProjectData => {
  const format = isPlain(json) ? json.format : undefined;
  return typeof format === 'string' && (projectFormats().includes(format) || ACCEPTED.has(format));
};

/**
 * What is wrong with a project's JSON, as a file gave it, before a document is made of it; null when
 * nothing is. A file is anyone's: each collection is an object of records, each record an object, an
 * element has a class, nothing is nested deeper than a document holds (a value nested 100,000 deep
 * opens, but can then never be saved), no outline or sketch has more points or rings than can be
 * worked out (src/core/geom.js, ringsProblem), and no element has more points than a surface may be made
 * from (a terrain's survey points: src/geometry/tin.js, MOST_SURVEY_POINTS).
 */
export function projectProblem(json: unknown, maxDepth = 64): string | null {
  if (!isProjectJSON(json)) return 'it is not a project';
  const file = json as { [key: string]: unknown }; // (a record: isProjectJSON)
  for (const k of COLLS) {
    const coll = file[k];
    if (coll === undefined) continue;
    if (!isPlain(coll)) return `its ${k} are not a set of records`;
    for (const [id, rec] of Object.entries(coll)) {
      if (!isPlain(rec)) return `the record '${id}' of its ${k} is not a record`;
      if (k === 'elements' && typeof rec.cat !== 'string') return `the element '${id}' has no class`;
    }
  }
  for (const k of COLLS) {
    if (k === 'meta' || !isPlain(file[k])) continue;
    for (const [id, rec] of Object.entries(file[k])) {
      const problem = ringsProblem(rec, `the ${k === 'families' ? 'object definition' : k.replace(/s$/, '')} '${id}'`);
      if (problem) return problem;
      const points = k === 'elements' && isPlain(rec) && Array.isArray(rec.points) ? rec.points.length : 0;
      const most = MOST_SURVEY_POINTS.toLocaleString('en');
      if (points > MOST_SURVEY_POINTS) return `the element '${id}' has ${points.toLocaleString('en')} points, more than the ${most} a surface may be made from`;
    }
  }
  for (const k of ['shapes', 'blobs']) if (file[k] !== undefined && !isPlain(file[k])) return `its ${k} are not a set`;
  if (isPlain(file.blobs)) for (const [id, b] of Object.entries(file.blobs)) if (!isPlain(b)) return `the file '${id}' it holds is not one`;
  // (how deep, without recursion: a value nested deeper than the stack would stop a recursive walk)
  const stack: [unknown, number][] = [[json, 0]];
  for (let top = stack.pop(); top; top = stack.pop()) {
    const [v, d] = top;
    if (d > maxDepth) return `it is nested deeper than ${maxDepth} levels`;
    if (v && typeof v === 'object') for (const x of Object.values(v)) if (x && typeof x === 'object') stack.push([x, d + 1]);
  }
  return null;
}

// ---------------------------------------------------------------- settings records
// Project settings live in the 'meta' collection as one record per namespace, so two people
// changing different settings (or different fields of the same settings) never overwrite each
// other. `doc.settings` reads them together as one object, keyed as below; writing
// patch('meta', 'settings', { ... }) is taken apart into the same records.
export const SETTINGS_RECORDS = {
  units: 'project.units', defaults: 'project.defaults', nextMark: 'project.marks',
  massing: 'massing.settings',
};
export const SETTINGS_REST = 'project.settings';
// (a key of a project's settings is looked up as the map's own key only: a file can hold any key, `__proto__` too)
export const settingsRecordOf = (k: string): string | null => (Object.hasOwn(SETTINGS_RECORDS, k) ? SETTINGS_RECORDS[k as keyof typeof SETTINGS_RECORDS] : null);
export const SETTINGS_IDS = new Set([...Object.values(SETTINGS_RECORDS), SETTINGS_REST]);
/** Is this 'meta' record one of the project's settings records? */
export const isSettingsRecord = (id: string) => SETTINGS_IDS.has(id) || String(id).endsWith('.settings');
/**
 * Names the record a key of the project's settings is kept in, as SETTINGS_RECORDS names those of this edition:
 * for a plugin of an edition with more features (its own settings, as 'rebar.settings'), so that doc.settings
 * reads that record, and writing that key of the settings writes it, rather than a copy with the rest. Called
 * as the plugin loads, before a project is opened. The kernel itself names no record of a feature this edition
 * does not have. Throws for a key or a record already named, or a record that is not 'name.settings'.
 */
export function registerSettingsRecord(key: string, id: string) {
  if (Object.hasOwn(SETTINGS_RECORDS, key) || SETTINGS_IDS.has(id) || key === '__proto__' || !/^[a-z][\w-]*\.settings$/.test(id)) {
    throw new Error(`The settings record ${JSON.stringify(id)} cannot be named for ${JSON.stringify(key)}`);
  }
  (SETTINGS_RECORDS as Record<string, string>)[key] = id;
  SETTINGS_IDS.add(id);
}
export const isPlain = (v: unknown): v is { [field: string]: unknown } => !!v && typeof v === 'object' && !Array.isArray(v);
// a settings value as a record: its fields at the top level (a field called 'id' is kept as '$id')
export const toSettingsRecord = (id: string, value: { [field: string]: unknown }): Rec => {
  const { id: own, ...rest } = value;
  return own === undefined ? { id, ...rest } : { id, ...rest, $id: own };
};
export const fromSettingsRecord = (rec: Rec): { [field: string]: unknown } => {
  const { id, $id, ...rest } = rec;
  return $id === undefined ? rest : { ...rest, id: $id };
};

/** Takes the single settings record of an older project apart, in place. `meta` is the collection (a Map). */
export function migrateSettings(meta: Map<string, Rec>): boolean {
  const old = meta.get('settings');
  if (!old) return false;
  meta.delete('settings');
  const rest: Rec = { id: SETTINGS_REST };
  for (const [k, v] of Object.entries(old)) {
    if (k === 'id') continue;
    const rid = settingsRecordOf(k);
    if (rid && isPlain(v)) { if (!meta.has(rid)) meta.set(rid, toSettingsRecord(rid, v)); } else rest[k] = v;
  }
  if (!meta.has(SETTINGS_REST)) meta.set(SETTINGS_REST, rest);
  return true;
}

// A number no file can keep (JSON reads 1e400 as Infinity) is taken out of a record as a project is
// opened: it is null, as saving would make it. Every other number is kept as the file gives it, however
// far from the origin: a model placed in map coordinates is millions of millimetres out. A record with
// none is kept as it is; one with some is a copy (what is handed to load may be frozen).
export function finiteRecord(v: unknown): unknown {
  const fix = (x: number) => (!Number.isFinite(x) ? null : x);
  if (typeof v === 'number') return fix(v);
  if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return v;
  const from = v as { [key: string]: unknown }; // (an array's items too, by their index)
  let out: { [key: string]: unknown } | null = null;
  const keys = Array.isArray(v) ? null : Object.keys(v);
  const n = keys ? keys.length : (v as unknown[]).length;
  for (let i = 0; i < n; i++) {
    const k = keys ? keys[i] : i, x = from[k];
    if (typeof x === 'number' ? fix(x) === x : !x || typeof x !== 'object') continue;
    const y = finiteRecord(x);
    if (y === x) continue;
    out ||= Array.isArray(v) ? ([...v] as unknown as { [key: string]: unknown }) : { ...from };
    out[k] = y;
  }
  return out || v;
}
/**
 * A record whose name is not text (a file can give a number, a list or an object), with a name that is:
 * a number or a true/false as its text, anything else as no text. The record itself when its name is text
 * or it has none.
 */
export function textName(rec: unknown): unknown {
  if (!isPlain(rec) || rec.name === undefined || rec.name === null || typeof rec.name === 'string') return rec;
  const name = typeof rec.name === 'number' || typeof rec.name === 'boolean' ? String(rec.name) : '';
  return { ...rec, name };
}
/** A record as a file gave it, as the document keeps it: finiteRecord, then textName. */
export const readRecord = (rec: unknown) => textName(finiteRecord(rec));

// About how many bytes a value takes (8 a number, 2 a character, a little for each object): what the
// undo history is capped by. Objects met twice are counted once.
export function approxSize(v: unknown, seen: Set<unknown> = new Set()): number {
  if (v === null || v === undefined) return 0;
  if (typeof v === 'number' || typeof v === 'boolean') return 8;
  if (typeof v === 'string') return 2 * v.length + 16;
  if (typeof v !== 'object' || seen.has(v)) return 0;
  seen.add(v);
  if (ArrayBuffer.isView(v)) return v.byteLength + 32;
  let n = 32;
  if (Array.isArray(v)) { for (const x of v) n += typeof x === 'number' ? 8 : approxSize(x, seen); return n; }
  for (const k in v) n += k.length * 2 + approxSize((v as { [k: string]: unknown })[k], seen);
  return n;
}
