// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The fields of the project's records that the core, or more than one plugin, reads: their types, so
// that tsc checks what is read and written (src/model/doc.js's Rec types any other field as unknown).
// A field a single plugin reads is declared by that plugin, as an addition to these interfaces:
//
//   declare module '../../src/model/fields.js' {
//     interface ElementFields { kioskCount?: number }
//   }
//
// Each field is optional: a record has the fields of its class, its kind or its plugin, not all of them.
// A field its class always has may still be missing from a damaged file: code that reads an element's ends
// or its point asks hasEnds(el) or hasPoint(el) first (below), and a function that needs them takes the
// element as Linear<...> or Placed<...>, so that its callers ask.
// A name has one type whatever the class: where classes keep different values under one name (a duct's
// d is its diameter, a roof by profile's d its direction), it is typed as all of them, and each class's
// code says which it reads (el.d as number). A plugin cannot give a name declared here another type.
// Lengths are in millimetres, angles in radians, points in plan [x, y] or in space [x, y, z].
import type { Vec2 } from '../core/geom.js';
import type { Layer, WallLocation } from '../geometry/regen.js';
import type { Detail } from '../geometry/solids.js';
import type { GroupDef } from './groups.js';
import type { Override, ViewFilter } from './overrides.js';
import type { SavedCam } from '../views/view3d.js';
import type { StdKind } from './viewLinks.js';
import type { PluginStamp } from './doc.js';

/** What a view overrides for a class: an override, and false visible when the class is not shown. */
export interface CatOverride extends Override { visible?: boolean }
/** A reference of a dimension: an element's (id) face, edge or point (k), at p; where it was (p0), and an offset (o). */
export interface DimRef { id?: string; k?: string; p: readonly number[]; p0?: readonly number[]; o?: readonly number[] }
/** A leader of a note, a tag or a keynote: where its arrow ends and where it bends, from the element's point. */
export interface Leader { end?: Vec2; elbow?: Vec2 }

/** The fields of an element (src/model/doc.js, ElementRec) that are not its class's alone. */
export interface ElementFields {
  // ---- where it is
  /** The two ends of an element drawn as a line (a wall, a beam, a grid, a dimension). */
  a?: Vec2;
  b?: Vec2;
  /** The point an element placed at one point stands at. */
  p?: Vec2;
  /** An outline (a floor, a roof, a room, a region), and the holes in it. */
  boundary?: Vec2[];
  holes?: Vec2[][];
  /** A sketched path, or a list of points, of the classes drawn as one. */
  path?: Vec2[];
  pts?: Vec2[];
  /** A shaped floor's points, each [x, y, z]. */
  spts?: number[][];
  /** A curved segment's bulge (0: straight). */
  bulge?: number;
  /** Turned about its point, in radians; mirrored; flipped. */
  rot?: number;
  mirrored?: boolean;
  flip?: boolean;
  flipHand?: boolean;
  flipFacing?: boolean;
  /** A wall's location line: which of its faces or layers its line runs along. */
  loc?: WallLocation;
  /** An offset from its line or its point; an offset at each end. */
  offset?: number;
  offA?: number;
  offB?: number;
  /** An offset of a tag or a text from where it would be. */
  off?: number[];
  /** The runs of a stair or a ramp, each from a to b. */
  runs?: { a: readonly number[]; b: readonly number[] }[];
  /** An imported mesh (a triangle soup, in millimetres: a Float32Array as imported, a list as saved) and where it is placed. */
  mesh?: { pos?: ArrayLike<number> };
  place?: { t: number[]; r: number };
  /** A move of an element of a class whose plugin is not loaded, to make when it is (src/model/foreign.js). */
  pendingTransform?: number[];
  needsRegen?: boolean;
  // ---- its storeys and heights
  baseLevel?: string;
  topLevel?: string | null;
  upperLevel?: string;
  levelB?: string;
  baseOffset?: number;
  topOffset?: number;
  limitOffset?: number;
  attachTop?: string;
  attachBase?: string;
  /** Heights, widths, depths and thicknesses of the classes that give them on the element. */
  t?: number;
  w?: number;
  h?: number;
  /** A depth (a roof's slope arrow gives a point here, a duct its diameter). */
  d?: number | number[];
  D?: number[];
  height?: number;
  width?: number;
  depth?: number;
  sill?: number;
  elevation?: number;
  z0?: number;
  z1?: number;
  slope?: number;
  slopes?: (number | null)[] | null;
  /** A storey (an element of the class 'level') that is a building storey. */
  story?: boolean;
  // ---- what it is
  name?: string;
  mark?: string;
  number?: string;
  title?: string;
  text?: string;
  comments?: string;
  fireRating?: string;
  category?: string;
  kind?: string;
  usage?: string;
  system?: string;
  ifcClass?: string;
  ifcGuid?: string;
  /** The group it is in, and whether it is pinned. */
  groupId?: string;
  pinned?: boolean;
  structural?: boolean;
  roomBounding?: boolean;
  /** Its material, as the classes that give it on the element name it. */
  mat?: string;
  material?: string;
  // ---- how it is drawn
  color?: string;
  fill?: string;
  lineStyle?: string;
  /** A line's pen and pattern, as older projects gave them. */
  weight?: string;
  dash?: string;
  scale?: number;
  spin?: number;
  align?: string;
  /** A side: a railing's ('left', 'right'), a roof by profile's build-up; an example kiosk's is its size (a number). */
  side?: string | number;
  keynote?: string;
  bubbleA?: boolean;
  bubbleB?: boolean;
  closed?: boolean;
  /** A colour fill legend's options. */
  showCount?: boolean;
  showArea?: boolean;
  allStoreys?: boolean;
  // ---- what it refers to
  fileId?: string;
  target?: string;
  source?: string;
  gk?: string;
  /** A stair or ramp drawn in part (a preview). */
  partial?: boolean;
  /** A spot elevation's reading of a height rather than a coordinate. */
  elev?: boolean;
  /** A flow (in a duct or a pipe). */
  flow?: number;
  /** Dimension locks, by the index of the reference they hold. */
  locks?: { [at: number]: unknown };
  /** What a copy carries to be pasted with it (a class's own, src/ui/commands.js). */
  carried?: unknown;
  /** What a dimension measures between, and the leaders of a note, a tag or a keynote. */
  refs?: DimRef[];
  leaders?: Leader[];
  /** Properties of the element's own, by name. */
  props?: { [prop: string]: unknown };
  /** An element profile edited in elevation (a wall's): its length and outline. */
  profile?: { L: number; outer: number[][]; holes: number[][][] };
}

