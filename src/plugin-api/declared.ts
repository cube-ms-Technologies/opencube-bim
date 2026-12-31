// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The plugin API's declared types, the one source of them: what a plugin's index exports, the `api`
// its activate(api) is given with every point on it, and the records it reads and writes. Each point is
// typed here as loosely as the kernel describes it, but for the points for tools, commands and UI
// panels, which take their strict types from this folder's other files (index.ts, which types the
// model strictly too); each other point moves there as it gets strict types. types/plugin-api.d.ts
// re-exports this file for plugins in plain JavaScript, which use it through a JSDoc comment between
// `export default` and the parenthesised object (over the export line it is not applied); the editor
// then completes every call to `api`, and checks them in a file that starts with `// @ts-check`:
//
//   export default /** @satisfies {import('../../types/plugin-api').Plugin} */ ({
//     id: 'kiosks', version: '1.0.0', requires: ['arch-walls'],
//     activate(api) { api.categories.register('kiosk', { label: 'Kiosks', one: 'Kiosk', group: 'model' }); },
//   });
//
// docs/PLUGINS.md says what each point is for, with an example. The types follow the kernel's own
// description of the points (src/kernel/api.js): tests/plugin_types.mjs checks that every point and
// every function on it is declared here and that nothing here is missing from the kernel, and
// tools/check-plugin-types.mjs type-checks every plugin's index.js against these declarations.
//
// Where the app hands a plugin something of its own to pass along or draw with (an element's geometry,
// a drawing context, a tool), the type is left open (`any`): those shapes belong to the class that
// makes them, and the plugin that registered the class knows them.

import type { CommandDefinition, CommandRegistry, CommandStateRequest, RibbonItem as KernelRibbonItem, RibbonPanel as KernelRibbonPanel, RibbonRegistry, ShortcutRegistry } from './commands.js';
import type { PanelDefinition, PanelRegistry, PropertiesRegistry, SettingsRegistry, SettingsSectionDefinition } from './panels.js';
import type { ToolDefinition, ToolRegistry, ToolView } from './tools.js';
import type { ElementRec, MaterialRec, RecOf, TypeRec, ViewRec } from '../model/doc.js';

// ---------------------------------------------------------------------------------- the plugin

/** What a plugin's index.js exports by default. */
export interface Plugin {
  /** Lowercase letters, digits and dashes; the name of the plugin's folder. */
  id: string;
  version?: string;
  /** The version of the records this plugin writes, a whole number from 1 (1 when not said). */
  schemaVersion?: number;
  /** Plugins loaded first; the app does not start without them. */
  requires?: string[];
  /** Plugins loaded first when present: ask api.has(id) before relying on one. */
  optional?: string[];
  /** It may register nothing where it starts: one that works only on some pages, or a placeholder (tests/plugins_each.mjs then does not ask it to add something). */
  dormant?: boolean;
  /** A project written at an older schemaVersion, brought up to date before it is loaded. Replace records in `json`, do not change them in place. */
  migrate?(json: ProjectJson, from: number): void;
  /** Registers what the plugin brings. Everything registered through `api` is taken out again when the plugin is unloaded. */
  activate(api: PluginApi): void | Promise<void>;
  /** Anything to do on unload besides what was registered through `api` (that is taken out anyway). */
  deactivate?(): void | Promise<void>;
}

/** plugins/<id>/plugin.json (types/plugin.schema.json is its JSON Schema). */
export interface PluginManifest {
  id: string;
  version: string;
  schemaVersion?: number;
  requires?: string[];
  optional?: string[];
  description?: string;
  /** The group a README lists it in, where its id does not say (tools/readme.mjs). */
  group?: string;
}

/** What a registration returns: calling it takes the registration out again. */
export type Disposer = () => void;

/** A point with one value per key. */
export interface KeyedPoint<T> {
  register(key: string, value: T): Disposer;
  /** What is registered under key, by any plugin, or undefined. */
  get(key: string): T | undefined;
  has(key: string): boolean;
  keys(): string[];
}

// ---------------------------------------------------------------------------------- records

/** The id of a class of element ('wall', 'door', 'kiosk'). */
export type Cat = string;
/** Millimetres, in plan [x, y] or in space [x, y, z]. */
export type Point2 = [number, number];
/** A point in space, in millimetres: [x, y, z]. */
export type Point3 = [number, number, number];
/** A point as most records keep it. */
export interface XY { x: number; y: number; z?: number }

// The records a plugin reads and writes are the core's (src/model/doc.ts): an id, the fields of their
// collection, and the fields src/model/fields.ts types (a plugin adds its own there: see that file).
// Any other field is unknown until a plugin says what it is.
/** An element: anything placed in the project, of one class. Its other fields are its class's. */
export type ElementRecord = ElementRec;
/** A type: the shared settings of elements of one class. */
export type TypeRecord = TypeRec;
/** A material. */
export type MaterialRecord = MaterialRec;
/** A view: a plan, a section, a 3D view, a schedule, a sheet. */
export type ViewRecord = ViewRec;
/** A record of the meta collection (project information, settings, lists kept one item per record). */
export type MetaRecord = RecOf<'meta'>;
/** An object definition (a custom object or an object from a library). */
export type FamilyRecord = RecOf<'families'>;

/** The collections a project holds. */
export type CollectionName = 'elements' | 'types' | 'materials' | 'views' | 'meta' | 'families' | 'files' | 'assets';

/**
 * A project as it is saved and opened (src/model/doc.js, toJSON): each collection an object of its
 * records by id, and what the file holds besides them (its format and version, the shapes saved for
 * elements, its blobs, what it says of its plugins).
 */
export interface ProjectJson {
  elements?: { [id: string]: ElementRecord };
  types?: { [id: string]: TypeRecord };
  materials?: { [id: string]: MaterialRecord };
  views?: { [id: string]: ViewRecord };
  meta?: { [id: string]: MetaRecord };
  families?: { [id: string]: FamilyRecord };
  files?: { [id: string]: any };
  assets?: { [id: string]: any };
  [key: string]: any;
}

