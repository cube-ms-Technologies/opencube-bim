// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The shapes the IFC import reads a file into and is driven by (./ifcImport.js gives the public ones out).
import type { Arc, Vec2, Vec3 } from '../../src/plugin/geometry.js';
import type { Frame } from '../../src/plugin/io.js';
import type { ElementRec } from '../../src/plugin/model.js';
import type * as WebIFC from '../../vendor/web-ifc/web-ifc-api.js';
import type { WebIfc, WebIfcApi } from './webIfc.js';
import type { Importer } from './ifcImport.js';

/** The colour of a mesh's geometry: red, green, blue and opacity, from 0 to 1. */
export type MeshColor = WebIFC.Color;
/** A mesh as web-ifc gives it: the product it is of, and its geometries, each with its placement (a 4 x 4 matrix, by column) and colour. */
export type FlatMesh = WebIFC.FlatMesh;
/** An entity of the file as web-ifc reads it: its type code, its id, and its attributes by their IFC names (a value, a reference or a list of them). */
// biome-ignore lint/suspicious/noExplicitAny: web-ifc does not type an entity's attributes; each reader knows the IFC class it reads
export type IfcEntity = { type: number; expressID?: number; [attribute: string]: any };
/** An attribute's value as web-ifc reads it: a value, a reference, or a list of them (web-ifc's are not typed). */
// biome-ignore lint/suspicious/noExplicitAny: web-ifc does not type attribute values (see IfcEntity)
export type IfcAttr = any;
/** An entity's id (express id); null or undefined where a reference is missing. */
export type Id = number | null | undefined;
/**
 * A profile in its own plane (mm): its outline and holes, the frame it is placed in, its kind and the sizes
 * of its kind: a rectangle (x by y; hss: hollow, of wall t), a circle (diameter d), an I (overall width bf
 * and depth d, web tw, flanges tf), or any other outline.
 */
export type Profile = { outer: Vec2[]; holes: Vec2[][]; pos: Frame } & (
  | { kind: 'rect' | 'hss'; x: number; y: number; t: number }
  | { kind: 'round'; d: number }
  | { kind: 'I'; bf: number; d: number; tw: number; tf: number; x: number; y: number }
  | { kind: 'poly' }
);
/** An extruded solid: its frame, its direction in the world and depth, its profile and the world point of a profile point, the solids cut from it, and the frame it was found in. */
export interface Extrusion { F: Frame; dirW: Vec3; depth: number; prof: Profile; toW(q: Vec2): Vec3; cuts: IfcEntity[]; frame: Frame }
/** A property set of an entity: its name and its values by property name. */
export interface PropertySet { name: string; props: { [prop: string]: unknown } }
/** How a material looks, as a file says it: its class, colour (#rrggbb) and transparency (0 to 1). */
export interface MaterialLook { cls?: string; color?: string; transparency?: number }
/** A layer of a wall's or a slab's type as the import reads it: its material, thickness and function, and whether it is the core. */
export interface ImportLayer { mat: string; thk: number; fn: string; name?: string; core?: boolean }
/** What a wall read in keeps for the doors and windows in it (plugins/arch-walls/ifcRead.js). */
export interface WallInfo { el: ElementRec; A: Vec2; d: Vec2; arc: Arc | null; rc: number; Lc: number; z0: number; z1: number }
/** Progress: what the import is doing (a phase, or the key of a reader), and how far it has got. */
export interface Progress { phase: string; done: number; total: number }
/** How an import runs (importIFC). */
export interface ImportOptions {
  /** 'native' (the readers the classes register) or 'reference' (everything as imported geometry). */
  mode?: 'native' | 'reference';
  onProgress?(p: Progress): void;
  /** false: no plan views for the storeys it makes (whoever takes the records makes them). */
  views?: boolean;
  /** The products to read (the others are in the project already). */
  only?: Set<Id> | null;
  /** How near a storey's elevation must be to a level's to be taken as that level (mm). */
  levelMatchTol?: number;
  /** The file's size in bytes (importIFC gives it to the Importer). */
  size?: number;
  /** web-ifc, given (under Node). */
  api?: WebIfcApi;
  W?: WebIfc;
}
/** What an import made: of each kind, the warnings, the storeys it made, how long it took and the file's schema. */
export interface ImportResult { created: { [kind: string]: number }; warnings: string[]; levels: number; newLevels: string[]; ms?: number; schema?: string }
/** A reader of IFC classes (ifc.import.register): what reads each product of its classes, or what reads what it finds itself. */
export type ReaderEntry = { key: string; i: number; order: number } & (
  | { classes: string[]; read(importer: Importer, id: number): unknown; run?: undefined }
  | { classes?: undefined; run(importer: Importer, done: Set<number>): void }
);
/** A worker's globals, where FileReaderSync is. */
export type WorkerGlobals = typeof globalThis & { FileReaderSync?: new () => { readAsArrayBuffer(blob: Blob): ArrayBuffer } };
