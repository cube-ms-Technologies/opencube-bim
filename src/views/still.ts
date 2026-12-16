// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The elements' objects in 3D views stay where they are (src/views/scene3d.js). Before every frame three.js walks
// the scene to bring each object's world matrix up to date (WebGLRenderer.render: scene.updateMatrixWorld()); with
// tens of thousands of elements, each a group of meshes and edges, that walk took most of three.js's time in a frame,
// though they are drawn from the merged batches. So the elements' groups hang from a Still group, which the walk
// does not go into: their matrices and world matrices are worked out when they are built (fix), and where one is
// shown somewhere else (a drag shows elements at their new place) by updateMatrix() then updateMatrixWorld(). A
// forced walk (the root or the scene moved: a new origin, a sun study's frame drawn moved back) still goes into them.
import * as THREE from 'three';

/** A group that the walk over the scene before a frame goes into only when forced: what is in it keeps its world matrices. */
export class Still extends THREE.Group {
  updateMatrixWorld(force?: boolean): void {
    if (force || this.matrixWorldNeedsUpdate) super.updateMatrixWorld(force);
  }
}

/** An element's group, once in its Still group: its matrix and its objects' worked out, and their world matrices. */
export function fix(group: THREE.Group): void {
  group.matrixAutoUpdate = false;
  group.updateMatrix();
  for (const c of group.children) {
    c.matrixAutoUpdate = false;
    c.updateMatrix(); // (an object placed by a matrix keeps it: place() set its position, turn and scale from it)
  }
  group.updateMatrixWorld(true);
}
