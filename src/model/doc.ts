// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The project document: plain JSON records in a few collections (files: imported PDFs, plugins/io-pdf-import/;
// assets: one small record per blob, src/kernel/blobs.js), edited only inside transactions so
// every change can be undone and every view hears about it.
//
// Built for several people editing the same project at once:
//  - ids are globally unique (client id, session tag, a counter that never wraps), so two people
//    or two tabs never mint the same id;
//  - every committed transaction is a change set { txId, origin, clientId, user, time, name,
//    kind, ops } emitted as 'commit'; each op writes one top-level field of one record
//    (src/kernel/changes.js), so edits to different fields of the same record both survive;
//  - others' changes arrive through receive() in the server's order, and wait for a running
//    transaction to end. Our unconfirmed (pending) change sets stay on top: field by field the
//    later writer wins, and a deleted record stays deleted (the editor is told: 'dropped');
//  - undo and redo restore only the fields this user changed, skip a field someone else has
//    changed since, and go out as change sets like any other edit;
//  - validators can refuse a change set, and canEdit() tells tools and panels what the user may
//    change (both allow everything until someone registers);
//  - a saved project says which plugins wrote it and at which schema (meta.plugins): older records
//    are brought up to date by their plugin on open; newer ones are kept, shown and not changed.
// Its records and changes as types are in docTypes.js, a project as JSON in projectJson.js, and what
// undoes a change in undo.js.
import { Emitter } from '../core/events.js';
import { migrateNames } from './migrate.js';
import { registry } from '../kernel/registry.js';
import type { Registry } from '../kernel/registry.js';
import type { EditRule, Validator } from '../kernel/permissions.js';
import { plugins } from '../kernel/plugins.js';
import { categories, stamps } from '../kernel/api.js';
import './integrity.js'; // the core's checks for references that point at nothing (integrity.check)
import { MemoryBlobStore, packBlob, unpackBlob, blobSize } from '../kernel/blobs.js';
import { clone, same, fieldWrites, withWrites, toOps, opsOf, applyOp, composeChanges, compactChange, deepFreeze } from '../kernel/changes.js';
import { typesIn, typesSorted } from './typeIndex.js';
import type { Shape } from './shapes.js';
import type { ChangeRecord, ChangeSet as WireSet, Op } from '../kernel/changes.js';
import type { Doc as PluginDoc, ProjectJson } from '../plugin-api/declared.js';
import { listToItemsIn } from './records.js';
import { readTraits, savedClasses } from './foreign.js';
import type {
  OpenFields,
  Rec, ElementRec, LevelRec, TypeRec, MaterialRec, ViewRec, Coll, RecOf, Collections, DraftOf, PatchOf, Settings,
  PluginStamp, ProjectData, BlobStore, Identity, Change, ChangeSet, TxChange, Savepoint, Order, Tx, UndoStep,
  Pending, PendingChange, ServerMessage, ChangeEvent, DocEvents, RecMap,
} from './docTypes.js';
import {
  approxSize, COLLS, FORMAT, FORMAT_VERSION, PLUGINS_RECORD, SETTINGS_RECORDS, SETTINGS_REST, settingsRecordOf,
  SETTINGS_IDS, isPlain, toSettingsRecord, fromSettingsRecord, migrateSettings, finiteRecord,
} from './projectJson.js';
import { invertChanges } from './undo.js';
import { entryIn, listOf } from '../core/lists.js';

export type {
  OpenFields,
  Rec, ElementRec, LevelRec, TypeRec, MaterialRec, ViewRec, RecordsByColl, Coll, RecOf, Collections, DraftOf,
  PatchOf, Settings, PackedBlob, PluginStamp, ProjectData, BlobStore, Identity, Change, ChangeSet, TxChange,
  Savepoint, Order, Tx, UndoStep, Pending, PendingChange, ServerMessage, Skipped, ChangeEvent, DocEvents, Op,
} from './docTypes.js';
export {
  COLLS, FORMAT, acceptFormat, FORMAT_VERSION, isProjectJSON, projectProblem, SETTINGS_RECORDS, SETTINGS_REST,
  isSettingsRecord, migrateSettings,
} from './projectJson.js';

function randomTag(n = 4): string {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return [...a].map((b) => (b % 36).toString(36)).join('');
}

const keyOf = (coll: Coll, id: string): string => `${coll}\u0000${id}`;
const orders = (o: Order) => Object.entries(o) as [Coll, string[]][]; // (each collection's ids in an Order)
const EMPTY = Object.freeze([]);

export class Doc {
  /** The elements by class (byCatShared): good while _rev is the same. */
  declare _catIdx: { rev: number; lists: Map<string, ElementRec[]> } | null;
  /** A count of writes to the 'meta' collection: the settings object is good while it is the same. */
  declare _metaRev: number;
  declare _rev: number;
  declare _settings?: Readonly<Settings>;
  declare _settingsRev?: number;
  /** The order of the records, noted before a change set of ours waits for the server. */
  declare _snap?: Order | null;
  declare _typesRev: number; // a count of writes to the types and of moves in their order (./typeIndex.js keeps them by class)
  declare blobs: BlobStore;
  /** What the document tells: DocEvents says what each event gives. */
  declare bus: Emitter;
  /** Every collection: its records by id, in the document's order. Records are changed in transactions, never in place. */
  declare c: Collections;
  declare clientId: string;
  /** The order the server has confirmed (coll -> ids), while change sets of ours wait for it. */
  declare confirmed?: Order | null;
  /** fn(coll, id, field, user, doc, draft) -> a reason this may not be edited (src/kernel/permissions.js). */
  declare editRules: Registry<EditRule>;
  /** A count of the changes made: the project has changes since it was saved while it is not savedEpoch. */
  declare epoch: number;
  declare fileClasses: { [cat: string]: string };
  declare fileTraits: { [cat: string]: { [key: string]: unknown } };
  declare filePlugins: { [pluginId: string]: PluginStamp } | null;
  declare idSeq: number;
  declare inbox: ServerMessage[] | null;
  declare newerPlugins: Set<string>;
  declare origin: string;
  declare pending: Pending[];
  declare redoStack: UndoStep[];
  declare savedEpoch: number;
  declare seq: number;
  declare session: string;
  /**
   * What follows an edit, inside it (src/model/settle.js): set by whoever attaches the document
   * (Shell.attachDoc), not here.
   */
  declare settle?: (tx: Tx) => void;
  declare shapes: Map<string, Shape>;
  declare tracking: boolean;
  declare tx: Tx | null;
  declare txSeq: number;
  declare undoStack: UndoStep[];
  declare user: string;
  /** fn(changeSet, user, { doc, remote }) -> a reason to refuse it. */
  declare validators: Registry<Validator>;
  // Development and tests: every record the document holds is frozen, so code that changes a
  // record directly (instead of through a transaction) throws where it happens.
  static strict = false;
  static UNDO_BYTES = 256 * 1024 * 1024; // (about how much the undo history may hold: _capUndo)

