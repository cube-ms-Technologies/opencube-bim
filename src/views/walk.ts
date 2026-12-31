// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Walk: move through the model on foot, as in a game (W A S D, mouse look, Shift runs, Space jumps,
// V first/third person, P two-point perspective, M minimap, T go to where you look, Esc leaves and
// restores the camera). Gravity keeps the walker on slabs, stairs, ramps and the ground (steps up
// to WALK.step are climbed); walls, glazing, railings, columns and furniture stop them and they
// slide along; doors let them through. Units are metres, as in the 3D scene (z up).
//
// Walker (src/views/walker.js) is the person (position, moves, gravity, camera) with no DOM; Walk drives a
// Walker in a 3D view (src/views/view3d.js): input, the frame loop, the third-person figure (its figures:
// src/views/walkFigures.js) and the controls.
//
// In third person they are Microsoft Rocketbox avatars (MIT), chosen in Settings > Walk
// (src/views/people.js); only the chosen one is loaded, on first use, and a simple figure stands
// in until then or if it cannot be loaded.
import * as THREE from 'three';
import { app, shell } from '../ctx.js';
import { icon } from '../ui/icons.js';
import { Tool } from '../tools/tool.js';
import { keptPlans } from './display.js';
import { classTrait } from '../model/foreign.js';
import { RADAR, radarItem, radarLayers, radarTheme } from './radar.js';
import type { RadarStyle } from './radar.js';
// (the radar's palette and layers are read from here too)
export { RADAR, radarLayers, radarTheme } from './radar.js';
export type { RadarPalette, RadarStyle } from './radar.js';
import { personOf, DEFAULT_PERSON, thirdPersonOffered } from './people.js';
import { subRef } from '../model/nested.js';
import type { LevelRec, ViewRec } from '../model/doc.js';
import type { Item } from './painter.js';
import type { PointLike } from '../core/geom.js';
import type { PointerInput } from '../plugin-api/tools.js';
import type { OverlayGfx, ViewController } from '../tools/tool.js';
import type { Camera, Hit, Mesh, Object3D, TempHide, Vector3 } from './scene3d.js';
import type { View3D } from './view3d.js';
import { DOWN, UP, WALK, Walker } from './walker.js';
import type { Solid, WalkInput } from './walker.js';
import { heightText, loadPerson, makeAvatar, makePerson, northRadius, radarToModel } from './walkFigures.js';
import type { Avatar, Person3D, RadarAt } from './walkFigures.js';
import { hasPoint } from '../model/fields.js';
import { ctx2d, part } from '../ui/dom.js';
import { viewing } from '../ui/device.js';

/** A spot to walk from, picked in a plan: its plan point (mm), its storey and the way to face. */
export interface WalkSpot { p?: readonly number[]; levelId?: string; yaw?: number }
/** A storey there is somewhere to stand on (Walk.standable): its height (m) and a spot on it (m). */
interface Stand { lv: LevelRec; z: number; p: number[] }
/** The radar's picture of a storey (Walk.mapPicture): what it was drawn for, its scale (px per mm), the extent it covers (mm), its canvas and its storey. */
interface MapPicture { key: string; s: number; b: { minX: number; minY: number; maxX: number; maxY: number }; c: HTMLCanvasElement; lv: string }
/** What Walk listens to while it is on (bind), to stop listening when it stops. */
interface WalkHandlers {
  keydown: (e: KeyboardEvent) => void; keyup: (e: KeyboardEvent) => void; blur: () => void;
  down: (e: PointerEvent) => void; move: (e: PointerEvent) => void; up: (e: PointerEvent) => void; leave: () => void;
  wheel: (e: WheelEvent) => void; eat: (e: Event) => void; lock: () => void; lockErr: () => void;
}
/** How a click reads the keys held (Ctrl adds to the selection, Shift takes away). */
type ClickKeys = { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean };

// walked through: doors (they open as you come), openings, and what is not built (rooms, zones, lines);
// and the classes that say so (walk: 'pass' in categories.register: what is inside its host, a site's limits)
export const PASS: Set<string | undefined> = new Set(['door', 'opening', 'shaft', 'room', 'roomSep', 'modelLine', 'grid', 'level', 'refplane']);
// where a walk may start when the middle of the view is on it; and the classes that say so (walk: 'floor')
const FLOORS: Set<string | undefined> = new Set(['floor', 'stair', 'ramp', 'topo', 'footing']); // (a pile cap is a footing)
// (where the plugin of a class is not loaded, what the project saved of it: classTrait in src/model/foreign.js)
export const passes = (cat: string | undefined): boolean => PASS.has(cat) || classTrait(app.doc, cat, 'walk') === 'pass';
const isFloorCat = (cat: string | undefined): boolean => FLOORS.has(cat) || classTrait(app.doc, cat, 'walk') === 'floor';
// what "the building" is when a walk starts in front of it
const BUILDING: Set<string | undefined> = new Set(['wall', 'floor', 'roof', 'column', 'acolumn', 'stair', 'ramp', 'door', 'window']);
const RUN_FROM = 2.6; // m/s: faster than this they run
// the minimap: its size on screen (px, a share of the view's), how much it shows across (m), at
// first and at most; and the room round it (px) where N, riding half over the rim, is drawn
const MAP = { minPx: 130, maxPx: 220, share: 0.3, span: 40, min: 12, max: 260, pad: 12 };
const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space', 'KeyV', 'KeyP', 'KeyM', 'KeyT']);

/** The walk going on, in whichever 3D view. */
export const walking = (): Walk | null => ([...(app.ui?.controllers?.values?.() || [])].find((c) => c.walk)?.walk as Walk | null | undefined) || null;

/**
 * Walk: in a plan view, pick the spot to start from (or to go to, with a walk going on); in a 3D
 * view, start walking there (opening the 3D view first from any other view), or stop.
 */
export async function startWalk(): Promise<void> {
  let c = shell().activeView;
  if (c?.kind === 'plan' && c.view?.levelId) { shell().setTool(new WalkHereTool()); return; }
  if (c?.kind !== '3d') {
    const w = walking();
    if (w) { shell().activateView(w.v.id); return; }
    c = await open3d();
  }
  if (c?.kind !== '3d') { shell().toast('Walk works in a 3D view.', 'warn'); return; }
  if (c.walk) { c.walk.stop(); return; }
  new Walk(c as View3D).start();
}

async function open3d() {
  app.commands.run('view3d');
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); // laid out and sized
  return shell().activeView;
}

/** Walk from a spot { p: [x, y] mm, levelId, yaw }: the walk going on goes there, or one starts there in the 3D view. */
export async function walkAt(at: WalkSpot = {}): Promise<void> {
  if (!at.p) return startWalk();
  const w = walking();
  if (w) {
    shell().activateView(w.v.id);
    w.go(at);
    return;
  }
  const c = await open3d();
  if (c?.kind !== '3d') { shell().toast('Walk works in a 3D view.', 'warn'); return; }
  new Walk(c as View3D).start(at);
}

