// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The figures a walk shows in third person (src/views/walk.js): a person from the people offered in Settings >
// Walk, loaded on first use, and the simple figure that stands in for one; and what the walk's radar is drawn
// with (where N sits on its rim, a height as text, and a point on it in the model).
import * as THREE from 'three';
import { personOf, personUrl, DEFAULT_PERSON } from './people.js';
import type { Material, Object3D } from './scene3d.js';
import type { GLTF } from '../../vendor/three-addons/loaders/GLTFLoader.js';

/** A three.js AnimationMixer, and one of its AnimationActions. */
type AnimationMixer = THREE.AnimationMixer;
type AnimationAction = THREE.AnimationAction;

/** The person walked as in third person (makePerson): the figure, its animation mixer, and its idle, walk and run with how much each plays. */
export interface Person3D { group: Object3D; mixer: AnimationMixer; actions: Record<string, AnimationAction>; weight: Record<string, number> }
/** The simple figure (makeAvatar): the figure, and its legs and arms, which swing from the hips and shoulders. */
export interface Avatar { group: Object3D; legL: Object3D; legR: Object3D; armL: Object3D; armR: Object3D }
/** Where the radar was drawn (Walk.mapAt): the walker (m), CSS px per metre, and how far the picture is turned. */
export interface RadarAt { cx: number; cy: number; k: number; turn: number }

/**
 * How far from the radar's middle N's centre sits (device px), along `n` (a unit [x, y], y down):
 * on the rim (R), half over its edge, except where it would overlap the storey chip, `avoid`
 * { half: its half width, top: its top edge, both from the middle and with a margin }: there it
 * steps in just far enough to clear it. The canvas reaches past the rim (MAP.pad), so N is never cut.
 */
export function northRadius(R: number, nr: number, n: number[], avoid: { half: number; top: number } | null = null): number {
  const hits = (r: number) => {
    if (!avoid) return false;
    const x = n[0] * r, y = n[1] * r;
    const qx = Math.max(-avoid.half, Math.min(avoid.half, x)), qy = Math.max(avoid.top, y);
    return Math.hypot(x - qx, y - qy) < nr;
  };
  let r = R;
  while (hits(r) && r > R - 4 * nr) r -= 0.5;
  return r;
}

/** A height for the walk bar, to a tenth of a metre, never "-0.0 m". */
export function heightText(z: number): string {
  const t = (Math.round(z * 10) / 10).toFixed(1);
  return `${t === '-0.0' ? '0.0' : t} m`;
}

/** Where a click on the radar falls in the model (m): { cx, cy, k: px per m, turn } and its offset from the centre (px). */
export function radarToModel(m: RadarAt, dx: number, dy: number): number[] {
  // undo the turn, then the scale (screen y runs down)
  const c = Math.cos(-m.turn), s = Math.sin(-m.turn);
  const ux = dx * c - dy * s, uy = dx * s + dy * c;
  return [m.cx + ux / m.k, m.cy - uy / m.k];
}

// Each person's file, fetched when it is first chosen and kept; each walk makes its own person from it.
const personFiles = new Map<string, Promise<ArrayBuffer | null>>();
export function loadPerson(id = DEFAULT_PERSON): Promise<GLTF | null> {
  const key = personOf(id).id;
  let file = personFiles.get(key);
  if (!file) {
    file = fetch(personUrl(key)).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); }).catch(() => null);
    personFiles.set(key, file);
  }
  return file.then(async (buf) => {
    if (!buf) return null;
    try {
      const { GLTFLoader } = await import('../../vendor/three-addons/loaders/GLTFLoader.js');
      return await new GLTFLoader().parseAsync(buf.slice(0), '');
    } catch { return null; }
  });
}

/** The person from its glTF (Y up, facing +Z), stood up in the model (Z up) facing +x, with its idle, walk and run playing. */
export function makePerson(gltf: GLTF): Person3D {
  const group = new THREE.Group(), turn = new THREE.Group();
  turn.rotation.z = Math.PI / 2; // facing +x
  gltf.scene.rotation.x = Math.PI / 2; // Y up to Z up
  turn.add(gltf.scene);
  group.add(turn);
  gltf.scene.traverse((o: Object3D) => { if (o.isMesh) { o.frustumCulled = false; o.userData.walker = true; } });
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const actions: Record<string, AnimationAction> = {}, weight: Record<string, number> = {};
  for (const name of ['idle', 'walk', 'run']) {
    const clip = gltf.animations.find((a) => a.name === name);
    if (!clip) continue;
    actions[name] = mixer.clipAction(clip);
    actions[name].play();
    weight[name] = name === 'idle' ? 1 : 0;
    actions[name].setEffectiveWeight(weight[name]);
  }
  return { group, mixer, actions, weight };
}

// The simple figure, while the person loads: a figure 1.8 m tall facing +x, in a blue top, its legs and
// arms hung from the hips and shoulders so they can swing.
export function makeAvatar(): Avatar {
  const group = new THREE.Group();
  const mat = (c: number) => new THREE.MeshLambertMaterial({ color: c });
  const top = mat(0x1eb5e4), legs = mat(0x0e1e33), skin = mat(0xe8e2d6), shoes = mat(0x22262b);
  // a capsule hanging down from its pivot, `len` long overall
  const limb = (r: number, len: number, m: Material) => {
    const g = new THREE.CapsuleGeometry(r, len - 2 * r, 4, 10);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, -len / 2);
    return new THREE.Mesh(g, m);
  };
  const hip = 0.9, shoulder = 1.45;
  const leg = (y: number) => {
    const p = new THREE.Group();
    p.position.set(0, y, hip);
    p.add(limb(0.078, 0.86, legs));
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.08), shoes);
    shoe.position.set(0.05, 0, -0.86);
    p.add(shoe);
    group.add(p);
    return p;
  };
  const arm = (y: number) => {
    const p = new THREE.Group();
    p.position.set(0, y, shoulder);
    p.add(limb(0.055, 0.6, top));
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), skin);
    hand.position.set(0, 0, -0.63);
    p.add(hand);
    group.add(p);
    return p;
  };
  const legL = leg(0.1), legR = leg(-0.1), armL = arm(0.255), armR = arm(-0.255);
  const torsoG = new THREE.CapsuleGeometry(0.19, 0.36, 4, 14);
  torsoG.rotateX(Math.PI * 0.5);
  const torso = new THREE.Mesh(torsoG, top);
  torso.scale.set(0.68, 1, 1);
  torso.position.set(0, 0, 1.22);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 18, 14), skin);
  head.position.set(0, 0, 1.66);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.1, 10).rotateX(Math.PI / 2), skin);
  neck.position.set(0, 0, 1.53);
  // a cap with its peak to the front, so you can see which way they face
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), legs);
  cap.position.set(0, 0, 1.69);
  const peak = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.17, 0.015), legs);
  peak.position.set(0.12, 0, 1.7);
  group.add(torso, neck, head, cap, peak);
  group.traverse((o: Object3D) => { if (o.isMesh) o.userData = { walker: true }; });
  return { group, legL, legR, armL, armR };
}