/** A view's own settings, kept while Temporary Settings are on, to put back (src/model/viewLinks.js). */
export interface TempKeep extends Partial<Omit<ViewFields, 'tempKeep'>> { [field: string]: unknown }

/** The fields of a view (src/model/doc.js, ViewRec) that are not its kind's alone. */
export interface ViewFields {
  /** The storey a plan shows, and a plan's sub-kind ('floor', 'ceiling', 'structural', ...). */
  levelId?: string;
  sub?: string;
  /** The view it is a dependent or a detail of, and the View Standard it follows. */
  partOf?: string;
  parentId?: string;
  callout?: boolean;
  calloutBubble?: number[];
  standard?: string;
  /** Temporary settings: the View Standard they stand in for, and the settings kept to put back. */
  tempStd?: string;
  tempKeep?: TempKeep | null;
  /** Its clip zone (an element of the class 'clipZone'). */
  clipZone?: string;
  scale?: number;
  detail?: Detail;
  style?: string;
  discipline?: string;
  colorScheme?: string;
  /** A section's or an elevation's line, from a to b, and whether it is an elevation. */
  a?: number[] | null;
  b?: number[] | null;
  elevation?: boolean;
  depth?: number;
  dirName?: string;
  auto?: boolean;
  /** Its crop, and whether it is on and shown. */
  crop?: { minX: number; minY: number; maxX: number; maxY: number } | null;
  cropOn?: boolean;
  cropVisible?: boolean;
  /** A plan's cut range. */
  range?: { top: number | null; cut: number; bottom: number; depth: number };
  zMin?: number | null;
  zMax?: number | null;
  /** A 3D view's section box, camera and perspective. */
  sectionBox?: { min: number[]; max: number[] } | null;
  cam?: SavedCam | null;
  persp?: boolean;
  /** What it shows: by class, by element, what is hidden in it, and its filters. */
  vg?: { [cat: string]: CatOverride };
  elOverrides?: { [id: string]: Override } | null;
  hidden?: string[];
  vgFilters?: ViewFilter[];
  coarseFill?: boolean;
  edges?: boolean;
  underlay?: string | null;
  drawLevel?: string;
  gridsAt?: string;
  /** A sheet's number; a drafting view's text. */
  number?: string;
  content?: string;
  onSheet?: boolean;
  /** A schedule's class, fields, sorting, grouping, filters and totals. */
  cat?: string;
  fields?: string[];
  sort?: { key: string; desc: boolean }[];
  groupBy?: string | null;
  filters?: { key: string; op: string; value?: unknown }[];
  totals?: boolean;
  itemize?: boolean;
  /** A View Standard: the kind of view it is for, and what it carries to them. */
  forKind?: StdKind;
  carries?: string[];
}

