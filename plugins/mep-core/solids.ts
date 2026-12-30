// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The 3D parts of MEP runs, fittings and components.
import { Part, triangulate, prism, box, mapParts } from '../../src/geometry/solids.js';
import { sweepStations } from '../../src/geometry/sweep3d.js';
import type { Vec2, Vec3 } from '../../src/plugin/geometry.js';
import type { CompGeo, RunGeo } from './regen.js';
import type { Fitting } from './network.js';

const Z = [0, 0, 1];

// A run's straight piece and the fittings it owns, each a closed swept solid.
export function mepRunParts(g: RunGeo) {
  const run = new Part(g.mat);
  run.pos = sweepStations(g.run, triangulate);
  const out = [run];
  for (const f of g.fittings || []) {
    const p = new Part(g.mat);
    for (const st of f.pieces) p.pos = p.pos.concat(sweepStations(st, triangulate));
    out.push(p);
  }
  return out;
}

// One fitting as its own triangle soup (IFC export writes fittings as separate elements).
export function mepFittingPos(f: Fitting) {
  let pos: number[] = [];
  for (const st of f.pieces) pos = pos.concat(sweepStations(st, triangulate));
  return pos;
}

function circlePts(c: Vec3, r: number, n = 20) {
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; out.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]); }
  return out;
}

// Components as simple, recognisable massing in their local frame (x along width, y depth).
export function mepCompParts(g: CompGeo) {
  if (g.family) { // interior library fixture (regen: g.family from the library, local frame)
    const c = Math.cos(g.rot), s = Math.sin(g.rot);
    return mapParts(g.family.parts, (x, y, z) => [g.p[0] + x * c - y * s, g.p[1] + x * s + y * c, (g.zBase ?? 0) + z]);
  }
  const ax = [Math.cos(g.rot), Math.sin(g.rot), 0], ay = [-Math.sin(g.rot), Math.cos(g.rot), 0];
  // (mirrored: each piece at its place turned over left to right; the pieces, boxes and cylinders, are the same both sides)
  const fx = g.mirrored ? -1 : 1;
  const at = (x: number, y: number, z: number): Vec3 => [g.p[0] + ax[0] * fx * x + ay[0] * y, g.p[1] + ax[1] * fx * x + ay[1] * y, g.z0 + z];
  const part = new Part(g.mat);
  const B = (x: number, y: number, z: number, hx: number, hy: number, hz: number, p = part) => box(g.mat, at(x, y, z), ax, ay, Z, hx, hy, hz, p);
  const cyl = (x: number, y: number, r: number, z0: number, z1: number, mat = g.mat) => prism(mat, circlePts(at(x, y, 0), r), [], g.z0 + z0, g.z0 + z1);
  const W = g.w / 2, D = g.d / 2, H = g.h;
  const out = [part];
  switch (g.shape) {
    case 'diffuser':
      B(0, 0, H / 2, W, D, H / 2);
      B(0, 0, -6, W * 0.62, D * 0.62, 6);
      out.push(cyl(0, 0, (g.neck || 250) / 2, H, H + (g.neckH || 150), 'm-galv'));
      break;
    case 'grille': {
      B(0, 0, H / 2, W, D, H / 2);
      const nk = Math.min(g.neck || 400, g.w * 0.8) / 2;
      const np = new Part('m-galv');
      B(0, 0, H + (g.neckH || 150) / 2, nk, nk, (g.neckH || 150) / 2, np);
      out.push(np);
      break;
    }
    case 'ahu':
      B(0, 0, H / 2, W, D, H / 2);
      B(W - 150, 0, H / 2, 150, D + 20, H / 2 + 20);
      break;
    case 'tank': { // overhead water tank on a stand (standH below its base), manhole lid on top
      B(0, 0, H / 2, W, D, H / 2);
      out.push(cyl(0, 0, Math.min(W, D) * 0.3, H, H + 60));
      const sh = g.standH || 0;
      if (sh > 1) { const legs = new Part('m-steel'); for (const sx of [-1, 1]) for (const sy of [-1, 1]) B(sx * (W - 40), sy * (D - 40), -sh / 2, 40, 40, sh / 2, legs); out.push(legs); }
      break;
    }
    case 'pump': // base plate, motor, volute and the outlet neck (+x quarter, on top)
      B(0, 0, 30, W, D, 30);
      B(-W * 0.4, 0, H * 0.45, W * 0.5, D * 0.6, H * 0.35);
      out.push(cyl(W * 0.45, 0, Math.min(D * 0.75, W * 0.4), 60, H * 0.75));
      out.push(cyl(W / 2, 0, Math.min(D * 0.25, 60), H * 0.75, H, 'm-steel'));
      break;
    case 'sump': // underground tank: concrete box with a cover at the top
      B(0, 0, H / 2, W, D, H / 2);
      out.push(cyl(0, 0, Math.min(W, D) * 0.2, H, H + 20, 'm-steel'));
      break;
    case 'heater':
      out[0] = cyl(0, 0, Math.min(W, D), 0, H);
      break;
    case 'wc':
      // on the wall: its body, the bowl in front of it, and the seat
      B(0, D - 130, H * 0.6, W * 0.65, 130, H * 0.4);
      out.push(cyl(0, -D * 0.2, Math.min(W, D * 0.7) * 0.8, H * 0.35, H * 0.95, g.mat), cyl(0, -D * 0.2, Math.min(W, D * 0.7), H * 0.95, H * 1.05, g.mat));
      break;
    case 'basin':
      B(0, 0, H - 75, W, D, 75);
      out.push(cyl(0, -D + 80, 80, 0, H - 150, g.mat));
      break;
    case 'sink':
      B(0, 0, H / 2 - 20, W, D, H / 2 - 20);
      B(0, 0, H - 20, W, D, 20);
      break;
    case 'drain':
      out[0] = cyl(0, 0, W, -2, H);
      break;
    case 'sprinkler':
      out[0] = cyl(0, 0, 14, 10, H);
      out.push(cyl(0, 0, W / 2, 0, 6));
      break;
    case 'downlight':
      out[0] = cyl(0, 0, W / 2, 0, H);
      break;
    default:
      B(0, 0, H / 2, W, D, H / 2);
  }
  return out;
}
