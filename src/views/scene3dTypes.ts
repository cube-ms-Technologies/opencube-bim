// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The types of the 3D scene (src/views/scene3d.ts): three.js's objects as it holds them, what an element's
// object in it is, what a frame is prepared with, and what picking gives. scene3d.ts exports them too.
import type * as THREE from 'three';
import type { override3d } from '../model/overrides.js';
import type { BVH, Numbers } from './bvh.js';
import type { Object3dDef, Part } from '../plugin-api/declared.js';
import type { Detail } from '../geometry/solids.js';

// three.js's objects as the scene holds them (types/vendor/three declares them). Code that looks at
// each object in turn (traverse, a group's children) tells what it is by three.js's flags (isMesh,
// isInstancedMesh, isLineSegments), as three.js does: these types say that an object has none of the
// flags of the other kinds, and that only a mesh or lines have a geometry and a material.
/** A three.js Mesh, or an InstancedMesh (one shape drawn at many places): isInstancedMesh says which. */
export type Mesh = (THREE.InstancedMesh & { isLineSegments?: undefined }) | (THREE.Mesh & { isInstancedMesh?: undefined; isLineSegments?: undefined });
/** An element's edges: three.js LineSegments. */
export type Edges = THREE.LineSegments & { isMesh?: undefined; isInstancedMesh?: undefined };
/** A three.js object of the scene: a mesh, edges, or another (a Group, a light), which has no geometry or material. */
export type Object3D = Mesh | Edges | (THREE.Object3D & { isMesh?: undefined; isInstancedMesh?: undefined; isLineSegments?: undefined; geometry?: undefined; material?: undefined });
/** A three.js Group. */
export type Group = THREE.Group;
/** A Group that holds only objects of one kind (its children). */
export interface GroupOf<T extends THREE.Object3D> extends THREE.Group { children: T[] }
/** A three.js Material. */
export type Material = THREE.Material;
/** A material the scene makes: every one has a colour (MeshBasicMaterial and MeshLambertMaterial for faces, LineBasicMaterial for edges). */
export type ColourMaterial = THREE.MeshBasicMaterial | THREE.MeshLambertMaterial | THREE.LineBasicMaterial;
/** A three.js BufferGeometry. */
export type BufferGeometry = THREE.BufferGeometry;
/** A three.js Box3. */
export type Box3 = THREE.Box3;
/** A three.js Vector3. */
export type Vector3 = THREE.Vector3;
/** A three.js camera: a PerspectiveCamera or an OrthographicCamera, as isPerspectiveCamera or isOrthographicCamera says. */
export type Camera = (THREE.PerspectiveCamera & { isOrthographicCamera?: undefined }) | (THREE.OrthographicCamera & { isPerspectiveCamera?: undefined });
/** A three.js WebGLRenderer. */
export type WebGLRenderer = THREE.WebGLRenderer;
/** A three.js Raycaster. */
export type Raycaster = THREE.Raycaster;

/** Triangle positions: the x, y, z of each corner, nine numbers a triangle, in millimetres. */
export type Positions = Float32Array | number[];

/** A part as a 3D view draws it (src/geometry/solids.js, planeExtras.js): its triangles, in one material. */
export interface Part3D extends Part {
  pos: Positions;
  /** One shape drawn at each placement (solids.register's `instanced`): 16 numbers each, column-major, world mm; pos is about the shape's own origin. */
  matrices?: Numbers;
  /** A linked model's triangles: [first triangle, element index] pairs (src/model/nested.js ownerAt). */
  owners?: Numbers;
}

/** The parts of an element at a detail level, as the parts cache keeps them (getParts). */
export interface PartsEntry { sig: unknown; parts: Part3D[]; bytes?: number; stamp?: number }

/** A shape placed by matrices, held once for every element that draws it (Scene3D.shape). */
export interface HeldShape {
  /** Its positions, what it is held by. */
  key: Positions;
  geo: BufferGeometry;
  /** Its crease edges, where the part gives them. */
  edges: BufferGeometry | null;
  /** How many of the elements' parts draw it. */
  refs: number;
  /** Large enough to be picked through an index of its triangles. */
  big: boolean;
}

