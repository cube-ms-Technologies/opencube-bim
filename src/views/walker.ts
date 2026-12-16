// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The walker (src/views/walk.js drives one in a 3D view): the person, with no DOM. Where they are, how they
// move and turn, gravity on what they stand on, and the camera they see through. Metres, z up.
import * as THREE from 'three';
import type { Box3, Camera, Hit, Mesh, Raycaster, Vector3 } from './scene3d.js';

export const WALK = { eye: 1.62, height: 1.8, radius: 0.3, step: 0.45, walk: 1.4, run: 4.2, jump: 4.4, gravity: 9.81, turn: 1.9 };
const LOOK = 0.0022; // radians per pixel of mouse
export const DOWN = new THREE.Vector3(0, 0, -1), UP = new THREE.Vector3(0, 0, 1);
// in two-point perspective the picture shifts no further than this angle up or down
const SHIFT_MAX = 0.9;

/** What there is to stand on and bump into (Walk.solidList): a mesh, its box in the world (metres), and whether it is walked through. */
export interface Solid { m: Mesh; box: Box3; pass: boolean }
/** One step's input (Walker.step): forward (-1..1), right (-1..1), turn left (-1..1), running, jumping. */
export interface WalkInput { f?: number; s?: number; turn?: number; run?: boolean; jump?: boolean }

export class Walker {
  /** Speed ahead in the last step, m/s: + forward, - backward. */
  declare ahead?: number;
  /** Where the camera was put last (camera). */
  declare camAt?: Vector3;
  /** The eye's height (m), following the feet smoothly up and down steps; null to put it at the feet's height again. */
  declare eyeZ: number | null;
  /** Where the walk began, to go back to after a fall out of the world. */
  declare home?: { p: Vector3; yaw: number };
  /** Speed over the ground, m/s. */
  declare moving: number;
  declare onGround: boolean;
  declare pitch: number;
  /** The feet (m). */
  declare pos: Vector3;
  declare ray: Raycaster;
  declare solids: () => Solid[];
  /** Speed up (m/s). */
  declare vz: number;
  /** Facing, from +x toward +y. */
  declare yaw: number;
  /** `solids()` lists what is there: { m: a mesh, box: its Box3 in the world, pass: walked through }. */
  constructor(solids: () => Solid[]) {
    this.solids = solids;
    this.pos = new THREE.Vector3(); // the feet
    this.yaw = 0; // facing, from +x toward +y
    this.pitch = 0; // looking up (+) or down
    this.vz = 0;
    this.onGround = false;
    this.moving = 0; // speed over the ground, m/s
    this.eyeZ = null;
    this.ray = new THREE.Raycaster();
  }

  place(p: Vector3, yaw = this.yaw): void {
    this.pos.copy(p); this.yaw = yaw; this.vz = 0; this.onGround = true; this.eyeZ = p.z + WALK.eye;
    this.home = { p: p.clone(), yaw };
  }

  near(x0: number, y0: number, x1: number, y1: number, all = false): Mesh[] {
    const out: Mesh[] = [];
    for (const s of this.solids()) if ((all || !s.pass) && s.box.max.x >= x0 && s.box.min.x <= x1 && s.box.max.y >= y0 && s.box.min.y <= y1) out.push(s.m);
    return out;
  }

  cast(o: Vector3, d: Vector3, far: number, list: Mesh[]): Hit | null {
    if (!list.length) return null;
    this.ray.set(o, d); this.ray.near = 0; this.ray.far = far;
    return (this.ray.intersectObjects<Mesh>(list, false) as Hit[])[0] || null; // (meshes' hits: see Hit)
  }

  /** The surface under x, y at or below z (m): a slab, a stair, the ground. With nothing there, the project's zero while you are above it. */
  groundAt(x: number, y: number, z: number): number | null {
    const hit = this.cast(new THREE.Vector3(x, y, z), DOWN, 2000, this.near(x - 0.01, y - 0.01, x + 0.01, y + 0.01));
    if (hit) return hit.point.z;
    return z >= 0 ? 0 : null;
  }

