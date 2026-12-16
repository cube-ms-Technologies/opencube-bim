// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The 3D view's navigation cube (src/views/view3d.js draws it in its corner and turns the view to what is
// clicked on it): its facets, its look in each theme, how it is drawn, and what is under a point of it.
import * as THREE from 'three';
import { isDarkCanvas } from './painter.js';
import type { Camera, Vector3 } from './scene3d.js';
import type { View3D } from './view3d.js';
import { ctx2d } from '../ui/dom.js';

/** A facet of the navigation cube: the direction it turns the view to (n), its corners (half-size 1), and a face's name, laid along right and up. */
interface NavFacet { id: string; kind: 'face' | 'edge' | 'corner'; n: number[]; pts: number[][]; label?: string; up?: number[]; right?: number[] }
/** A facet that faces the camera (cubeFaces), in the cube canvas's pixels: its normal in view space, its corners and centre, and a face's name's directions. */
export interface CubeFace extends NavFacet { nv: Vector3; depth: number; px: number[][]; center: number[]; r2?: number[]; u2?: number[] }
/** A compass letter of the navigation cube: where it is drawn (cube canvas px), and the side it looks from. */
export interface CompassHit { id: string; dir: number[]; x: number; y: number }
/** A share at rest and near (the pointer over the cube). */
type Pair = [rest: number, near: number];
/** The navigation cube's look in a theme. */
interface CubeLook {
  lo: [rest: number[], near: number[]]; hi: number[]; alpha: Pair; body: [rgb: string, alpha: Pair]; shadow: [rgb: string, alpha: Pair]; band: [rgb: string, alpha: Pair]; labels: Pair;
  hover: string; ink: string; hoverInk: string; bandShadow: string; dot: string; compassInk: string; north: string;
}

// The navigation cube: a chamfered cube of 26 facets (6 faces, 12 edge bevels, 8 corner bevels),
// each a view direction. Half-size 1; the bevels take CHAMFER of each side.
const CHAMFER = 0.24;
const NAV_FACETS = (() => {
  const k = 1 - CHAMFER, out: NavFacet[] = [];
  const LABEL: Record<string, string> = { 'z+': 'TOP', 'z-': 'BOTTOM', 'y-': 'FRONT', 'y+': 'BACK', 'x+': 'RIGHT', 'x-': 'LEFT' };
  // faces, with the in-plane directions their labels are laid along (right, up), read from outside
  for (let a = 0; a < 3; a++) for (const s of [1, -1]) {
    const [u, v] = [0, 1, 2].filter((i) => i !== a);
    const at = (p: number, q: number) => { const c = [0, 0, 0]; c[a] = s; c[u] = p; c[v] = q; return c; };
    const n = [0, 0, 0]; n[a] = s;
    const up = a === 2 ? [0, s, 0] : [0, 0, 1];
    const right = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]];
    out.push({ id: `${'xyz'[a]}${s > 0 ? '+' : '-'}`, kind: 'face', n, pts: [at(-k, -k), at(k, -k), at(k, k), at(-k, k)], label: LABEL[`${'xyz'[a]}${s > 0 ? '+' : '-'}`], up, right });
  }
  // edge bevels between two faces, running along the third axis
  for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) for (const sa of [1, -1]) for (const sb of [1, -1]) {
    const c = 3 - a - b;
    const at = (va: number, vb: number, vc: number) => { const p = [0, 0, 0]; p[a] = va; p[b] = vb; p[c] = vc; return p; };
    const n = [0, 0, 0]; n[a] = sa; n[b] = sb;
    out.push({ id: `e${a}${sa}${b}${sb}`, kind: 'edge', n, pts: [at(sa, sb * k, -k), at(sa, sb * k, k), at(sa * k, sb, k), at(sa * k, sb, -k)] });
  }
  // corner bevels
  for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) {
    out.push({ id: `c${sx}${sy}${sz}`, kind: 'corner', n: [sx, sy, sz], pts: [[sx, sy * k, sz * k], [sx * k, sy, sz * k], [sx * k, sy * k, sz]] });
  }
  return out;
})();
// The cube is see-through glass at rest and turns frosted and solid while the pointer is near it:
// each pair is [at rest, near]. Facets are lit white where they face the light, blue-grey away from it.
const CUBE_NAV: { light: CubeLook; dark: CubeLook } = {
  light: { lo: [[150, 186, 210], [214, 230, 242]], hi: [255, 255, 255], alpha: [0.34, 0.9], body: ['255,255,255', [0.12, 0.55]], shadow: ['14,30,51', [0.07, 0.18]], band: ['255,255,255', [0.5, 0.8]], labels: [0.85, 1], hover: 'rgba(71,148,186,0.88)', ink: '#3f5a72', hoverInk: '#ffffff', bandShadow: 'rgba(14,30,51,0.14)', dot: 'rgba(71,148,186,0.4)', compassInk: '#7d93a7', north: '#4794ba' },
  dark: { lo: [[120, 158, 186], [120, 158, 186]], hi: [226, 240, 249], alpha: [0.2, 0.6], body: ['14,30,51', [0.4, 0.5]], shadow: ['0,0,0', [0.38, 0.38]], band: ['214,236,248', [0.13, 0.2]], labels: [0.9, 1], hover: 'rgba(107,187,227,0.62)', ink: '#d2e3ef', hoverInk: '#ffffff', bandShadow: 'rgba(0,0,0,0.3)', dot: 'rgba(214,236,248,0.4)', compassInk: '#a9c0d2', north: '#6bbbe3' },
};
const NAV_FONT = '"DM Sans", "Source Sans 3", sans-serif';
const NAV = { cx: 60, cy: 55, s: 28 }; // where the cube sits in its 120 px canvas, and its half-size
const NAV_LIGHT = new THREE.Vector3(-0.45, 0.6, 0.66).normalize(); // in view space