  constructor(json?: ProjectData | null, identity: Identity = {}) {
    this.c = {} as Collections;
    for (const k of COLLS) this.c[k] = new Map();
    this.bus = new Emitter();
    this.undoStack = [];
    this.redoStack = [];
    this.tx = null;
    this.epoch = 0;
    this.savedEpoch = 0;
    // a count of every write to the records (in a transaction too, unlike epoch): what is worked out
    // from them and kept (the lists by class below, a plugin's index) is good while it is the same
    this._rev = this._typesRev = 0;
    this._catIdx = null;
    this.clientId = identity.clientId || randomTag(6);
    this.user = identity.user || 'Local user';
    // this open document: the same person in two tabs is two sessions
    this.session = `${Math.floor(Date.now() / 1000).toString(36)}${randomTag(4)}`;
    this.origin = `${this.clientId}.${this.session}`;
    this.idSeq = 0;
    this.txSeq = 0;
    // working with others: change sets sent and not yet confirmed, and the last one applied
    this.tracking = false;
    this.pending = [];
    this.inbox = null;
    this.seq = 0;
    this.validators = registry<Validator>();  // fn(changeSet, user, { doc, remote }) -> a reason to refuse it
    this.editRules = registry<EditRule>();   // fn(coll, id, field, user, doc) -> a reason this may not be edited
    this.blobs = identity.blobs || new MemoryBlobStore();
    this._metaRev = 0;
    this.filePlugins = null;      // what the file opened says of its plugins: { [id]: { version, schema } }
    this.newerPlugins = new Set(); // plugins whose records in it are newer than the plugin here
    this.fileClasses = {};        // what the file opened says of its classes: { [class]: plugin id }
    this.fileTraits = {};         // and what their definitions say that an edition without the plugin needs (src/model/foreign.js, TRAITS)
    // the shapes the file came with, for elements whose plugin is not loaded (src/model/shapes.js): id -> shape
    this.shapes = new Map();
    if (json) this.load(json);
  }

  load(json: ProjectData): void {
    // which plugins wrote the file, and at which version of their records (not a record of the
    // document: it is read here and written again by toJSON)
    this.filePlugins = json.meta?.plugins?.by || null;
    this.fileClasses = json.meta?.plugins?.classes || {};
    this.fileTraits = readTraits(json.meta?.plugins?.traits);
    this.shapes = new Map(Object.entries(json.shapes || {}));
    this.newerPlugins = plugins.opening(json as ProjectJson, this.filePlugins as Parameters<typeof plugins.opening>[1]) as Set<string>;
    for (const k of COLLS) {
      this.c[k].clear();
      const src = json[k] || {};
      for (const id of Object.keys(src)) if (!(k === 'meta' && id === PLUGINS_RECORD)) (this.c[k] as RecMap).set(id, finiteRecord(src[id]) as Rec);
    }
    migrateNames(this.c);
    migrateSettings(this.c.meta);
    // the core's own lists, one record per item (contract rule 8): view filters and colour fills
    listToItemsIn(this.c.meta, 'filters', 'filter');
    listToItemsIn(this.c.meta, 'colourFills', 'colourFill');
    for (const packed of Object.values(json.blobs || {})) this.blobs.put(unpackBlob(packed));
    if (Doc.strict) for (const k of COLLS) for (const rec of this.c[k].values()) deepFreeze(rec);
    this._rev++; this._typesRev++;
    this.undoStack = [];
    this.redoStack = [];
    this.pending = [];
    this.inbox = null;
    this._metaRev++;
    this.epoch++;
    this.savedEpoch = this.epoch;
  }

  /**
   * The project as JSON. shapes: Map(element id -> shape) to save with it (src/model/shapes.js saveShapes), for a
   * file that leaves this edition. blobs: false leaves the data of its blobs out (a copy of the records only,
   * such as the one an IFC import in a worker is handed).
   */
  toJSON({ shapes = null, blobs = true }: { shapes?: Map<string, Shape> | null; blobs?: boolean } = {}): ProjectData {
    const out: ProjectData = { format: FORMAT, version: FORMAT_VERSION };
    for (const k of COLLS) (out as { [key: string]: unknown })[k] = Object.fromEntries(this.c[k]);
    // which plugins wrote it: the ones active now, at their schema. What the file opened said of a
    // plugin stays where this session could not have written its records: one that is not loaded
    // here, or whose records are newer than the plugin here.
    const by: { [id: string]: PluginStamp } = plugins.written();
    for (const [id, info] of Object.entries(this.filePlugins || {})) if (!(id in by) || this.newerPlugins.has(id)) by[id] = info;
    // and which plugin each class in it belongs to, and what its definition says that an edition without the plugin needs
    const { classes, traits } = savedClasses(this.c.elements.values(), this.fileClasses, this.fileTraits);
    const some = (o: object) => Object.keys(o).length > 0;
    if (some(by) && out.meta) out.meta[PLUGINS_RECORD] = { id: PLUGINS_RECORD, by, ...(some(classes) ? { classes } : {}), ...(some(traits) ? { traits } : {}) };
    // the shapes of elements whose plugin is not loaded, as the file gave them, and the ones handed in
    const kept = [...this.shapes].filter(([id]) => { const el = this.c.elements.get(id); return el && !categories.has(el.cat); });
    const fresh = shapes ? [...shapes].filter(([id]) => this.c.elements.has(id)) : [];
    if (kept.length || fresh.length) out.shapes = Object.fromEntries([...kept, ...fresh]);
    // the project file carries the data of its blobs with it
    if (blobs && this.c.assets.size) {
      out.blobs = {};
      for (const hash of this.c.assets.keys()) {
        const data = this.blobs.get(hash);
        if (data !== undefined) out.blobs[hash] = packBlob(data);
      }
    }
    return out;
  }

  get dirty(): boolean { return this.epoch !== this.savedEpoch; }
  get openTx(): Tx { if (!this.tx) throw new Error('A project is changed inside doc.run().'); return this.tx; }
  /** epoch: the one the saved file was made at, when edits made while it was written are to stay unsaved. */
  markSaved(epoch: number = this.epoch): void { this.savedEpoch = epoch; }
  /** What is open holds work that is in no file (a project opened from an autosave of unsaved work). */
  markUnsaved(): void { this.savedEpoch = -1; }
  /** About how many bytes the records take (as the undo history is measured): whether a project is too large to keep as one text. */
  approxBytes(): number {
    const seen = new Set();
    let n = 0;
    for (const k of COLLS) for (const rec of this.c[k].values()) n += approxSize(rec, seen);
    return n;
  }

