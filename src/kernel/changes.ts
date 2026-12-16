// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Change sets: what a transaction did, as field-level operations.
//
// Inside the app a change is a pair of records, { coll, id, before, after } (undefined when the
// record does not exist on that side). The fields that differ between the two are the fields the
// change wrote; every other field is the same object on both sides. On the wire, and for merging,
// the same change is a list of operations on one top-level field at a time:
//
//   { op: 'add',    coll, id, value }                 a new record
//   { op: 'remove', coll, id, prev }                  a record removed (prev: the record it was)
//   { op: 'set',    coll, id, field, value, prev }    one field written (prev: its value before;
//                                                     absent when the field did not exist)
//   { op: 'unset',  coll, id, field, prev }           one field removed
//
// The unit of merge is a top-level field of a record. Objects and arrays inside a field are
// replaced as a whole.
import type { CollectionName } from '../plugin-api/model.js';

/** A record as a change holds it: its id and the fields its collection gives it. */
export interface ChangeRecord { id: string; [field: string]: unknown }
/**
 * A change inside the app: a record before and after (left out where the record does not exist on
 * that side). w lists the fields it wrote once it has been replayed or compacted, part says its records
 * hold only those fields (compactChange), dropped that it is left out, at where a record made again by
 * Undo or Redo goes (the id of the record it follows, null for the first).
 */
export interface Change { coll: CollectionName; id: string; before?: ChangeRecord; after?: ChangeRecord; w?: string[]; part?: boolean; dropped?: boolean; at?: string | null }
/** One field a change wrote: whether the record has it after (has, value) and had it before (had, prev). */
export interface FieldWrite { field: string; has: boolean; value: unknown; had: boolean; prev: unknown }
/** A field to write (has) or remove (!has) on a record: what withWrites applies. */
export type FieldSet = Pick<FieldWrite, 'field' | 'has' | 'value'>;
/** A record made: its value, and for one made again by Undo or Redo the record it follows (after; null for the first). */
export interface AddOp { op: 'add'; coll: CollectionName; id: string; value: ChangeRecord; after?: string | null; prev?: undefined }
/** A record removed: prev is the record it was. */
export interface RemoveOp { op: 'remove'; coll: CollectionName; id: string; prev: ChangeRecord; value?: undefined }
/** One field written ('set', with its value) or removed ('unset'): prev is its value before, absent when the record did not have it. */
export interface FieldOp { op: 'set' | 'unset'; coll: CollectionName; id: string; field: string; value?: unknown; prev?: unknown }
/** An operation of a change set: on a whole record, or on one top-level field of it. */
export type Op = AddOp | RemoveOp | FieldOp;
/**
 * A change set: what one transaction did, as its operations, and who made it, where and when
 * (src/model/doc.js makes them; sync providers carry them). seq: its place in the order a server gave
 * everyone's change sets, once it has one.
 */
export interface ChangeSet { txId: string; origin: string; clientId: string; user: string; time: number; name: string; kind?: string; seq?: number; ops: Op[] }

export const clone = <T>(v: T): T => (v === undefined ? undefined as T : structuredClone(v));
// Two values are the same when they hold the same data, whatever the order of their keys (a field put
// back by an undo goes at the end of its record, and is no change); a key holding undefined counts as
// absent, as in the JSON a record is saved as.
const keysOf = (o: Record<string, unknown>) => Object.keys(o).filter((k) => o[k] !== undefined && typeof o[k] !== 'function');
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b);
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  const ra = a as Record<string, unknown>, rb = b as Record<string, unknown>; // (objects, not lists)
  const ka = keysOf(ra);
  if (ka.length !== keysOf(rb).length) return false;
  return ka.every((k) => Object.hasOwn(rb, k) && same(ra[k], rb[k]));
}

/** The fields `after` has differently from `before` (two existing records): [{ field, has, value, had, prev }]. */
export function fieldWrites(before: ChangeRecord, after: ChangeRecord) {
  const out: FieldWrite[] = [];
  for (const f of Object.keys(after)) {
    if (f === 'id') continue;
    if (!(f in before)) out.push({ field: f, has: true, value: after[f], had: false, prev: undefined });
    else if (!same(before[f], after[f])) out.push({ field: f, has: true, value: after[f], had: true, prev: before[f] });
  }
  for (const f of Object.keys(before)) {
    if (f === 'id' || f in after) continue;
    out.push({ field: f, has: false, value: undefined, had: true, prev: before[f] });
  }
  return out;
}

/**
 * The fields a change wrote. A change that has been replayed on top of someone else's keeps the
 * list of its fields in `w`: once both have written the same value, the two sides no longer
 * differ in that field, yet the change still wrote it (and still wins if it is the later one).
 */
export function writesOf(ch: Change): FieldWrite[] {
  // (a change of a record that exists before and after)
  // (a side that is not there: a record with no fields)
  const before = ch.before ?? { id: ch.id }, after = ch.after ?? { id: ch.id };
  if (!ch.w) return fieldWrites(before, after);
  return ch.w.map((f) => ({ field: f, has: f in after, value: after[f], had: f in before, prev: before[f] }));
}

/** A copy of `rec` with one field written (has) or removed (!has). The record itself is never changed. */
export function withField<R extends ChangeRecord>(rec: R, field: string, has: boolean, value?: unknown): R {
  if (has) return { ...rec, [field]: value };
  if (!(field in rec)) return rec;
  const next = { ...rec };
  delete next[field];
  return next;
}

/** `rec` with a list of field writes (from fieldWrites) applied. */
export function withWrites<R extends ChangeRecord>(rec: R, writes: readonly FieldSet[]) {
  let next = rec;
  for (const w of writes) next = withField(next, w.field, w.has, w.value);
  return next;
}