/** A change made in a transaction. */
export interface Change { coll: CollectionName; id: string; before: any; after: any }
/** A record an open transaction wrote, as it found it before it first wrote it (the record as it is now is the document's). */
export interface TxChange { coll: CollectionName; id: string; before: any }
/** The open transaction (src/model/doc.js, doc.tx), as what follows an edit is given it (ops.settle). */
export interface Transaction {
  /** What the edit is called. */
  name: string;
  /** The records it wrote, each as it was before (keyed by the document, by collection and id): read them with values(). */
  changes: ReadonlyMap<string, TxChange>;
  [field: string]: any;
}

/**
 * The open project (src/model/doc.js). Records are read through it and written only in transactions:
 * run(name, fn) for one undo step, or add, patch and remove inside one.
 */
export interface Doc {
  /** Every collection, by id. Read only: records are frozen while the app checks itself. */
  c: { [K in CollectionName]: Map<string, any> };
  /** An element by id (undefined for none, as for a missing id). */
  el(id: string | null | undefined): ElementRecord | undefined;
  type(id: string | undefined): TypeRecord | undefined;
  /** A material by id, else the project's default material (undefined only when it has none). */
  mat(id: string | undefined): MaterialRecord | undefined;
  /** A view by id (undefined for none, as for a missing id). */
  view(id: string | null | undefined): ViewRecord | undefined;
  family(id: string): FamilyRecord | undefined;
  meta(id: string): MetaRecord | undefined;
  readonly info: { [field: string]: any };
  readonly settings: { [field: string]: any };
  elements(): IterableIterator<ElementRecord>;
  byCat(cat: Cat): ElementRecord[];
  typesOf(cat: Cat): TypeRecord[];
  levels(): ElementRecord[];
  level(id: string | null | undefined): ElementRecord | null;
  /** A storey's elevation (0 for none). */
  elev(levelId: string | null | undefined): number;
  /** The type a new element of a class takes: the project's default for it, else its first type, else null. */
  defaultType(cat: Cat): TypeRecord | null;
  newId(prefix?: string): string;
  /** One undo step: everything fn writes, named for the history. */
  run<T>(name: string, fn: () => T): T;
  add(coll: CollectionName, obj: object): any;
  put(coll: CollectionName, rec: object): any;
  patch(coll: CollectionName, id: string, patch: object): any;
  remove(coll: CollectionName, id: string): any;
  patchMeta(id: string, patch: object): any;
  undo(): any;
  redo(): any;
  [member: string]: any;
}

/** What is worked out from the records (src/geometry/regen.js): geometry, shared results, the ground. */
export interface Regen {
  doc: Doc;
  /** An element's geometry, worked out as its class says (regen.register). */
  get(id: string): any;
  /** A storey's elevation (0 for none). */
  elev(levelId: string | undefined): number;
  shared(name: string): any;
  drop(name: string): void;
  groundZ(x: number, y: number): number | null;
  existingZ(x: number, y: number): number | null;
  [member: string]: any;
}

/** The app as a plugin sees it (src/ctx.js): the open project, the interface, the selection. */
export interface App {
  doc: Doc;
  regen: Regen;
  /** The interface: not there until the app has started. */
  ui?: any;
  selection: Set<string>;
  bus: { on(event: string, fn: (...args: any[]) => void): any; off?(event: string, fn: (...args: any[]) => void): any; emit(event: string, payload?: any): any };
  [member: string]: any;
}

/** A property row of Properties, Type Settings or a schedule column (src/model/params.js): every one has a key, a label, a kind and a group (Properties makes a card of each run of rows of one group). */
export interface Param {
  key: string;
  label: string;
  /** How it shows and what its value is ('len', 'num', 'bool', 'text', 'enum', 'ro', 'button', ... or a kind a plugin brings: params.input). */
  kind: string;
  group: string;
  [field: string]: any;
}

// ---------------------------------------------------------------------------------- classes of element

/** How a class of element is described: categories.register(cat, def). Only label is needed. */
export interface CategoryDef {
  label: string;
  /** One element of it ('Wall' for 'Walls'). */
  one?: string;
  /** 'model', 'annotation' or 'groups': where Graphic Settings lists it. */
  group?: 'model' | 'annotation' | 'groups' | (string & {});
  /** The IFC class it is written as. */
  ifc?: string;
  /** Its elements have types: true, or a number for its place in the type picker. */
  typed?: boolean | number;
  /** Where it is listed among the classes, lowest first. */
  order?: number;
  datum?: boolean;
  viewSpecific?: boolean;
  icon?: string;
  pickPriority?: number;
  pickLines?: boolean | 'trace';
  moves?: 'point' | 'line' | 'outline';
  insert?: boolean;
  byHost?: boolean;
  hostOffset?: string;
  groupable?: boolean;
  selectSwitch?: 'selLinks' | 'selPdfs';
  partShared?: boolean;
  undimmed?: boolean;
  /** Where the shapes of its elements are saved for editions without the plugin: 'box' keeps their box alone. */
  shape?: 'box';
  /** Walk's map: 'fitting', drawn in a storey's plan as furniture is; or a layer of the site under it, in its own colours. */
  walkMap?: 'fitting' | WalkMapLayer;
  /** Walk passes through its elements ('pass': not built, or inside something built) or stands on them ('floor'). */
  walk?: 'pass' | 'floor';
  /** Its top is the ground: what is placed on the ground in a 3D view lands on it, as on terrain (a road). */
  ground?: boolean;
  /** Placed at a point: temporary dimensions to the nearest grids and walls, and its height lifted to its base or, 'top', its top (a pile). */
  pointDims?: true | 'top';
  /** Its points that snap in a 3D view while drawing: [plan point (mm), z (mm), 'end' | 'mid' | 'center']. */
  snaps3d?(el: ElementRecord, geo: any): ReadonlyArray<readonly [readonly number[], number, 'end' | 'mid' | 'center']>;
  /** Align takes the edges of its elements' plan drawing as references (a linked model). */
  alignToDrawing?: boolean;
  /** Flip Orientation turns this boolean field of its elements, and saves it with the project, so that an edition without the plugin flips them too. */
  flipField?: string;
  /** Its elements go with their host when it is copied, and are not copied without it. */
  copiesWithHost?: boolean;
  /** false: drawn without edges in 3D views (thin bars would be all edges). */
  edges3d?: false;
  /** New Schedule offers it: true at the end of its list, or after the class this names. */
  scheduled?: true | string;
  /** Roof on Face goes on the faces of its elements (a mass). */
  faceHost?: true;
  /**
   * Its elements show through their host in a 3D view that shows them: the host is drawn see-through (true, or in the
   * views this says), and a pick on it takes what is inside first.
   */
  xrayHost?: true | ((view: ViewRecord) => boolean);
  /** The fields, other than hostId, that point at elements or views. */
  refs?: string[];
  /** [IFC type class, predefined type] for its types (ifcTypes when it writes more than one kind). */
  ifcType?: [string, string?];
  ifcTypes?: { [kind: string]: [string, string?] };
  metrics?(el: ElementRecord, geo: any): any;
  warnings?(el: ElementRecord, geo: any, ctx: { doc: Doc; regen: Regen }): string[];
  /** What drags on one of its elements in a plan, a 2D view or a sheet; view: the controller of the view it is selected in (view.view its record). */
  grips?(el: ElementRecord, view: ToolView): any[];
  /** Grips it has in every kind of view, ahead of the selection tool's own; view: the view's controller. */
  viewGrips?(el: ElementRecord, view: ToolView): any[];
  viewGripsOnly?: boolean;
  /** Its top under a plan point p (mm), or null off it (spot levels, slope arrows). */
  surfaceAt?(geo: any, p: readonly number[]): number | null;
  volume?(el: ElementRecord, geo: any, ...rest: any[]): number;
  height?(el: ElementRecord, geo: any, ctx: { doc: Doc; regen: Regen }): number | null | undefined;
  contextTab?(els: ElementRecord[], doc: Doc): { kind: string; title: string } | null;
  flip?(el: ElementRecord): object;
  typeSettings?(typeId: string): boolean | void;
  beforeTypeSettings?(type: TypeRecord, doc: Doc): void;
  /** What a tag of one of its elements says; type: the element's type, null when it names none. */
  tag?(el: ElementRecord, geo: any, ctx: { doc: Doc; type: TypeRecord | null | undefined; [field: string]: any }): any;
  [field: string]: any;
}

