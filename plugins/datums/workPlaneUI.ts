// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Set Working Plane: the dialog that chooses a view's working plane (a storey and an offset, a
// Reference Line, the face last picked, or the view's own), and how views show it: in 3D a grid on
// the plane with its name, in plans and sections the line where it crosses the view and a note.
// The model side (frames, setting, placement) is ./workPlane.js.
import * as THREE from 'three';
import { app } from '../../src/plugin.js';
import { isDarkCanvas } from '../../src/plugin/views.js';
import * as G from '../../src/core/geom.js';
import { fmtLen, parseLen } from '../../src/core/units.js';
import { planeFrame, workPlaneOf, setWorkPlane, wpShown } from './workPlane.js';
import { add3, mul3, dot3, cross3, len3, toPlane, fromPlane, rayPlane, traceAt } from '../../src/core/vec3.js';
import { WorkPlanePickTool } from './workPlaneTools.js';
import { shell } from '../../src/plugin/ui.js';
import type { PointLike } from '../../src/core/geom.js';
import type { ElementRecord } from '../../src/plugin-api/declared.js';
import type { OverlayGfx } from '../../src/plugin/tools.js';
import type { PlaneFrame, WorkPlane } from './workPlane.js';
import type { DatumView, View3d } from './workPlaneTools.js';

const fmt = (v: number) => fmtLen(v, { suffix: true });
const VIEW_KINDS = new Set(['plan', '3d', 'section']);
const BLUE = '#1f6fe5';


/** The view the working plane commands act on: the active plan, section, elevation or 3D view. */
export function workPlaneView(): DatumView | null {
  const cv = app.ui?.activeView;
  return cv && VIEW_KINDS.has(cv.kind) && cv.view ? cv as DatumView : null;
}

