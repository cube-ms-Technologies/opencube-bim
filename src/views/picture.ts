// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A small picture of the open project: the whole model from one corner, on nothing, as the start screen shows a project
// (src/ui/pictures.js keeps them). It is drawn beside the views, from the meshes a 3D view has made already: a large
// project whose 3D view was never open has none, as making its meshes for this alone would hold the page up.
import * as THREE from 'three';
import { app } from '../ctx.js';
import { ctx2d } from '../ui/dom.js';
import { view3dCamera } from './paper.js';
import { sizeRenderer } from './scene3d.js';
import type { ViewRecord } from '../plugin-api/declared.js';
import type { TempHide } from './scene3dTypes.js';

const SMALL = 1500; // (elements: a project of this many or fewer is drawn whether a 3D view is open or not)
const FINER = 2; // (drawn larger and scaled down, so that its lines are thin)

/** The view it is seen as: the 3D view that is open, else the project's first where the project is a small one. */
function seenIn(): ViewRecord | null {
  for (const c of app.ui?.controllers.values() ?? []) if (c.view?.kind === '3d') return c.view as ViewRecord;
  if (app.doc.c.elements.size > SMALL) return null;
  return ([...app.doc.c.views.values()].find((v) => v.kind === '3d') as ViewRecord | undefined) ?? null;
}

/** Bring the camera in until the model fills the picture, but for a margin. */
function fit(cam: THREE.OrthographicCamera, box: THREE.Box3, aspect: number): void {
  const seen = new THREE.Box3(), p = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
    seen.expandByPoint(p.applyMatrix4(cam.matrixWorldInverse));
  }
  const mid = seen.getCenter(new THREE.Vector3()), size = seen.getSize(p);
  const half = Math.max(size.y, size.x / aspect, 0.5) * 0.52;
  Object.assign(cam, { left: mid.x - half * aspect, right: mid.x + half * aspect, bottom: mid.y - half, top: mid.y + half });
  cam.updateProjectionMatrix();
}

/** The open project's model as a picture of w by h pixels, or null where there is none to draw (yet). temp: what it is drawn without. */
export function projectPicture(w: number, h: number, temp: TempHide | null = null): HTMLCanvasElement | null {
  const { doc, regen, scene3d: sc } = app;
  const view = doc && seenIn();
  if (!view || sc.syncJob || sc.batchesLeft) return null; // (a view is making its meshes: later)
  const at = regen.modelBBox();
  const box = new THREE.Box3(new THREE.Vector3(at.minX, at.minY, at.minZ).divideScalar(1000), new THREE.Vector3(at.maxX, at.maxY, at.maxZ).divideScalar(1000));
  if (box.isEmpty() || !Number.isFinite(box.min.length() + box.max.length())) return null;
  sc.sync(doc, regen, view.detail || 'medium', { view, temp });
  if (!sc.objs.size) return null;
  const { cam, planes } = view3dCamera({ kind: '3d', view: { ...view, cam: null }, scale: null, w, h });
  const cut = view.sectionBox;
  if (cut) box.intersect(new THREE.Box3(new THREE.Vector3().fromArray(cut.min).divideScalar(1000), new THREE.Vector3().fromArray(cut.max).divideScalar(1000)));
  if (box.isEmpty()) return null;
  fit(cam, box, w / h);
  const r = sc.getRenderer(), ratio = r.getPixelRatio();
  try {
    sc.prepare(doc, view, { selection: new Set(), temp, style: view.style === 'wireframe' ? 'shaded' : view.style, view3d: true, batch: true });
    sizeRenderer(r, w * FINER, h * FINER, 1);
    r.setScissorTest(false);
    r.clippingPlanes = planes;
    r.setClearColor(0x000000, 0);
    sc.renderFrame(r, cam);
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const to = ctx2d(out);
    to.imageSmoothingQuality = 'high';
    to.drawImage(r.domElement, 0, 0, w, h);
    return out;
  } finally { r.setPixelRatio(ratio); }
}