/**
 * A layer of the site under Walk's map (CategoryDef.walkMap): its order among the ground layers (lowest drawn first;
 * the core's: 2 parking, 6 planting, 7 site elements, 8 floors, 9 roofs, 10 furniture, 11 casework), its style in each
 * theme ([stroke, fill or null, line width]), and trees: its circles drawn as trees.
 */
export interface WalkMapLayer {
  ground: number;
  dark: readonly [string, string | null, number];
  light: readonly [string, string | null, number];
  trees?: boolean;
}

/** A class's properties: params.register(cat, def). */
export interface ParamsDef {
  /** Its elements' properties: a list (the app reads it as one, and does not call a function in its place). */
  instance?: Param[];
  type?(t: TypeRecord, doc: Doc): Param[];
  fields?: { [key: string]: any };
  [field: string]: any;
}

/**
 * An object a library gives for one of its types (catalog.library, family): what an object definition's
 * geometry is (objects.runtime), in the type's own frame: its box (mm), its 3D parts, and its plan
 * symbol; no record of the project's (it has no id).
 */
export interface LibraryFamily {
  bbox: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number };
  parts: Part[];
  plan?: readonly unknown[];
}
/** A connector of an object a library gives (catalog.library, conns), in its type's own frame: where it is (mm), the way it points, what it joins (domain, its system's class), its size (mm) and its name. */
export interface LibraryConnector { at: readonly number[]; dir: readonly number[]; domain: string; cls: string; size: number; name: string }

/** What a new project starts with: catalog.register(def). */
export interface CatalogDef {
  materials?: MaterialRecord[];
  types?: TypeRecord[];
  defaults?: { [cat: string]: string };
  /** The number each class's marks start at: class -> number. */
  marks?: { [cat: string]: number };
  order?: number;
  /** More views of the new project: plans of its storeys, and others (a view of a kind nothing shows is left out). */
  plans?(doc: Doc, storeys: ElementRecord[]): readonly ViewRecord[] | null | undefined;
  views?(doc: Doc, storeys: ElementRecord[]): readonly ViewRecord[] | null | undefined;
  [field: string]: any;
}

// ---------------------------------------------------------------------------------- geometry and graphics

/** regen.register(cat, { geometry }): the geometry of a class's elements, made fresh from the record. */
export interface RegenDef { geometry(regen: Regen, el: ElementRecord): any; [field: string]: any }
/** What else is worked out again after a change (regen.addRule). */
export type RegenRule = (ctx: { doc: Doc; regen: Regen; changes: Change[]; ids: Set<string>; cats: Set<Cat>; addCat(...cats: Cat[]): void }) => void;

/** The level of detail a view shows (and parts are made at): Low, Medium or High. */
export type Detail = 'coarse' | 'medium' | 'fine';
/** A 3D part of an element: a mesh in one material. */
export interface Part { mat?: string; pos?: Float32Array | number[]; [field: string]: any }
/** How solids.register treats a class's parts: shown in 3D views, cut by sections, picked by their mesh, drawn instanced. */
export interface SolidsOptions {
  in3d?: boolean;
  cut?: boolean;
  meshPick?: boolean;
  instanced?: ((el: ElementRecord, geo: any, detail: Detail) => Part[] | null) | null;
}

/** A class's 3D parts as solids.get(cat) gives them: what makes them, and how solids.register's options left them. */
export interface SolidsEntry {
  parts(el: ElementRecord, geo: any, detail: Detail): Part[] | null;
  in3d: boolean;
  cut: boolean;
  meshPick: boolean;
  instanced: ((el: ElementRecord, geo: any, detail: Detail) => Part[] | null) | null;
}

/** Draws one element of a class in a plan: planDisplay.register(cat, draw). */
export type PlanDraw = (ctx: any, el: ElementRecord, geo: any) => void;
/** A pass of a plan view: planDisplay.register(key, pass). */
export interface PlanPass {
  order?: number;
  draw?(ctx: any): void;
  reads?(...args: any[]): any;
  elements?: { cats?: Cat[]; draw(ctx: any, el: ElementRecord, geo: any): void; reads?(...args: any[]): any; [field: string]: any }[];
  after?: any;
  [field: string]: any;
}

// ---------------------------------------------------------------------------------- the interface

/** What commands.register(id, def) takes: the kernel's CommandDefinition (commands.ts). */
export type CommandDef = CommandDefinition;
/** Hides or switches off a command: commands.setState(id, state) (CommandStateRequest, commands.ts). */
export type CommandState = CommandStateRequest;