/** Walk from Here in a plan: click the spot; press and drag to face a way. */
export class WalkHereTool extends Tool {
  /** Where the button went down (the spot), where it is dragged to (the way to face) and where the pointer is: plan points (mm). */
  declare a: readonly number[] | null;
  declare at: readonly number[] | null;
  declare b: readonly number[] | null;
  declare label: string;
  declare name: string;
  constructor() { super(); this.name = 'walkHere'; this.label = 'Walk from Here'; this.a = null; this.b = null; this.at = null; }
  wantsSnap(): boolean { return false; }
  start(): void { this.setPrompt(walking() ? 'Click where the walker should go; press and drag to face a way. Esc cancels.' : 'Click where to start walking; press and drag to face a way. Esc cancels.'); }
  escape(): boolean { if (!this.a) return false; this.a = null; this.b = null; this.redraw(); return true; }
  onDown(ev: PointerInput, v: ViewController): void { if (v?.kind !== 'plan') return; this.a = ev.p; this.b = null; this.redraw(); }
  onMove(ev: PointerInput): void { this.at = ev.p; if (this.a) this.b = ev.p; this.redraw(); }
  onUp(_ev: PointerInput, v: ViewController): void {
    if (!this.a || v?.kind !== 'plan') return;
    const a = this.a, b = this.b && Math.hypot(this.b[0] - a[0], this.b[1] - a[1]) > 400 ? this.b : null;
    const yaw = b ? Math.atan2(b[1] - a[1], b[0] - a[0]) : Math.PI / 2;
    const levelId = v.view?.levelId;
    this.a = null;
    shell().setTool(null);
    walkAt({ p: a, yaw, levelId });
  }
  // a person marker where they will stand, with the way they will face
  drawOverlay(og: OverlayGfx): void {
    const p = this.a || this.at;
    if (!p) return;
    const r = 450;
    og.circle(p, r, { color: '#1f6fe5', w: 1.6, fill: 'rgba(31,111,229,0.18)' });
    const to = this.a && this.b && Math.hypot(this.b[0] - p[0], this.b[1] - p[1]) > 400 ? this.b : [p[0], p[1] + 1500];
    const d = Math.hypot(to[0] - p[0], to[1] - p[1]) || 1, u = [(to[0] - p[0]) / d, (to[1] - p[1]) / d];
    const tip = [p[0] + u[0] * (r + 900), p[1] + u[1] * (r + 900)];
    og.line([p[0] + u[0] * r, p[1] + u[1] * r], tip, { color: '#1f6fe5', w: 2 });
    og.line(tip, [tip[0] - u[0] * 350 - u[1] * 220, tip[1] - u[1] * 350 + u[0] * 220], { color: '#1f6fe5', w: 2 });
    og.line(tip, [tip[0] - u[0] * 350 + u[1] * 220, tip[1] - u[1] * 350 - u[0] * 220], { color: '#1f6fe5', w: 2 });
  }
}

export class Walk {
  /** What the aim (what a click would select) was last looked for at, and when. */
  declare aimKey?: string | null;
  declare aimT?: number;
  /** The simple figure, while the person loads. */
  declare avatar?: Avatar;
  /** How far the camera is behind them in third person (m). */
  declare back: number;
  /** What there is to stand on and bump into (solidList), when it was gathered and for what hiding. */
  declare cache?: Solid[];
  declare cacheAt?: number;
  declare cacheTemp?: TempHide | null;
  /** A drag that looks round (where the pointer cannot be captured): where the pointer was. */
  declare drag?: { x: number; y: number } | null;
  /** When the view was last drawn. */
  declare drawn?: number;
  declare h?: WalkHandlers | null;
  /** The controls over the view. */
  declare hudEl?: HTMLDivElement;
  declare jump: boolean;
  /** The keys held (KeyboardEvent.code). */
  declare keys: Set<string>;
  /** The last frame's time. */
  declare last: number;
  /** Whether the walk's view is the one in use. */
  declare live?: boolean;
  declare mapAt?: RadarAt | null;
  declare mapOn: boolean;
  /** The plans the radar is drawn from, kept between pictures (display.js keptPlans). */
  declare mapPlans?: ReturnType<typeof keptPlans>;
  declare mapSig?: string;
  /** How much the radar shows across (m). */
  declare mapSpan: number;
  /** The pointer cannot be captured here: the mouse looks round by dragging. */
  declare noLock?: boolean;
  declare on: boolean;
  /** The person walked as in third person, once loaded. */
  declare person?: Person3D | null;
  declare personAsked?: boolean;
  declare personId: string;
  /** The stride: where the legs are in their swing, and how far they swing. */
  declare phase: number;
  declare swing: number;
  declare picture?: MapPicture;
  /** The pointer in the view (CSS px), where it cannot be captured. */
  declare pointer?: number[] | null;
  /** A left button down that selects when let go, if the view hardly turned: where (client px; null at the cross), and how far it turned. */
  declare press?: { at: number[] | null; moved: number } | null;
  declare raf: number;
  /** The 3D view's camera before the walk, put back when it stops. */
  declare saved: { target: Vector3; pos: Vector3; size: number };
  /** Where a thumb pushes them (the viewer on phones and tablets): ahead and to the right, -1 to 1 each, and whether they run. */
  declare stick?: { f: number; s: number; run?: boolean } | null;
  /** What the last frame drawn showed: the view is drawn again when it changes. */
  declare sig?: string;
  /** The storeys there is somewhere to stand on (standable), and what they were worked out for. */
  declare stands?: { key: string; list: Stand[] };
  declare third: boolean;
  declare twoPoint: boolean;
  /** The 3D view walked in. */
  declare v: View3D;
  declare walker: Walker;
  constructor(view: View3D) {
    this.v = view;
    this.third = false;
    this.twoPoint = !!app.prefs?.walkTwoPoint;
    this.personId = personOf(app.prefs?.walkPerson || DEFAULT_PERSON).id;
    this.mapOn = !viewing() && app.prefs?.walkMinimap !== false;
    this.mapSpan = MAP.span;
    this.back = 3.4;
    this.keys = new Set();
    this.jump = false;
    this.phase = 0; this.swing = 0;
    this.on = false;
  }

  /**
   * What there is to stand on and bump into: the view's visible meshes, gathered again now and then
   * (and at once when something is hidden or shown). What is hidden can be walked through, but
   * hidden floors, stairs, ramps and ground still hold them up, so isolating a few elements does not
   * drop them through the building.
   */
  solidList(): Solid[] {
    const now = performance.now();
    const temp = this.v?.temp || null;
    if (!this.cache || now - (this.cacheAt ?? 0) > 1500 || temp !== this.cacheTemp) {
      const out: Solid[] = [];
      const add = (m: Mesh) => {
        const g = m.geometry;
        if (!g) return;
        if (!g.boundingBox) g.computeBoundingBox();
        if (m.isInstancedMesh && !m.boundingBox) m.computeBoundingBox();
        const box = m.isInstancedMesh ? m.boundingBox : g.boundingBox; // (one shape drawn many times: the box of them all)
        if (!box) return;
        out.push({ m, box: box.clone().applyMatrix4(m.matrixWorld), pass: passes(app.doc.el(m.userData?.id)?.cat) });
      };
      for (const m of app.scene3d.meshes()) add(m);
      for (const o of app.scene3d.objs.values()) {
        if (o.group.visible || o.ghost || !isFloorCat(app.doc.el(o.group.userData?.id)?.cat)) continue;
        o.group.updateMatrixWorld(true);
        for (const m of o.meshes) add(m);
      }
      this.cache = out; this.cacheAt = now; this.cacheTemp = temp;
    }
    return this.cache;
  }

