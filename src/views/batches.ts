// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Merged draw batches for the 3D views. A model imported from IFC is tens of thousands of
// elements, each a mesh and its edges: drawn one by one that is tens of thousands of draw calls a
// frame, which is what made zooming, panning and orbiting large models lag. Here the triangles of
// the elements that share a material are copied into a few large buffers ("chunks", of about
// 60 000 triangles each), and all their edges into a few more, so the whole model draws in a few
// hundred calls.
//
// The elements keep their own meshes (Scene3D.objs): picking, bounding boxes, sections, sheets
// and prints use them as before, and an element in a state of its own (selected, under the
// pointer, overridden, ghosted, see-through, tinted, hidden) is drawn from its own mesh while its
// copy in the batch is switched off. Switching is a per-vertex flag (batchHide) that moves the
// vertex out of view in the vertex shader, so it costs a few bytes of upload, not a rebuild.
// The triangles are held once: each element's corners are welded into shared vertices (a box's
// 36 corners are 8 vertices) in its chunk's buffers, and the element's own mesh draws the same
// vertex buffer through its own part of the chunk's index. Faces are lit flat (their normal
// from the screen-space slope, materials with flatShading), so no normals are stored at all.
//
// Inside a chunk the elements are ordered largest first: while the camera moves, a large model
// can draw only the elements bigger than a few pixels (drawRange over the first ones).
import * as THREE from 'three';
import { weld } from './bvh.js';
import type { Box3, Edges, Group, Material, Mesh } from './scene3d.js';
import { entryIn } from '../core/lists.js';

/** An element's mesh (or its edges) drawn from a batch (Batches.add). */
export interface Member {
  /** The element's own mesh or edges. */
  obj: Mesh | Edges;
  /** The element. */
  id: string;
  /** Its batch: 'm|<material>' for faces, 'e' for edges, 'e|soft' for those of materials drawn without them when shaded. */
  key: string;
  /** Its geometry's box (mm, from the scene's origin). */
  box: Box3;
  /** The length of the box's diagonal (mm): chunks hold their members largest first. */
  size: number;
  /** 1 while it is drawn from its own mesh (its copy in the batch switched off), 0 while from the batch. */
  hide: number;
  /** The chunk it is in, null until update places it. */
  chunk: Chunk | null;
  /** Its corners as made: its share of the chunk. */
  count: number;
  /** Its vertices in the chunk: the first (hs) and how many (hc), what its batchHide flags cover. */
  hs: number;
  hc: number;
  /** Whether its corners are welded into its chunk's vertices (faces): wpos and widx are its part of them. */
  welded: boolean;
  wpos?: Float32Array;
  widx?: Uint32Array;
}

/** A chunk of a batch: some of its members' triangles (or edges) in one buffer, drawn by one object. */
export interface Chunk {
  key: string;
  kind: 'mesh' | 'line';
  members: Set<Member>;
  /** Corners held (the members' counts). */
  verts: number;
  /** The Mesh or LineSegments that draws it, null until built. */
  obj: THREE.Mesh | THREE.LineSegments | null;
  /** Its members, largest first (as built). */
  order: Member[];
  // set by build:
  /** Where each member's part of the index (faces) or of the positions (edges) ends, in that order. */
  ends: Uint32Array;
  /** Each member's size, in that order. */
  sizes: Float32Array;
  /** Indices (faces) or corners (edges) to draw them all. */
  count: number;
  /** batchHide flags changed since the last frame: [first, count, ...]. */
  ranges: number[];
  /** Too many flags changed for ranges: the whole buffer goes up. */
  all: boolean;
}

/** How the batches draw a frame (Batches.style): which show, the faces' material by material id, the edges' material, and the smallest element drawn (mm). */
export interface BatchStyle { meshes: boolean; edges: boolean; softEdges: boolean; mat(matId: string): Material; edgeMat: Material; minSize?: number }

export const CHUNK_VERTS = 180000; // 60 000 triangles, or 90 000 edges