  /** What stops a move of `dist` along the flat unit `dir` from where the feet are: the nearest hit, or null. */
  blocked(dir: Vector3, dist: number): Hit | null {
    const p = this.pos, r = WALK.radius, reach = dist + r;
    const ex = dir.x * reach, ey = dir.y * reach;
    const list = this.near(Math.min(p.x, p.x + ex) - r, Math.min(p.y, p.y + ey) - r, Math.max(p.x, p.x + ex) + r, Math.max(p.y, p.y + ey) + r);
    if (!list.length) return null;
    const side = new THREE.Vector3(-dir.y, dir.x, 0).multiplyScalar(r * 0.75);
    // from the knees (above a step) to the head, and from the shoulders at chest height
    const from = [[0, WALK.step + 0.05], [0, 1.05], [0, WALK.height - 0.1], [1, 1.05], [-1, 1.05]];
    let best: Hit | null = null;
    for (const [s, h] of from) {
      const o = new THREE.Vector3(p.x + side.x * s, p.y + side.y * s, p.z + h);
      const hit = this.cast(o, dir, reach, list);
      if (hit && (!best || hit.distance < best.distance)) best = hit;
    }
    return best;
  }

  /** Moves the feet across the floor by dx, dy, stopping at what is in the way and sliding along it. */
  move(dx: number, dy: number): void {
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return;
    const dir = new THREE.Vector3(dx / len, dy / len, 0);
    const hit = this.blocked(dir, len);
    if (!hit) { this.pos.x += dx; this.pos.y += dy; return; }
    const ok = Math.max(0, hit.distance - WALK.radius - 0.01);
    this.pos.x += dir.x * ok; this.pos.y += dir.y * ok;
    const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : dir.clone().negate();
    n.z = 0;
    if (n.lengthSq() < 1e-6) return;
    n.normalize();
    if (n.x * dir.x + n.y * dir.y > 0) n.negate();
    const rest = len - ok;
    let sx = dir.x * rest, sy = dir.y * rest;
    const into = sx * n.x + sy * n.y;
    sx -= n.x * into; sy -= n.y * into;
    const sl = Math.hypot(sx, sy);
    if (sl < 1e-5) return;
    if (!this.blocked(new THREE.Vector3(sx / sl, sy / sl, 0), sl)) { this.pos.x += sx; this.pos.y += sy; }
  }

  /** One step of `dt` seconds: input { f: forward -1..1, s: right -1..1, turn: left -1..1, run, jump }. */
  step(dt: number, inp: WalkInput = {}): void {
    this.yaw += (inp.turn || 0) * WALK.turn * dt;
    let f = inp.f || 0, s = inp.s || 0;
    const m = Math.hypot(f, s);
    if (m > 1) { f /= m; s /= m; }
    const sp = inp.run ? WALK.run : WALK.walk;
    const c = Math.cos(this.yaw), sn = Math.sin(this.yaw);
    const x0 = this.pos.x, y0 = this.pos.y;
    this.move((c * f + sn * s) * sp * dt, (sn * f - c * s) * sp * dt);
    this.moving = Math.hypot(this.pos.x - x0, this.pos.y - y0) / Math.max(dt, 1e-3);
    this.ahead = ((this.pos.x - x0) * c + (this.pos.y - y0) * sn) / Math.max(dt, 1e-3); // + forward, - backward
    if (inp.jump && this.onGround) { this.vz = WALK.jump; this.onGround = false; }
    const was = this.onGround;
    this.vz -= WALK.gravity * dt;
    let z = this.pos.z + this.vz * dt;
    if (this.vz > 0) { // the head stops at a ceiling
      const top = this.cast(new THREE.Vector3(this.pos.x, this.pos.y, this.pos.z + 0.2), UP, WALK.height - 0.2 + this.vz * dt + 0.02, this.near(this.pos.x - 0.01, this.pos.y - 0.01, this.pos.x + 0.01, this.pos.y + 0.01));
      if (top) { this.vz = 0; z = Math.min(z, top.point.z - WALK.height); }
    }
    const g = this.groundAt(this.pos.x, this.pos.y, this.pos.z + WALK.step);
    // land, step up, or keep to the floor going down a stair or a ramp
    if (g != null && (z <= g || (was && this.vz <= 0 && this.pos.z - g <= WALK.step))) { z = g; this.vz = 0; this.onGround = true; } else this.onGround = false;
    this.pos.z = z;
    // fallen out of the world: back to where the walk began
    if (this.home && this.pos.z < this.home.p.z - 200) this.place(this.home.p, this.home.yaw);
    // the eye follows the feet, smoothly up and down steps
    const eye = this.pos.z + WALK.eye;
    this.eyeZ = this.eyeZ == null || !this.onGround || Math.abs(eye - this.eyeZ) > 1 ? eye : this.eyeZ + (eye - this.eyeZ) * Math.min(1, dt * 14);
  }

