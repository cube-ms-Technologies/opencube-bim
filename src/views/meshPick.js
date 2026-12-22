// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the 3D scene (./scene3d.js) uses to pick in a large mesh.
import * as THREE from 'three';
import { triangleBVH, rayTriangles } from './bvh.js';
                                             
                                                                              

// Picking a large mesh (a linked model, a big imported element): what Mesh.raycast gives,
// through an index of its triangles made the first time it is picked (views/bvh.js).
const _inv = new THREE.Matrix4(), _ray = new THREE.Ray(), _sphere = new THREE.Sphere();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
/** A mesh's triangles indexed (trianglesOf), and the array it was made from: its index, or its positions where it has none. */
                                             
const triIndex = new WeakMap                          (); // geometry -> { bvh, src }
export function trianglesOf(geo                , make = true)                              {
  const pa = geo.attributes.position, index = geo.index?.array || null;
  const src = index || pa.array; // made again when the element's triangles move to a new batch
  let ix = triIndex.get(geo);
  if ((!ix || ix.src !== src) && make) { ix = { bvh: triangleBVH(pa.array, 8, index), src }; triIndex.set(geo, ix); }
  return ix?.src === src ? ix : null;
}
export function indexedRaycast(            raycaster           , intersects       )       {
  const geo = this.geometry, pa = geo?.attributes?.position;
  if (!pa || this.material === undefined) return;
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  const bs = geo.boundingSphere;
  if (!bs) return;
  _sphere.copy(bs).applyMatrix4(this.matrixWorld);
  if (!raycaster.ray.intersectsSphere(_sphere)) return;
  _inv.copy(this.matrixWorld).invert();
  _ray.copy(raycaster.ray).applyMatrix4(_inv);
  const P = pa.array, I = geo.index?.array || null;
  const ix = trianglesOf(geo);
  if (!ix) return;
  const { origin: o, direction: d } = _ray;
  for (const [tri, t] of rayTriangles(ix.bvh, P, o.x, o.y, o.z, d.x, d.y, d.z, Infinity, I)) {
    const point = _ray.at(t, new THREE.Vector3()).applyMatrix4(this.matrixWorld);
    const distance = raycaster.ray.origin.distanceTo(point);
    if (distance < raycaster.near || distance > raycaster.far) continue;
    const a = I ? I[tri * 3] : tri * 3, b = I ? I[tri * 3 + 1] : tri * 3 + 1, c = I ? I[tri * 3 + 2] : tri * 3 + 2;
    _a.fromArray(P, a * 3); _b.fromArray(P, b * 3); _c.fromArray(P, c * 3);
    const normal = THREE.Triangle.getNormal(_a, _b, _c, new THREE.Vector3());
    intersects.push({ distance, point, object: this, face: { a, b, c, normal, materialIndex: 0 }, faceIndex: tri });
  }
}