/** An element as the scene holds it (Scene3D.objs): its group of meshes and edges, and what they were built from. */
export interface SceneObj {
  /** Its group: its meshes and edges (what a plugin builds holds what the plugin puts in it). */
  group: GroupOf<Mesh | Edges>;
  /** Its meshes (not its edges): what picking looks at. */
  meshes: Mesh[];
  /** The signature of what it was built from: its geometry's, or the one its plugin gives (views.object3d). */
  sig: unknown;
  detail?: Detail;
  cat: string;
  typeKey?: string;
  /** Whether its triangles are in the merged batches too. */
  batched?: boolean;
  /** Its meshes whose edges are not made yet: leaves and the like, drawn without them when shaded (Scene3D.addSoftEdges). */
  soft?: Mesh[];
  /** The shapes held for it, placed by matrices. */
  shapes?: HeldShape[];
  /** An object its plugin builds (views.object3d), with what the plugin's build returned. */
  own?: Object3dDef;
  /** Ghosted in this frame: drawn as faint glass, not picked. */
  ghost?: boolean;
}

/** What a view hides for the while (Hide / Isolate Temporarily): ids and classes hidden, or the only ones shown. */
export interface TempHide { hideIds?: Set<string>; hideCats?: Set<string>; isoIds?: Set<string>; isoCats?: Set<string> }

/** How far sync has got: done, or how many of the elements it has looked at. */
export type SyncState = { done: true } | { done: false; at: number; total: number };

/** A preview shown in place of an element being edited or drawn: what it is (its key), its parts, and whether it is tinted blue (a new element). */
export interface PreviewOpts { key: string; parts: Part[] | null | undefined; tint?: boolean }

/**
 * How prepare styles a frame (see prepare). Tools and plugins add their own (sceneOpts): every option
 * counts in what decides whether the elements are styled again.
 */
export interface PrepareOpts {
  /** 'shaded', 'consistent', 'hidden' or 'wireframe'; else the view's. */
  style?: string;
  selection?: Set<string>;
  temp?: TempHide | null;
  /** The dark theme's colours where the app shows it (not on sheets). */
  themed?: boolean;
  /** Drawn see-through (a host round what shows through it: CategoryDef.xrayHost). */
  xray?: Set<string> | null;
  /** Show the tiles laid over the model (views.overlay3d). */
  overlay3d?: boolean;
  /** A 3D view's softer edges. */
  view3d?: boolean;
  /** Drawn from the merged batches, building what changed in them for batchBudget ms a frame. */
  batch?: boolean;
  batchBudget?: number;
  /** Drawn from their own meshes (elements being dragged). */
  solo?: Set<string> | null;
  /** The element under the pointer, the element inside it (a linked model's), and the members of a model group under it. */
  hover?: string | null;
  hoverSub?: number | null;
  hoverIds?: Set<string> | null;
  preview?: PreviewOpts;
  /** Elements not drawn: the one edited in place, the ones a preview stands in for. */
  hideId?: string;
  hideIds?: Set<string> | null;
  /** Everything ghosted but keepId (or keepIds): editing in place, an issue reviewed. */
  ghost?: boolean;
  keepId?: string;
  keepIds?: Set<string>;
  /** Elements drawn in a colour of their own (an issue under review). */
  tints?: Map<string, string | number>;
  /** Lines only: no pictures (an imported PDF's). */
  linesOnly?: boolean;
  [opt: string]: unknown;
}

/** A Graphic Override as 3D views draw it (src/model/overrides.js override3d). */
export type Override3d = NonNullable<ReturnType<typeof override3d>>;

/** An element's look in a frame worked out once for all of them (prepare, styleEl). */
export interface StyleCtx { style: string; edges: boolean; softEdges: boolean; sel: Set<string>; themed: boolean; inkEdges: boolean; ink: ColourMaterial; batch: boolean; opts: PrepareOpts }

/** An element inside a placed link picked out (markLinked): the link element, the element in it, and why. */
export interface LinkMark { id: string; sub: number; kind: 'sel' | 'hover' }

/** The boxes of every element mesh (world metres, 6 numbers each), indexed (pickIndex): each mesh and its element's object, in the boxes'
 *  order; what was built since it was made, indexed beside it (more), and its objects as a set (known). */
export interface PickIndex { version: number; list: Mesh[]; objs: SceneObj[]; boxes: Float32Array; bvh: BVH; more?: PickIndex; known?: Set<SceneObj> }

/** What a ray meets on a mesh, as three.js's raycasting gives it (and indexedRaycast): in world metres. */
export interface Hit {
  distance: number;
  point: Vector3;
  object: Mesh;
  /** The triangle met: its corners, and its normal in the object's coordinates. */
  face?: { a: number; b: number; c: number; normal: Vector3; materialIndex: number } | null;
  /** The triangle's index (a mesh's hit always has one; three.js's declarations, for every kind of object, say it may not). */
  faceIndex: number;
}
