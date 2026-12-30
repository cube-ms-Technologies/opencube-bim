// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// How the 3D view answers the pointer, the wheel and the keys (src/views/view3d.js binds it once, when it
// is made): orbit, pan and zoom, the navigation cube, picking and window selection, the grips, drawing with
// a tool on the working plane, and the clipping box.
import * as THREE from 'three';
import { app, shell } from '../ctx.js';
import { dragWallEnd } from '../tools/select.js';
import { moveElements } from '../model/ops.js';
import { CanvasView } from './canvasView.js';
import * as G from '../core/geom.js';
import { subRef } from '../model/nested.js';
import { lockedMembers, boxUnits, isPinned } from '../model/groups.js';
import { hostOf } from '../model/hosts.js';
import { selectable } from '../ui/selectable.js';
import { dragMode, wheelMove } from '../ui/controls.js';
import type { Vector3 } from './scene3d.js';
import { compassAt, cubeFacetAt } from './navCube.js';
import { commitShapeDrag, shapeDragZ, shapeGripAt, overlaysShown } from './grips3d.js';
import type { View3D } from './view3d.js';

export function bindInput(vw: View3D): void {
  const el = vw.over;
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('pointerleave', () => {
    if (!vw.drag) vw.setHover(null);
    if (app.tool?.drawsIn3d && !vw.drag) { vw.cursor = null; vw.snapInfo = null; vw.schedule(); }
  });
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = el.getBoundingClientRect();
    const m = wheelMove(e);
    if (m.to === 'zoom') vw.zoom(m.by, e.clientX - r.left, e.clientY - r.top); else if (m.to === 'pan') vw.pan(m.x, m.y); else vw.orbit(m.x, m.y);
    clearTimeout(vw.saveT); vw.saveT = setTimeout(() => vw.saveCamera(), 300);
  }, { passive: false });
  el.addEventListener('pointerdown', (e) => {
    app.ui?.focusCanvas?.();
    if (app.ui?.activeView !== vw) app.ui?.activateView?.(vw.id);
    const r = el.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    try { el.setPointerCapture(e.pointerId); } catch { /* synthetic or lost pointer */ }
    // double-clicking the scroll wheel zooms to fit
    if (e.button === 1 && CanvasView.prototype.middleDouble.call(vw, e)) { e.preventDefault(); vw.zoomToFit(); return; }
    const mode = dragMode(e), orbitMode = mode === 'orbit', panMode = mode === 'pan';
    if (orbitMode || panMode) {
      let pivot: Vector3 | null = null;
      if (orbitMode) {
        const hit = vw.pick(sx, sy);
        pivot = hit ? hit.point.clone() : null;
        if (!pivot && app.selection.size) {
          const box = new THREE.Box3();
          for (const id of app.selection) { const o = app.scene3d.objs.get(id); if (o) box.expandByObject(o.group); }
          if (!box.isEmpty()) pivot = box.getCenter(new THREE.Vector3());
        }
      }
      vw.drag = { mode: orbitMode ? 'orbit' : 'pan', x: e.clientX, y: e.clientY, pivot };
      vw.nav.drag(true);
      vw.setHover(null);
      return;
    }
    if (e.button === 2) { app.ui?.contextMenu?.(e, vw); return; }
    if (e.button !== 0) return;
    // a temporary dimension's value opens its editor
    const hot = vw.hotAt(sx, sy);
    if (hot) { hot.onClick({ sx, sy }); return; }
    // a running custom object editor takes the left button; orbit and pan stay available
    if (app.tool?.on3dDown?.(sx, sy, e, vw)) { vw.drag = { mode: 'tool' }; vw.schedule(); return; }
    // plan tools working on the 3D view's working plane
    if (app.tool?.in3d) { const ev = vw.planEv(e); app.tool.onDown?.(ev, vw); app.bus?.emit?.('pick', { p: ev.p, view: vw }); vw.drag = { mode: 'ptool' }; vw.schedule(); return; }
    const sg = shapeGripAt(vw, sx, sy);
    if (sg) { vw.drag = { mode: 'shape', gp: sg, x: sx, y: sy, z: sg.z }; vw.schedule(); return; }
    const eg = vw.endGripAt(sx, sy);
    if (eg) { vw.wpTool = null; vw.wpLevel = app.doc.level(eg.el.baseLevel); vw.workZ = eg.g.z0; vw.drag = { mode: 'end', ep: eg }; vw.schedule(); return; }
    // pressing on a selected element and dragging moves the selection
    const hit0 = app.tool?.name === 'select' && app.selection.size ? vw.pick(sx, sy) : null;
    const hid = hit0?.object?.userData?.id;
    if (hid && app.selection.has(hid) && !app.doc.el(hid)?.pinned) {
      vw.drag = { mode: 'press', x: sx, y: sy, hit: hit0, e };
      return;
    }
    // clipping box grips (not while the overlays are hidden)
    const box = vw.view?.sectionBox;
    if (box && overlaysShown() && app.selection.has(`sbox:${vw.id}`)) {
      for (const gp of vw.sectionBoxGrips()) {
        const L = Math.hypot(gp.dir[0], gp.dir[1]) || 1;
        const tip = [gp.s[0] + (gp.dir[0] / L) * 6, gp.s[1] + (gp.dir[1] / L) * 6];
        if (Math.hypot(tip[0] - sx, tip[1] - sy) < 11) {
          vw.drag = { mode: 'sbox', gp, x: sx, y: sy, start: structuredClone(box) };
          return;
        }
      }
    }
    vw.drag = { mode: 'select', x: sx, y: sy, moved: false, e };
  });
  el.addEventListener('pointermove', (e) => {
    const r = el.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const d = vw.drag;
    if (d?.mode === 'orbit') { vw.orbit(e.clientX - d.x, e.clientY - d.y, d.pivot); d.x = e.clientX; d.y = e.clientY; return; }
    if (d?.mode === 'pan') { vw.pan(e.clientX - d.x, e.clientY - d.y); d.x = e.clientX; d.y = e.clientY; return; }
    if (d?.mode === 'sbox') {
      const L2 = d.gp.dir[0] ** 2 + d.gp.dir[1] ** 2 || 1;
      const t = ((sx - d.x) * d.gp.dir[0] + (sy - d.y) * d.gp.dir[1]) / L2; // in units of 1000 mm
      const sb = structuredClone(d.start);
      const key = d.gp.side ? 'max' : 'min';
      sb[key][d.gp.ax] = d.start[key][d.gp.ax] + (d.gp.side ? 1 : -1) * t * 1000;
      if (sb.max[d.gp.ax] - sb.min[d.gp.ax] < 200) return;
      if (vw.view) vw.view.sectionBox = sb; // live preview; committed on release
      vw.schedule();
      return;
    }
    if (d?.mode === 'select') {
      if (Math.hypot(sx - d.x, sy - d.y) > 4) { d.moved = true; vw.box = { a: [d.x, d.y], b: [sx, sy] }; vw.schedule(); }
      return;
    }
    if (d?.mode === 'tool') { app.tool?.on3dMove?.(sx, sy, e, vw); vw.schedule(); return; }
    if (d?.mode === 'ptool' || (!d && app.tool?.in3d)) { const ev = vw.planEv(e); app.tool.onMove?.(ev, vw); vw.schedule(); return; }
    if (d?.mode === 'end') {
      vw.planSetup(sx, sy, d.ep.g.z0);
      const s = vw.snap(sx, sy, d.ep.el[d.ep.k === 'a' ? 'b' : 'a'], { ignoreIds: new Set([d.ep.id]) });
      vw.snapInfo = s;
      d.p = s.p;
      vw.schedule();
      return;
    }
    if (d?.mode === 'press' && d.hit && Math.hypot(sx - d.x, sy - d.y) > 4) {
      // start moving the selection on the horizontal plane through the grabbed point
      const hz = d.hit.point.z * 1000;
      const locked = new Set(lockedMembers([...app.selection])); // a group member picked with Tab stays put
      const ids = [...app.selection].filter((id) => app.doc.el(id) && !isPinned(id) && !locked.has(id)); // (and what a pinned group holds)
      vw.wpTool = null;
      const el = app.doc.el(d.hit.object.userData.id);
      vw.wpLevel = app.doc.level(el?.levelId || el?.baseLevel || hostOf(app.doc, el)?.baseLevel) || vw.workLevel();
      vw.planSetup(d.x, d.y, hz);
      vw.drag = { mode: 'move3d', ids, start: vw.toModel(d.x, d.y), delta: [0, 0], z: hz };
      shell().setPrompt('Drag to move. Release to drop.');
    }
    if (vw.drag?.mode === 'move3d') {
      const m = vw.drag;
      vw.planSetup(sx, sy, m.z);
      const s = vw.snap(sx, sy, m.start, { ignoreIds: new Set(m.ids) });
      vw.snapInfo = s;
      m.delta = G.sub(s.p, m.start);
      vw.schedule();
      return;
    }
    if (d?.mode === 'press') return;
    if (d?.mode === 'shape') { d.z = shapeDragZ(vw, d, sx, sy); vw.schedule(); return; }
    if (app.tool?.on3dMove) { app.tool.on3dMove(sx, sy, e, vw); vw.schedule(); return; }
    const eo = vw.endGripAt(sx, sy);
    const over = shapeGripAt(vw, sx, sy)?.kind || (eo ? `end-${eo.k}` : null);
    if (over !== vw.gripHover) { vw.gripHover = over; vw.schedule(); }
    const hotText = vw.hotAt(sx, sy);
    el.style.cursor = over ? (over.startsWith('end') ? 'move' : 'ns-resize') : hotText ? 'text' : '';
    clearTimeout(vw.hoverT);
    if (vw.nav.moving(performance.now())) return; // the camera is moving: what is under the pointer can wait
    vw.hoverT = setTimeout(() => {
      // what Tab steps through here; the same spot keeps its place in the list
      const cands = vw.candidatesAt(sx, sy);
      const key = cands.map((c) => `${c.id}|${c.sub ?? ''}`).join();
      if (key !== vw.candKey) { vw.candKey = key; vw.cands = cands; vw.candIdx = 0; }
      const c = vw.cands[vw.candIdx] || null;
      vw.setHover(c?.id || null, c?.sub ?? null);
      const id = vw.hover;
      // over a selected element that a drag would move (not pinned): the move cursor
      if (!over && !hotText) el.style.cursor = app.tool?.name === 'select' && id && app.selection.has(id) && !app.doc.el(id)?.pinned ? 'move' : '';
    }, 60);
  });
  el.addEventListener('pointerup', (e) => {
    const d = vw.drag;
    vw.drag = null;
    if (!d) return;
    if (d.mode === 'orbit' || d.mode === 'pan') { vw.nav.stop(); vw.saveCamera(); vw.schedule(); return; }
    if (d.mode === 'tool') { const r = el.getBoundingClientRect(); app.tool?.on3dUp?.(e.clientX - r.left, e.clientY - r.top, e, vw); vw.schedule(); return; }
    if (d.mode === 'shape') { commitShapeDrag(vw, d); vw.schedule(); return; }
    if (d.mode === 'ptool') { const ev = vw.planEv(e); if (e.button === 0) app.tool?.onUp?.(ev, vw); vw.schedule(); return; }
    if (d.mode === 'end') {
      vw.snapInfo = null;
      const to = d.p, from = d.ep.el[d.ep.k];
      if (to && from && !G.eq(to, from, 0.5)) app.doc.run('Drag Wall End', () => dragWallEnd(d.ep.id, d.ep.k, to));
      vw.schedule();
      return;
    }
    if (d.mode === 'move3d') {
      vw.snapInfo = null;
      shell().setPrompt('');
      if (G.len(d.delta) > 0.5) app.doc.run('Move', () => moveElements(d.ids, d.delta));
      vw.schedule();
      return;
    }
    if (d.mode === 'press') { d.mode = 'select'; d.moved = false; }
    if (d.mode === 'sbox') {
      const sb = vw.view?.sectionBox;
      if (vw.view) vw.view.sectionBox = d.start;
      app.doc.run('Clipping Box', () => app.doc.patch('views', vw.id, { sectionBox: sb }));
      return;
    }
    if (d.mode === 'select') {
      const r = el.getBoundingClientRect();
      const sx = e.clientX - r.left, sy = e.clientY - r.top;
      let ids: string[] = [], opts: { member: boolean } | undefined;
      if (d.moved) {
        ids = boxUnits(vw.boxSelect([d.x, d.y], [sx, sy], sx < d.x).filter((id) => selectable(id)), sx < d.x);
        vw.box = null;
      } else {
        // the candidate under the pointer that Tab has reached (the first, without Tab)
        const cands = vw.candidatesAt(sx, sy);
        const key = cands.map((c) => `${c.id}|${c.sub ?? ''}`).join();
        const c = cands[key === vw.candKey ? vw.candIdx : 0];
        if (c) ids = [c.sub != null ? subRef(c.id, c.sub) : c.id];
        else if (nearSectionBox(vw, sx, sy)) ids = [`sbox:${vw.id}`];
        if (c?.member) opts = { member: true }; // Tab reached one member of a model group
      }
      if (app.tool && app.tool.name !== 'select') {
        app.tool.onPick3d?.(ids, e, vw);
      } else if (e.ctrlKey || e.metaKey) shell().addToSelection(ids, opts);
      else if (e.shiftKey) shell().removeFromSelection(ids, opts);
      else shell().setSelection(ids, opts);
      vw.schedule();
    }
  });
  // a pan or orbit whose pointer is lost (another window took it): the camera has stopped
  el.addEventListener('lostpointercapture', () => {
    if (vw.nav.dragging && !vw.cubeDrag) { vw.nav.stop(); vw.schedule(); }
  });
  el.addEventListener('dblclick', (e) => {
    const r = el.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    if (app.tool?.on3dDbl?.(sx, sy, e, vw)) { vw.schedule(); return; }
    // double-clicking an element edits it, as in plans: a wall's outline, a library object in the
    // Object Editor, a slab's sketch in its plan, otherwise its type
    if (app.tool && app.tool.name !== 'select') return;
    const id = vw.pick(sx, sy)?.object?.userData?.id;
    if (id) app.ui?.editElement?.(id, vw, { sx, sy });
  });
  // Dragging the navigation cube orbits the view about its centre; a click without
  // dragging still snaps to the face, edge or corner under the pointer.
  vw.cube.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (app.ui?.activeView !== vw) app.ui?.activateView?.(vw.id);
    vw.cubeDrag = { x: e.clientX, y: e.clientY, moved: false };
    vw.nav.drag(true);
    try { vw.cube.setPointerCapture(e.pointerId); } catch { /* synthetic or lost pointer */ }
  });
  vw.cube.addEventListener('pointerup', (e) => {
    const d = vw.cubeDrag;
    vw.cubeDrag = null;
    if (d?.moved) vw.nav.stop(); else vw.nav.drag(false);
    try { vw.cube.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    if (d?.moved) { vw.cubeDragged = true; vw.cube.style.cursor = ''; vw.saveCamera(); vw.schedule(); }
  });
  vw.cube.addEventListener('pointermove', (e) => {
    const cd = vw.cubeDrag;
    if (cd) {
      if (!cd.moved && Math.hypot(e.clientX - cd.x, e.clientY - cd.y) < 3) return;
      if (!cd.moved) { cd.moved = true; vw.cube.style.cursor = 'grabbing'; }
      vw.orbit((e.clientX - cd.x) * 1.4, (e.clientY - cd.y) * 1.4, vw.target);
      cd.x = e.clientX; cd.y = e.clientY;
      return;
    }
    const r = vw.cube.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const h = cubeFacetAt(vw, x, y)?.id || compassAt(vw, x, y)?.id || null;
    vw.cube.style.cursor = h ? 'pointer' : '';
    if (h !== vw.cubeHover) { vw.cubeHover = h; vw.schedule(); }
  });
  // near the cube it turns solid; away from it, see-through again
  vw.cube.addEventListener('pointerenter', () => vw.cubeFocusTo(1));
  vw.cube.addEventListener('pointerleave', () => { vw.cubeHover = null; vw.cubeFocusTo(0); vw.schedule(); });
  vw.cube.addEventListener('click', (e) => {
    if (vw.cubeDragged) { vw.cubeDragged = false; return; }
    const r = vw.cube.getBoundingClientRect();
    vw.cubeClick(e.clientX - r.left, e.clientY - r.top);
  });
}

export function nearSectionBox(vw: View3D, sx: number, sy: number): boolean {
  const sb = vw.view?.sectionBox;
  if (!sb) return false;
  const corners: number[][] = [];
  for (const x of [sb.min[0], sb.max[0]]) for (const y of [sb.min[1], sb.max[1]]) for (const z of [sb.min[2], sb.max[2]]) corners.push(vw.project([x, y, z]));
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  return edges.some(([i, j]) => distSeg([sx, sy], corners[i], corners[j]) < 5);
}

export function distSeg(p: number[], a: number[], b: number[]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy || 1;
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