/** A ribbon item: a command id, a stack of them (null keeps a place), or a split button (commands.ts). */
export type RibbonItem = KernelRibbonItem;
/** A ribbon panel: [title, items] (commands.ts). */
export type RibbonPanel = KernelRibbonPanel;

/** What tools.register(id, def) takes: how to make the tool app.ui.startTool(id) starts (ToolDefinition, tools.ts). */
export type ToolDef = ToolDefinition;
/** A kind of sketch (src/tools/sketch.js lists every hook). */
export interface SketchKindDef {
  label: string;
  typeCat?: Cat | null;
  closed?: boolean;
  pick?: string;
  in3d?: boolean;
  ghost?: boolean;
  ground?: boolean;
  elements?(tool: any, r: { loops?: { pts: any[]; slopes?: any }[]; path?: any[] }): object[];
  [hook: string]: any;
}

/** An entry of the main menu: a command or a run, a heading (the entries after it are its group), or a separator, in `order`. */
export type FileMenuEntry =
  | { /** A string, or a function that says it each time the menu is made. */ label: string | (() => string); command?: string; run?(): unknown; key?: string; /** An icon's name: its command's where this gives none. */ icon?: string; order?: number; when?(): boolean }
  | { head: string; order?: number }
  | { separator: true; order?: number };

/** A kind of file Open takes besides the app's own: files.opener(ext, def). */
export interface FileOpenerDef {
  label: string;
  mime?: string;
  /** Opens a file Open was given, with the handle to save it back to (null where the browser gives none, or the file came out of a zip). Open calls it for every file of the kind. opts.asks false: the file is only to be looked at (the viewer on phones and tablets), so it opens as it is, with no questions and no report but of what failed. */
  open(file: File, handle: FileSystemFileHandle | null, opts?: { asks?: boolean }): unknown;
  read?(bytes: Uint8Array | ArrayBuffer, doc: Doc, opts?: any): any;
  [field: string]: any;
}
/** A format Save writes the project in: files.projectFormat(id, def). */
export interface ProjectFormatDef {
  ext: string;
  label: string;
  mime?: string;
  /** What the project window's file badge says (default: the extension, in capitals). */
  badge?: string;
  /** false: the file keeps nothing of what plugins keep besides the records (files.projectExtra), which is then not worked out when it is saved (write is handed none). */
  extras?: boolean;
  /** The file: its text, its bytes (saved as a Blob) or a Blob. json: the project as it is saved (doc.toJSON()); extras: what plugins keep in a project file besides (files.projectExtra). */
  write(doc: Doc, regen: Regen, ctx: { json: ProjectJson; extras: { [plugin: string]: unknown }; onProgress?: (text: string, done?: number, total?: number) => void; signal?: AbortSignal }): string | Uint8Array | Blob | Promise<string | Uint8Array | Blob>;
}
/** Something a plugin keeps in this browser outside the project, which File > Browser Storage lists and clears. */
export interface BrowserCacheDef {
  label: string;
  info(): Promise<{ count: number; bytes: number }>;
  clear(): Promise<void>;
  note?: string;
  order?: number;
}

/** What a plugin keeps in a project file besides the records: files.projectExtra(id, def). D: what it keeps there. */
export interface ProjectExtraDef<D = unknown> {
  /** What it keeps in the file being saved (nothing where it resolves to undefined); store: this browser's document store. */
  write(doc: Doc, ctx: { store: any }): Promise<D | undefined>;
  /** Reads it back from a project file being opened. What it returns (or resolves to) is awaited and not read. */
  read(data: D, doc: Doc, ctx: { store: any }): unknown;
}

/** A section of the Settings panel: settings.addSection(def) (SettingsSectionDefinition, panels.ts). */
export type SettingsSectionDef = SettingsSectionDefinition;
/** An entry of the right-click menu, or '-' for a separator. */
export type ContextMenuItem = { label: string; key?: string; run(): unknown; disabled?: boolean; [field: string]: any } | string;
/** A panel of the window: panels.register(id, def) (PanelDefinition, panels.ts). */
export type PanelDef = PanelDefinition;

// ---------------------------------------------------------------------------------- views and documents

