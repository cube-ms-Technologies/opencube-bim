// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The model as a plugin reads and changes it: the records of the open project and the document that
// holds them (src/model/doc.js). Records come out of the document read only: a record is changed by
// writing a new version of it in a transaction (run), never in place.

/** The id of a class of element, such as 'wall', 'door' or 'level'. */
export type ClassId = string;

/** A point in plan, in millimetres: [x, y]. */
export type Point2 = readonly [x: number, y: number];

/** A point in space, in millimetres: [x, y, z]. */
export type Point3 = readonly [x: number, y: number, z: number];

/** A record of any collection: its id, and fields its kind gives it. */
export interface ProjectRecord {
  /** Unique within its collection. */
  readonly id: string;
  /** Any other field. Narrow it before use, or describe a class's record with an interface that extends this one. */
  readonly [field: string]: unknown;
}

/** An element: anything placed in the project, of one class. Its other fields are its class's. */
export interface ElementRecord extends ProjectRecord {
  /** The class it is of. */
  readonly cat: ClassId;
  /** The storey it is on. */
  readonly levelId?: string;
  /** Its type, for a class whose elements have types. */
  readonly typeId?: string;
  /** The element it is hosted by (one id, or a list). */
  readonly hostId?: string | readonly string[];
  /** The view it belongs to, for an annotation drawn in one view only. */
  readonly viewId?: string;
}

/** A storey: an element of the class 'level'. */
export interface LevelRecord extends ElementRecord {
  /** Always 'level'. */
  readonly cat: 'level';
  /** What the storey is called. */
  readonly name: string;
  /** Its height above the project's zero, in millimetres. */
  readonly elevation: number;
}

/** A type: the shared settings of elements of one class. */
export interface TypeRecord extends ProjectRecord {
  /** The class whose elements take this type. */
  readonly cat: ClassId;
  /** What the type is called. */
  readonly name: string;
  /** The family it is listed under, where it has one. */
  readonly family?: string;
}

/** A material. */
export interface MaterialRecord extends ProjectRecord {
  /** What the material is called. */
  readonly name: string;
}

/** A view: a plan, a section, a 3D view, a schedule, a sheet. */
export interface ViewRecord extends ProjectRecord {
  /** The kind of view ('plan', 'section', '3d', 'schedule' or a plugin's kind, such as a sheet). */
  readonly kind: string;
  /** What the view is called. */
  readonly name: string;
}

/** A record of the meta collection: project information, settings, lists kept one item per record. */
export type MetaRecord = ProjectRecord;

/** An object definition: a custom object, or an object from a library. */
export type FamilyRecord = ProjectRecord;

/** The record each collection of a project holds, by the collection's name. */
export interface RecordsByCollection {
  /** Elements, by id. */
  elements: ElementRecord;
  /** Types, by id. */
  types: TypeRecord;
  /** Materials, by id. */
  materials: MaterialRecord;
  /** Views, by id. */
  views: ViewRecord;
  /** Project information, settings and lists. */
  meta: MetaRecord;
  /** Object definitions. */
  families: FamilyRecord;
  /** Files the project carries. */
  files: ProjectRecord;
  /** Assets the project carries. */
  assets: ProjectRecord;
}

/** The name of a collection of a project. */
export type CollectionName = keyof RecordsByCollection;

/** The record a collection holds. */
export type RecordOf<C extends CollectionName> = RecordsByCollection[C];

/** A record to add: its fields, with the id left out when the document is to give one. */
export interface RecordDraft {
  /** The record's id; the document makes one (and writes it here) when there is none. */
  id?: string;
  /** Any other field of the record. */
  [field: string]: unknown;
}

/** An element to add: its class, and the fields its class gives it. */
export interface ElementDraft extends RecordDraft {
  /** The class it is of. */
  cat: ClassId;
  /** The storey it goes on. */
  levelId?: string;
  /** Its type. */
  typeId?: string;
  /** The element it is hosted by. */
  hostId?: string | readonly string[];
  /** The view it belongs to, for an annotation. */
  viewId?: string;
}

/** A type to add. */
export interface TypeDraft extends RecordDraft {
  /** The class whose elements take it. */
  cat: ClassId;
  /** What it is called. */
  name: string;
}

/** A view to add. */
export interface ViewDraft extends RecordDraft {
  /** The kind of view. */
  kind: string;
  /** What it is called. */
  name: string;
}

/** A material to add. */
export interface MaterialDraft extends RecordDraft {
  /** What it is called. */
  name: string;
}

/** What `add` takes for each collection. */
export interface DraftsByCollection {
  /** A new element. */
  elements: ElementDraft;
  /** A new type. */
  types: TypeDraft;
  /** A new material. */
  materials: MaterialDraft;
  /** A new view. */
  views: ViewDraft;
  /** A new meta record. */
  meta: RecordDraft;
  /** A new object definition. */
  families: RecordDraft;
  /** A new file record. */
  files: RecordDraft;
  /** A new asset record. */
  assets: RecordDraft;
}

/** The draft a collection's `add` takes. */
export type DraftOf<C extends CollectionName> = DraftsByCollection[C];