// A copy of a material that leaves out vertices flagged by the batchHide attribute.
const patched = new WeakMap<Material, Material>();
export function batchMaterial(base: Material): Material {
  let m = patched.get(base);
  if (m) return m;
  m = base.clone();
  m.onBeforeCompile = (shader: { vertexShader: string }) => {
    shader.vertexShader = `attribute float batchHide;\n${shader.vertexShader.replace(/\}\s*$/, '  if (batchHide > 0.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);\n}\n')}`;
  };
  m.customProgramCacheKey = () => 'batchHide';
  patched.set(base, m);
  return m;
}
export function disposeBatchMaterial(base: Material): void {
  const m = patched.get(base);
  if (m) { m.dispose(); patched.delete(base); }
}
let depthMat: Material | null = null;
// Shadows in a sun study: the batches cast them without the elements switched off.
function batchDepthMaterial(): Material {
  depthMat ||= batchMaterial(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }));
  return depthMat;
}

// Elements in an order that keeps neighbours together (a coarse grid walked row by row in each
// layer), so a chunk covers one part of the building and can be left out when off screen.
function spatialOrder(members: Member[]): Member[] {
  if (members.length < 2) return members;
  const box = new THREE.Box3();
  for (const m of members) box.union(m.box);
  const size = box.getSize(new THREE.Vector3());
  const cells = Math.max(1, Math.round(Math.cbrt(members.length / 400)));
  const cell = (v: number, lo: number, s: number) => Math.min(cells - 1, Math.floor(((v - lo) / (s || 1)) * cells));
  const key = (m: Member): number => {
    const c = m.box.getCenter(new THREE.Vector3());
    return (cell(c.z, box.min.z, size.z) * cells + cell(c.y, box.min.y, size.y)) * cells + cell(c.x, box.min.x, size.x);
  };
  return members.map((m): [number, Member] => [key(m), m]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}

export class Batches {
  /** Each batch's chunks, by key: 'm|<material>' for faces, 'e' for edges. */
  declare chunks: Map<string, Chunk[]>;
  /** Chunks to build again. */
  declare dirty: Set<Chunk>;
  /** The members, by their mesh (or edges). */
  declare members: Map<Mesh | Edges, Member>;
  /** Members not yet in a chunk, by batch. */
  declare pending: Map<string, Member[]>;
  /** What the chunks' objects hang from. */
  declare root: Group;
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'batches';
    this.root.matrixAutoUpdate = false;
    this.chunks = new Map(); // key -> [chunk]: 'm|<material>' for faces, 'e' for edges
    this.members = new Map(); // element mesh or edges -> member { obj, id, key, box, size, hide, chunk, count, hs, hc, welded }
    this.pending = new Map(); // key -> [member] not yet in a chunk
    this.dirty = new Set();
  }

  // An element mesh (or its edges) to draw from a batch. key: which batch ('m|<material>' or 'e').
  add(obj: Mesh | Edges, id: string, key: string): void {
    const g = obj.geometry;
    if (!g?.attributes?.position || this.members.has(obj)) return;
    if (!g.boundingBox) g.computeBoundingBox();
    const box = g.boundingBox;
    if (!box) return;
    // count: corners as made (the chunk's share); hs, hc: its vertices in the chunk (batchHide)
    const m: Member = { obj, id, key, box, size: box.getSize(new THREE.Vector3()).length(), hide: 1, chunk: null, count: g.attributes.position.count, hs: 0, hc: 0, welded: false };
    this.members.set(obj, m);
    entryIn(this.pending, key, () => []).push(m);
  }

  remove(obj: Mesh | Edges): void {
    const m = this.members.get(obj);
    if (!m) return;
    this.members.delete(obj);
    // its mesh is about to be disposed: it lets go of the chunk's vertex buffer first
    if (m.welded) obj.geometry.deleteAttribute('position');
    if (m.chunk) { m.chunk.members.delete(m); this.dirty.add(m.chunk); } else {
      const p = this.pending.get(m.key);
      const i = p ? p.indexOf(m) : -1;
      if (p && i >= 0) p.splice(i, 1);
    }
  }

  has(obj: Mesh | Edges): boolean { return this.members.has(obj); }

  // Place new members in chunks and rebuild the chunks that changed.
  // budget (ms): build the chunks that changed until it is spent (a large project's first 3D view
  // then shows a chunk at a time, the page answering in between). -> true while chunks are left.
  update({ budget = Infinity }: { budget?: number } = {}): boolean {
    for (const [key, list] of this.pending) {
      if (!list.length) continue;
      const chunks = entryIn(this.chunks, key, () => []);
      for (const m of spatialOrder(list)) {
        let c = chunks[chunks.length - 1];
        if (!c || c.verts + m.count > CHUNK_VERTS) {
          c = { key, kind: key[0] === 'e' ? 'line' : 'mesh', members: new Set(), verts: 0, obj: null, order: [] } as Partial<Chunk> as Chunk;
          chunks.push(c);
        }
        c.members.add(m);
        c.verts += m.count;
        m.chunk = c;
        this.dirty.add(c);
      }
    }
    this.pending.clear();
    if (!this.dirty.size) return false;
    const t0 = performance.now();
    for (const c of this.dirty) {
      this.build(c);
      this.dirty.delete(c);
      if (performance.now() - t0 > budget) break;
    }
    return this.dirty.size > 0;
  }

  /** Chunks still to build (after update with a budget). */
  left(): number { return this.dirty.size; }
  total(): number { let n = 0; for (const list of this.chunks.values()) n += list.length; return n; }

  build(c: Chunk): void {
    const old = c.obj;
    c.obj = null;
    const list = [...c.members].sort((a, b) => b.size - a.size);
    c.order = list;
    c.verts = list.reduce((n, m) => n + m.count, 0);
    if (!list.length) {
      const all = this.chunks.get(c.key), at = all ? all.indexOf(c) : -1;
      if (all && at >= 0) all.splice(at, 1);
      if (old) { this.root.remove(old); old.geometry.dispose(); }
      return;
    }
    c.ends = new Uint32Array(list.length);
    c.sizes = Float32Array.from(list, (m) => m.size);
    const box = new THREE.Box3();
    for (const m of list) box.union(m.box);
    const geo = new THREE.BufferGeometry();
    if (c.kind === 'mesh') {
      // each element's corners welded into vertices (or, already welded, its part of the old chunk)
      const src = list.map((m) => {
        if (m.welded && m.wpos && m.widx) return { pos: m.wpos, idx: m.widx, base: m.hs };
        const pa = m.obj.geometry.attributes.position;
        const w = weld(pa.array instanceof Float32Array ? pa.array : Float32Array.from(pa.array), pa.count);
        return { pos: w.pos, idx: w.index, base: 0 };
      });
      let V = 0, I = 0;
      for (const x of src) { V += x.pos.length / 3; I += x.idx.length; }
      const pos = new Float32Array(V * 3), idx = new Uint32Array(I), hide = new Uint8Array(V);
      const P = new THREE.BufferAttribute(pos, 3);
      let v = 0, i = 0;
      list.forEach((m, k) => {
        const x = src[k], vc = x.pos.length / 3, ic = x.idx.length;
        pos.set(x.pos, v * 3);
        for (let j = 0; j < ic; j++) idx[i + j] = x.idx[j] - x.base + v;
        hide.fill(m.hide, v, v + vc);
        m.hs = v; m.hc = vc;
        m.wpos = pos.subarray(v * 3, (v + vc) * 3);
        m.widx = idx.subarray(i, i + ic);
        m.welded = true;
        // the element's own mesh: the chunk's vertices, through its own part of the index
        const g = m.obj.geometry;
        g.setIndex(new THREE.BufferAttribute(m.widx, 1));
        g.setAttribute('position', P);
        g.deleteAttribute('normal');
        g.boundingBox = m.box;
        g.boundingSphere = m.box.getBoundingSphere(new THREE.Sphere());
        v += vc; i += ic;
        c.ends[k] = i;
      });
      geo.setAttribute('position', P);
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.setAttribute('batchHide', new THREE.BufferAttribute(hide, 1));
      c.count = I;
    } else {
      let n = 0;
      for (const m of list) n += m.obj.geometry.attributes.position.count;
      const pos = new Float32Array(n * 3), hide = new Uint8Array(n);
      let o = 0;
      list.forEach((m, k) => {
        const pa = m.obj.geometry.attributes.position as THREE.BufferAttribute, cnt = pa.count; // (edges hold a buffer of their own: edgeGeometry in scene3d.js)
        pos.set(pa.array.subarray(0, cnt * 3), o * 3);
        pa.array = pos.subarray(o * 3, (o + cnt) * 3); // the element's own edges read the chunk's copy
        hide.fill(m.hide, o, o + cnt);
        m.hs = o; m.hc = cnt;
        o += cnt;
        c.ends[k] = o;
      });
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('batchHide', new THREE.BufferAttribute(hide, 1));
      c.count = n;
    }
    geo.boundingBox = box;
    geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const obj = c.kind === 'mesh' ? new THREE.Mesh(geo) : new THREE.LineSegments(geo);
    obj.matrixAutoUpdate = false;
    obj.updateMatrix(); // placed under the scene's millimetre root on the next frame
    obj.userData = { batch: true };
    if (c.kind === 'mesh') {
      obj.castShadow = obj.receiveShadow = c.key !== 'm|m-envelope';
      obj.customDepthMaterial = batchDepthMaterial();
    }
    obj.visible = false;
    c.obj = obj;
    c.ranges = [];
    c.all = false;
    this.root.add(obj);
    // the old chunk's buffers go once its elements draw from the new one
    if (old) { this.root.remove(old); old.geometry.dispose(); }
  }

  // Draw an element's copy in its batch (hidden false) or leave it to its own mesh (true).
  setHidden(obj: Mesh | Edges, hidden: boolean): void {
    const m = this.members.get(obj);
    const h = hidden ? 1 : 0;
    if (!m || m.hide === h) return;
    m.hide = h;
    const c = m.chunk;
    if (!c?.obj || this.dirty.has(c)) return;
    c.obj.geometry.attributes.batchHide.array.fill(h, m.hs, m.hs + m.hc);
    if (c.all) return; // sent before the next frame (style): these ranges, or all of it when many
    if (c.ranges.length < 128) c.ranges.push(m.hs, m.hc); else c.all = true;
  }

  // Before a frame: which batches show and with what material. mat(key) -> the faces' material.
  style({ meshes, edges, softEdges, mat, edgeMat, minSize = 0 }: BatchStyle): void {
    for (const [key, list] of this.chunks) {
      for (const c of list) {
        if (!c.obj) continue;
        const on = c.kind === 'mesh' ? meshes : edges && (softEdges || key === 'e');
        c.obj.visible = !!on;
        // flags changed since the last frame: those ranges, or the whole buffer when many changed
        if (c.all || c.ranges.length) {
          const a = c.obj.geometry.attributes.batchHide as THREE.BufferAttribute; // (as build made it)
          a.clearUpdateRanges();
          if (!c.all) for (let i = 0; i < c.ranges.length; i += 2) a.addUpdateRange(c.ranges[i], c.ranges[i + 1]);
          a.needsUpdate = true;
          c.ranges = [];
          c.all = false;
        }
        if (!on) continue;
        c.obj.material = batchMaterial(c.kind === 'mesh' ? mat(key.slice(2)) : edgeMat);
        // while the camera moves: only the elements of at least minSize (largest first)
        let end = c.count;
        if (minSize > 0) {
          let lo = 0, hi = c.sizes.length; // first index smaller than minSize
          while (lo < hi) { const mid = (lo + hi) >> 1; if (c.sizes[mid] >= minSize) lo = mid + 1; else hi = mid; }
          end = lo ? c.ends[lo - 1] : 0;
        }
        c.obj.geometry.setDrawRange(0, end);
      }
    }
  }

  hideAll(): void { for (const list of this.chunks.values()) for (const c of list) if (c.obj) c.obj.visible = false; }

  // Every chunk let go of at once, its buffers with it (on the GPU too): what a closed project's
  // elements were merged into is not kept until the next frame builds the chunks again.
  clear(): void {
    for (const list of this.chunks.values()) for (const c of list) if (c.obj) { this.root.remove(c.obj); c.obj.geometry.dispose(); }
    this.chunks.clear();
    this.members.clear();
    this.pending.clear();
    this.dirty.clear();
  }

  // Counts, for tests and the performance check.
  stats(): { chunks: number; verts: number; members: number } {
    let chunks = 0, verts = 0, members = this.members.size;
    for (const list of this.chunks.values()) for (const c of list) { chunks++; verts += c.verts; }
    return { chunks, verts, members };
  }
}