  // ---------------------------------------------------------------- accessors
  // (an id may be a reference a record leaves out: no record has it)
  el(id: string | null | undefined): ElementRec | undefined { return this.c.elements.get(id as string); }
  type(id: string | undefined): TypeRec | undefined { return this.c.types.get(id as string); }
  mat(id: string | undefined): MaterialRec | undefined { return this.c.materials.get(id as string) || this.c.materials.get('m-default'); }
  view(id: string | null | undefined): ViewRec | undefined { return this.c.views.get(id as string); }
  family(id: string): Rec | undefined { return this.c.families.get(id); }
  meta(id: string): Rec | undefined { return this.c.meta.get(id); }
  get info(): OpenFields { return this.c.meta.get('info') || {}; }
  /** The project's settings as one object (read only): its settings records put together. */
  get settings(): Readonly<Settings> {
    if (this._settings && this._settingsRev === this._metaRev) return this._settings;
    const m = this.c.meta, out: Settings = {};
    const rest = m.get(SETTINGS_REST);
    if (rest) Object.assign(out, fromSettingsRecord(rest));
    for (const [k, rid] of Object.entries(SETTINGS_RECORDS)) {
      const r = m.get(rid);
      if (r) out[k] = fromSettingsRecord(r);
    }
    this._settings = Object.freeze(out);
    this._settingsRev = this._metaRev;
    return out;
  }
  /** Does the project have settings at all (a project always does; a bare document may not)? */
  hasSettings(): boolean { return this.c.meta.has(SETTINGS_REST); }
  elements(): MapIterator<ElementRec> { return this.c.elements.values(); }
  /** The elements of a class, in the document's order, as a new list. */
  byCat(cat: 'level'): LevelRec[];
  byCat(cat: string): ElementRec[];
  byCat(cat: string): ElementRec[] { return this.byCatShared(cat).slice(); }
  /**
   * The elements of a class, in the document's order, as one list kept until the records next change:
   * not to be changed by whoever reads it (byCat gives a copy). For code that asks again and again, as
   * regeneration does (a wall asks for every wall at each of its ends).
   */
  byCatShared(cat: string): readonly ElementRec[] {
    if (!this._catIdx || this._catIdx.rev !== this._rev) {
      const lists = new Map<string, ElementRec[]>();
      for (const e of this.c.elements.values()) entryIn(lists, e.cat, () => []).push(e);
      this._catIdx = { rev: this._rev, lists };
    }
    return this._catIdx.lists.get(cat) || EMPTY;
  }
  /** A class's types in the document's order, as one list kept until the types change: not to be changed by whoever reads it. */
  typesOfShared(cat: string): readonly TypeRec[] { return typesIn(this, cat); }
  typesOf(cat: string): TypeRec[] { return typesSorted(this, cat).slice(); } // by family and name, as a new list (the order is kept: ./typeIndex.js)
  levels(): LevelRec[] { return this.byCat('level').sort((a, b) => a.elevation - b.elevation); }
  level(id: string | null | undefined): LevelRec | null { const l = this.el(id); return l && l.cat === 'level' ? l as LevelRec : null; }
  elev(levelId: string | null | undefined): number { return this.level(levelId)?.elevation ?? 0; }
  levelAbove(levelId: string | undefined): LevelRec | null {
    const lv = this.levels();
    const i = lv.findIndex((l) => l.id === levelId);
    return i >= 0 && i < lv.length - 1 ? lv[i + 1] : null;
  }
  levelBelow(levelId: string): LevelRec | null {
    const lv = this.levels();
    const i = lv.findIndex((l) => l.id === levelId);
    return i > 0 ? lv[i - 1] : null;
  }
  defaultType(cat: string): TypeRec | null {
    const id = this.settings.defaults?.[cat];
    return (id && this.type(id)) || typesSorted(this, cat)[0] || null;
  }
  // Globally unique: prefix + the whole client id + this session + a counter that never wraps.
  // Ids of one session sort in the order they were made.
  newId(prefix = 'e'): string {
    return `${prefix}${this.clientId}${this.session}${(++this.idSeq).toString(36).padStart(4, '0')}`;
  }

  // ---------------------------------------------------------------- permissions
  /** May `user` change this record (or this field of it)? Tools, Properties and the ribbon ask before offering an edit. */
  canEdit(coll: Coll, id: string, field?: string, user: string = this.user): boolean { return this.whyNotEdit(coll, id, field, user) === null; }
  /** The reason `user` may not change this record (or field), or null. */
  whyNotEdit(coll: Coll, id: string, field?: string, user: string = this.user): string | null { return this._newerReason(this.c[coll]?.get(id)) || this.editRules.firstReason(coll, id, field, user, this); }
  // A record written by a newer version of its plugin than the one here is kept and shown, not changed.
  _newerReason(rec: Rec | undefined): string | null {
    if (!this.newerPlugins.size || typeof rec?.cat !== 'string') return null;
    const owner = categories.get(rec.cat)?.plugin;
    return owner && this.newerPlugins.has(owner) ? `This was saved by a newer version of ${owner}: it can be seen here, not changed.` : null;
  }
  /** May `user` make a record like `draft` ({ cat, ... }) in this collection? */
  canCreate(coll: Coll, draft: OpenFields, user: string = this.user): boolean { return this.editRules.firstReason(coll, null, undefined, user, this, draft) === null; }
  /** Tell the interface that what may be edited has changed (rules were added, or their answers changed). */
  permissionsChanged(): void { this.bus.emit('permissions', {}); }

  // ---------------------------------------------------------------- blobs
  /** Keeps `data` (a string or bytes) in the blob store and returns its hash; call inside a transaction. */
  addAsset(data: string | Uint8Array, info: OpenFields = {}): string {
    const hash = this.blobs.put(data);
    if (!this.c.assets.has(hash)) this.add('assets', { ...info, id: hash, size: blobSize(data) });
    return hash;
  }
  /** The data of a blob that is here (see blobs.load(hash) for one kept somewhere else). */
  asset(hash: string) { return this.blobs.get(hash); }

  // ---------------------------------------------------------------- the records themselves
  _set<C extends Coll>(coll: C, id: string, rec: RecOf<C>): RecOf<C> {
    if (Doc.strict) deepFreeze(rec);
    this.c[coll].set(id, rec);
    this._rev++;
    if (coll === 'meta') this._metaRev++; else if (coll === 'types') this._typesRev++;
    return rec;
  }
  _del(coll: Coll, id: string): void {
    this.c[coll].delete(id);
    this._rev++;
    if (coll === 'meta') this._metaRev++; else if (coll === 'types') this._typesRev++;
  }
  // Puts records that were taken out and put back (now at the end) where they were: `order` is
  // the collection's ids from before they were taken out.
  _reinsert(coll: Coll, ids: string[], order: string[]): void {
    const m: RecMap = this.c[coll];
    const pos = new Map(order.map((id, i) => [id, i]));
    const back = ids.filter((id) => m.has(id) && pos.has(id)).sort((a, b) => (pos.get(a) ?? 0) - (pos.get(b) ?? 0));
    if (!back.length) return;
    const moved = new Set(back);
    const after = new Map<string, string[]>(), head: string[] = [];
    for (const r of back) {
      let p = null;
      for (let i = (pos.get(r) ?? 0) - 1; i >= 0; i--) { const id = order[i]; if (m.has(id) && !moved.has(id)) { p = id; break; } }
      if (p === null) head.push(r); else entryIn(after, p, () => []).push(r);
    }
    const entries = head.flatMap((id): [string, Rec][] => { const rec = m.get(id); return rec ? [[id, rec]] : []; });
    for (const [id, rec] of m) {
      if (moved.has(id)) continue;
      entries.push([id, rec]);
      for (const r of after.get(id) || []) { const rec = m.get(r); if (rec) entries.push([r, rec]); }
    }
    m.clear();
    for (const [id, rec] of entries) m.set(id, rec);
    this._rev++; if (coll === 'types') this._typesRev++;
  }