/** Set Working Plane (WP): choose the plane the active view places and models on. */
export function workPlaneDialog() {
  const cv = workPlaneView();
  const v = cv?.view;
  if (!v) { shell().toast('Open a plan, section, elevation or 3D view: each keeps its own working plane.', 'warn'); return; }
  const doc = app.doc, h = app.dialogs.h;
  const cur = workPlaneOf(doc, v);
  const F = planeFrame(doc, app.regen, v, undefined, fmt);
  const refs = doc.byCat('refplane').map((r: ElementRecord, i: number): [id: string, name: string, named: boolean] => [r.id, r.name || `Reference Line ${i + 1}`, !!r.name]).sort((a: [string, string, boolean], b: [string, string, boolean]) => ((b[2] as unknown as number) - (a[2] as unknown as number)) || a[1].localeCompare(b[1], undefined, { numeric: true }));
  const own = v.kind === 'plan' ? `${doc.level(v.levelId)?.name || 'its storey'} (the plan's storey)` : v.kind === '3d' ? `${doc.level(v.drawLevel)?.name || 'the drawing storey'} (the drawing storey)` : 'the plane of this view';
  let choice = cur?.kind || 'own';
  const radios: HTMLInputElement[] = [];
  const radio = (key: string, text: string) => {
    const r = h('input', { type: 'radio', name: 'wpk', value: key });
    r.checked = choice === key;
    r.onchange = () => { if (r.checked) choice = key; };
    radios.push(r);
    return h('label', { style: 'width:auto;display:flex;gap:6px;align-items:center' }, r, text);
  };
  const lvSel = h('select');
  for (const l of doc.levels()) lvSel.append(h('option', { value: l.id }, `${l.name}  (${fmtLen(l.elevation)})`));
  lvSel.value = cur?.kind === 'storey' ? cur.levelId : F.levelId || doc.levels()[0]?.id || '';
  const offIn = h('input', { type: 'text', value: fmtLen(cur?.kind === 'storey' ? cur.offset || 0 : 0), style: 'width:90px' });
  offIn.onkeydown = (e: KeyboardEvent) => e.stopPropagation();
  const refSel = h('select');
  for (const [id, name, named] of refs as [string, string, boolean][]) refSel.append(h('option', { value: id }, named ? name : `${name} (no name)`));
  if (cur?.kind === 'refline') refSel.value = cur.id;
  const refLv = h('select');
  for (const l of doc.levels()) refLv.append(h('option', { value: l.id }, l.name));
  refLv.value = cur?.kind === 'refline' && doc.level(cur.levelId) ? cur.levelId : F.levelId || doc.levels()[0]?.id || '';
  const show = h('input', { type: 'checkbox' });
  show.checked = v.wpShow !== false;
  const pickNow = () => { shell().setTool(new WorkPlanePickTool()); };
  app.dialogs.modal({
    title: 'Set Working Plane', width: 500,
    build: (b: HTMLElement) => {
      b.append(h('div', { class: 'note' }, `${v.name}: ${cur ? F.label : `${F.label} (the view's own)`}. 3D Lines, 3D Text, objects and Custom Object forms go on it.`));
      b.append(h('div', { class: 'row' }, radio('storey', 'On a storey'), lvSel, h('span', {}, 'Offset'), offIn));
      const refRow = h('div', { class: 'row' }, radio('refline', 'Along a reference line'), refSel, h('span', {}, 'from'), refLv);
      if (!refs.length) { refSel.disabled = true; refLv.disabled = true; radios[radios.length - 1].disabled = true; }
      b.append(refRow);
      if (!refs.length) b.append(h('div', { class: 'note' }, 'No reference lines yet: draw one in a plan (Grids > Guides > Reference Line) and give it a name.'));
      if (cur?.kind === 'face') b.append(h('div', { class: 'row' }, radio('face', `Keep the picked plane: ${cur.name || 'Face'}`)));
      b.append(h('div', { class: 'row' }, radio('own', `The view's own: ${own}`)));
      b.append(h('div', { class: 'row' }, h('label', { style: 'width:auto;display:flex;gap:6px;align-items:center' }, show, 'Show the working plane in this view')));
      b.append(h('div', { class: 'note' }, 'Pick in View takes a face of the model in a 3D view or a section, or a reference line, grid or wall face in a plan.'));
    },
    buttons: [
      { label: 'Pick in View', left: true, run: () => { pickNow(); } },
      {
        label: 'OK', primary: true, run: () => {
          let wp: WorkPlane | null = null;
          if (choice === 'storey') {
            const off = parseLen(offIn.value || '0');
            if (!Number.isFinite(off)) { shell().toast(`"${offIn.value}" is not a valid length.`, 'err'); return false; }
            wp = { kind: 'storey', levelId: lvSel.value, offset: off || 0 };
          } else if (choice === 'refline') {
            if (!refSel.value) { shell().toast('Choose a reference line.', 'warn'); return false; }
            wp = { kind: 'refline', id: refSel.value, levelId: refLv.value };
          } else if (choice === 'face') wp = cur;
          setWorkPlane(doc, v.id, wp, { show: show.checked });
          shell().toast(`Working Plane: ${planeFrame(doc, app.regen, doc.view(v.id), undefined, fmt).label}`);
          cv.schedule?.(true);
          app.props?.refresh?.();
          return true;
        },
      },
      { label: 'Cancel' },
    ],
  });
}

/** Show Working Plane: switch the active view's working plane on or off. */
export function toggleWorkPlaneShow() {
  const cv = workPlaneView();
  const v = cv?.view;
  if (!v) { shell().toast('Open a plan, section, elevation or 3D view.', 'warn'); return; }
  if (!v.wp) { shell().toast('This view has no working plane of its own yet: Set Working Plane (WP) first.', 'warn'); return; }
  app.doc.run(v.wpShow === false ? 'Show Working Plane' : 'Hide Working Plane', () => app.doc.patch('views', v.id, { wpShow: v.wpShow === false ? undefined : false }));
  cv.schedule?.(true);
}

// ---------------------------------------------------------------- drawing it in the views
const shows = (cv: DatumView) => wpShown(cv.view) || (app.tool?.usesWorkPlane && app.ui?.activeView === cv);

// a note in screen space, bottom left: "Working Plane: ..."
function note(ctx: CanvasRenderingContext2D, dpr: number, H: number, text: string, raise = 0) {
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.font = '12px "Segoe UI", Arial, sans-serif';
  const w = ctx.measureText(text).width + 12;
  const dark = isDarkCanvas();
  const y = H - 30 - raise;
  ctx.fillStyle = dark ? 'rgba(30,36,44,0.88)' : 'rgba(255,255,255,0.88)';
  ctx.fillRect(10, y, w, 20);
  ctx.strokeStyle = dark ? 'rgba(130,170,220,0.5)' : 'rgba(31,111,229,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(10.5, y + 0.5, w - 1, 19);
  ctx.fillStyle = dark ? '#a9c6ee' : '#2b5c9e';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 16, y + 10);
  ctx.restore();
}

/** Plans and sections: the line where the working plane crosses the view, and its name. */
export function drawWorkPlane2d(g: OverlayGfx, cv: DatumView) {
  const v = cv.view;
  if (!v || (cv.kind !== 'plan' && cv.kind !== 'section') || !shows(cv)) return;
  const doc = app.doc;
  let F: PlaneFrame;
  try { F = planeFrame(doc, app.regen, v, undefined, fmt); } catch { return; }
  const color = isDarkCanvas() ? '#5aa0ff' : BLUE;
  let extra = '';
  if (cv.kind === 'plan') {
    const z = doc.elev(v.levelId) + (v.range?.cut ?? 1200);
    const tr = traceAt(F, z, cv.toModel(cv.W / 2, cv.H / 2), 2 * Math.max(cv.W, cv.H) / (cv.k || 0.01));
    if (tr) g.line(tr[0], tr[1], { color, w: 1.4, dash: [14, 4, 3, 4] });
  } else {
    const geo = cv.geometry?.();
    if (geo) {
      const Ns = [geo.look[0], geo.look[1], 0];
      const L = cross3(F.n, Ns);
      const LL = len3(L);
      if (LL < 1e-6) extra = Math.abs(dot3([F.o[0] - geo.a[0], F.o[1] - geo.a[1], 0], Ns)) < 1 ? ' (this view\'s plane)' : ' (parallel to this view)';
      else {
        // a point on both planes, then the line through it in view coordinates (u along, z up)
        const d1 = dot3(F.n, F.o), d2 = dot3(Ns, [geo.a[0], geo.a[1], 0]);
        const P = mul3(add3(mul3(cross3(Ns, L), d1), mul3(cross3(L, F.n), d2)), 1 / (LL * LL));
        const u0 = G.dot(G.sub([P[0], P[1]], geo.a), geo.d), z0 = P[2];
        const dir = G.norm([G.dot([L[0], L[1]], geo.d), L[2]]);
        const c = cv.toModel(cv.W * 0.5, cv.H / 2);
        const t = G.dot(G.sub(c, [u0, z0]), dir);
        const mid = G.add([u0, z0], G.mul(dir, t));
        const half = 2 * Math.max(cv.W, cv.H) / (cv.k || 0.01);
        g.line(G.sub(mid, G.mul(dir, half)), G.add(mid, G.mul(dir, half)), { color, w: 1.4, dash: [14, 4, 3, 4] });
      }
    }
  }
  note(g.ctx, cv.dpr, cv.H, `Working Plane: ${F.label}${extra}`);
}

/** 3D views: a grid on the working plane around what is looked at, and its name. */
export function drawWorkPlane3d(ctx: CanvasRenderingContext2D, v3: View3d) {
  const v = v3.view;
  if (!v || !v3.cam || !shows(v3)) return;
  const doc = app.doc;
  let F: PlaneFrame;
  try { F = planeFrame(doc, app.regen, v, undefined, fmt); } catch { return; }
  // the centre of the grid: where the middle of the view looks onto the plane (else the plane's origin)
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(0, 0), v3.cam);
  const o = ray.ray.origin, d = ray.ray.direction;
  let C = rayPlane(F, [o.x * 1000, o.y * 1000, o.z * 1000], [d.x, d.y, d.z]);
  if (!C || dot3([C[0] - o.x * 1000, C[1] - o.y * 1000, C[2] - o.z * 1000], [d.x, d.y, d.z]) < 0) C = F.o;
  const st = toPlane(F, C);
  const P0 = v3.project(C), P1 = v3.project(fromPlane(F, st[0] + 1000, st[1])), P2 = v3.project(fromPlane(F, st[0], st[1] + 1000));
  const k = (Math.hypot(P1[0] - P0[0], P1[1] - P0[1]) + Math.hypot(P2[0] - P0[0], P2[1] - P0[1])) / 2000; // px per mm
  if (!(k > 1e-7)) return;
  let step = 100;
  for (const s of [100, 250, 500, 1000, 2000, 5000, 10000, 20000, 50000]) { step = s; if (s * k >= 26) break; }
  const n = 10;
  const c0 = [Math.round(st[0] / step) * step, Math.round(st[1] / step) * step];
  const dark = isDarkCanvas();
  const line = (a: PointLike, b: PointLike, alpha: number, w = 1) => {
    const A = v3.project(fromPlane(F, a[0], a[1])), B = v3.project(fromPlane(F, b[0], b[1]));
    if (Math.abs(A[2]) > 1 || Math.abs(B[2]) > 1) return;
    ctx.strokeStyle = dark ? `rgba(130,170,220,${alpha})` : `rgba(31,111,229,${alpha})`;
    ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
  };
  ctx.save();
  for (let i = -n; i <= n; i++) {
    const f = 0.12 + 0.3 * (1 - Math.abs(i) / n);
    line([c0[0] + i * step, c0[1] - n * step], [c0[0] + i * step, c0[1] + n * step], f, i === 0 ? 1.4 : 1);
    line([c0[0] - n * step, c0[1] + i * step], [c0[0] + n * step, c0[1] + i * step], f, i === 0 ? 1.4 : 1);
  }
  // the plane's own axes through its origin when it is in view, as a reference
  const oo = toPlane(F, F.o);
  if (Math.abs(oo[0] - c0[0]) <= n * step && Math.abs(oo[1] - c0[1]) <= n * step) {
    line([oo[0] - step, oo[1]], [oo[0] + step, oo[1]], 0.9, 2);
    line([oo[0], oo[1] - step], [oo[0], oo[1] + step], 0.9, 2);
  }
  ctx.restore();
  const raise = app.tool?.drawsIn3d && app.ui?.activeView === v3 ? 24 : 0; // over the drawing tools' own note
  note(ctx, v3.dpr || 1, v3.H, `Working Plane: ${F.label}`, raise);
}
