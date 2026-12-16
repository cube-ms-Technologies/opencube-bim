// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Object Editor's shapes: the object it edits (a family: its properties, types, forms and plan symbols, and
// what evaluating it gives) and the editor's own state (./session.js holds the open one).
import type { Pane2D, Preview3D } from './panes.js';
import type { Expr, PaneKind, WorkPlane } from './util.js';
import type { DrawItem, PaneApi } from './panes.js';
import type { PartData } from '../../../src/plugin/geometry.js';

// ---------------------------------------------------------------- the object, as types
/** A value of a property: a length, number or angle, Yes/No, or a material's id or a text. */
export type ParamValue = number | string | boolean;
/** Property values, by the property's name. */
export type Values = Record<string, ParamValue>;
/** Every property's value for a type (resolveValues), and the message of each formula that failed. */
export interface Resolved { values: Values; errors: Record<string, string> }

/**
 * A property of an object: its kind (len, num, angle, bool, material, text: KINDS), the group it is
 * listed under, whether it is an occurrence property (set on each placed element), and its formula
 * ('' for none).
 */
export interface FamilyParam { name: string; kind: string; group?: string; instance?: boolean; formula?: string }
/** A type of an object: its name and its property values. */
export interface FamilyType { name: string; values?: Values }
/** A sweep's profile: a rectangle w by h, or a circle of diameter d, sitting on its path or centred on it (just). */
export type ProfileSpec = { kind?: string; w?: Expr; h?: Expr; d?: Expr; just?: string };

/**
 * A form (fam.solids) or a plan symbol (fam.symbolic) of an object, as it is saved: a form says its
 * kind, a symbol its t, and each has the fields of its kind. Fields are numbers or formulas (Expr);
 * a point is two of them, in its view's or working plane's coordinates.
 */
export interface FamilyItem {
  /** A form's kind: box, cylinder, extrusion, blend, revolve or sweep. */
  kind?: string;
  /** A plan symbol's kind: line, pl (a polyline), arc or circle. */
  t?: string;
  name?: string;
  /** A void cuts the solids it reaches. */
  void?: boolean;
  /** A material's id, or 'param:<property>'. */
  mat?: string;
  /** When it shows: '' (always) or a Yes/No formula. */
  visible?: string;
  showInPlan?: boolean;
  /** The working plane a sketched form lies on. */
  wp?: WorkPlane;
  /** The view an extrusion's profile was sketched in. */
  plane?: string;
  x?: Expr; y?: Expr; z?: Expr; w?: Expr; d?: Expr; h?: Expr;
  cx?: Expr; cy?: Expr; cz?: Expr; r?: Expr; segments?: Expr;
  /** A cylinder's axis ('x', 'y' or 'z'), or the two points a revolve turns about. */
  axis?: string | Expr[][];
  /** An extrusion's profile (one loop); a sweep's, its loops (from its profileSpec). */
  profile?: Expr[][] | number[][][];
  loops?: Expr[][][]; from?: Expr; to?: Expr;
  base?: Expr[][]; top?: Expr[][];
  a0?: Expr; a1?: Expr;
  path?: Expr[][]; closed?: boolean; profileSpec?: ProfileSpec;
  a?: Expr[]; b?: Expr[]; pts?: Expr[][]; c?: Expr[]; dash?: boolean;
  [field: string]: unknown;
}

/** An object (a family record): a library object the editor opens, or a custom object's definition. */
export interface Family {
  id?: string;
  name: string;
  /** furniture, door or window (inplace for a custom object). */
  cat: string;
  /** Its layer (a custom object's: its class). */
  category?: string;
  params: FamilyParam[];
  types: FamilyType[];
  solids: FamilyItem[];
  symbolic: FamilyItem[];
  /** A custom object's object properties (Object Class and Properties). */
  fparams?: Record<string, string | boolean>;
}

/** A form as the current type makes it (evaluateFamily): its mesh (voidPart for a void), its outline in each drawing view, or what is wrong with it. */
export interface EvaluatedForm {
  index: number;
  part?: PartData;
  voidPart?: PartData;
  void?: boolean;
  plan?: DrawItem;
  front?: DrawItem;
  side?: DrawItem;
  error?: string;
  cutError?: string;
  hidden?: boolean;
}
/** A plan symbol as the current type makes it. */
export interface EvaluatedSymbol { index: number; item?: DrawItem; error?: string; hidden?: boolean }
/** The object evaluated for the current type. */
export interface Evaluation { values: Values; errors: Record<string, string>; solids: EvaluatedForm[]; symbolic: EvaluatedSymbol[] }