  // ---------------------------------------------------------------- transactions
  // A transaction begun inside another is a savepoint of it: its commit leaves what it did to the
  // outer one, and its rollback takes back what it did, and only that (the outer one goes on).
  begin(name: string): void {
    if (this.tx) {
      this.tx.depth++;
      this.tx.saves.push({ seen: new Set(this.tx.changes.keys()), saved: new Map() });
      return;
    }
    this.tx = { name, depth: 1, changes: new Map(), order: {}, saves: [] };
    this._noteConfirmedOrder();
  }

  // ---------------------------------------------------------------- the order of records while a server sequences
  // The copies keep one order of records: each places what a change set adds where its op says (after
  // the record it names, first for null, or last; a record already there stays) and takes out what it
  // removes. Here, what the server has confirmed is kept as an order of its own (confirmed: coll -> ids)
  // while change sets of ours wait for it, and the records stand in that order with ours replayed on
  // top in the order we made them, as they will on the server.
  _noteConfirmedOrder(): void {
    if (!this.tracking || this.pending.length) return;
    this._snap = {};
    for (const coll of Object.keys(this.c) as Coll[]) this._snap[coll] = [...this.c[coll].keys()];
  }
  // what an op of a change set does to an order (ids, with a Set of them)
  static _placeOp(L: string[], S: Set<string>, op: Op): void {
    if (op.op === 'add') {
      if (S.has(op.id)) return;
      const i = op.after === null ? 0 : op.after !== undefined && S.has(op.after) ? L.indexOf(op.after) + 1 : L.length;
      L.splice(i, 0, op.id);
      S.add(op.id);
    } else if (op.op === 'remove' && S.has(op.id)) {
      L.splice(L.indexOf(op.id), 1);
      S.delete(op.id);
    }
  }
  _confirm(ops: Op[]): void {
    for (const op of ops) {
      const L = listOf(this.confirmed ?? {}, op.coll);
      Doc._placeOp(L, new Set(L), op);
    }
  }
  // The records of these collections (all: null) put in the confirmed order with our unconfirmed
  // change sets replayed on top.
  _rebuildOrder(colls: Iterable<Coll> | null = null): void {
    for (const coll of colls || (Object.keys(this.confirmed ?? {}) as Coll[])) {
      const m: RecMap = this.c[coll];
      if (!m) continue;
      const L = [...(this.confirmed?.[coll] || [])], S = new Set(L);
      for (const p of this.pending) for (const op of opsOf(p.set)) if (op.coll === coll) Doc._placeOp(L, S, op);
      const entries: [string, Rec][] = [];
      for (const k of L) { const rec = m.get(k); if (rec) entries.push([k, rec]); }
      for (const [k, v] of m) if (!S.has(k)) entries.push([k, v]); // (none should be left)
      let i = 0, same = true;
      for (const k of m.keys()) if (entries[i++][0] !== k) { same = false; break; }
      if (same) continue;
      m.clear();
      for (const [k, v] of entries) m.set(k, v);
      this._rev++; if (coll === 'types') this._typesRev++;
    }
  }
  // Moves a record to just after `anchor` in its collection: null puts it first, an anchor that is
  // not there puts it last (what every copy does with a record a change set makes again).
  _placeAfter(coll: Coll, id: string, anchor: string | null | undefined): void {
    const m: RecMap = this.c[coll], rec = m.get(id);
    if (rec === undefined) return;
    m.delete(id);
    if (anchor === null || (anchor !== undefined && m.has(anchor))) {
      const entries: [string, Rec][] = anchor === null ? [[id, rec]] : [];
      for (const [k, v] of m) { entries.push([k, v]); if (k === anchor) entries.push([id, rec]); }
      m.clear();
      for (const [k, v] of entries) m.set(k, v);
    } else m.set(id, rec);
    this._rev++; if (coll === 'types') this._typesRev++;
  }

  touch(coll: Coll, id: string): void {
    if (!this.tx) throw new Error('Edit outside a transaction');
    const key = keyOf(coll, id);
    // (a record the transaction had written before a savepoint: as it was then, the first time it is written after)
    for (const sp of this.tx.saves) if (sp.seen.has(key) && !sp.saved.has(key)) sp.saved.set(key, clone(this.c[coll].get(id)));
    if (!this.tx.changes.has(key)) this.tx.changes.set(key, { coll, id, before: clone(this.c[coll].get(id)) });
  }

  // The records as they were at the savepoint `sp`: what was first written after it goes back to how
  // the transaction found it, what was written before it and again after goes back to how it was then.
  _rollbackTo(sp: Savepoint): void {
    const tx = this.openTx, back: Order = {};
    const restore = (coll: Coll, id: string, rec: Rec | undefined) => {
      const m = this.c[coll];
      if (rec === undefined) { if (m.has(id)) this._del(coll, id); return; }
      if (!m.has(id)) listOf(back, coll).push(id);
      this._set(coll, id, clone(rec));
    };
    for (const [key, ch] of [...tx.changes]) {
      if (sp.seen.has(key)) continue;
      restore(ch.coll, ch.id, ch.before);
      tx.changes.delete(key);
    }
    for (const [key, rec] of sp.saved) { const ch = tx.changes.get(key); if (ch) restore(ch.coll, ch.id, rec); }
    for (const [coll, ids] of orders(back)) if (tx.order[coll]) this._reinsert(coll, ids, tx.order[coll]);
  }

  /** Adds a record and returns it as stored. A draft without an id is given one (written into the draft too); a new element is stamped (ops.stamp). */
  add(coll: 'meta', obj: { id: 'settings' } & OpenFields): Readonly<Settings>;
  add<C extends Coll>(coll: C, obj: DraftOf<C>): RecOf<C>;
  add<C extends Coll>(coll: C, obj: DraftOf<C>): RecOf<C> | Readonly<Settings> {
    if (coll === 'meta' && obj.id === 'settings') return this._writeSettings(obj);
    if (!obj.id) obj.id = this.newId(coll === 'views' ? 'v' : coll === 'types' ? 't' : coll === 'materials' ? 'm' : coll === 'files' ? 'f' : 'e');
    if (coll === 'elements') for (const stamp of stamps.all()) stamp(this as PluginDoc, obj); // ops.stamp (src/kernel/api.js): the phase of the view it is drawn in, say
    this.touch(coll, obj.id);
    return this._set(coll, obj.id, clone(obj) as RecOf<C>);
  }