  // Where the walk starts: on the floor in the middle of the view, else in front of the building.
  spawn(): { p: Vector3; yaw: number } {
    const v = this.v, cam = v.camera();
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(0, 0), cam);
    const sb = v.cut || v.view?.sectionBox;
    const inside = (p: Vector3) => !sb || [p.x, p.y, p.z].every((c, i) => c * 1000 >= sb.min[i] - 1 && c * 1000 <= sb.max[i] + 1);
    const catOf = (o: Object3D) => app.doc.el(o.userData?.id)?.cat;
    const hit: Hit | undefined = (rc.intersectObjects<Mesh>(app.scene3d.meshes(), false) as Hit[]).find((h: Hit) => inside(h.point) && !passes(catOf(h.object)));
    const fwd = new THREE.Vector3();
    cam.getWorldDirection(fwd);
    fwd.z = 0;
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 1, 0);
    fwd.normalize();
    const yaw = Math.atan2(fwd.y, fwd.x);
    if (hit && hit.distance < 60) {
      const n = hit.face?.normal.clone().transformDirection(hit.object.matrixWorld);
      if (n && n.z > 0.7 && isFloorCat(catOf(hit.object))) return { p: hit.point.clone(), yaw };
      // a wall or the like: stand a step back from it, on whatever is below
      const p = hit.point.clone().addScaledVector(rc.ray.direction, -1);
      const g = this.walker.groundAt(p.x, p.y, p.z);
      if (g != null && p.z - g < 6) return { p: new THREE.Vector3(p.x, p.y, g), yaw };
    }
    const box = new THREE.Box3();
    for (const o of app.scene3d.objs.values()) if (o.group.visible && BUILDING.has(app.doc.el(o.group.userData?.id)?.cat)) box.expandByObject(o.group);
    if (box.isEmpty()) box.copy(v.modelBox());
    const c = box.getCenter(new THREE.Vector3());
    let ext = 0;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) ext = Math.max(ext, Math.abs((x - c.x) * fwd.x + (y - c.y) * fwd.y));
    const x = c.x - fwd.x * (ext + 6), y = c.y - fwd.y * (ext + 6);
    return { p: new THREE.Vector3(x, y, this.walker.groundAt(x, y, Math.max(box.max.z, 0) + 50) ?? 0), yaw };
  }

  start(at: WalkSpot | null = null): void {
    const v = this.v;
    this.saved = { target: v.target.clone(), pos: v.camPos.clone(), size: v.size };
    this.walker = new Walker(() => this.solidList());
    if (at?.p) this.go(at);
    else { const { p, yaw } = this.spawn(); this.walker.place(p, yaw); }
    v.walk = this;
    v.setHover?.(null);
    app.ui?.focusCanvas?.(); // the keys go to the walk, not to the button that started it
    v.el.classList.add('walking');
    // (in the viewer on phones and tablets the walk is worked with its thumb pad and a finger: src/ui/mobile/)
    if (!viewing()) { this.hud(); this.bind(); }
    this.on = true;
    this.last = performance.now();
    this.raf = v.win().requestAnimationFrame((t) => this.tick(t));
    if (!viewing()) shell().setPrompt?.(`Walking: W A S D to walk, the mouse to look (click the view first; then a click selects what the cross is on), Shift to run, Space to jump, ${thirdPersonOffered() ? 'V for third person, ' : ''}F8 hides the overlays, Esc to stop.`);
    app.viewbar?.refresh?.();
  }

  /** Goes to a spot picked in a plan: { p: [x, y] mm, levelId, yaw }, on that storey's floor. */
  go(at: WalkSpot): void {
    if (!hasPoint(at)) return;
    const z = (app.doc.elev?.(at.levelId) ?? app.doc.el(at.levelId)?.elevation ?? this.walker.pos.z * 1000) / 1000;
    this.walker.teleport(at.p[0] / 1000, at.p[1] / 1000, z + 1.2, at.yaw ?? this.walker.yaw);
    this.sig = ''; this.mapAt = null;
  }

  // T: to the spot in the middle of the view (on a floor there, or before a wall)
  goAhead(): void {
    const cam = this.v.cam;
    if (!cam) return;
    const w = this.walker, rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(0, 0), cam);
    rc.far = 400;
    const hit = rc.intersectObjects(w.near(-1e9, -1e9, 1e9, 1e9), false)[0];
    if (!hit) { shell().toast('Look at a floor or the ground to go there.', 'warn'); return; }
    const n = hit.face?.normal.clone().transformDirection(hit.object.matrixWorld);
    const p = n && n.z > 0.6 ? hit.point : hit.point.clone().addScaledVector(rc.ray.direction, -0.6);
    w.teleport(p.x, p.y, p.z + 0.05);
    this.sig = ''; this.mapAt = null;
  }

  setPerson(id: string): void {
    const next = personOf(id).id;
    if (next === this.personId) return;
    this.personId = next;
    if (this.person) { this.person.group.parent?.remove(this.person.group); this.person.mixer.stopAllAction(); }
    this.person = null;
    this.personAsked = false;
    this.sig = '';
  }

  stop(): void {
    if (!this.on) return;
    this.on = false;
    const v = this.v, win = v.win(), d = win.document;
    win.cancelAnimationFrame(this.raf);
    this.unbind();
    if (d.pointerLockElement === v.over) d.exitPointerLock?.();
    this.hudEl?.remove();
    v.el.classList.remove('walking');
    if (this.avatar) { this.avatar.group.parent?.remove(this.avatar.group); this.avatar.group.traverse((o: Object3D) => { o.geometry?.dispose?.(); }); }
    if (this.person) { this.person.group.parent?.remove(this.person.group); this.person.mixer.stopAllAction(); }
    v.walk = null;
    v.setHover?.(null);
    v.target.copy(this.saved.target); v.camPos.copy(this.saved.pos); v.size = this.saved.size;
    v.schedule();
    shell().setPrompt?.('');
    app.viewbar?.refresh?.();
  }

  input(): WalkInput {
    const k = this.keys, on = (...c: string[]) => c.some((x) => k.has(x));
    const push = (n?: number) => (n ? Math.max(-1, Math.min(1, n)) : 0);
    const inp = {
      f: push((on('KeyW', 'ArrowUp') ? 1 : 0) - (on('KeyS', 'ArrowDown') ? 1 : 0) + push(this.stick?.f)),
      s: push((on('KeyD') ? 1 : 0) - (on('KeyA') ? 1 : 0) + push(this.stick?.s)),
      turn: (on('ArrowLeft') ? 1 : 0) - (on('ArrowRight') ? 1 : 0),
      run: on('ShiftLeft', 'ShiftRight') || !!this.stick?.run,
      jump: this.jump,
    };
    this.jump = false;
    return inp;
  }

  tick(t: number): void {
    if (!this.on) return;
    const v = this.v;
    if (!v.el.isConnected || !app.doc?.view(v.id)) { this.stop(); return; }
    const dt = Math.min(0.05, Math.max(0, (t - this.last) / 1000));
    this.last = t;
    const w = this.walker;
    // another view in use: the walk waits (keys go to the app), and carries on when this view is clicked
    const live = shell().activeView === v;
    if (live !== this.live) { this.live = live; this.keys.clear(); this.hudEl?.classList.toggle('paused', !live); }
    w.step(dt, live ? this.input() : {});
    // the stride: legs and arms swing with the speed
    const target = Math.min(1, w.moving / WALK.walk) * (w.onGround ? 0.55 : 0.15);
    this.swing += (target - this.swing) * Math.min(1, dt * 8);
    this.phase += dt * (2.2 + w.moving * 1.6);
    // the person breathes, walks and runs as they move (every frame while they are seen)
    const alive = this.third && this.person;
    if (alive) this.animate(dt);
    // draw only when something changed (or now and then, for edits made meanwhile)
    const sig = [w.pos.x, w.pos.y, w.pos.z, w.yaw, w.pitch, w.eyeZ, this.third, this.back, this.swing > 0.01 ? this.phase : 0, alive ? t : 0].map((x) => (typeof x === 'number' ? x.toFixed(4) : x)).join();
    if (sig !== this.sig || t - (this.drawn || 0) > 500) { this.sig = sig; this.drawn = t; v.render(); this.where(); }
    this.aimAt(t);
    this.drawMap();
    this.raf = v.win().requestAnimationFrame((tt) => this.tick(tt));
  }

  camera(aspect: number): Camera { return this.walker.camera(aspect, this.third, this.back, this.twoPoint); }

  setTwoPoint(on: boolean): void {
    this.twoPoint = on;
    if (app.prefs) app.prefs.walkTwoPoint = on; // kept in this browser
    this.hudEl?.querySelector('.walk-2p')?.classList.toggle('on', on);
    this.hudEl?.querySelector('.walk-2p')?.setAttribute('aria-pressed', String(on));
    this.sig = '';
  }

  // The person: loaded the first time third person is shown; the simple figure stands in meanwhile.
  wantPerson(): void {
    if (this.personAsked) return;
    this.personAsked = true;
    const id = this.personId;
    loadPerson(id).then((gltf) => {
      if (!gltf || !this.on || id !== this.personId) return;
      this.person = makePerson(gltf);
      this.sig = '';
    });
  }

  // idle, walk and run blended by how fast they go, the legs timed to the ground
  animate(dt: number): void {
    const p = this.person, w = this.walker;
    if (!p) return;
    const s = w.onGround ? w.moving : 0;
    const want: Record<string, number> = { idle: s < 0.15 ? 1 : 0, walk: s >= 0.15 && s < RUN_FROM ? 1 : 0, run: s >= RUN_FROM ? 1 : 0 };
    for (const k of Object.keys(p.actions)) {
      p.weight[k] += (want[k] - p.weight[k]) * Math.min(1, dt * 7);
      p.actions[k].setEffectiveWeight(p.weight[k]);
    }
    const dir = (w.ahead ?? 1) < -0.05 ? -1 : 1; // walking backwards plays the steps backwards
    const pace = personOf(this.personId).pace;
    p.actions.walk.setEffectiveTimeScale(dir * Math.max(0.6, Math.min(1.8, s / pace.walk)));
    p.actions.run.setEffectiveTimeScale(dir * Math.max(0.7, Math.min(1.6, s / pace.run)));
    p.mixer.update(dt);
  }

  // The person (or the simple figure) seen in third person, added to the scene only while this view draws.
  stage(scene: Object3D): void {
    if (!this.third) return;
    this.wantPerson();
    const w = this.walker;
    if (w.camAt && w.camAt.distanceTo(new THREE.Vector3(w.pos.x, w.pos.y, (w.eyeZ ?? w.pos.z) + 0.25)) < 0.7) return; // the camera is in their head
    if (this.person) {
      const g = this.person.group;
      g.position.set(w.pos.x, w.pos.y, w.pos.z);
      g.rotation.z = w.yaw;
      g.updateMatrixWorld(true);
      scene.add(g);
      return;
    }
    this.avatar ||= makeAvatar();
    const a = this.avatar;
    a.group.position.set(w.pos.x, w.pos.y, w.pos.z);
    a.group.rotation.z = w.yaw;
    const s = Math.sin(this.phase) * this.swing;
    a.legL.rotation.y = s; a.legR.rotation.y = -s;
    a.armL.rotation.y = -s * 0.8; a.armR.rotation.y = s * 0.8;
    a.group.updateMatrixWorld(true);
    scene.add(a.group);
  }

  unstage(scene: Object3D): void {
    const a = this.avatar, p = this.person;
    if (a?.group.parent === scene) scene.remove(a.group);
    if (p?.group.parent === scene) scene.remove(p.group);
  }

  // A small cross in the middle of the view: always in first person, and in third person while the
  // mouse looks round (a click selects what it is on). None while the overlays are hidden (F8).
  overlay(): void {
    const v = this.v, ctx = ctx2d(v.over);
    ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
    ctx.clearRect(0, 0, v.W, v.H);
    v.hot = [];
    if ((this.third && !this.locked()) || v.el.classList.contains('bare')) return;
    const x = v.W / 2, y = v.H / 2;
    for (const [ink, lw] of [['rgba(255,255,255,0.85)', 3.2], ['rgba(14,30,51,0.85)', 1.4]] as [string, number][]) {
      ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x - 7, y); ctx.lineTo(x - 3, y); ctx.moveTo(x + 3, y); ctx.lineTo(x + 7, y); ctx.moveTo(x, y - 7); ctx.lineTo(x, y - 3); ctx.moveTo(x, y + 3); ctx.lineTo(x, y + 7); ctx.stroke();
    }
  }

  /** Whether the mouse looks round (the pointer is captured by this view). */
  locked(): boolean { return this.v.win().document.pointerLockElement === this.v.over; }

  /** Where a click would select (px in the view): the cross while the mouse looks round, the pointer where it cannot be captured, else nowhere. */
  aim(): number[] | null {
    const v = this.v;
    if (!this.on || shell().activeView !== v) return null;
    if (this.locked()) return [v.W / 2, v.H / 2];
    return this.noLock && this.pointer ? this.pointer : null;
  }

  // What a click would select is outlined (and named on the status line), as under the pointer in
  // the 3D view: looked for again when they move, look round or the model changes, a few times a second.
  aimAt(t: number): void {
    const v = this.v, w = this.walker;
    const at = v.el.classList.contains('bare') ? null : this.aim();
    const key = at ? `${[w.pos.x, w.pos.y, w.eyeZ ?? w.pos.z, w.yaw, w.pitch, this.back, at[0], at[1]].map((x) => x.toFixed(3)).join()}|${this.third}|${this.twoPoint}|${app.doc.epoch}` : '';
    if (key === this.aimKey || (key && t - (this.aimT || 0) < 90)) return;
    this.aimKey = key; this.aimT = t;
    const c = at && v.cam ? v.candidatesAt(at[0], at[1])[0] : null;
    v.setHover?.(c?.id || null, c?.sub ?? null);
  }

  /**
   * A click: selects what is at `at` (client px), or at the cross when `at` is null, as a click in
   * the 3D view does: Ctrl adds it to the selection, Shift takes it away, and nothing there clears it.
   * A tool other than Modify is handed what was picked instead.
   */
  pick(at: number[] | null, e: ClickKeys = {}): string[] {
    const v = this.v, r = v.over.getBoundingClientRect();
    const [sx, sy] = at ? [at[0] - r.left, at[1] - r.top] : [v.W / 2, v.H / 2];
    if (!v.cam) v.render();
    const c = v.candidatesAt(sx, sy)[0];
    const ids = c ? [c.sub != null ? subRef(c.id, c.sub) : c.id] : [];
    const opts = c?.member ? { member: true } : undefined; // one member of a model group
    if (app.tool && app.tool.name !== 'select') app.tool.onPick3d?.(ids, e, v);
    else if (e.ctrlKey || e.metaKey) shell().addToSelection(ids, opts);
    else if (e.shiftKey) shell().removeFromSelection(ids, opts);
    else shell().setSelection(ids, opts);
    this.sig = '';
    return ids;
  }

  /** The right-click menu (the app's, for what is selected), at the cross while the mouse looks round, else at the pointer. */
  menu(e: { clientX: number; clientY: number }): void {
    const v = this.v, d = v.win().document;
    let x = e.clientX, y = e.clientY;
    if (this.locked()) {
      const r = v.over.getBoundingClientRect();
      x = r.left + v.W / 2; y = r.top + v.H / 2;
      d.exitPointerLock?.(); // the pointer comes back, to choose with
    }
    this.press = null; this.drag = null;
    shell().contextMenu?.({ clientX: x, clientY: y } as MouseEvent, v);
  }

  setThird(on: boolean): void {
    this.third = on && thirdPersonOffered();
    for (const b of this.hudEl?.querySelectorAll<HTMLElement>('[data-p]') || []) b.classList.toggle('on', (b.dataset.p === '3') === on);
    this.sig = '';
  }

  // the controls over the view: first or third person, where they are, the keys, and Exit Walk
  hud(): void {
    const el = document.createElement('div');
    el.className = 'walk-hud';
    el.innerHTML = `<div class="walk-bar"><span class="walk-title">${icon('walk', 16)}<b>Walk</b></span><span class="walk-where"><span class="walk-lvname"></span><span class="walk-z"></span></span>`
      + (thirdPersonOffered() ? '<span class="walk-seg" role="group" aria-label="Camera"><button data-p="1" class="on" title="Through their eyes (V)">First person</button><button data-p="3" title="From behind them (V); the wheel brings the camera closer or further">Third person</button></span>' : '')
      + `<button class="walk-2p${this.twoPoint ? ' on' : ''}" aria-pressed="${this.twoPoint}" title="Two-point perspective (P): the camera stays level so verticals stay vertical; looking up or down shifts the picture">Two-point</button>`
      + `<button class="walk-tg walk-mapbtn${this.mapOn ? ' on' : ''}" aria-pressed="${this.mapOn}" title="Minimap (M): the plan of your storey; click it to go there, the wheel zooms">Map</button>`
      + (thirdPersonOffered() ? '<button class="walk-tg walk-who" title="Choose who you walk as (Settings > Walk)">Character</button>' : '')
      + '<button class="walk-exit" title="Stop walking and put the camera back (Esc)">Exit Walk</button></div>'
      + '<div class="walk-paused">Paused while you work in another view. Click this view to carry on.</div>'
      + `<div class="walk-map"${this.mapOn ? '' : ' hidden'}><canvas title="Click to go there; the wheel zooms"></canvas><div class="walk-map-chip" hidden><span class="walk-map-lv"></span><select class="walk-map-sel" hidden aria-label="Storey" title="Go to another storey"></select></div></div>`
      + '<div class="walk-keys"><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk</span><span><kbd>&larr;</kbd><kbd>&rarr;</kbd> turn</span><span class="walk-mouse"><kbd>Mouse</kbd> look: click the view</span><span class="walk-click"><kbd>Click</kbd> select what the cross is on</span><span class="walk-drag"><kbd>Drag</kbd> look</span><span class="walk-click-ptr"><kbd>Click</kbd> select</span><span><kbd>Shift</kbd> run</span><span><kbd>Space</kbd> jump</span>' + (thirdPersonOffered() ? '<span><kbd>V</kbd> first / third person</span>' : '') + '<span><kbd>P</kbd> two-point</span><span><kbd>T</kbd> go to where you look</span><span><kbd>M</kbd> map</span><span><kbd>HH</kbd> hide <kbd>HI</kbd> isolate <kbd>HR</kbd> show all</span><span><kbd>Right-click</kbd> more</span><span><kbd>F8</kbd> hide overlays</span><span><kbd>Esc</kbd> stop</span></div>';
    for (const b of el.querySelectorAll<HTMLElement>('[data-p]')) b.onclick = (e) => { e.stopPropagation(); this.setThird(b.dataset.p === '3'); };
    part<HTMLElement>(el, '.walk-exit').onclick = (e) => { e.stopPropagation(); this.stop(); };
    part<HTMLElement>(el, '.walk-2p').onclick = (e) => { e.stopPropagation(); this.setTwoPoint(!this.twoPoint); };
    part<HTMLElement>(el, '.walk-mapbtn').onclick = (e) => { e.stopPropagation(); this.setMap(!this.mapOn); };
    if (el.querySelector('.walk-who')) part<HTMLElement>(el, '.walk-who').onclick = (e) => { e.stopPropagation(); shell().win.show('settings'); app.bus?.emit('settings-open', 'walk'); };
    // the minimap: a click takes them there, the wheel zooms it
    const map = part<HTMLCanvasElement>(el, '.walk-map canvas');
    map.onpointerdown = (e) => {
      e.stopPropagation(); e.preventDefault();
      if (shell().activeView !== this.v) shell().activateView(this.v.id);
      const r = map.getBoundingClientRect(), m = this.mapAt;
      if (!m) return;
      const dx = (e.clientX - r.left) - r.width / 2, dy = (e.clientY - r.top) - r.height / 2;
      if (Math.hypot(dx, dy) > r.width / 2 - MAP.pad) return; // outside the round map (the canvas has room round it for N)
      const p = radarToModel(m, dx, dy);
      this.walker.teleport(p[0], p[1], this.walker.pos.z + 1.2);
      this.sig = ''; this.mapAt = null; this.mapSig = '';
    };
    // the storey chip as a list of the storeys there is a floor to stand on
    const sel = part<HTMLSelectElement>(el, '.walk-map-sel');
    sel.onpointerdown = (e) => { e.stopPropagation(); if (shell().activeView !== this.v) shell().activateView(this.v.id); };
    sel.onchange = () => { this.goStorey(sel.value); sel.blur(); };
    map.onwheel = (e) => { e.preventDefault(); e.stopPropagation(); this.mapSpan = Math.max(MAP.min, Math.min(MAP.max, this.mapSpan * 1.0015 ** e.deltaY)); this.mapSig = ''; };
    for (const b of el.querySelectorAll('button')) b.onpointerdown = (e) => e.stopPropagation();
    this.v.el.append(el);
    this.hudEl = el;
  }

  storey(): LevelRec | null {
    const z = this.walker.pos.z * 1000;
    let lv: LevelRec | null = null;
    for (const l of app.doc.levels()) if (l.story !== false && l.elevation <= z + 600 && (!lv || l.elevation > lv.elevation)) lv = l;
    return lv;
  }

  // The storey they are on, and how high. The height has a width of its own, so the centred bar
  // never shifts as it changes (it shook as -0.0 m and 0.0 m took turns on level ground).
  where(): void {
    const s = this.hudEl?.querySelector('.walk-where');
    if (!s) return;
    const lv = this.storey();
    const name = lv ? `${lv.name} · ` : '';
    const z = heightText(this.walker.pos.z);
    const a = s.firstElementChild, b = s.lastElementChild;
    if (!a || !b) return;
    if (a.textContent !== name) a.textContent = name;
    if (b.textContent !== z) b.textContent = z;
  }

  // Storeys there is something to stand on at their height (a slab, the ground, a stair's top), each
  // with a spot on it: { lv, z (m), p: [x, y] (m) }. Worked out again when the model changes.
  standable(): Stand[] {
    const key = `${app.doc.epoch}|${app.doc.levels().length}`;
    if (this.stands?.key === key) return this.stands.list;
    const isFloor = (s: Solid) => isFloorCat(app.doc.el(s.m.userData?.id)?.cat);
    const area = (s: Solid) => (s.box.max.x - s.box.min.x) * (s.box.max.y - s.box.min.y);
    const list: Stand[] = [];
    for (const lv of app.doc.levels()) {
      if (lv.story === false) continue;
      const z = (lv.elevation || 0) / 1000;
      const band = this.band(z);
      // its floors, biggest first, each outline once (a slab's layers share theirs)
      const seen = new Set<string>();
      const floors = band.filter((s) => isFloor(s) && s.box.min.z <= z + 0.6 && s.box.max.z >= z - 0.6).sort((a, b) => area(b) - area(a))
        .filter((s) => { const k = [s.box.min.x, s.box.min.y, s.box.max.x, s.box.max.y].map((v) => v.toFixed(1)).join(); return !seen.has(k) && seen.add(k); });
      const p = this.spotOn(z, floors, band);
      if (p) list.push({ lv, z, p });
    }
    this.stands = { key, list };
    return list;
  }

  // what could hold them up or be in their way on a floor at height z (m): what is there from 0.7 m
  // below it to a little over their head
  band(z: number): Solid[] {
    return this.walker.solids().filter((s) => !s.pass && s.box.max.z >= z - 0.7 && s.box.min.z <= z + WALK.height + 0.1);
  }

  // a place on a floor at height z (m): across one of `floors` (the middle first, then a 5 x 5 grid over it)
  spotOn(z: number, floors: Solid[], band: Solid[]): number[] | null {
    const at = [[0.5, 0.5]];
    for (const u of [0.1, 0.3, 0.5, 0.7, 0.9]) for (const w of [0.1, 0.3, 0.5, 0.7, 0.9]) if (u !== 0.5 || w !== 0.5) at.push([u, w]);
    let tries = 0;
    for (const s of floors) {
      for (const [u, w] of at) {
        if (++tries > 150) return null;
        const x = s.box.min.x + (s.box.max.x - s.box.min.x) * u, y = s.box.min.y + (s.box.max.y - s.box.min.y) * w;
        if (this.standAt(x, y, z, band) != null) return [x, y];
      }
    }
    return null;
  }

  /**
   * The floor height (m) to stand on at x, y within 0.6 m of z, or null: there must be head room, and
   * the spot must not be inside a wall or a column (a ray up from it crossing a solid's faces an odd
   * number of times starts inside it). `band` is what to look at, from band(z).
   */
  standAt(x: number, y: number, z: number, band = this.band(z)): number | null {
    const here = band.filter((s) => s.box.min.x <= x && s.box.max.x >= x && s.box.min.y <= y && s.box.max.y >= y).map((s) => s.m);
    const W = this.walker;
    const down = W.cast(new THREE.Vector3(x, y, z + 1.2), DOWN, 1.8, here);
    if (!down) return null;
    const g = down.point.z;
    if (g > z + 0.6) return null; // a desk or a sill, not the floor
    const rc = W.ray;
    rc.set(new THREE.Vector3(x, y, g + 0.05), UP); rc.near = 0; rc.far = 200;
    const hits = rc.intersectObjects<Mesh>(here, false) as Hit[]; // (meshes' hits: see Hit)
    if (hits.length && hits[0].distance < WALK.height - 0.1) return null; // no head room
    const count = new Map<Mesh, number>(), last = new Map<Mesh, number>();
    for (const h of hits) {
      if (Math.abs((last.get(h.object) ?? -1) - h.distance) < 1e-4) continue; // the same face, met on a triangle's edge
      last.set(h.object, h.distance);
      count.set(h.object, (count.get(h.object) || 0) + 1);
    }
    for (const n of count.values()) if (n % 2) return null;
    return g;
  }

  /** Takes them to a storey: straight up or down where they stand when its floor is there, else to a spot on it. */
  goStorey(id: string): boolean {
    const s = this.standable().find((x) => x.lv.id === id);
    if (!s) return false;
    const W = this.walker, here = this.standAt(W.pos.x, W.pos.y, s.z) != null;
    W.teleport(here ? W.pos.x : s.p[0], here ? W.pos.y : s.p[1], s.z + 1.2);
    this.sig = ''; this.mapAt = null; this.mapSig = '';
    return true;
  }

  // the chip under the radar: the storey's name, as wide as the name (long ones end in an ellipsis),
  // and a list of storeys to go to under it (an unseen select over the chip) when there is anywhere else
  storeyChip(lv: LevelRec | null): void {
    const hud = this.hudEl;
    if (!hud) return;
    const chip = hud.querySelector<HTMLElement>('.walk-map-chip'), lab = hud.querySelector('.walk-map-lv'), sel = hud.querySelector<HTMLSelectElement>('.walk-map-sel');
    if (!chip || !lab || !sel) return;
    const list = this.standable();
    const many = !!lv && list.some((x) => x.lv.id !== lv.id);
    const txt = lv ? lv.name : '';
    chip.hidden = !txt;
    if (lab.textContent !== txt) { lab.textContent = txt; chip.title = txt; }
    chip.classList.toggle('list', many);
    sel.hidden = !many;
    if (!many) return;
    sel.title = `${txt}: pick another storey to go to`;
    const opts = list.some((x) => x.lv.id === lv.id) ? list.map((x) => x.lv) : [lv, ...list.map((x) => x.lv)];
    const sig = `${this.stands?.key ?? ''}|${opts.map((l) => l.id).join()}`;
    if (sel.dataset.sig !== sig) {
      sel.dataset.sig = sig;
      sel.innerHTML = '';
      for (const l of [...opts].sort((a, b) => (b.elevation || 0) - (a.elevation || 0))) sel.add(new Option(l.name, l.id)); // highest first, as storeys stack
    }
    if (sel.value !== lv.id) sel.value = lv.id;
  }

  setMap(on: boolean): void {
    this.mapOn = on;
    if (app.prefs) app.prefs.walkMinimap = on; // kept in this browser
    const b = this.hudEl?.querySelector('.walk-mapbtn');
    b?.classList.toggle('on', on); b?.setAttribute('aria-pressed', String(on));
    const m = this.hudEl?.querySelector<HTMLElement>('.walk-map');
    if (m) m.hidden = !on;
    this.mapAt = null; this.mapSig = '';
  }

  // A plan for the radar, unclipped; kept between pictures so that an edit draws again only what it reaches.
  mapPlan(v: ViewRec | undefined) {
    try { if (!v) return null; this.mapPlans ||= keptPlans(); return this.mapPlans(app.doc, app.regen, { ...v, cropOn: false }); } catch (e) { console.warn('minimap', e); return null; }
  }

  // The radar's picture of a storey: its floor plan (or one made for it) over the site plan, painted
  // north up in the radar's colours at `s` px per mm, kept until the model changes or the zoom moves far.
  mapPicture(lv: LevelRec, s: number): MapPicture {
    const doc = app.doc;
    const plans = [...doc.c.views.values()].filter((x) => x.kind === 'plan' && !x.callout);
    const pv = plans.find((x) => x.levelId === lv.id && x.sub === 'floor') || plans.find((x) => x.levelId === lv.id) || { id: `walkmap-${lv.id}`, kind: 'plan', sub: 'floor', levelId: lv.id, name: lv.name, scale: 200 };
    const sv = plans.find((x) => x.sub === 'site');
    const theme = radarTheme(), pal = RADAR[theme];
    const key = `${doc.epoch}|${pv.id}|${sv?.id || ''}|${theme}`;
    const P = this.picture;
    if (P && P.key === key && s / P.s > 0.8 && s / P.s < 1.25) return P;
    const dl = this.mapPlan(pv), site = this.mapPlan(sv);
    let b: MapPicture['b'] | null = null;
    for (const d of [dl, site]) if (d?.bounds) b = b ? { minX: Math.min(b.minX, d.bounds.minX), minY: Math.min(b.minY, d.bounds.minY), maxX: Math.max(b.maxX, d.bounds.maxX), maxY: Math.max(b.maxY, d.bounds.maxY) } : { ...d.bounds };
    const w = this.walker.pos;
    b ||= { minX: w.x * 1000 - 150000, minY: w.y * 1000 - 150000, maxX: w.x * 1000 + 150000, maxY: w.y * 1000 + 150000 };
    const pad = 20000;
    b = { minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad };
    // no bigger than 4096 px a side: a very large site is drawn a little softer
    const sc = Math.min(s, 4096 / (b.maxX - b.minX), 4096 / (b.maxY - b.minY));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil((b.maxX - b.minX) * sc)); c.height = Math.max(1, Math.ceil((b.maxY - b.minY) * sc));
    const ctx = ctx2d(c);
    const xf = (p: PointLike) => [(p[0] - b.minX) * sc, (b.maxY - p[1]) * sc];
    // the layers in the order they lie: ground things first, walls and glazing last
    const { order, site: siteStyles, plan: planStyles, trees } = radarLayers(pal, theme);
    const paint = (d: { items: Item[] } | null | undefined, styles: Record<string, RadarStyle>, alpha: number) => {
      if (!d) return;
      ctx.globalAlpha = alpha;
      for (const cat of order) {
        for (const it of d.items) {
          if (it.cat !== cat) continue;
          try { radarItem(ctx, it, xf, sc, trees.has(cat) && it.t === 'circle' ? pal.tree : styles[cat]); } catch (e) { console.warn('minimap', e); }
        }
      }
      ctx.globalAlpha = 1;
    };
    // the site under every storey (fainter above the ground), then the storey itself
    const ground = Math.abs(lv.elevation || 0) < 1500;
    paint(site, siteStyles, ground ? 1 : 0.5);
    paint(dl, planStyles, 1);
    this.picture = { key, s: sc, b, c, lv: lv.id };
    return this.picture;
  }

  // The minimap as a game's radar: round, ahead always up, the storey's picture turned and moved
  // under a fixed arrow, with N riding round the rim. Redrawn when they move or turn.
  drawMap(): void {
    if (!this.mapOn || !this.hudEl) return;
    const canvas = part<HTMLCanvasElement>(this.hudEl, '.walk-map canvas');
    const w = this.walker, lv = this.storey();
    // a share of the view, so a small view keeps most of its picture
    const px = Math.round(Math.max(MAP.minPx, Math.min(MAP.maxPx, Math.min(this.v.W, this.v.H) * MAP.share)));
    const theme = radarTheme(), pal = RADAR[theme]; // drawn again at once when the theme changes
    const sig = [w.pos.x.toFixed(2), w.pos.y.toFixed(2), w.yaw.toFixed(3), lv?.id, this.mapSpan.toFixed(1), app.doc.epoch, px, theme].join();
    if (sig === this.mapSig && this.mapAt) return;
    this.mapSig = sig;
    canvas.parentElement?.classList.toggle('light', theme === 'light');
    const box = canvas.parentElement;
    if (box && box.style.width !== `${px}px`) { box.style.width = `${px}px`; box.style.height = `${px}px`; }
    // in a narrow view the bar wraps and reaches over to the map: the map goes below it
    const bar = this.hudEl.querySelector('.walk-bar');
    if (box && bar) {
      const vr = this.v.el.getBoundingClientRect(), br = bar.getBoundingClientRect();
      const under = br.width > 0 && br.right > vr.right - 14 - px - 8;
      const top = under ? `${Math.round(br.bottom - vr.top + 14)}px` : '';
      if (box.style.top !== top) box.style.top = top;
    }
    // the canvas reaches MAP.pad past the round map all round, so N can ride half over the rim uncut
    const dpr = this.v.dpr || 1, S = Math.round((px + 2 * MAP.pad) * dpr), c = S / 2, R = (px / 2 - 1.5) * dpr;
    if (canvas.width !== S) { canvas.width = S; canvas.height = S; }
    const ctx = ctx2d(canvas);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, S, S);
    const k = (px * dpr) / (this.mapSpan * 1000); // device px per mm
    const turn = w.yaw - Math.PI / 2; // the picture turns so that ahead is up
    this.mapAt = { cx: w.pos.x, cy: w.pos.y, k: k * 1000 / dpr, turn }; // css px per m, for clicks
    ctx.save();
    ctx.beginPath(); ctx.arc(c, c, R, 0, Math.PI * 2); ctx.clip();
    const bg = ctx.createRadialGradient(c, c, R * 0.1, c, c, R);
    bg.addColorStop(0, pal.ground); bg.addColorStop(1, pal.edge);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, S, S);
    const pic = lv ? this.mapPicture(lv, k) : null;
    if (pic) {
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(turn);
      const f = k / pic.s;
      ctx.scale(f, f);
      ctx.translate(-(w.pos.x * 1000 - pic.b.minX) * pic.s, -(pic.b.maxY - w.pos.y * 1000) * pic.s);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(pic.c, 0, 0);
      ctx.restore();
    }
    // a soft vignette, the view ahead, and them
    const vg = ctx.createRadialGradient(c, c, R * 0.55, c, c, R);
    vg.addColorStop(0, 'rgba(8,18,30,0)'); vg.addColorStop(1, pal.vignette);
    ctx.fillStyle = vg; ctx.fillRect(0, 0, S, S);
    const cone = ctx.createRadialGradient(c, c, 0, c, c, R * 0.62);
    cone.addColorStop(0, `rgba(${pal.cone},${pal.coneAlpha})`); cone.addColorStop(1, `rgba(${pal.cone},0)`);
    ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, R * 0.62, -Math.PI / 2 - 0.55, -Math.PI * 0.5 + 0.55); ctx.closePath();
    ctx.fillStyle = cone; ctx.fill();
    ctx.restore();
    // the arrow: them, pointing ahead
    const a = 9 * dpr;
    ctx.save();
    ctx.translate(c, c);
    ctx.shadowColor = pal.arrow.glow; ctx.shadowBlur = dpr * 8;
    ctx.beginPath(); ctx.moveTo(0, -a * 1.25); ctx.lineTo(a * 0.85, a * 0.95); ctx.lineTo(0, a * 0.45); ctx.lineTo(-a * 0.85, a * 0.95); ctx.closePath();
    ctx.fillStyle = pal.arrow.fill; ctx.fill();
    ctx.shadowBlur = 0; ctx.lineWidth = 1.6 * dpr; ctx.strokeStyle = pal.arrow.stroke; ctx.stroke();
    ctx.restore();
    // the rim, and N riding on it (half over its edge) where north lies; near the bottom it steps in
    // just far enough to clear the storey chip (named first, so its width is known)
    ctx.beginPath(); ctx.arc(c, c, R, 0, Math.PI * 2);
    ctx.lineWidth = 3 * dpr; ctx.strokeStyle = pal.ring; ctx.stroke();
    this.storeyChip(lv);
    const chip = this.hudEl.querySelector<HTMLElement>('.walk-map-chip');
    const avoid = chip && !chip.hidden ? { half: (chip.offsetWidth / 2 + 3) * dpr, top: (chip.offsetTop - px / 2 - 3) * dpr } : null;
    const n = [Math.sin(turn), -Math.cos(turn)], nr = 8.5 * dpr, rn = northRadius(R, nr, n, avoid);
    ctx.beginPath(); ctx.arc(c + n[0] * rn, c + n[1] * rn, nr, 0, Math.PI * 2);
    ctx.shadowColor = pal.north.shadow; ctx.shadowBlur = 4 * dpr;
    ctx.fillStyle = pal.north.fill; ctx.fill(); ctx.shadowBlur = 0;
    ctx.lineWidth = 1.6 * dpr; ctx.strokeStyle = pal.north.stroke; ctx.stroke();
    ctx.fillStyle = pal.north.ink; ctx.font = `700 ${10 * dpr}px "DM Sans", "Source Sans 3", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('N', c + n[0] * rn, c + n[1] * rn + 0.5 * dpr);
  }

  bind(): void {
    const v = this.v, el = v.over, win = v.win(), d = win.document;
    const typing = (t: HTMLElement | null) => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    const key = (down: boolean) => (e: KeyboardEvent) => {
      if (typing(e.target as HTMLElement | null) || d.querySelector('.modal-back')) return;
      if (shell().activeView !== v) return; // paused: the keys are the app's
      if (down && e.key === 'Escape') {
        if (d.querySelector('.menu')) return; // a menu is open: Esc closes it, and the walk goes on
        e.preventDefault(); e.stopPropagation(); this.stop(); return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return; // Ctrl+S and the like still work
      if (/^F\d{1,2}$/.test(e.key)) return; // and the function keys (F8 hides the overlays)
      // the letters that do not walk go on to the app, which runs only the shortcuts that work
      // while walking: hide and isolate (HH, HI, HC, IC, EH, VH) and Show All Again (HR)
      if (/^Key[A-Z]$/.test(e.code) && !MOVE_KEYS.has(e.code)) return;
      e.stopPropagation(); // the other one-key shortcuts wait until the walk ends
      if (!MOVE_KEYS.has(e.code)) return;
      e.preventDefault();
      if (!down) { this.keys.delete(e.code); return; }
      this.keys.add(e.code);
      if (e.repeat) return;
      if (e.code === 'Space') this.jump = true;
      if (e.code === 'KeyV') this.setThird(!this.third);
      if (e.code === 'KeyP') this.setTwoPoint(!this.twoPoint);
      if (e.code === 'KeyM') this.setMap(!this.mapOn);
      if (e.code === 'KeyT') this.goAhead();
    };
    const locked = () => d.pointerLockElement === el;
    const eat = (e: Event) => { e.stopImmediatePropagation(); e.preventDefault(); };
    // the pointer cannot be captured here: the mouse looks round by dragging, and a click selects under it
    const noLock = () => { this.noLock = true; this.hudEl?.classList.add('nolock'); };
    this.h = {
      keydown: key(true),
      keyup: key(false),
      blur: () => this.keys.clear(),
      down: (e) => {
        eat(e);
        if (shell().activeView !== v) shell().activateView(v.id); // carry on after working in another view
        app.ui?.focusCanvas?.();
        // the right button: the menu for the selection (hide, isolate, ...), at the cross while the
        // mouse looks round (the pointer is let go, to choose from it), else at the pointer
        if (e.button === 2) { this.menu(e); return; }
        // a left click selects (on release, if the view hardly turned): what the cross is on while the
        // mouse looks round; the first click only captures the mouse, unless it cannot be captured
        this.press = e.button === 0 && (locked() || this.noLock) ? { at: locked() ? null : [e.clientX, e.clientY], moved: 0 } : null;
        if (!locked()) {
          try { const p = el.requestPointerLock?.(); p?.catch?.(noLock); } catch { noLock(); }
          this.drag = { x: e.clientX, y: e.clientY };
        }
      },
      move: (e) => {
        e.stopImmediatePropagation();
        let dx = 0, dy = 0;
        if (locked()) { dx = e.movementX || 0; dy = e.movementY || 0; }
        else if (this.drag && e.buttons) { dx = e.clientX - this.drag.x; dy = e.clientY - this.drag.y; this.drag = { x: e.clientX, y: e.clientY }; }
        else { const r = el.getBoundingClientRect(); this.pointer = [e.clientX - r.left, e.clientY - r.top]; }
        if (dx || dy) { this.walker.look(dx, dy); if (this.press) this.press.moved += Math.abs(dx) + Math.abs(dy); }
      },
      up: (e) => {
        e.stopImmediatePropagation();
        this.drag = null;
        const p = this.press;
        this.press = null;
        if (p && e.button === 0 && p.moved < 6) this.pick(p.at, e);
      },
      leave: () => { this.pointer = null; },
      wheel: (e) => { eat(e); if (this.third) { this.back = Math.max(1.2, Math.min(10, this.back * 1.0015 ** e.deltaY)); this.sig = ''; } },
      eat,
      lock: () => {
        const on = locked();
        this.hudEl?.classList.toggle('locked', on);
        if (on) { this.noLock = false; this.hudEl?.classList.remove('nolock'); }
        this.sig = ''; // the cross comes and goes in third person
      },
      lockErr: noLock,
    };
    win.addEventListener('keydown', this.h.keydown, true);
    win.addEventListener('keyup', this.h.keyup, true);
    win.addEventListener('blur', this.h.blur);
    el.addEventListener('pointerdown', this.h.down, true);
    el.addEventListener('pointermove', this.h.move, true);
    el.addEventListener('pointerup', this.h.up, true);
    el.addEventListener('pointerleave', this.h.leave);
    el.addEventListener('wheel', this.h.wheel, { capture: true, passive: false });
    el.addEventListener('dblclick', this.h.eat, true);
    d.addEventListener('pointerlockchange', this.h.lock);
    d.addEventListener('pointerlockerror', this.h.lockErr);
  }

  unbind(): void {
    const v = this.v, el = v.over, win = v.win(), d = win.document, h = this.h;
    if (!h) return;
    win.removeEventListener('keydown', h.keydown, true);
    win.removeEventListener('keyup', h.keyup, true);
    win.removeEventListener('blur', h.blur);
    el.removeEventListener('pointerdown', h.down, true);
    el.removeEventListener('pointermove', h.move, true);
    el.removeEventListener('pointerup', h.up, true);
    el.removeEventListener('pointerleave', h.leave);
    el.removeEventListener('wheel', h.wheel, { capture: true });
    el.removeEventListener('dblclick', h.eat, true);
    d.removeEventListener('pointerlockchange', h.lock);
    d.removeEventListener('pointerlockerror', h.lockErr);
    this.keys.clear();
    this.h = null;
  }
}