// The facets of the navigation cube that face the camera, in canvas pixels (a convex solid, so
// they never overlap), with their view-space normals for shading.
export function cubeFaces(cam: Camera): CubeFace[] {
  const rot = new THREE.Matrix4().extractRotation(cam.matrixWorldInverse);
  const proj = (p: number[]): number[] => { const v = new THREE.Vector3(...p).applyMatrix4(rot); return [NAV.cx + v.x * NAV.s, NAV.cy - v.y * NAV.s]; };
  const dir = (d: number[]): number[] => { const v = new THREE.Vector3(...d).applyMatrix4(rot); return [v.x * NAV.s, -v.y * NAV.s]; };
  const out: CubeFace[] = [];
  for (const f of NAV_FACETS) {
    const nv = new THREE.Vector3(...f.n).normalize().applyMatrix4(rot);
    if (nv.z <= 0.03) continue;
    out.push({ ...f, nv, depth: nv.z, px: f.pts.map(proj), center: proj(f.kind === 'face' ? f.n : f.n.map((x) => x * 0.95)), r2: f.right && dir(f.right), u2: f.up && dir(f.up) });
  }
  return out;
}

// The navigation cube: a seamless chamfered glass cube, see-through until the pointer comes near,
// with the face names laid on the faces, and under it a compass band. The facet or compass letter
// under the pointer turns the accent blue; clicking it turns the view to it.
export function drawCube(v: View3D, cam: Camera): void {
  const ctx = ctx2d(v.cube);
  const dpr = v.dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, 120, 120);
  const C = isDarkCanvas() ? CUBE_NAV.dark : CUBE_NAV.light;
  const near = v.cubeFocus || 0; // 0 at rest, 1 with the pointer over the cube
  const mix = (a: number[]) => a[0] + (a[1] - a[0]) * near;
  const rgba = ([rgb, a]: [string, Pair]) => `rgba(${rgb},${mix(a)})`;
  const rot = new THREE.Matrix4().extractRotation(cam.matrixWorldInverse);
  const at = (x: number, y: number, z: number): number[] => { const v = new THREE.Vector3(x, y, z).applyMatrix4(rot); return [NAV.cx + v.x * NAV.s, NAV.cy - v.y * NAV.s]; };
  // the compass: a frosted band lying on the ground under the cube, with N, E, S and W printed on
  // it (read from the south, like a map), dots between them and a north pointer outside it
  const Z = -1.3, R1 = 1.24, R2 = 1.68, RM = (R1 + R2) / 2;
  const circle = (R: number) => { for (let i = 0; i <= 72; i++) { const a = (i / 72) * Math.PI * 2; const p = at(Math.cos(a) * R, Math.sin(a) * R, Z); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); } ctx.closePath(); };
  ctx.save();
  ctx.shadowColor = C.bandShadow; ctx.shadowBlur = 6; ctx.shadowOffsetY = 1.5;
  ctx.beginPath(); circle(R2); circle(R1);
  ctx.fillStyle = rgba(C.band); ctx.fill('evenodd');
  ctx.restore();
  ctx.fillStyle = C.dot;
  for (let i = 1; i < 8; i += 2) { const a = (i * Math.PI) / 4; const p = at(Math.cos(a) * RM, Math.sin(a) * RM, Z); ctx.beginPath(); ctx.arc(p[0], p[1], 1.1, 0, Math.PI * 2); ctx.fill(); }
  const tip = at(0, R2 + 0.22, Z), l = at(-0.13, R2 + 0.02, Z), r = at(0.13, R2 + 0.02, Z);
  ctx.beginPath(); ctx.moveTo(tip[0], tip[1]); ctx.lineTo(l[0], l[1]); ctx.lineTo(r[0], r[1]); ctx.closePath();
  ctx.fillStyle = C.north; ctx.fill();
  const g = (d: number[]) => { const v = new THREE.Vector3(...d).applyMatrix4(rot); return [v.x * NAV.s, -v.y * NAV.s]; };
  const gx = g([1, 0, 0]), gy = g([0, 1, 0]), kc = 0.27 / 72;
  ctx.font = `700 100px ${NAV_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // the letters can be clicked: the view turns to look from that side
  v.compassHits = [];
  for (const [lbl, x, y] of [['N', 0, 1], ['E', 1, 0], ['S', 0, -1], ['W', -1, 0]] as [string, number, number][]) {
    const p = at(x * RM, y * RM, Z);
    const hot = v.cubeHover === `n:${lbl}`;
    v.compassHits.push({ id: `n:${lbl}`, dir: [x, y], x: p[0], y: p[1] });
    if (hot) { ctx.beginPath(); ctx.arc(p[0], p[1], 7.5, 0, Math.PI * 2); ctx.fillStyle = C.hover; ctx.fill(); }
    ctx.save();
    ctx.setTransform(dpr * gx[0] * kc, dpr * gx[1] * kc, -dpr * gy[0] * kc, -dpr * gy[1] * kc, dpr * p[0], dpr * p[1]);
    ctx.fillStyle = hot ? C.hoverInk : lbl === 'N' ? C.north : C.compassInk;
    ctx.fillText(lbl, 0, 4);
    ctx.restore();
  }
  // the glass body in one piece, so it casts a single soft shadow
  const facets = cubeFaces(cam);
  v.cubeFaceCache = facets;
  const trace = (f: CubeFace) => { f.px.forEach((p, i) => { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath(); };
  ctx.save();
  ctx.shadowColor = rgba(C.shadow); ctx.shadowBlur = 10; ctx.shadowOffsetY = 3;
  ctx.fillStyle = rgba(C.body);
  ctx.beginPath();
  for (const f of facets) trace(f);
  ctx.fill();
  ctx.restore();
  // each facet lit by its angle to the light: white where it faces it, faintly blue away from it.
  // They are painted solid on a layer of their own, each edge closed with its own colour, and the
  // layer is laid down see-through in one go, so there is no line or gap between facets.
  v.cubeLayer ||= v.cube.ownerDocument.createElement('canvas');
  const layer = v.cubeLayer;
  if (layer.width !== v.cube.width || layer.height !== v.cube.height) { layer.width = v.cube.width; layer.height = v.cube.height; }
  const lc = ctx2d(layer);
  lc.setTransform(1, 0, 0, 1, 0, 0);
  lc.clearRect(0, 0, layer.width, layer.height);
  lc.setTransform(dpr, 0, 0, dpr, 0, 0);
  lc.lineJoin = 'round';
  for (const f of facets) {
    const b = Math.max(0, Math.min(1, 0.35 + 0.65 * f.nv.dot(NAV_LIGHT)));
    const lo = C.lo[0].map((v, i) => mix([v, C.lo[1][i]]));
    const col = `rgb(${lo.map((v, i) => Math.round(v + (C.hi[i] - v) * b)).join(',')})`;
    lc.beginPath();
    f.px.forEach((p, i) => { if (i) lc.lineTo(p[0], p[1]); else lc.moveTo(p[0], p[1]); });
    lc.closePath();
    lc.fillStyle = col; lc.fill();
    lc.strokeStyle = col; lc.lineWidth = 1; lc.stroke();
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = mix(C.alpha);
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
  // the facet under the pointer, in the accent blue
  const hot = facets.find((f) => f.id === v.cubeHover);
  if (hot) { ctx.beginPath(); trace(hot); ctx.fillStyle = C.hover; ctx.fill(); }
  // the face names, in capitals, drawn in the plane of each face
  ctx.font = `700 100px ${NAV_FONT}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '3px';
  // one size for the side and top names (cap height at most 0.3 of the half-size); BOTTOM fits itself
  const fit = (label: string) => (2 * (1 - CHAMFER) * 0.88) / ctx.measureText(label).width;
  const k0 = Math.min(0.3 / 72, ...['FRONT', 'RIGHT', 'BACK', 'LEFT', 'TOP'].map(fit));
  for (const f of facets) {
    const r2 = f.r2, u2 = f.u2;
    if (!f.label || f.depth < 0.14 || !r2 || !u2) continue;
    const k = Math.min(k0, fit(f.label));
    ctx.save();
    ctx.globalAlpha = Math.min(1, (f.depth - 0.14) / 0.3) * mix(C.labels);
    ctx.setTransform(dpr * r2[0] * k, dpr * r2[1] * k, -dpr * u2[0] * k, -dpr * u2[1] * k, dpr * f.center[0], dpr * f.center[1]);
    ctx.fillStyle = v.cubeHover === f.id ? C.hoverInk : C.ink;
    ctx.fillText(f.label, 0, 4);
    ctx.restore();
  }
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

// The facet under a point of the cube's canvas: the view turns to look along it.
export function cubeFacetAt(v: View3D, x: number, y: number): CubeFace | null { return (v.cubeFaceCache || []).find((f) => pointIn([x, y], f.px)) || null; }

// A compass letter near a point of the cube's canvas.
export function compassAt(v: View3D, x: number, y: number): CompassHit | null { return (v.compassHits || []).find((c) => Math.hypot(c.x - x, c.y - y) < 9) || null; }

function pointIn(p: number[], pts: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