  /**
   * Write a record whole, in place of the one with its id (or as a new one), to put back a record
   * that was, such as a restored version. Nothing is stamped on it: ops.stamp is for what a person makes.
   */
  put<C extends Coll>(coll: C, rec: RecOf<C>): RecOf<C> {
    if (!rec?.id) throw new Error('put: a record with an id is needed');
    this.touch(coll, rec.id);
    return this._set(coll, rec.id, clone(rec));
  }

  /**
   * Take a record made elsewhere (by an import done in a worker, say) as it is: added, or written in
   * place of the one with its id, without copying it, so a large mesh is not held twice. Nothing else may keep a reference to it. A new element is stamped as add() does.
   */
  adopt<C extends Coll>(coll: C, rec: RecOf<C>): RecOf<C> {
    if (!rec?.id) throw new Error('adopt: a record with an id is needed');
    if (coll === 'elements' && !this.c[coll].has(rec.id)) for (const stamp of stamps.all()) stamp(this as PluginDoc, rec);
    this.touch(coll, rec.id);
    return this._set(coll, rec.id, rec);
  }

  /** Changes some fields of a record and returns it as stored, or null when there is no such record. */
  patch(coll: 'meta', id: 'settings', patch: Settings): Readonly<Settings>;
  patch<C extends Coll>(coll: C, id: string, patch: PatchOf<C>): RecOf<C> | null;
  patch<C extends Coll>(coll: C, id: string, patch: PatchOf<C>): RecOf<C> | Readonly<Settings> | null {
    if (coll === 'meta' && id === 'settings') return this._writeSettings(patch);
    const cur = this.c[coll].get(id);
    if (!cur) return null;
    this.touch(coll, id);
    const next = { ...cur, ...clone(patch) };
    for (const k of Object.keys(patch)) if ((patch as { [field: string]: unknown })[k] === undefined) delete next[k];
    return this._set(coll, id, next);
  }

  remove(coll: Coll, id: string): void {
    if (coll === 'meta' && id === 'settings') { for (const rid of [...this.c.meta.keys()]) if (SETTINGS_IDS.has(rid)) this.remove('meta', rid); return; }
    if (!this.c[coll].has(id)) return;
    this.touch(coll, id);
    // where the record sits in its collection, should it have to be put back
    const tx = this.openTx;
    tx.order[coll] ??= [...this.c[coll].keys()];
    tx.removed ||= new Set();
    tx.removed.add(keyOf(coll, id));
    this._del(coll, id);
  }

  /** Writes fields of a 'meta' record, making the record if the project does not have it yet. */
  patchMeta(id: string, patch: PatchOf<'meta'>): Rec {
    const patched = this.c.meta.has(id) ? this.patch('meta', id, patch) : null; if (patched) return patched;
    const rec: Rec = { id };
    for (const [k, v] of Object.entries(patch)) if (v !== undefined) rec[k] = v;
    return this.add('meta', rec);
  }

  // patch('meta', 'settings', { units: {...}, openingView: id }) written to the settings records
  _writeSettings(patch: OpenFields): Readonly<Settings> {
    const rest: OpenFields = {};
    for (const [k, v] of Object.entries(patch)) {
      if (k === 'id') continue;
      const rid = settingsRecordOf(k);
      if (rid && v === undefined) this.remove('meta', rid);
      else if (rid && isPlain(v)) this.add('meta', toSettingsRecord(rid, v));
      else rest[k] = v;
    }
    if (Object.keys(rest).length || !this.c.meta.has(SETTINGS_REST)) this.patchMeta(SETTINGS_REST, rest);
    return this.settings;
  }

  // Shorthands for elements.
  addEl(obj: DraftOf<'elements'>): ElementRec { return this.add('elements', obj); }
  setEl(id: string, patch: PatchOf<'elements'>): ElementRec | null { return this.patch('elements', id, patch); }
  delEl(id: string): void { this.remove('elements', id); }

  commit(): UndoStep | null {
    const tx = this.tx;
    if (!tx) return null;
    // what follows an edit (src/model/settle.js: locked dimensions, views that follow) settles once, at the end of the
    // outermost edit and inside it, so one Undo takes back the edit and what followed it
    if (tx.depth === 1 && this.settle && !tx.settled) {
      tx.settled = true;
      try { this.settle(tx); } catch (err) {
        console.warn('Constraints could not settle:', err);
        this.bus.emit('unsettled', { name: tx.name, reason: err instanceof Error ? err.message : String(err) });
      }
    }
    if (--tx.depth > 0) { tx.saves.pop(); return null; } // (a savepoint: what it did stays in the outer transaction)
    this.tx = null;
    // a record taken out and put back in this transaction goes back to its place: to the other copies,
    // and to the undo step, it is a record whose fields changed, which stays where it is
    if (tx.removed) {
      const back: Order = {};
      for (const key of tx.removed) {
        const ch = tx.changes.get(key);
        if (ch && ch.before !== undefined && this.c[ch.coll].has(ch.id)) listOf(back, ch.coll).push(ch.id);
      }
      for (const [coll, ids] of orders(back)) if (tx.order[coll]) this._reinsert(coll, ids, tx.order[coll]);
    }
    const changes: Change[] = [];
    for (const ch of tx.changes.values()) {
      const after = clone(this.c[ch.coll].get(ch.id));
      if (!same(ch.before, after)) changes.push({ ...ch, after });
    }
    if (!changes.length) { this._drain(); return null; }
    const set = this._changeSet(tx.name, changes, 'edit');
    const reason = this._refusal(set, false);
    if (reason) {
      // not allowed: everything goes back as it was
      this._putBack(changes, tx.order);
      this.epoch++;
      this.bus.emit('change', { changes: changes.map((c) => ({ coll: c.coll, id: c.id, before: c.after, after: c.before })), name: tx.name, kind: 'refused' } satisfies ChangeEvent);
      this.bus.emit('refused', { name: tx.name, reason, set } satisfies DocEvents['refused']);
      this._drain();
      return null;
    }
    // (the step keeps the fields each record had written, not two copies of it; order: where what it
    // removed stood, for Undo. While a server has yet to confirm the change set, the step shares its
    // changes, which what others did underneath them updates: it is made lean once confirmed, _ack.)
    const entry: UndoStep = { name: tx.name, changes: this.tracking ? changes : changes.map(compactChange), order: tx.order };
    this.undoStack.push(entry);
    this.redoStack = [];
    this._capUndo();
    this.epoch++;
    this.bus.emit('change', { changes, name: tx.name, kind: 'edit' } satisfies ChangeEvent);
    this._publish(set, changes, entry, tx.order);
    this._drain();
    return entry;
  }