/** The fields of a type (src/model/doc.js, TypeRec) that are not its class's alone. */
export interface TypeFields {
  familyId?: string;
  /** The keynote its elements' keynote tags show. */
  keynote?: string;
  lib?: string;
  kind?: string;
  cls?: string;
  typeMark?: string;
  function?: string;
  fireRating?: string;
  cost?: number;
  mat?: string;
  color?: string;
  /** Sizes of the classes whose types give them. */
  w?: number;
  d?: number;
  h?: number;
  width?: number;
  thk?: number;
  offset?: number;
  sill?: number;
  flow?: number;
  /** Its profile's shape (a beam's 'I', 'C', ...). */
  shape?: string;
  form?: string;
  structural?: boolean;
  frameMat?: string;
  leafMat?: string;
  topRailProfile?: string;
  /** Its layers, outside to inside (walls, floors, roofs, ceilings). */
  layers?: Layer[];
  /** A group type's definition: its members, as placed (src/model/groups.js). */
  def?: GroupDef;
}

/** The fields of a material (src/model/doc.js, MaterialRec). */
export interface MaterialFields {
  /** Its colour, its cut pattern, its class (concrete, steel, ...) and its transparency (0 to 1). */
  color?: string;
  cut?: string;
  cls?: string;
  transparency?: number;
  /** false: drawn without edges in a shaded 3D view (leaves, which would be all edges); drawings, Hidden Line and Wireframe keep them. */
  edges?: false;
  /** The keynote its elements' keynote tags show. */
  keynote?: string;
}

/** The fields of a meta record (src/model/doc.js) that the core reads: an item of a list, and the plugins a file was written with. */
export interface MetaFields {
  /** An item of a list kept one item per record (./records.js): its own id, and its place. */
  item?: string;
  order?: number;
  /** The plugins record: which plugins wrote the file, at which version, and the plugin of each class. */
  by?: { [pluginId: string]: PluginStamp };
  classes?: { [cat: string]: string };
}

/** The fields of an imported file's record: none the core reads (a plugin that imports files declares its own). */
// biome-ignore lint/suspicious/noEmptyInterface: empty on purpose, for plugins that import files to add their fields to (declaration merging)
export interface FileFields {}

/** The fields of an object definition (a family) that the core reads. */
export interface FamilyFields {
  name?: string;
  /** The class its elements are of, and (a library object's) its class label, or (an in-place object's) its class key. */
  cat?: string;
  category?: string;
  inplace?: boolean;
  /** Its properties: each { name, group, ... } (plugins/families-runtime/). */
  params?: unknown;
}

/** A record drawn as a line whose two ends are there (an element, a section view): what hasEnds(e) says of e. */
export type Linear<E extends object> = E & { a: Vec2; b: Vec2 };
/** An element placed at one point whose point is there: what hasPoint(e) says of e. */
export type Placed<E extends object> = E & { p: Vec2 };

const isPoint = (v: unknown): v is Vec2 => {
  if (!Array.isArray(v)) return false;
  const xy: unknown[] = v;
  return typeof xy[0] === 'number' && typeof xy[1] === 'number';
};
/** Whether an element has its two ends, a and b (a wall, a beam, a grid, a dimension): one from a damaged file may not. */
export const hasEnds = <E extends { a?: unknown; b?: unknown }>(e: E): e is Linear<E> => isPoint(e.a) && isPoint(e.b);
/** Whether an element has its point, p (a column, a component, a tag): one from a damaged file may not. */
export const hasPoint = <E extends { p?: unknown }>(e: E): e is Placed<E> => isPoint(e.p);
