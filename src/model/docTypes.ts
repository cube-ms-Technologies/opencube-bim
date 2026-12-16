// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The project document's records, and its transactions and changes, as types (src/model/doc.js, which
// gives them out as its own).
import type { MemoryBlobStore } from '../kernel/blobs.js';
import type { Shape } from './shapes.js';
import type { ElementFields, ViewFields, TypeFields, MaterialFields, MetaFields, FamilyFields, FileFields } from './fields.js';
import type { ChangeSet as WireSet, Op } from '../kernel/changes.js';

// ---------------------------------------------------------------- the records, as types
// A record is plain JSON. Its id and the few fields every record of its collection has are typed;
// the rest are its class's, its kind's or a plugin's own, and open.

/**
 * Fields as a record, a patch or a setting holds them, open: plugins add fields of their own, and the code
 * that reads a field knows the class it belongs to. (Rec types its fields unknown, to be read through
 * ./fields.js; OpenFields is for the code that only carries fields along: copies, patches, diffs.)
 */
// biome-ignore lint/suspicious/noExplicitAny: open by design (plugins add fields); each field is typed where it is read
export type OpenFields = { [field: string]: any };

/** A record of any collection: its id, and the fields its kind gives it. */
export interface Rec {
  /** Unique within its collection. */
  id: string;
  [field: string]: unknown; // any other: its class's, its kind's or a plugin's (./fields.js types the ones read)
}

/** An element: anything placed in the project, of one class. Its other fields are its class's. */
export interface ElementRec extends Rec, ElementFields {
  /** The class it is of ('wall', 'door', 'level', ...). */
  cat: string;
  /** The storey it is on. */
  levelId?: string;
  /** Its type, for a class whose elements have types. */
  typeId?: string;
  /** The element it is hosted by: one id, or a list where it has several (./hosts.js). */
  hostId?: string | string[];
  /** The view it belongs to, for an annotation drawn in one view only. */
  viewId?: string;
}

/** A storey: an element of the class 'level'. */
export interface LevelRec extends ElementRec {
  cat: 'level';
  name: string;
  /** Its height above the project's zero, in millimetres. */
  elevation: number;
}

/** A type: the shared settings of elements of one class. */
export interface TypeRec extends Rec, TypeFields {
  /** The class whose elements take it. */
  cat: string;
  name: string;
  /** The object it is listed under. */
  family?: string;
}

/** A material. */
export interface MaterialRec extends Rec, MaterialFields {
  name: string;
}

/** A view: a plan, a section, a 3D view, a schedule, a sheet, a View Standard (./views.js, ./viewLinks.js). */
export interface ViewRec extends Rec, ViewFields {
  /** 'plan', 'section', '3d', 'schedule', 'standard' or a plugin's kind (a sheet, say). */
  kind: string;
  name: string;
}

/** The record each collection holds, by the collection's name (COLLS). */
export interface RecordsByColl {
  elements: ElementRec;
  types: TypeRec;
  materials: MaterialRec;
  views: ViewRec;
  /** Project information, settings, and lists kept one item per record (./records.js). */
  meta: Rec & MetaFields;
  /** Object definitions. */
  families: Rec & FamilyFields;
  /** Imported files (plugins/io-pdf-import/). */
  files: Rec & FileFields;
  /** One record per blob: { id: its hash, size, type, name } (src/kernel/blobs.js). */
  assets: Rec;
}
/** The name of a collection. */
export type Coll = keyof RecordsByColl;
/** The record a collection holds. */
export type RecOf<C extends Coll> = RecordsByColl[C];
/** The document's collections (doc.c): each a Map of its records by id, in the document's order. */
export type Collections = { [C in Coll]: Map<string, RecOf<C>> };
/** Any one collection, whatever its records. */
export type RecMap = Map<string, Rec>;
/** A field as a draft or a patch gives it: a list, or a list in it, may be a read-only one (what is written is a copy). */
type Given<T> = T extends (infer E)[] ? T | readonly Given<E>[] : T;
/** A record's fields, its id left out, as a draft or a patch gives them. */
type Fields<R> = { [K in keyof R as K extends 'id' ? never : K]: Given<R[K]> };
/** A record to add: its fields, and its id where it has one (add makes one, and writes it into the draft, where it has none). */
export type DraftOf<C extends Coll> = Fields<RecOf<C>> & { id?: string };
/** Fields to write on a record: each one given is written, and one given as undefined is taken out. The id never changes. */
export type PatchOf<C extends Coll> = Partial<Fields<RecOf<C>>> & { id?: never };