  rollback(): void {
    const tx = this.tx;
    if (!tx) return;
    if (tx.depth > 1) { const sp = tx.saves.pop(); if (sp) this._rollbackTo(sp); tx.depth--; return; } // (a savepoint: only what it did goes)
    this.tx = null;
    const changes: Change[] = [];
    for (const ch of tx.changes.values()) changes.push({ coll: ch.coll, id: ch.id, before: ch.before, after: this.c[ch.coll].get(ch.id) });
    this._putBack(changes, tx.order);
    const out = changes.filter((c) => c.before !== undefined || c.after !== undefined).map((c) => ({ coll: c.coll, id: c.id, before: c.after, after: c.before }));
    if (out.length) { this.epoch++; this.bus.emit('change', { changes: out, name: tx.name, kind: 'rollback' } satisfies ChangeEvent); }
    this._drain();
  }

  // The records of `changes` as they were before, each in its old place in its collection (one taken
  // out and put back in the same transaction too, which stood at the end).
  _putBack(changes: Change[], order: Order = {}): void {
    const back: Order = {};
    for (const ch of changes) {
      if (ch.before === undefined) this._del(ch.coll, ch.id);
      else {
        if (order[ch.coll]) listOf(back, ch.coll).push(ch.id);
        this._set(ch.coll, ch.id, clone(ch.before));
      }
    }
    for (const [coll, ids] of orders(back)) if (order[coll]) this._reinsert(coll, ids, order[coll]);
  }

  // Run fn inside one undoable transaction. Errors roll everything back and rethrow.
  run<T>(name: string, fn: () => T): T {
    this.begin(name);
    try {
      const r = fn();
      this.commit();
      return r;
    } catch (err) {
      this.rollback(); // (inside another transaction: only what this one did is taken back)
      throw err;
    }
  }

  // ---------------------------------------------------------------- change sets
  // What a sync provider relays and a history keeps: who, when, what it was called and its
  // field-level operations (worked out when first read).
  _changeSet(name: string, changes: Change[], kind: ChangeSet['kind']): ChangeSet {
    let ops: Op[] | null = null;
    return {
      txId: `${this.origin}.${(++this.txSeq).toString(36)}`,
      origin: this.origin, clientId: this.clientId, user: this.user, time: Date.now(), name, kind,
      get ops() { ops ||= toOps(changes) as Op[]; return ops; },
    };
  }

  _refusal(set: WireSet, remote: boolean): string | null {
    // what this user does to records newer than their plugin (what others do to them still arrives)
    if (!remote && this.newerPlugins.size) for (const op of set.ops) { const why = this._newerReason(op.op === 'add' ? op.value : this.c[op.coll]?.get(op.id) || op.prev as Rec | undefined); if (why) return why; }
    return this.validators.size ? this.validators.firstReason(set, set.user, { doc: this, remote }) : null;
  }

  _publish(set: ChangeSet, changes: Change[], entry: UndoStep | null, order: Order, step: Pending['step'] = null): void {
    if (this.tracking) {
      void set.ops; // what goes to the server is what was committed, whatever is replayed underneath it later
      if (!this.pending.length) this.confirmed = this._snap || Object.fromEntries((Object.keys(this.c) as Coll[]).map((k) => [k, [...this.c[k].keys()]]));
      this._snap = null;
      this.pending.push({ txId: set.txId, name: set.name, changes, entry, order, set, step });
    }
    this.bus.emit('commit', set);
  }

  /** Replaces the undo steps from index `from` on with one step called `name`. Returns it (null: nothing to undo in them). */
  squashUndo(from: number, name: string): UndoStep | null {
    const parts = this.undoStack.splice(from);
    const changes: Change[] = composeChanges(parts.map((e) => e.changes));
    if (!changes.length) return null;
    // (where what they removed stood: for each collection, as the first of them to remove from it saw it)
    const order: Order = {};
    for (const e of parts) for (const [coll, ids] of Object.entries(e.order || {})) order[coll as Coll] ||= ids;
    const entry: UndoStep = { name, changes, parts, order };
    this.undoStack.push(entry);
    return entry;
  }

  // ---------------------------------------------------------------- changes made by others
  /**
   * Something from the server, in the order it gave: { type: 'remote', set } (someone else's
   * change set), { type: 'ack', txId, seq } (one of ours is confirmed) or { type: 'reject', txId,
   * reason } (one of ours was refused). During a transaction it waits for the transaction to end.
   */
  receive(msg: ServerMessage): void {
    if (this.tx) { this.inbox ||= []; this.inbox.push(msg); return; }
    if (msg.type === 'remote') this._applyRemote(msg.set);
    else if (msg.type === 'ack') this._ack(msg.txId, msg.seq);
    else if (msg.type === 'reject') this._reject(msg.txId, msg.reason);
  }

  /** Apply a change set made by another client. Not added to the local undo stack. */
  applyRemote(set: WireSet | null | undefined): void {
    if (!set) return;
    if (set.origin ? set.origin === this.origin : set.clientId === this.clientId) return;
    this.receive({ type: 'remote', set });
  }

  _drain(): void {
    while (!this.tx) { const m = this.inbox?.shift(); if (!m) break; this.receive(m); }
  }

  // pending changes by record, oldest first (from the pending set at index `from` on)
  _pendingByRecord(from = 0): Map<string, PendingChange[]> {
    const idx = new Map<string, PendingChange[]>();
    for (let i = from; i < this.pending.length; i++) {
      const p = this.pending[i];
      for (const ch of p.changes) {
        const key = keyOf(ch.coll, ch.id);
        entryIn(idx, key, () => []).push({ ch, p });
      }
    }
    return idx;
  }

  // The pending changes of one record replayed on top of a new state underneath them (`base`;
  // undefined: no record). Returns the record as it now stands. A change to a record that is not
  // there has no effect for now (dropped): it has it again if the record is back by the time the
  // server places the change, so what a change does is kept apart from the two sides it sits
  // between (k: add | remove | set; v: the record an add made; w: the fields a set wrote).
  _rechain(list: PendingChange[], base: Rec | undefined, by: string | null = null, why = 'deleted'): Rec | undefined {
    let prev = base;
    for (const { ch } of list) {
      if (ch.k === undefined) {
        ch.k = ch.before === undefined ? 'add' : ch.after === undefined ? 'remove' : 'set';
        if (ch.k === 'add') ch.v = ch.after;
        else if (ch.k === 'set' && !ch.w && ch.before && ch.after) ch.w = fieldWrites(ch.before, ch.after).map((w) => w.field);
      }
      if (ch.k === 'add') {
        // if someone else made the same record first, ours is written onto theirs
        if (prev === undefined) { ch.before = undefined; ch.after = ch.v; delete ch.w; }
        else { ch.before = prev; ch.after = { ...prev, ...ch.v }; ch.w = Object.keys(ch.v ?? {}).filter((f) => f !== 'id'); }
        ch.dropped = false;
        prev = ch.after;
        continue;
      }
      if (prev === undefined) {
        if (!ch.dropped) { ch.dropped = true; ch.droppedBy = by; ch.dropWhy = why; }
        continue;
      }
      ch.dropped = false;
      if (ch.k === 'remove') { ch.before = prev; prev = undefined; continue; }
      const after: ChangeRecord = ch.after ?? { id: ch.id };
      const next = withWrites(prev, (ch.w ?? []).map((f) => ({ field: f, has: f in after, value: after[f] })));
      ch.before = prev;
      ch.after = next;
      prev = next;
    }
    return prev;
  }