// ---------------------------------------------------------------- the editor, as types
/** A tool of the editor's ribbon. */
export type ToolId = 'select' | 'box' | 'cylinder' | 'extrusion' | 'blend' | 'revolve' | 'sweep' | 'line' | 'arc' | 'circle';
/** What the ribbon shows of a tool, and its prompt (hints: one for each phase of its sketch). */
export interface ToolDef { label: string; icon: string; hint?: string; hints?: Record<string, string> }
/** What is selected: a form (solid) or a plan symbol (sym), by its index. */
export interface FormSel { kind: 'solid' | 'sym'; i: number }
/** A sketch in progress, in one view: its points so far, the phase it is in, and what earlier phases gave (a revolve's axis, a blend's base). */
export interface SketchState { pane: PaneKind; pts: number[][]; phase: 'pts' | 'axis' | 'profile' | 'base' | 'top'; closed?: boolean; axis?: number[][]; base?: number[][] }
/** The floating window, in pixels. */
export interface FloatRect { x: number; y: number; w: number; h: number }
/** How the editor shows: filling the screen, floating, or minimised to a bar. */
export type Mode = 'max' | 'float' | 'min';
/** A view's pane, with its button that shows it alone. */
export type PaneEl = HTMLDivElement & { maxBtn: HTMLButtonElement };
/** What the editor remembers between sessions (localStorage). */
export interface SavedUi { float?: FloatRect | null; layout?: string; single?: PaneKind | '3d'; mode?: Mode }

/** The open editor: the object, the selection and the sketch, its history, and its window. */
export interface Editor {
  fam: Family;
  typeIdx: number;
  sel: FormSel | null;
  /** Whether the object is in the project, has changes not added to it, and changes not saved anywhere. */
  existing: boolean;
  unadded: boolean;
  unsaved: boolean;
  tool: ToolId;
  ts: SketchState | null;
  ev: Evaluation | null;
  /** Each form's feature edges, by its index (featureEdges). */
  edges: Map<number, Float32Array>;
  makeVoid: boolean;
  /** Undo: the object as JSON after each step, and where in that list it is. */
  hist: string[];
  hi: number;
  mode: Mode;
  lastMode: Mode;
  /** Whether the editor has the keyboard (the last click was in it). */
  active: boolean;
  layout: 'grid' | 'single';
  single: PaneKind | '3d';
  float: FloatRect | null;
  /** A built-in type opened as an editable copy: the elements that switch to the copy once it is added. */
  swap?: { from: string; ids: string[]; typeName: string } | null;
  /** The form being dragged, as it was. */
  dragOrig?: (FormSel & { obj: FamilyItem }) | null;
  api: PaneApi;
  panes: Record<PaneKind, Pane2D>;
  p3d: Preview3D | null;
  onKey: (e: KeyboardEvent) => void;
  onDown: (e: PointerEvent) => void;
  onResize: () => void;
  root: HTMLDivElement;
  chip: HTMLDivElement | null;
  chipName: HTMLElement;
  winBtn: HTMLButtonElement;
  nameInput: HTMLInputElement;
  layerSel: HTMLSelectElement;
  undoBtn: HTMLButtonElement;
  redoBtn: HTMLButtonElement;
  stateEl: HTMLSpanElement;
  ribbonEl: HTMLDivElement;
  typesEl: HTMLDivElement;
  treeEl: HTMLDivElement;
  countEl: HTMLSpanElement;
  canvas: Record<PaneKind, HTMLCanvasElement>;
  gl: HTMLDivElement;
  paneEls: Record<string, PaneEl>;
  viewsEl: HTMLElement;
  propsEl: HTMLDivElement;
  promptEl: HTMLSpanElement;
  infoEl: HTMLSpanElement;
  errEl: HTMLSpanElement;
  coordEl: HTMLSpanElement;
}
/** What Edit Object and New Object open: a loaded object, a built-in type as an editable copy (with the elements that switch to it), or a new object of a class. */
export interface OpenOptions { familyId?: string; fromType?: string; swap?: string[]; cat?: string }