/** A class's schedule: its columns, and for rows that are not elements, where they come from. */
export interface ScheduleDef {
  fields?: string[];
  /** The columns a schedule of the class can have: a list (Schedule Properties reads it as one, and does not call a function in its place). */
  available?: string[];
  totals?: any;
  rows?(doc: Doc, regen: Regen): any[];
  rowUI?: any;
  [field: string]: any;
}
/** A button over every schedule: schedules.action(def). */
export interface ScheduleActionDef { id: string; label: string; title?: string; order?: number; run(view: ViewRecord): unknown }
/** A kind of view: its controller, its properties, how it goes on paper and how it marks itself in a plan. */
export interface ViewKindDef {
  /** What shows a view of the kind: made for each view of it that is opened (the Project Explorer lists the views of every kind registered). */
  controller(viewId: string): any;
  /** Its properties, in order, among which it places the rows every view shares (and the working plane's rows, none where no plugin brings one). */
  params?(view: ViewRecord, shared: { name: Param; opening: Param; scale: Param; detail: Param; vg: Param; style: Param; workPlane: Param[] }): Param[];
  /** How a view of the kind goes on paper; info's scale is the one asked for when a view is fitted to a page, else null or not given. */
  paper?: { info(view: ViewRecord, ctx: { doc: Doc; regen: Regen; scale?: number | null }): any; items?(info: any, frame: any): any[]; image?(info: any, res: number): any; edges?(info: any, opts: { lines3d: any }): any[] | null };
  marker?(view: ViewRecord, ctx: any): void;
  /** Its title in its tab ('Sheet: A101 - Plans'): its name when not given. */
  title?(view: ViewRecord): string;
  /** Its icon (src/ui/icons.js, or one a plugin registers): a plan's when not given. */
  icon?(view: ViewRecord): string;
  /**
   * Views of the kind as a heading of their own in the Project Explorer and a group of the Opening View's list:
   * the heading (folder), what one is called (one), how each is named (label: its name when not given) and in
   * what order (compare: by label when not given).
   */
  explorer?: { folder: string; one: string; label?(view: ViewRecord): string; compare?(a: ViewRecord, b: ViewRecord): number };
  /**
   * Views are placed on a view of the kind (a sheet): the ids of those on it, in order. Such a view is drawn in
   * paper millimetres; it has no Level of Detail and takes no View Standard; it is not dragged onto another; the
   * commands of its Properties act on it; the views on it fold under it in the Project Explorer.
   */
  holds?(view: ViewRecord, doc: Doc): string[];
  /** 2D lines, text, hatch and leaders can be drawn in a view of the kind (as in plans, sections, 2D views and legends). */
  drafting?: true;
  [field: string]: any;
}
/** What Print and Export PDF do with a view of a kind: views.output(kind, def). */
export interface ViewOutputDef { print?(view: ViewRecord, dpi: number): unknown; pdf?(view: ViewRecord): unknown }
/** A setting View Standards can carry for views of some kinds (views.standardSetting): the view fields it sets, and the Properties rows it decides. */
export interface StandardSettingDef {
  key: string;
  label: string;
  fields: string[];
  kinds: Array<'plan' | 'section' | '3d'>;
  /** The Properties rows it decides (view property keys): its fields when not said. */
  props?: string[];
  /** Not carried by a new standard unless chosen. */
  off?: boolean;
}
/** An entry of the Project Explorer's menu for a view of a kind: views.explorerItem(kind, def). */
export interface ExplorerItemDef { label: string; command: string; /** What the command is run with (the view's id when not given). */ arg?(view: ViewRecord): unknown; order?: number }
/** A kind of plan besides the floor plan: views.registerPlanKind(sub, def). */
export interface PlanKindDef { discipline?: string; /** Its cut range from its storey (mm): the top (null: the storey above), the cut, the bottom and how deep it looks. */ range?: { top: number | null; cut: number; bottom: number; depth: number }; hidden?: Cat[]; scale?: number; detail?: Detail; own?(cat: Cat): boolean; [field: string]: any }
/** How a 3D view draws its frame while a plugin shows something in it: views.scene3d(fn). */
export interface Scene3dStyle {
  /** Everything ghosted but keepId (or keepIds). */
  ghost?: boolean; keepId?: string; keepIds?: Set<string>;
  /** Elements drawn in a colour of their own. */
  tints?: Map<string, string | number>;
  [opt: string]: unknown;
}
/** Coloured tiles laid over the model in 3D views, such as the results of an analysis: views.overlay3d(def). */
export interface Overlay3dDef {
  key(): string | null;
  points(): readonly Overlay3dTile[];
  /** [r, g, b], 0 to 255, of one of its tiles. */
  color(tile: Overlay3dTile): number[];
  /** Whether its tiles show in this view (a 3D view; a plan draws masses without their fill while they do): asked of every one registered. */
  shown(view: ViewRecord): boolean;
}
/** A tile of a 3D overlay (Overlay3dDef): its centre (p, model mm), its normal (n) and a direction across it (u), unit vectors, its size across and along (w, h, mm), 'ground' for one on the ground, and its value (a tile whose value is not a number is not drawn). */
export interface Overlay3dTile { p: readonly number[]; n: readonly number[]; u: readonly number[]; w: number; h: number; kind?: string; v?: number | null }
/** Elements of a class shown in 3D as an object the plugin builds itself: views.object3d(cat, def). */
export interface Object3dDef {
  sig(doc: Doc, el: ElementRecord, dark: boolean): string;
  build(doc: Doc, el: ElementRecord, dark: boolean, origin: Point3): any;
  /** Gives an object its look in the frame being drawn: called for every one shown. */
  style(obj: any, el: ElementRecord, override: any, opts: any): void;
  /** Lets go of what an object holds once it leaves the scene: called for every one. */
  dispose(obj: any): void;
  only3d?: boolean;
}
/** The plane a view places and models on: views.workPlane(def). Each view hands it its controller (view.view is the view's record). */
export interface WorkPlaneDef {
  /** The plane of a view. */
  frame(view: ToolView): WorkPlaneFrame;
  /** Where something placed in a view goes: its storey (undefined where the project has none) and offset (mm). */
  place(view: ToolView, levelId: string): { levelId: string | undefined; offset: number };
  /** The elevation of a view's level plane, or null without one. */
  z(view: ToolView | null | undefined): number | null;
  /** Its rows in a view's Properties: asked for each view's. */
  params(): Param[];
  /** How it shows over a plan or a section. */
  draw2d?(g: any, view: ToolView): void;
  /** How it shows over a 3D view, on the 2D canvas over it (device pixels). */
  draw3d?(ctx: CanvasRenderingContext2D, view: ToolView): void;
}
/** A view's working plane (WorkPlaneDef, frame): the plane (o a point on it, u and v unit directions in it, n its unit normal; model mm), whether the view has one of its own (set), whether it is level or upright, the storey it is set out from, and its name. */
export interface WorkPlaneFrame { o: Point3; u: Point3; v: Point3; n: Point3; set?: boolean; horizontal?: boolean; vertical?: boolean; levelId: string | null; label: string }
/** A kind of legend: legends.register(kind, def). */
export interface LegendKindDef {
  label: string;
  order?: number;
  layout(doc: Doc, view: ViewRecord): { items: any[]; w: number; h: number };
  params?(view: ViewRecord): Param[];
  /** The icon of a legend of the kind: a legend's when not given. */
  icon?: string;
}
/** A class Colour Fill can colour in plans: colourFill.subject(cat, def). */
export interface ColourFillSubjectDef {
  label: string;
  order?: number;
  fields?: string[];
  numeric?: string[];
  /** [id, label, { by, mode, steps }] for each ready-made fill. */
  presets?: [id: string, label: string, fill: { by: string; mode?: string; steps?: number[] }][];
  elements?(doc: Doc, levelId: string): ElementRecord[];
  /** A colour a value has of its own (value: the value as the fill keys it), or null. */
  colourOf?(doc: Doc, fill: { id: string; name: string; cat: Cat; by: string; mode?: string }, value: string): string | null;
  automatic?: { id: string; label: string; name: string; title: string; by: string; colour(el: ElementRecord): string };
}
/** A kind of thing that can be selected besides elements and views: selection.register(prefix, def). */
export interface SelectionKindDef {
  /** The view one stands for (a viewport's), or null or undefined where it stands for none. */
  view?(id: string): ViewRecord | null | undefined;
  /** What Delete does with one (what it returns is not read). */
  remove?(id: string): unknown;
  /** Fills Properties for one: body is the panel's body, props the Properties panel (src/ui/props.js). What it returns is not read. */
  properties?(id: string, body: HTMLElement, props: any): unknown;
  /** The tab the ribbon shows while one is selected: the contextual panels of that kind (ribbon.addContextual), titled "Selected: title". */
  context?: { kind: string; title: string };
}
/** Elements of a class that hold elements of their own, which can be picked but not changed: nested.register(cat, def). The app asks each of its functions. */
export interface NestedDef {
  noun: string;
  prefix?: string;
  plural?: string;
  icon?: string;
  /** Where its elements come from (a linked model's file), as the status bar and Properties say it. */
  source(el: ElementRecord): any;
  /** The element inside it at index i. */
  inner(el: ElementRecord, i: number): any;
  /** What the hover card shows: of the element itself where i is null, else of the element inside it at index i. */
  card(el: ElementRecord, i: number | null, max: number): any;
  /** Why its elements cannot be changed (or true). */
  readOnly(el: ElementRecord): boolean | string;
  /** What the app says when an element inside one is to be changed. */
  locked?: string;
}
/** How an annotation of a class draws itself in a view: annotations.register(cat, draw). */
export type AnnotationDraw = (doc: Doc, el: ElementRecord, push: (item: any) => void, paper: (mm: number) => number, ctx: any) => void;
/** A kind of item in a plan or section that a plugin draws itself: display.registerItem(t, def). */
export interface DisplayItemDef { draw(ctx: any, item: any, xf: any, opts?: any): void; lineAt?(item: any, p: any, tol: number): { a: any; b: any } | null; snaps?(items: any[], p: any, tol: number, pts: any[], segs: any[]): void }