/**
 * A change as an undo step keeps it: a record written (neither made nor removed) holds only the fields
 * written, before and after, and says which (`w`) and that it is partial (`part`); a record made or
 * removed is kept whole, as Undo and Redo need it. The values are shared with the change, not copied.
 */
export function compactChange(ch: Change): Change {
  if (ch.before === undefined || ch.after === undefined || ch.dropped) return ch;
  const fields = writesOf(ch).map((w) => w.field);
  const pick = (rec: ChangeRecord) => { const out: ChangeRecord = { id: rec.id }; for (const f of fields) if (f in rec) out[f] = rec[f]; return out; };
  return { coll: ch.coll, id: ch.id, before: pick(ch.before), after: pick(ch.after), w: fields, part: true };
}

/**
 * Several lists of changes made one after another by the same user, as one list: per record, the
 * fields any of them wrote, from the value before the first write to the value after the last.
 * What others wrote to the record in between is on both sides, so it is not part of the change.
 * (A partial change, from compactChange, holds only the fields it wrote: its writes are applied to
 * what came before it rather than taken as the whole record.)
 */
export function composeChanges(lists: Iterable<readonly Change[]>) {
  const by: Map<string, Change> = new Map();
  for (const list of lists) {
    for (const ch of list) {
      if (ch.dropped) continue;
      const key = `${ch.coll}\u0000${ch.id}`;
      const acc = by.get(key);
      if (!acc) { by.set(key, { coll: ch.coll, id: ch.id, before: ch.before, after: ch.after, ...(ch.w ? { w: [...ch.w] } : {}), ...(ch.part ? { part: true } : {}) }); continue; }
      if (acc.before === undefined || acc.after === undefined) {
        // made here (whatever followed, it starts from nothing), or removed here and made again
        acc.after = ch.part && acc.after !== undefined ? withWrites(acc.after, writesOf(ch)) : ch.after;
        delete acc.w;
      } else if (ch.before === undefined || ch.after === undefined) {
        // removed in the end (or made anew): back to how it was before the first write
        if (ch.after === undefined && ch.before !== undefined) acc.before = withWrites(ch.before, writesOf(acc).map((w) => ({ field: w.field, has: w.had, value: w.prev })));
        acc.after = ch.after;
        delete acc.w;
      } else {
        // the fields written so far go back to what they were before the first write
        const first = writesOf(acc);
        acc.w = [...new Set([...first.map((w) => w.field), ...writesOf(ch).map((w) => w.field)])];
        acc.before = withWrites(ch.before, first.map((w) => ({ field: w.field, has: w.had, value: w.prev })));
        acc.after = ch.part ? withWrites(acc.after, writesOf(ch)) : ch.after;
        if (ch.part) acc.part = true;
      }
    }
  }
  return [...by.values()].filter((c) => !(c.before === undefined && c.after === undefined) && (c.w?.length || !same(c.before, c.after)));
}

/** The operations of a list of changes ({ coll, id, before, after }). */
export function toOps(changes: readonly Change[]) {
  const ops: Op[] = [];
  for (const ch of changes) {
    if (ch.dropped) continue;
    const { coll, id, before, after } = ch;
    if (before === undefined && after === undefined) continue;
    // (a record made again by Undo or Redo says which record it follows, `after`: null for the first;
    // one that does not goes last)
    if (before === undefined) {
      if (after !== undefined) ops.push({ op: 'add', coll, id, value: clone(after), ...(ch.at !== undefined ? { after: ch.at } : {}) });
    }
    else if (after === undefined) ops.push({ op: 'remove', coll, id, prev: clone(before) });
    else {
      for (const w of writesOf(ch)) {
        const o: FieldOp = { op: w.has ? 'set' : 'unset', coll, id, field: w.field };
        if (w.has) o.value = clone(w.value);
        if (w.had) o.prev = clone(w.prev);
        ops.push(o);
      }
    }
  }
  return ops;
}

/** One operation applied to a record state (undefined: no record). Returns the new state. */
export function applyOp(rec: ChangeRecord | undefined, op: Op): ChangeRecord | undefined {
  switch (op.op) {
    // made by two people at once (a settings record both needed): the second writes its fields onto the first
    case 'add': return rec === undefined ? clone(op.value) : { ...rec, ...clone(op.value) };
    case 'remove': return undefined;
    case 'set': return rec === undefined ? undefined : withField(rec, op.field, true, clone(op.value));
    case 'unset': return rec === undefined ? undefined : withField(rec, op.field, false);
    default: return rec;
  }
}

/** Operations of an older whole-record change set ({ changes: [{ coll, id, before, after }] }). */
export const opsOf = (set: { ops?: Op[]; changes?: Change[] }) => set.ops || toOps(set.changes || []);

/** The records a change set touches: ['coll/id', ...] without repeats. */
export function targetsOf(set: { ops?: Op[]; changes?: Change[] }) {
  const out: Set<string> = new Set();
  for (const op of opsOf(set)) out.add(`${op.coll}/${op.id}`);
  return [...out];
}

/** JSON with every object's keys in order, so two documents with the same content compare equal. */
export function canonical(v: unknown) {
  const walk = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(walk);
    if (x && typeof x === 'object') {
      const r = x as Record<string, unknown>, o: Record<string, unknown> = {};
      for (const k of Object.keys(r).sort()) if (r[k] !== undefined) o[k] = walk(r[k]);
      return o;
    }
    return x;
  };
  return JSON.stringify(walk(v));
}

export function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze((o as Record<string, unknown>)[k]);
  }
  return o;
}