  // The record underneath a record's pending changes: what the server has confirmed.
  _baseOf(list: PendingChange[]): Rec | undefined {
    const first = list[0].ch;
    return first.dropped ? undefined : first.before;
  }

  // Moves the records our unconfirmed change sets made (or made again) to the end of their
  // collections, in the order we made them: where they will be once the server has placed them.
  _pendingAddsLast(colls: Set<Coll>): void {
    const last = new Map<string, { coll: Coll; id: string; n: number }>(); // record -> its latest unconfirmed add
    let n = 0;
    for (const p of this.pending) {
      for (const ch of p.changes) {
        if (ch.dropped || !colls.has(ch.coll)) continue;
        const key = keyOf(ch.coll, ch.id);
        if (ch.after === undefined) last.delete(key);
        else if (ch.before === undefined) last.set(key, { coll: ch.coll, id: ch.id, n: n++ });
      }
    }
    for (const { coll, id } of [...last.values()].sort((x, y) => x.n - y.n)) {
      const m: RecMap = this.c[coll], rec = m.get(id);
      if (rec !== undefined) { m.delete(id); m.set(id, rec); this._rev++; if (coll === 'types') this._typesRev++; }
    }
  }

  _applyRemote(set: WireSet): void {
    const ops: Op[] = opsOf(set);
    // (what a peer sends is data: a set that names a collection the document does not have, such as
    // __proto__ or constructor, is refused whole, as a set that breaks an edit rule is)
    const stray = ops.find((op) => !COLLS.includes(op.coll));
    const reason = stray ? `it changes "${String(stray.coll)}", which is not a collection of the project` : ops.length ? this._refusal(set, true) : null;
    if (reason) {
      if (set.seq != null && set.seq > this.seq) this.seq = set.seq;
      this.bus.emit('refused', { name: set.name, reason, remote: true, set } satisfies DocEvents['refused']);
      return;
    }
    const idx = this.pending.length ? this._pendingByRecord() : new Map<string, PendingChange[]>();
    const touched = new Map<string, TxChange>(), addedTo = new Set<Coll>();
    for (const op of ops) {
      const m = this.c[op.coll];
      if (!m) continue;
      const key = keyOf(op.coll, op.id);
      if (!touched.has(key)) touched.set(key, { coll: op.coll, id: op.id, before: m.get(op.id) });
      const list = idx.get(key);
      const cur = m.get(op.id);
      let live: Rec | undefined;
      if (!list) {
        live = applyOp(cur, op);
        if (live === cur) continue;
      } else {
        // underneath our own unconfirmed changes: theirs first, ours on top (the server's order)
        const base = this._baseOf(list);
        const under = applyOp(base, op);
        if (under === base) continue;
        live = this._rechain(list, under, set.user);
        // a record both of us made: it takes its place from the one the server saw first
        if (base === undefined && cur !== undefined && live !== undefined) { m.delete(op.id); addedTo.add(op.coll); }
      }
      if (live === undefined) { if (cur !== undefined) this._del(op.coll, op.id); }
      else if (!m.has(op.id) || !same(cur, live)) {
        const made = !m.has(op.id);
        if (made) addedTo.add(op.coll);
        this._set(op.coll, op.id, live);
        if (made && op.op === 'add' && op.after !== undefined) this._placeAfter(op.coll, op.id, op.after); // (made again: where its op says)
      }
    }
    // with change sets of ours waiting, the records stand in the confirmed order (now with theirs) and
    // ours on top, as they will on the server
    if (this.pending.length && this.confirmed) { this._confirm(ops); this._rebuildOrder(new Set(ops.map((o) => o.coll))); }
    else if (addedTo.size && this.pending.length) this._pendingAddsLast(addedTo);
    if (set.seq != null && set.seq > this.seq) this.seq = set.seq;
    const changes: Change[] = [];
    for (const t of touched.values()) {
      const after = this.c[t.coll].get(t.id);
      if (after !== t.before && !same(after, t.before)) changes.push({ coll: t.coll, id: t.id, before: t.before, after });
    }
    if (changes.length) {
      this.epoch++;
      this.bus.emit('change', { changes, name: set.name, kind: 'remote', user: set.user } satisfies ChangeEvent);
    }
    this.bus.emit('remote', set);
  }

  _ack(txId: string, seq: number): void {
    if (seq > this.seq) this.seq = seq;
    const i = this.pending.findIndex((p) => p.txId === txId);
    if (i < 0) return;
    const [p] = this.pending.splice(i, 1);
    p.set.seq = seq;
    if (p.entry) p.entry.seq = seq;
    // confirmed: nothing more will be replayed underneath it, so its undo step keeps only the fields written
    const lean = (entry: UndoStep | null, key: 'changes' | 'undone') => { if (entry?.[key] === p.changes) { entry[key] = p.changes.map(compactChange); delete entry.size; } };
    lean(p.entry, 'changes');
    if (p.step) lean(p.step.entry, p.step.key);
    if (this.confirmed) {
      this._confirm(opsOf(p.set));
      if (!this.pending.length) { this._rebuildOrder(); this.confirmed = null; } // (nothing waits: the records stand as confirmed)
    }
    this.bus.emit('ack', { txId, seq, name: p.name, set: p.set } satisfies DocEvents['ack']);
    // now it is certain: an edit to a record that was gone when the server placed it did nothing
    for (const ch of p.changes) {
      if (ch.dropped && ch.k === 'set') this.bus.emit('dropped', { name: p.name, coll: ch.coll, id: ch.id, by: ch.droppedBy, reason: ch.dropWhy || 'deleted' } satisfies DocEvents['dropped']);
    }
  }