// ---------------------------------------------------------------------------------- IFC

/** A pass of the IFC export: ifc.export.register(key, pass). */
export interface IfcExportPass { order?: number; run(ifc: any): void; [field: string]: any }
/** What reads IFC classes in: ifc.import.register(key, def). */
export type IfcImportDef = { order?: number; classes: string[]; read(importer: any, id: number): any } | { order?: number; run(importer: any, done: Set<number>): void };
/** What an element of a class keeps in the IFC project file: ifc.psets.register(cat, def). */
export interface IfcPsetsDef { write(el: ElementRecord, ctx: any): { [setName: string]: { [property: string]: any } }; read(sets: { [setName: string]: { [property: string]: any } }, ctx: any): object | null }

// ---------------------------------------------------------------------------------- edits

/** What the hooks that follow an edit are given: the document, the ids edited and what changed. */
export interface EditContext { doc: Doc; ids?: readonly string[] | Set<string>; set?: Set<string>; /** A move's distance in plan (mm). */ delta?: readonly number[]; [field: string]: any }
/** What follows a move is given (ops.onMove): the document, the ids moved (with what they carry), the same as a set, and how far they moved in plan (mm). */
export interface MoveContext extends EditContext { ids: readonly string[]; set: Set<string>; delta: readonly number[] }
/** What an element of a class takes to the clipboard beside itself (C), and what Paste does with it. */
export interface ClipDef<C = unknown> { carry(el: ElementRecord, ctx: { doc: Doc }): C; paste(copy: ElementRecord, carried: C, ctx: { doc: Doc }): void }

// ---------------------------------------------------------------------------------- actions

/** The part of JSON Schema an action's input is checked with. */
export interface JsonSchema {
  /** 'object', 'array', 'string', 'number', 'integer', 'boolean' or 'null', or a list of them. */
  type?: string | string[];
  properties?: { [name: string]: JsonSchema };
  required?: string[];
  additionalProperties?: boolean | JsonSchema;
  items?: JsonSchema;
  enum?: any[];
  minItems?: number;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  description?: string;
  [keyword: string]: any;
}
/** What an action runs with: the app's project unless the caller passes its own; an interface may add signal and emit. */
export interface ActionContext {
  app: App;
  doc: Doc;
  regen: Regen;
  /** Stops the action: there only where its caller passes one. */
  signal?: AbortSignal;
  /** Tells its caller how it goes: there only where its caller passes it. */
  emit?(event: any): void;
  [field: string]: any;
}
/** What actions.register(id, def) takes: a named operation with a JSON schema for its input. */
export interface ActionDef<I = any, O = any> {
  title: string;
  description?: string;
  input?: JsonSchema;
  output?: JsonSchema;
  run(input: I, ctx: ActionContext): O | Promise<O>;
  /** An input it runs with, which fits its input schema (tests/actions.mjs checks every action's). */
  example?(ctx: ActionContext): I | Promise<I>;
}
/** An action as actions.list() describes it. */
export interface ActionInfo { id: string; title: string; description: string; plugin: string; input: JsonSchema; output?: JsonSchema }
/** Refuses an action by returning the reason, or lets it run: actions.guards.register(fn). */
export type ActionGuard = (id: string, input: any, ctx: ActionContext) => string | undefined | null | void;

// ------------------------------------------------------------------------------------------- samples

/** A project to start from, offered where projects are opened: starters.register(id, def). */
export interface StarterDef { label: string; order?: number; /** The document to open (the app's Doc, or a promise of it), made for who is using the app. */ build(identity: { clientId: string; user: string }): any; /** What is said once it is open (a function is given the document). */ opened?: string | ((doc: Doc) => string); startup?: boolean; /** The name of the view that comes forward when it is chosen, where it is not the one the document opens on. */ view?: string; /** What is in it, in a few words, said where one is chosen. */ about?: string; /** How many elements it has: how light or heavy it is, beside the others. */ elements?: number; /** The address of its picture, 8 wide to 5 high, with nothing behind the model. */ picture?: string; /** A word or two beside its name: why to choose it. */ tag?: string }
/** An entry of the app's What's new: whatsNew.entry(def). */
export interface WhatsNewEntry { id: string; date: string; title: string; items?: string[] }

// ---------------------------------------------------------------------------------- the api