/** The project's settings as one object (doc.settings): its settings records put together, keyed as SETTINGS_RECORDS says, and the rest. */
export interface Settings extends OpenFields {
  /** How lengths are shown ({ length: 'mm' }). */
  units?: OpenFields;
  /** The type a new element of each class takes: { [class]: type id }. */
  defaults?: { [cat: string]: string };
  /** The next mark of each class. */
  nextMark?: OpenFields;
  /** The view the project opens on (./openingView.js). */
  openingView?: string;
}

/** A blob as a project file holds it: text as it is, bytes as base64 (src/kernel/blobs.js packBlob). */
export interface PackedBlob {
  text?: string;
  base64?: string;
}

/** What a saved project says of a plugin that wrote it: its version, and the schema of its records. */
export interface PluginStamp {
  version?: string;
  schema?: number;
}

/** A project as JSON (toJSON, and what load reads): each collection an object of its records by id, and what the file carries beside them. */
export type ProjectData = { [C in Coll]?: { [id: string]: RecOf<C> } } & {
  /** FORMAT, or the format id of a plugin's file format (acceptFormat). */
  format?: string;
  /** FORMAT_VERSION. */
  version?: number;
  /** The shapes saved for elements, by element id (./shapes.js). */
  shapes?: { [id: string]: Shape };
  /** The data of its blobs, by hash. */
  blobs?: { [hash: string]: PackedBlob };
} & OpenFields; // (and anything else the file holds)

/** Where the data of the project's blobs is kept (src/kernel/blobs.js): a MemoryBlobStore, or a store that offers the same calls. */
export type BlobStore = Pick<MemoryBlobStore, 'put' | 'has' | 'get' | 'load' | 'delete' | 'entries'>;

/** Who makes a document: their client id and name (src/app.js), and the store its blobs go to (a MemoryBlobStore where none is given). */
export interface Identity {
  clientId?: string;
  user?: string;
  blobs?: BlobStore;
}

// ---------------------------------------------------------------- transactions and changes, as types

/** A change to one record: the record before and after it (undefined, or left out, on the side where there is none). */
export interface Change {
  coll: Coll;
  id: string;
  before?: Rec;
  after?: Rec;
  /** The fields it wrote, where it keeps them: one held compact (src/kernel/changes.js compactChange), or replayed on top of someone else's (Doc._rechain). */
  w?: string[];
  /** It holds only the fields it wrote, before and after (compactChange). */
  part?: boolean;
  /** For a record that Undo or Redo makes again: the record it follows (null: it goes first). */
  at?: string | null;
  /** Replayed on top of someone else's change (Doc._rechain): what it does. */
  k?: 'add' | 'remove' | 'set';
  /** The record an add made. */
  v?: Rec;
  /** It has no effect for now, its record being gone: who took the record out, and why ('deleted', 'rejected'). */
  dropped?: boolean;
  droppedBy?: string | null;
  dropWhy?: string;
}

/** One operation of a change set: on one record, or on one top-level field of it (src/kernel/changes.js). */
export type { Op };

/** What a committed transaction did, as the others are sent it and a history keeps it: who, when, what it was called, and its operations. */
export interface ChangeSet {
  txId: string;
  /** The open document it was made in: its client id and session. */
  origin: string;
  clientId: string;
  user: string;
  time: number;
  name: string;
  kind: 'edit' | 'undo' | 'redo';
  /** Its operations (worked out when first read). */
  readonly ops: Op[];
  /** Its place in the server's order, once it has one. */
  seq?: number;
  /** An older change set's changes, whole records (where it has no ops). */
  changes?: Change[];
}

/** A record as a transaction found it, before it first wrote it. */
export interface TxChange {
  coll: Coll;
  id: string;
  before: Rec | undefined;
}