  // The server refused one of our change sets: it is taken back out, and what we did after it
  // is replayed without it.
  _reject(txId: string, reason: string): void {
    const i = this.pending.findIndex((p) => p.txId === txId);
    if (i < 0) return;
    const [p] = this.pending.splice(i, 1);
    const idx = this._pendingByRecord(i);
    const changes: Change[] = [], back: Order = {};
    for (const ch of [...p.changes].reverse()) {
      if (ch.dropped) continue; // it had no effect to take back
      const m = this.c[ch.coll], cur = m.get(ch.id);
      const live = this._rechain(idx.get(keyOf(ch.coll, ch.id)) || [], ch.before, null, 'rejected');
      if (live === undefined) { if (cur !== undefined) this._del(ch.coll, ch.id); }
      else if (cur === undefined) { this._set(ch.coll, ch.id, live); listOf(back, ch.coll).push(ch.id); }
      else if (!same(cur, live)) this._set(ch.coll, ch.id, live);
      const after = m.get(ch.id);
      if (after !== cur) changes.push({ coll: ch.coll, id: ch.id, before: cur, after });
      ch.dropped = true;
    }
    for (const [coll, ids] of orders(back)) { const o = p.order?.[coll]; if (o) this._reinsert(coll, ids, o); }
    if (this.confirmed) { this._rebuildOrder(); if (!this.pending.length) this.confirmed = null; }
    for (const stack of [this.undoStack, this.redoStack] as (UndoStep | null)[][]) {
      const k = stack.indexOf(p.entry);
      if (k >= 0) stack.splice(k, 1);
    }
    // an Undo or Redo refused: its step is as it was before, back on the stack it was taken from
    // (while it is still where that Undo or Redo put it)
    const s = p.step;
    if (s && s.entry[s.key] === p.changes) {
      const [from, to] = s.key === 'undone' ? [this.redoStack, this.undoStack] : [this.undoStack, this.redoStack];
      const k = from.indexOf(s.entry);
      if (k >= 0) {
        from.splice(k, 1);
        Object.assign(s.entry, s.was);
        delete s.entry.size;
        to.push(s.entry);
      }
    }
    if (changes.length) {
      this.epoch++;
      this.bus.emit('change', { changes, name: p.name, kind: 'rejected' } satisfies ChangeEvent);
    }
    this.bus.emit('rejected', { txId, name: p.name, reason, set: p.set } satisfies DocEvents['rejected']);
  }

  // ---------------------------------------------------------------- undo and redo
  // (what undoes a step: invertChanges, src/model/undo.js)
  _step(entry: UndoStep, dir: 'undo' | 'redo'): boolean {
    this._noteConfirmedOrder();
    const { changes, skipped } = invertChanges(dir === 'undo' ? entry.changes : entry.undone || [], (coll, id) => this.c[coll].get(id));
    const set = this._changeSet(`${dir === 'undo' ? 'Undo' : 'Redo'} ${entry.name}`, changes, dir);
    const reason = changes.length ? this._refusal(set, false) : null;
    if (reason) { this.bus.emit('refused', { name: set.name, reason, set } satisfies DocEvents['refused']); return false; }
    const order: Order = {}, back: Order = {};
    for (const ch of changes) {
      if (ch.after !== undefined) {
        if (ch.before === undefined) listOf(back, ch.coll).push(ch.id);
        this._set(ch.coll, ch.id, ch.after);
        continue;
      }
      if (!order[ch.coll]) order[ch.coll] = [...this.c[ch.coll].keys()];
      this._del(ch.coll, ch.id);
    }
    // a record put back goes where it stood when it was taken out, not at the end of its collection;
    // its change says which record it follows (at: one already there when the change is applied, in
    // the order the change set lists them), so every copy puts it there
    const stood = dir === 'undo' ? entry.order : entry.undoneOrder;
    for (const [coll, ids] of orders(back)) { const o = stood?.[coll]; if (o) this._reinsert(coll, ids, o); }
    if (Object.keys(back).length) {
      const order: Order = {}, pos: { [C in Coll]?: Map<string, number> } = {};
      for (const coll of Object.keys(back) as Coll[]) { order[coll] = [...this.c[coll].keys()]; pos[coll] = new Map(order[coll].map((k, i) => [k, i])); }
      const waiting = new Set<string>();
      for (const ch of changes) if (ch.before === undefined && ch.after !== undefined && pos[ch.coll]?.has(ch.id)) waiting.add(keyOf(ch.coll, ch.id));
      for (const ch of changes) {
        const key = keyOf(ch.coll, ch.id);
        if (!waiting.has(key)) continue;
        const ord = order[ch.coll], at = pos[ch.coll]?.get(ch.id); if (!ord || at === undefined) continue;
        let i = at - 1;
        while (i >= 0 && waiting.has(keyOf(ch.coll, ord[i]))) i--;
        ch.at = i >= 0 ? ord[i] : null;
        waiting.delete(key);
      }
    }
    const kept = this.tracking ? changes : changes.map(compactChange); // (lean once confirmed: _ack)
    const was = { changes: entry.changes, order: entry.order, undone: entry.undone, undoneOrder: entry.undoneOrder };
    if (dir === 'undo') { entry.undone = kept; entry.undoneOrder = order; }
    else { entry.changes = kept; delete entry.undone; entry.order = order; }
    delete entry.size;
    this.epoch++;
    this.bus.emit('change', { changes, name: entry.name, kind: dir, skipped: skipped.length, skippedFields: skipped } satisfies ChangeEvent);
    if (changes.length) this._publish(set, changes, null, order, { entry, key: dir === 'undo' ? 'undone' : 'changes', was });
    this._drain();
    return true;
  }

  // At most 300 undo steps, and no more than about UNDO_BYTES of them all (the oldest go first; the
  // newest step is always kept): a few edits of a very large record would otherwise fill the memory.
  _capUndo(): void {
    while (this.undoStack.length > 300) this.undoStack.shift();
    const sizeOf = (e: UndoStep) => (e.size ??= approxSize(e.changes) + approxSize(e.undone));
    let total = 0;
    for (const e of this.undoStack) total += sizeOf(e);
    for (const e of this.redoStack) total += sizeOf(e);
    while (total > Doc.UNDO_BYTES && this.undoStack.length > 1) { const step = this.undoStack.shift(); if (step) total -= sizeOf(step); }
  }

  canUndo(): boolean { return this.undoStack.length > 0 && !this.tx; }
  canRedo(): boolean { return this.redoStack.length > 0 && !this.tx; }
  /** Undoes the last step: its name, false when it was refused, or null when there is none. */
  undo(): string | false | null {
    if (!this.canUndo()) return null;
    const e = this.undoStack[this.undoStack.length - 1];
    if (!this._step(e, 'undo')) return false; // refused: the step stays where it is
    this.undoStack.pop();
    this.redoStack.push(e);
    return e.name;
  }
  /** Redoes the last undone step: its name, false when it was refused, or null when there is none. */
  redo(): string | false | null {
    if (!this.canRedo()) return null;
    const e = this.redoStack[this.redoStack.length - 1];
    if (!this._step(e, 'redo')) return false;
    this.redoStack.pop();
    this.undoStack.push(e);
    return e.name;
  }
}