  /** Takes them to x, y (m), standing on what is there at or below z (m): a slab, a stair, the ground. */
  teleport(x: number, y: number, z: number, yaw = this.yaw): boolean {
    const g = this.groundAt(x, y, z);
    const pitch = this.pitch;
    this.place(new THREE.Vector3(x, y, g ?? z), yaw);
    this.pitch = pitch;
    this.eyeZ = null;
    return g != null;
  }

  look(dx: number, dy: number): void {
    this.yaw -= dx * LOOK;
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - dy * LOOK));
  }

  /** Where they look, a unit vector. */
  facing(): Vector3 {
    const cp = Math.cos(this.pitch);
    return new THREE.Vector3(Math.cos(this.yaw) * cp, Math.sin(this.yaw) * cp, Math.sin(this.pitch));
  }

  /**
   * The camera: through their eyes, or `back` metres behind and a little above their head. In
   * two-point perspective it stays level (verticals stay vertical) and the picture shifts up or
   * down to where they look, as a shift lens does.
   */
  camera(aspect: number, third = false, back = 3.4, twoPoint = false): Camera {
    const fov = third ? 60 : 70;
    const cam = new THREE.PerspectiveCamera(fov, aspect || 1, 0.03, 5000);
    cam.up.copy(UP);
    const pitch = this.pitch;
    if (twoPoint) this.pitch = Math.max(-SHIFT_MAX, Math.min(SHIFT_MAX, pitch));
    const f = this.facing();
    if (twoPoint) this.pitch = pitch;
    const eye = new THREE.Vector3(this.pos.x, this.pos.y, this.eyeZ ?? this.pos.z + WALK.eye);
    let target: Vector3;
    if (third) {
      const head = eye.clone().add(new THREE.Vector3(0, 0, 0.25));
      const want = head.clone().addScaledVector(f, -back).add(new THREE.Vector3(0, 0, 0.5));
      const d = want.clone().sub(head);
      const L = d.length();
      d.normalize();
      // a wall behind them brings the camera in
      const hit = this.cast(head, d, L, this.near(Math.min(head.x, want.x) - 0.3, Math.min(head.y, want.y) - 0.3, Math.max(head.x, want.x) + 0.3, Math.max(head.y, want.y) + 0.3));
      cam.position.copy(hit ? head.clone().addScaledVector(d, Math.max(0.2, hit.distance - 0.25)) : want);
      target = head.clone().addScaledVector(f, 2.5);
    } else {
      cam.position.copy(eye);
      target = eye.clone().add(f);
    }
    if (twoPoint) {
      // look level toward the target, then shift the picture so the target is in the middle
      const to = target.clone().sub(cam.position);
      const flat = Math.hypot(to.x, to.y) || 1e-6;
      cam.lookAt(cam.position.clone().add(new THREE.Vector3(to.x / flat, to.y / flat, 0)));
      cam.updateProjectionMatrix();
      const shift = to.z / flat / Math.tan((fov * Math.PI) / 360);
      cam.projectionMatrix.elements[9] = shift;
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    } else {
      cam.lookAt(target);
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    this.camAt = cam.position.clone();
    return cam;
  }
}