/** What activate(api) is given: every contribution point, each registration taken out again on unload. */
export interface PluginApi {
  /** This plugin's id and version. */
  plugin: { id: string; version: string };
  /** The settings the edition gave this plugin (what each is, the plugin reads it to know). */
  config: { readonly [key: string]: unknown };
  /** Is this other plugin loaded? */
  has(id: string): boolean;
  /** Something to do when the plugin is unloaded (a listener to remove, a timer to stop). */
  onDeactivate(fn: Disposer): Disposer;

  categories: KeyedPoint<CategoryDef>;
  params: KeyedPoint<ParamsDef> & {
    /** The input of a kind of property the core has none for: make is given the record's value (of the plugin's kind), what to call with a new one, and the row. */
    input(kind: string, make: (value: unknown, onChange: (value: unknown) => void, param: Param) => HTMLElement): Disposer;
    /** Properties and schedule columns for every class. */
    forAll(def: { instance?(cat: Cat): Param[]; fields?: { [key: string]: any }; columns?(cat: Cat): string[]; type?(t: TypeRecord, doc: Doc): Param[]; order?: number; fieldsAfter?: string }): Disposer;
    /** Properties of views, after their own (lowest order first; 100 when not said). */
    forViews(fn: (view: ViewRecord) => Param[], opts?: { order?: number }): Disposer;
  };
  catalog: {
    register(def: CatalogDef): Disposer;
    /** Types that come from a library of objects: their geometry and connectors. */
    library(def: { family(type: TypeRecord): LibraryFamily | null; conns?(type: TypeRecord): readonly LibraryConnector[] | null | undefined }): Disposer;
  };
  types: {
    /** The types a type uses: Purge Unused keeps them. */
    refs(fn: (type: TypeRecord) => string[]): Disposer;
  };

  regen: KeyedPoint<RegenDef> & {
    addRule(fn: RegenRule, opts?: { order?: number }): Disposer;
    /** What this plugin changes about another class's geometry while it is worked out. */
    modify(cat: Cat, fn: (regen: Regen, el: ElementRecord, raw: any) => any): Disposer;
    /** Added to any element's geometry once it is made. */
    after(fn: (regen: Regen, el: ElementRecord, geo: any) => void): Disposer;
    /** Something worked out once for many elements: regen.shared(name) gives it. */
    share(name: string, build: (regen: Regen) => any): Disposer;
    ground(def: { at(regen: Regen, x: number, y: number): number | null; existing?(regen: Regen, x: number, y: number): number | null }): Disposer;
    /** The line along an element of this class that another follows (a railing up a stair); foot: the height of what is under a point of it (a tread). */
    path(cat: Cat, fn: (regen: Regen, geo: any, opts: { side: 'left' | 'right' }) => number[][],
      opts?: { foot?: (regen: Regen, geo: any, p: number[]) => number | null }): Disposer;
  };
  solids: Omit<KeyedPoint<SolidsEntry>, 'register'> & {
    register(cat: Cat, parts: (el: ElementRecord, geo: any, detail: Detail) => Part[] | null, opts?: SolidsOptions): Disposer;
    /** The parts of an element of another plugin's class, in the cases this answers for. */
    override(cat: Cat, fn: (el: ElementRecord, geo: any, detail: Detail) => Part[] | null | undefined): Disposer;
  };
  planDisplay: KeyedPoint<PlanDraw | PlanPass> & {
    solid(cat: Cat, def: { pos(el: ElementRecord, geo: any): any; below?(ctx: any, el: ElementRecord, geo: any): void }): Disposer;
    element(cat: Cat, draw: (ctx: any, el: ElementRecord) => void): Disposer;
  };
  sectionDisplay: KeyedPoint<PlanDraw | PlanPass>;