/** A transaction begun inside another: the records written before it began, and each as it stood then once written again after. */
export interface Savepoint {
  seen: Set<string>;
  saved: Map<string, Rec | undefined>;
}

/** The ids of collections, in their order: where records stood before some were taken out. */
export type Order = { [C in Coll]?: string[] };

/** The open transaction (doc.tx). */
export interface Tx {
  name: string;
  /** How deep it is: one begun inside another is a savepoint of it. */
  depth: number;
  /** The records it wrote, by collection and id. */
  changes: Map<string, TxChange>;
  /** Where what it removed stood. */
  order: Order;
  saves: Savepoint[];
  /** The records it took out, by collection and id. */
  removed?: Set<string>;
  /** What follows an edit has run (settle). */
  settled?: boolean;
}

/** A step of the undo and redo stacks: one transaction, or several made one (squashUndo). */
export interface UndoStep {
  name: string;
  /** What it did (compact once confirmed: src/kernel/changes.js compactChange). */
  changes: Change[];
  /** Where what it removed stood. */
  order: Order;
  /** The steps it was made of. */
  parts?: UndoStep[];
  /** Its change set's place in the server's order. */
  seq?: number;
  /** About how many bytes it holds (worked out once: _capUndo). */
  size?: number;
  /** What undoing it did, and where what that removed stood: what Redo undoes. */
  undone?: Change[];
  undoneOrder?: Order;
}

/** A change set of ours the server has yet to confirm. */
export interface Pending {
  txId: string;
  name: string;
  changes: Change[];
  /** The undo step it made (null for Undo and Redo: step says which step's changes they are). */
  entry: UndoStep | null;
  order: Order;
  set: ChangeSet;
  /** For Undo and Redo: the step, where they are kept in it, and what it held before (put back if the server refuses them). */
  step: { entry: UndoStep; key: 'changes' | 'undone'; was: Pick<UndoStep, 'changes' | 'order' | 'undone' | 'undoneOrder'> } | null;
}

/** A pending change to one record, with the change set it is part of. */
export interface PendingChange {
  ch: Change;
  p: Pending;
}

/** What the server sends, in its order: someone else's change set, one of ours confirmed, or one of ours refused. */
export type ServerMessage =
  | { type: 'remote'; set: WireSet }
  | { type: 'ack'; txId: string; seq: number }
  | { type: 'reject'; txId: string; reason: string };

/** A record, or a field of one, that Undo or Redo left as it was. */
export interface Skipped {
  coll: Coll;
  id: string;
  field?: string;
  why: 'deleted' | 'changed';
}

/** What the document's 'change' event gives: the records that changed, and how. */
export interface ChangeEvent {
  changes: Change[];
  name: string;
  kind: 'edit' | 'rollback' | 'refused' | 'undo' | 'redo' | 'remote' | 'rejected';
  /** Someone else's change: who made it. */
  user?: string;
  /** Undo and Redo: how many records or fields were left as they were (someone else changed them since), and which. */
  skipped?: number;
  skippedFields?: Skipped[];
}

/** What the document's bus tells, by event: what each listener is given. */
export interface DocEvents {
  /** Records changed: an edit, a rollback, Undo or Redo, someone else's change, or one of ours refused or rejected. */
  change: ChangeEvent;
  /** A change set was committed here. */
  commit: ChangeSet;
  /** Someone else's change set was applied. */
  remote: WireSet;
  /** The server confirmed one of ours. */
  ack: { txId: string; seq: number; name: string; set: ChangeSet };
  /** An edit of ours did nothing: its record was gone when the server placed it. */
  dropped: { name: string; coll: Coll; id: string; by: string | null | undefined; reason: string };
  /** A validator refused a change set: an edit here (put back), Undo or Redo (not made), or someone else's (not applied). */
  refused: { name: string; reason: string; set: WireSet; remote?: boolean };
  /** The server refused one of ours: it was taken back out. */
  rejected: { txId: string; name: string; reason: string; set: ChangeSet };
  /** What may be edited has changed. */
  permissions: Record<string, never>;
  /** What follows an edit (locked dimensions, views that follow: settle) failed: the edit stands without it. */
  unsettled: { name: string; reason: string };
}
