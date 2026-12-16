// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Imported PDFs in 3D views: the page as a picture on a thin sheet where it sits (flat on its
// storey, or standing upright), with its outline for hover and selection. Sections and elevations
// draw them as 2D pictures instead (./display.js), so the shared scene shows them in 3D views only.
import * as THREE from 'three';
import { pageEntry, picture } from './raster.js';
import { axes3d, pagePoint3d, pageCorners, placementKey } from './geom.js';
import type { ElementRec } from '../../src/plugin/model.js';
import type { PointLike } from '../../src/core/geom.js';
import type { StoreyHeights } from './geom.js';
import type { ProjectFiles } from './pdfjs.js';
import type { Edges, GroupOf, Mesh } from '../../src/plugin/views.js';

/** What the 3D sheet of a page reads of the project: its files and its storeys. */
type PageDoc = ProjectFiles & StoreyHeights;
/** A page's sheet in a 3D view: its group (the sheet's mesh and its outline), its mesh, the picture's material and the outline's. */
export interface PdfObject3d { group: GroupOf<Mesh | Edges>; meshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[]; mat: THREE.MeshBasicMaterial; edgeMat: THREE.LineBasicMaterial }

const LIFT = 1.5; // mm a flat page floats above its storey, clear of a slab top there

/** What the 3D sheet of a PDF depends on: when it changes the sheet is rebuilt. */
export function pdfSig(doc: PageDoc, el: ElementRec, dark: boolean) {
  if (el.show3d === false || !el.w || !el.h || !el.fileId || el.page == null) return 'off';
  const e = pageEntry(el.fileId, el.page, doc);
  return `${placementKey(doc, el)}|${e.ver}|${el.knock !== false}|${!!el.grey}|${dark}`;
}

/** { group, meshes, mat } for a PDF, or null when it is not shown in 3D. Positions are measured from
 *  the scene's origin (mm), as the scene's own buffers are. */
export function buildPdfObject(doc: PageDoc, el: ElementRec, dark: boolean, origin: PointLike = [0, 0, 0]): PdfObject3d | null {
  if (el.show3d === false || !el.w || !el.h || !el.fileId || el.page == null) return null;
  const e = pageEntry(el.fileId, el.page, doc);
  const A = axes3d(doc, el);
  if (!el.upright) A.o[2] += LIFT;
  const c = pageCorners(el).map((q) => pagePoint3d(A, q).map((v, i) => v - origin[i]));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(c.flat(), 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  const knock = el.knock !== false;
  const img = typeof document !== 'undefined' ? picture(e, { knock, grey: !!el.grey, invert: false }) : null;
  let mat: THREE.MeshBasicMaterial;
  if (img) {
    const tex = new THREE.CanvasTexture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: !knock, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  } else {
    mat = new THREE.MeshBasicMaterial({ color: dark ? 0x55606c : 0xe9edf1, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData = { id: el.id, pdf: true };
  mesh.renderOrder = 1;
  const ring = new THREE.BufferGeometry().setFromPoints([0, 1, 1, 2, 2, 3, 3, 0].map((i) => new THREE.Vector3(...c[i])));
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x8a96a3 });
  const edges = new THREE.LineSegments(ring, edgeMat);
  edges.userData = { id: el.id, pdf: true };
  const group = new THREE.Group() as GroupOf<Mesh | Edges>; // (it holds the mesh and the outline)
  group.userData.id = el.id;
  group.add(mesh, edges);
  return { group, meshes: [mesh], mat, edgeMat };
}

/** Before a 3D view renders: the PDF's opacity (its own, the view's Graphic Override, halftone) and its outline (the scene's options: selected, under the pointer, ghosted, and its outline's materials then). */
export function stylePdf(o: PdfObject3d, el: ElementRec, ov: { opacity?: number; halftone?: boolean } | null | undefined, { hl, hov, ghost, hlEdge, hoverEdge }: { hl: boolean; hov: boolean; ghost: boolean; hlEdge: THREE.Material; hoverEdge: THREE.Material }) {
  const mesh = o.meshes[0];
  const edges = o.group.children.find((c: { isLineSegments?: boolean }) => c.isLineSegments);
  let a = 1 - Math.min(100, Math.max(0, el.transparency || 0)) / 100;
  if (ov) a *= (ov.opacity ?? 1) * (ov.halftone ? 0.5 : 1);
  if (ghost) a *= 0.3;
  if (o.mat.map) { o.mat.opacity = a; o.mat.color.set(hl ? 0xb8d2ff : 0xffffff); }
  mesh.material = o.mat;
  mesh.visible = a > 0.01 || hl || hov;
  if (edges) {
    edges.visible = !!(hl || hov);
    if (hl) edges.material = hlEdge; else if (hov) edges.material = hoverEdge;
  }
}

export function disposePdf(o: PdfObject3d) {
  o.mat?.map?.dispose();
  o.mat?.dispose();
  o.edgeMat?.dispose();
}