  ribbon: RibbonRegistry;
  styles: {
    /** A stylesheet the plugin carries, in the page while it is loaded: new URL('./x.css', import.meta.url). */
    add(url: string | URL): Disposer;
  };
  commands: CommandRegistry;
  tools: ToolRegistry;
  sketch: { registerKind(kind: string, def: SketchKindDef): Disposer };
  /** shortcuts.register(keys, commandId): keys besides a command's own. */
  shortcuts: ShortcutRegistry;
  fileMenu: { add(def: FileMenuEntry): Disposer };
  files: {
    /** A kind of file Open takes: ext with its dot ('.ifc'). */
    opener(ext: string, def: FileOpenerDef): Disposer;
    /** A format Save writes the project in, where the edition names it. */
    projectFormat(id: string, def: ProjectFormatDef): Disposer;
    /** What this plugin keeps in a project file besides the records. */
    projectExtra<D = unknown>(id: string, def: ProjectExtraDef<D>): Disposer;
    /** What this plugin keeps in this browser outside the project: File > Browser Storage lists and clears it. */
    browserCache(id: string, def: BrowserCacheDef): Disposer;
  };
  properties: PropertiesRegistry;
  settings: SettingsRegistry;
  /** Entries of the right-click menu in a view: view is the controller of the view clicked, event the click, selection the ids selected (a list). */
  contextMenu: { add(fn: (ctx: { view: any; event: MouseEvent; selection: string[] }) => ContextMenuItem[] | null | undefined): Disposer };
  panels: PanelRegistry;
  display: { registerItem(t: string, def: DisplayItemDef): Disposer };
  nested: KeyedPoint<NestedDef>;
  /** A kind of thing that can be selected besides elements and views, its ids '<prefix>:...'. */
  selection: KeyedPoint<SelectionKindDef>;
  annotations: Omit<KeyedPoint<AnnotationDraw>, 'register'> & {
    register(cat: Cat, draw: AnnotationDraw, opts?: { reads?(doc: Doc, el: ElementRecord, ctx: any): any }): Disposer;
  };
  legends: KeyedPoint<LegendKindDef>;
  colourFill: { subject(cat: Cat, def: ColourFillSubjectDef): Disposer };
  /** options(doc): [[key, label], ...], the first ['', 'None']. */
  keynotes: { list(def: { options(doc: Doc): string[][] }): Disposer };
  schedules: KeyedPoint<ScheduleDef> & {
    /** Which elements a schedule of elements lists: false leaves one out. */
    filter(fn: (doc: Doc, view: ViewRecord, el: ElementRecord) => boolean | void): Disposer;
    action(def: ScheduleActionDef): Disposer;
  };
  views: {
    registerKind(kind: string, def: ViewKindDef): Disposer;
    output(kind: string, def: ViewOutputDef): Disposer;
    explorerItem(kind: string, def: ExplorerItemDef): Disposer;
    /** A setting of views that View Standards can carry, after the core's own (a property params.forViews adds). */
    standardSetting(def: StandardSettingDef): Disposer;
    onDelete(fn: (view: ViewRecord, ctx: { doc: Doc }) => void): Disposer;
    registerPlanKind(sub: string, def: PlanKindDef): Disposer;
    overlay3d(def: Overlay3dDef): Disposer;
    overlay2d(fn: (g: any, view: any) => void): Disposer;
    /** Something besides the project's records that what views draw depends on (a PDF's lines, the massing): when what fn gives changes, the views draw again rather than keep what they drew. */
    drawnFrom(fn: () => unknown): Disposer;
    object3d(cat: Cat, def: Object3dDef): Disposer;
    /** Something drawn over a 3D view, on the 2D canvas over it (device pixels); view: its controller. */
    markers3d(fn: (ctx: CanvasRenderingContext2D, view: any) => void): Disposer;
    /** How a 3D view draws its frame while the plugin shows something in it, when the running tool does not say (view: its controller). */
    scene3d(fn: (view: any) => Scene3dStyle | null | undefined): Disposer;
    workPlane(def: WorkPlaneDef): Disposer;
    /** Where the sun is in a view that shows it (null where it does not): pos as the plugin says it (the view keeps it), dir the direction to it in project coordinates (a unit vector). The view casts shadows from it. */
    sun(fn: (doc: Doc, view: ViewRecord) => { pos: unknown; dir: readonly number[] } | null): Disposer;
    /** What a view hides, and how it draws the rest. */
    graphics(fn: (doc: Doc, view: ViewRecord) => { hidden?(el: ElementRecord): boolean; ov?(el: ElementRecord): any; styled?: boolean } | null | undefined): Disposer;
  };
  project: {
    /** Where on earth the project is, once set: latitude and longitude (degrees), elevation (m), and true north (degrees clockwise from the plan's up); a north set where the place is not comes without a latitude and longitude. */
    location(fn: (doc: Doc) => { lat?: number; lon?: number; elevation?: number; north?: number } | null): Disposer;
    /** Something done to a project's JSON as it is opened: replace records in it, do not change them in place. */
    opening(fn: (json: ProjectJson) => void): Disposer;
  };
  objects: {
    /** What turns an object definition into geometry and properties; the app asks each of these. field(name, doc): a schedule column of an object's property, of the open project where doc is not given. */
    runtime(def: { geometry(doc: Doc, type: TypeRecord, el: ElementRecord | null, family: FamilyRecord): any; typeParams(type: TypeRecord, doc: Doc): Param[]; instanceParams(el: ElementRecord, doc: Doc): Param[]; field(name: string, doc?: Doc): any; fieldKeys(doc: Doc, cat: Cat): string[]; classes(): Cat[] }): Disposer;
  };
  ifc: {
    export: KeyedPoint<IfcExportPass> & {
      /** A class written one element at a time. */
      element(cat: Cat, fn: (ifc: any, el: ElementRecord, geo: any, ctx: { st: any; t: any; pl: any; name: string }) => any): Disposer;
    };
    import: KeyedPoint<IfcImportDef>;
    /** What an element of a class keeps in the IFC project file. */
    psets: KeyedPoint<IfcPsetsDef>;
  };
  ops: {
    onCopy(cat: Cat, fn: (copy: ElementRecord, original: ElementRecord, ctx: EditContext) => void): Disposer;
    onDelete(cat: Cat, fn: (el: ElementRecord, ctx: EditContext) => void): Disposer;
    onMove(cat: Cat | '*', fn: (el: ElementRecord | null, ctx: MoveContext) => void): Disposer;
    /** How an element of this class moves, turns and mirrors: the fields that change. */
    transform(cat: Cat, fn: (el: ElementRecord, map: (p: readonly number[]) => number[], opts: { rot?: number; mirror?: number | null }) => object | null | undefined): Disposer;
    raise(cat: Cat, fn: (el: ElementRecord, dz: number, typeOf: (id: string) => TypeRecord | undefined) => object | null | undefined): Disposer;
    /** What Edit (a double-click) does: true if it took it. */
    onEdit(cat: Cat, fn: (el: ElementRecord, ctx: { view: ToolView; event: { sx: number; sy: number } }) => boolean | void): Disposer;
    clip<C = unknown>(cat: Cat, def: ClipDef<C>): Disposer;
    /** What a new element is given before it is stored. */
    stamp(fn: (doc: Doc, obj: any) => void): Disposer;
    /** What follows an edit, inside its transaction (lowest order first; 100 when not said). */
    settle(fn: (doc: Doc, regen: Regen, tx: Transaction) => void, opts?: { order?: number }): Disposer;
  };
  integrity: { register(fn: (doc: Doc) => { coll: CollectionName; id: string; field: string; ref: string; message: string }[] | null | undefined): Disposer };
  sample: {
    /** This plugin's part of the sample project: the building 100, services 200, drawings 300. */
    contribute(fn: (ctx: { doc: Doc; storeys: ElementRecord[]; /** Adds an element; gives its id. */ add: (el: { cat: Cat; [field: string]: unknown }) => string; made: any }) => void, opts?: { order?: number }): Disposer;
  };
  /**
   * An icon of the plugin's own, for its commands, tools, panels and classes (their icon: the name): the
   * inside of a 32 by 32 drawing, as the app's icons are drawn (lines in currentColor; fill="#fff" takes the
   * theme's paper colour). A name an icon has already is refused.
   */
  icons: { register(name: string, body: string): Disposer };
  whatsNew: {
    /** Notes at their place in entries of the app's What's new: [entry id, place, text]. */
    notes(list: (string | number)[][]): void;
    entry(def: WhatsNewEntry): void;
  };
  starters: KeyedPoint<StarterDef>;
  actions: {
    register(id: string, def: ActionDef): Disposer;
    run(id: string, input?: any, ctx?: Partial<ActionContext>): Promise<any>;
    list(): ActionInfo[];
    has(id: string): boolean;
    /** Why this action cannot run with this input now, or null; runs nothing. */
    why(id: string, input?: any, ctx?: Partial<ActionContext>): string | null;
    guards: { register(fn: ActionGuard): Disposer };
  };
}