/** Fields to change on a record: each one given is written, and one given as undefined is taken out. The id never changes. */
export type RecordPatch<C extends CollectionName> = Partial<RecordOf<C>> & { readonly id?: never };

/**
 * A project as it is saved and opened (the document's toJSON()): each collection an object of its
 * records by id, and what the file holds besides them. A migration replaces a record under its id; it
 * does not change one in place.
 */
export interface ProjectJson {
  /** Every element, by id. */
  elements?: { [id: string]: ElementRecord };
  /** Every type, by id. */
  types?: { [id: string]: TypeRecord };
  /** Every material, by id. */
  materials?: { [id: string]: MaterialRecord };
  /** Every view, by id. */
  views?: { [id: string]: ViewRecord };
  /** Project information, settings and lists, by id. */
  meta?: { [id: string]: MetaRecord };
  /** Object definitions, by id. */
  families?: { [id: string]: FamilyRecord };
  /** Files the project carries, by id. */
  files?: { [id: string]: ProjectRecord };
  /** Assets the project carries, by id. */
  assets?: { [id: string]: ProjectRecord };
  /** Anything else the file holds: its format and version, the shapes saved for elements, its blobs, what it says of its plugins. */
  [key: string]: unknown;
}

/** Reading the open project. Nothing here changes it. */
export interface ModelReader {
  /** Every collection, by record id. */
  readonly c: { readonly [C in CollectionName]: ReadonlyMap<string, RecordOf<C>> };
  /** An element by id. */
  el(id: string): ElementRecord | undefined;
  /** A type by id. */
  type(id: string): TypeRecord | undefined;
  /** A material by id, else the project's default material (undefined only when it has none). */
  mat(id: string): MaterialRecord | undefined;
  /** A view by id. */
  view(id: string): ViewRecord | undefined;
  /** An object definition by id. */
  family(id: string): FamilyRecord | undefined;
  /** A meta record by id. */
  meta(id: string): MetaRecord | undefined;
  /** The project information (name, number, client, ...): the 'info' meta record, or an empty object. */
  readonly info: Readonly<Record<string, unknown>>;
  /** The project's settings, from its settings records. */
  readonly settings: Readonly<Record<string, unknown>>;
  /** Whether there are changes since the project was last saved. */
  readonly dirty: boolean;
  /** Every element, in the document's order. */
  elements(): Iterable<ElementRecord>;
  /** The elements of a class, as a new list. */
  byCat(cat: ClassId): ElementRecord[];
  /** The types of a class, sorted by family and name. */
  typesOf(cat: ClassId): TypeRecord[];
  /** The type a new element of a class takes: the project's default for it, else its first type, else null. */
  defaultType(cat: ClassId): TypeRecord | null;
  /** The storeys, lowest first. */
  levels(): LevelRecord[];
  /** A storey by id, or null when the id is not a storey's. */
  level(id: string): LevelRecord | null;
  /** The storey above this one, or null. */
  levelAbove(levelId: string): LevelRecord | null;
  /** The storey below this one, or null. */
  levelBelow(levelId: string): LevelRecord | null;
  /** A storey's elevation in millimetres (0 for an id that is not a storey's). */
  elev(levelId: string): number;
}

/**
 * Changing the open project. Every write goes inside `run(name, fn)`, which makes it one undo step;
 * a write outside one throws 'Edit outside a transaction'.
 */
export interface ModelEditor {
  /** Runs `fn` as one undo step named `name`; when `fn` throws, what it wrote is taken back and the error rethrown. */
  run<T>(name: string, fn: () => T): T;
  /** Adds a record and returns it as stored. A draft without an id is given one (written into the draft too); a new element is stamped (ops.stamp). */
  add<C extends CollectionName>(coll: C, draft: DraftOf<C>): RecordOf<C>;
  /** Writes a whole record in place of the one with its id, or as a new one, without stamping it. */
  put<C extends CollectionName>(coll: C, record: DraftOf<C> & { readonly id: string }): RecordOf<C>;
  /** Changes some fields of a record and returns it as stored, or null when there is no such record. */
  patch<C extends CollectionName>(coll: C, id: string, patch: RecordPatch<C>): RecordOf<C> | null;
  /** Takes a record out (nothing happens when there is no such record). */
  remove(coll: CollectionName, id: string): void;
  /** Changes fields of a meta record, making the record when the project does not have it yet. */
  patchMeta(id: string, patch: RecordPatch<'meta'>): MetaRecord;
  /** A new id, unique across everyone editing the project: prefix + this session + a counter. */
  newId(prefix?: string): string;
  /** Whether there is a step to undo (never while a transaction is open). */
  canUndo(): boolean;
  /** Whether there is a step to redo (never while a transaction is open). */
  canRedo(): boolean;
  /** Undoes the last step: its name, false when it was refused, or null when there is none. */
  undo(): string | false | null;
  /** Redoes the last undone step: its name, false when it was refused, or null when there is none. */
  redo(): string | false | null;
}

/** The open project (src/model/doc.js): read through it, and change it in transactions. */
export interface ModelDocument extends ModelReader, ModelEditor {}
