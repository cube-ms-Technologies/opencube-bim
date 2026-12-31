// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// 3D view: orthographic/perspective camera, mouse navigation (MMB pan, Shift+MMB orbit, wheel
// zoom), navigation cube, clipping box with face grips, click and window selection, temporary
// dimensions, and drawing on a working plane with 3D snaps and previews. While a walk is on
// (src/views/walk.js sets this.walk), its camera and controls take over.
// Large models: while the camera moves, a view whose full frames are slow draws lighter ones
// (views/navQuality.js), and nothing is picked under the pointer; the full frame follows.
// Its parts: the navigation cube (navCube.js), what it draws over the model and its grips (grips3d.js),
// how it answers the pointer and keys (input3d.js), and its snaps while drawing (snap3d.js).
import { overlays3d, sunStudies, markers3d, scene3dStyles, viewWorkPlane, categories, drawnKey } from '../kernel/api.js';
import * as THREE from 'three';
import { blitTo, keepFewerParts, sizeRenderer } from './scene3d.js';
import { NavQuality, HOLD, minSizeMm } from './navQuality.js';
import { app } from '../ctx.js';
import { CanvasView } from './canvasView.js';
import { buildPlan, planCache, elementShown } from './display.js';
import { indexById } from './planView.js';
import { drawSnapGlyph } from './painter.js';
import { ghostParts } from './ghost3d.js';
import * as G from '../core/geom.js';
import { ownerAt, subRef, parseSubRef } from '../model/nested.js';
import { groupCandidates, hoverIds as groupHoverIds, editGhostIds } from '../model/groups.js';
import { solidsFor } from '../geometry/solids.js';
import { hostOf } from '../model/hosts.js';
import { pickable } from '../ui/selectable.js';
import { drawClipZones3d } from './viewLinksDraw.js';
import type { ElementRec, LevelRec, ViewRec } from '../model/doc.js';
import type { Geo } from '../geometry/regen.js';
import type { PointLike, Vec2 } from '../core/geom.js';
import type { Moved3d } from '../tools/tool.js';
import type { Point2 } from '../plugin-api/model.js';
import type { HitItem, Snap, ViewEvent } from './canvasView.js';
import type { Item } from './painter.js';
import type { Box3, Camera, Group, Hit, LinkMark, Mesh, Scene3D, SyncState, TempHide, Vector3 } from './scene3d.js';
import type { GhostDraft } from './ghost3d.js';
import { classesWith, showsThrough } from '../model/foreign.js';
import type { Walk } from './walk.js';
import { compassAt, cubeFacetAt, drawCube } from './navCube.js';
import type { CompassHit, CubeFace } from './navCube.js';
import {
  drawArrow, drawDot, drawEndDrag, drawGrids, drawOutlines, drawSectionBox, drawSelectionDims, drawShapeDrag, drawWorkPlane,
  endGrips, shapeGrips, overlaysShown,
} from './grips3d.js';
import { bindInput } from './input3d.js';
import { snap3d, snapPts3d } from './snap3d.js';
import { ctx2d } from '../ui/dom.js';
import { device, pixelRatio, viewing } from '../ui/device.js';
import { rendererFor, sliceFor, waited } from './phone3d.js';
// (F8's switch lives with what it hides: src/ui/commands.js loads toggleOverlays from here)
export { overlaysShown, toggleOverlays } from './grips3d.js';

/** Something under the pointer (candidatesAt): an element, or an element inside it (a linked model's, sub); member: one member of a model group, reached with Tab. */
export type Candidate3D = { id: string; sub: number | null; member?: boolean };

/** A key point of the model that snaps in 3D (snapPts3d): plan point p and height z (mm), what kind of point, and its element. */
export interface SnapPt3 { p: Point2; z: number; kind: string; id: string }

/** A snap a 3D view gives (snap): a plan view's snap (CanvasView's), and for a point of the model its height and how far it is on screen. */
export type Snap3 = Snap & { z?: number | null; px?: number };

/** A view's camera as it is kept (the view's cam, app.cams): where it is and what it looks at (metres), and the orthographic half-height. */
export interface SavedCam { target: number[]; pos: number[]; size: number }

/** A point of a tool's own to snap to: in 3D, one with a height (z) is snapped to as a point of the model. */
interface ExtraPt { p: PointLike; kind: string; id?: string; z?: number | null }

/** How to snap (snap): kinds of snap left out, more points to snap to, and elements not snapped to. */
export interface SnapOpts { exclude?: string[]; extraPts?: ExtraPt[]; ignoreIds?: ReadonlySet<string> }

/** A pointer event as plan tools expect it (planEv): the plan point on the working plane (raw, and p as snapped), the face under the pointer (its plan point, element and height), the buttons and keys. */
export interface PlanEvent {
  view: View3D; sx: number; sy: number; x: number; y: number; raw: Vec2; p: Point2;
  hitRaw: Vec2 | null; hitId: string | null; hitZ: number | null;
  button: number; shift: boolean; ctrl: boolean; alt: boolean; native: MouseEvent;
  snap?: Snap3;
}

/** An element under the pointer as plan tools take it (hitTest): its id, class, distance (px) and plan item. */
interface PlanHit { id: string; cat: string; d: number; it: Item | null }

/** A clickable spot over the view (a temporary dimension's value): its rectangle [x0, y0, x1, y1] (CSS px). */
interface HotSpot { rect: number[]; cursor: string; dim: unknown; onClick(ev: { sx: number; sy: number }): void }

/** A grip at an end of a selected wall (endGrips). */
export interface EndGrip { k: 'a' | 'b'; id: string; el: ElementRec; g: Geo; s: number[]; hover: boolean }
/** An arrow on a selected wall or column that drags its top or base (shapeGrips). */
export interface ShapeGrip { kind: 'top' | 'base'; id: string; el: ElementRec; g: Geo; p: number[]; z: number; s: number[]; dir: number[]; u: number[]; tip: number[]; hover: boolean }
/** A grip on a face of the clipping box (sectionBoxGrips): its axis and side, the face's middle (mm), on screen, and the screen direction out of the box. */
export interface BoxGrip { ax: number; side: number; p: number[]; s: number[]; dir: number[] }
/** A view's clipping box (mm). */
export interface SectionBox { min: number[]; max: number[] }

/** What a drag in the view is doing. */
export type Drag =
  | { mode: 'orbit' | 'pan'; x: number; y: number; pivot: Vector3 | null }
  | { mode: 'tool' | 'ptool' }
  | { mode: 'shape'; gp: ShapeGrip; x: number; y: number; z: number; snapLevel?: LevelRec | null }
  | { mode: 'end'; ep: EndGrip; p?: PointLike }
  | { mode: 'press' | 'select'; x: number; y: number; moved?: boolean; hit?: Hit | null; e: PointerEvent }
  | { mode: 'sbox'; gp: BoxGrip; x: number; y: number; start: SectionBox }
  | { mode: 'move3d'; ids: string[]; start: number[]; delta: number[]; z: number };

/** A drag of a shape grip. */
export type ShapeDrag = Extract<Drag, { mode: 'shape' }>;

/** How far a large project's 3D view has got (showBuilding): sync's state, or the batches', with what is being made and of what. */
type Building = SyncState & { what?: string; unit?: string };

const UP = new THREE.Vector3(0, 0, 1);

/** The elements inside links to mark: the selected ones, and the one under the pointer after Tab. */
function linkMarks(hover: string | null, hoverSub: number | null): LinkMark[] {
  const marks: LinkMark[] = [];
  for (const id of app.selection) { const r = parseSubRef(id, app.doc); if (r) marks.push({ ...r, kind: 'sel' }); }
  if (hover && hoverSub != null && !app.selection.has(subRef(hover, hoverSub))) marks.push({ id: hover, sub: hoverSub, kind: 'hover' });
  return marks;
}

export class View3D {
  /** The window being dragged out to select (CSS px). */
  declare box: { a: number[]; b: number[] } | null;
  /** True until a frame shows the whole model (a large project's is made a slice a frame). */
  declare building: boolean;
  declare buildNote: HTMLDivElement | null;
  declare buildSince: number;
  /** The camera of the last frame drawn. */
  declare cam: Camera;
  /** Where the camera is and what it looks at (world metres). */
  declare camPos: Vector3;
  declare target: Vector3;
  /** What is under the pointer, for Tab: the list, its key (to keep the place in it on the same spot) and the place. */
  declare candIdx: number;
  declare candKey: string;
  declare cands: Candidate3D[];
  /** The compass letters of the navigation cube, where they are drawn (cube canvas px), and the side each looks from. */
  declare compassHits: CompassHit[];
  /** The navigation cube's canvas, and the layer its facets are painted on. */
  declare cube: HTMLCanvasElement;
  declare cubeLayer: HTMLCanvasElement;
  declare cubeDrag: { x: number; y: number; moved: boolean } | null;
  declare cubeDragged: boolean;
  declare cubeFaceCache: CubeFace[];
  /** How solid the cube is (0 see-through, 1 with the pointer near it), the fade's frame and where it goes. */
  declare cubeFocus: number;
  declare cubeFocusAnim: number;
  declare cubeFocusTarget: number;
  /** The facet or compass letter under the pointer. */
  declare cubeHover: string | null;
  /** The pointer's point on the working plane while drawing (mm). */
  declare cursor: Point2 | null;
  declare dpr: number;
  declare drag: Drag | null;
  declare el: HTMLDivElement;
  /** The frame asked for (requestAnimationFrame), 0 when none, and when it was asked for. */
  declare frame: number;
  declare asked: number;
  /** The elements a drawing preview stands in for. */
  declare ghostHide: Set<string> | null;
  /** This view's copy of the shared renderer's frame. */
  declare glc: HTMLCanvasElement;
  declare gripHover: string | null;
  /** The view's size in CSS pixels. */
  declare W: number;
  declare H: number;
  declare holder: HTMLDivElement;
  declare home: HTMLButtonElement;
  /** Clickable spots over the view (temporary dimensions' values). */
  declare hot: HotSpot[];
  /** The element under the pointer, and the element inside it (a linked model's). */
  declare hover: string | null;
  declare hoverSub: number | null;
  declare hoverT: number;
  declare id: string;
  /** Pixels per millimetre on the working plane near the cursor. */
  declare k: number;
  declare kind: string;
  declare lastPlan: Vec2;
  declare lastSx: number;
  declare lastSy: number;
  declare nav: NavQuality;
  /** The canvas over the view: overlays, and the pointer's events. */
  declare over: HTMLCanvasElement;
  declare pendingHome: boolean;
  /** Whether it is on a phone or a tablet. */
  declare phone: boolean;
  /** The plan of the working plane's storey (displayList): what it is kept for, and its cache. */
  declare planCache: ReturnType<typeof planCache>;
  declare planDL: { key: string; dl: ReturnType<typeof indexById> } | null;
  declare pts3d: { key: number; pts: SnapPt3[] };
  declare recentPts: number[][];
  declare ro: ResizeObserver;
  declare saveT: number;
  declare settleT: number;
  /** Orthographic half-height in metres. */
  declare size: number;
  declare snapInfo: Snap3 | null;
  /** The sun study's sun, where it is shown. */
  declare sunPos: unknown;
  declare turnAnim: number;
  declare warmT: number;
  /** The working plane's height (mm), its storey and the tool it was set for. */
  declare workZ: number;
  declare wpLevel: LevelRec | null;
  declare wpTool: unknown;
  /** Hosts drawn see-through so that what is inside shows (xrayHosts), and what that was worked out for. */
  declare xrayCache: { key: string; ids: Set<string> | null };
  declare xrayIds: Set<string> | null;
  /** What the view hides for the while (Hide / Isolate Temporarily), set by the shell. */
  declare temp?: TempHide | null;
  /** A box to cut the model open with for the while (the viewer on phones and tablets), in place of the view's own clipping box (mm): never kept. */
  declare cut?: SectionBox | null;
  /** The walk going on in this view (src/views/walk.js), if any. */
  declare walk?: Walk | null;
  snap(sx: number, sy: number, ref?: PointLike | null, opts: SnapOpts = {}): Snap3 {
    const flat = CanvasView.prototype.snap.call(this, sx, sy, ref, opts);
    return app.tool?.drawsIn3d ? snap3d(this, sx, sy, flat, opts) : flat;
  }
  // (what CanvasView's snap calls on the view it is called on)
  objectSnap(...a: Parameters<CanvasView['objectSnap']>) { return CanvasView.prototype.objectSnap.apply(this, a); }
  angleSnap(...a: Parameters<CanvasView['angleSnap']>) { return CanvasView.prototype.angleSnap.apply(this, a); }
  rememberPt(p: PointLike) { return CanvasView.prototype.rememberPt.call(this, p); }
  withSnap(ev: PlanEvent) { return CanvasView.prototype.withSnap.call(this, ev as unknown as ViewEvent); } // (it reads the pointer and Alt, and sets p and snap)
  overlayGfx(ctx: CanvasRenderingContext2D) { return CanvasView.prototype.overlayGfx.call(this, ctx); }

  constructor(id: string) {
    this.id = id;
    this.kind = '3d';
    this.el = document.createElement('div');
    this.el.className = `view-pane v3d${overlaysShown() ? '' : ' bare'}`;
    this.holder = document.createElement('div');
    this.holder.className = 'gl-holder';
    this.glc = document.createElement('canvas'); // this view's copy of the shared renderer's frame
    this.holder.append(this.glc);
    this.over = document.createElement('canvas');
    this.over.className = 'view-canvas overlay';
    this.cube = document.createElement('canvas');
    this.cube.className = 'viewcube';
    this.home = document.createElement('button');
    this.home.className = 'viewcube-home';
    this.home.title = 'Home (default isometric view)';
    this.home.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2 8 8 2.5 14 8M4 7v6.5h3v-4h2v4h3V7" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';
    this.home.onclick = () => this.homeView();
    this.el.append(this.holder, this.over, this.cube, this.home);
    this.W = 100; this.H = 100; this.dpr = pixelRatio();
    this.phone = device() !== 'computer';
    if (this.phone) keepFewerParts();
    this.target = new THREE.Vector3();
    this.camPos = new THREE.Vector3();
    this.size = 20; // ortho half-height in metres
    this.frame = 0;
    this.hover = null;
    this.k = 0.05; // px per mm on the working plane (see planSetup)
    this.recentPts = [];
    this.hot = [];
    this.workZ = 0;
    this.nav = new NavQuality(); // lighter frames while the camera moves (large models)
    const saved = (app.cams?.get(id) as SavedCam | undefined) || this.view?.cam;
    if (saved) this.restoreCam(saved); else this.pendingHome = true;
    bindInput(this);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.el);
  }

  get view(): ViewRec | undefined { return app.doc.view(this.id); }
  destroy(): void { this.walk?.stop(); this.ro.disconnect(); this.el.remove(); }
  win(): Window & typeof globalThis { return this.el.ownerDocument.defaultView || window; }
  rehost(): void {
    this.ro.disconnect();
    this.ro = new (this.win().ResizeObserver)(() => this.resize());
    this.ro.observe(this.el);
    this.frame = 0;
    this.resize();
  }

  activate() { this.resize(); }

  resize() {
    const rc = this.el.getBoundingClientRect();
    if (rc.width < 2) return;
    this.W = rc.width; this.H = rc.height; this.dpr = pixelRatio(this.win());
    this.over.width = Math.round(this.W * this.dpr); this.over.height = Math.round(this.H * this.dpr);
    this.cube.width = Math.round(120 * this.dpr); this.cube.height = Math.round(120 * this.dpr);
    if (this.pendingHome) { this.pendingHome = false; this.homeView(false); }
    this.schedule();
  }

  invalidate() { this.schedule(); }
  schedule() {
    if (this.frame) return;
    this.asked = performance.now();
    this.frame = this.win().requestAnimationFrame(() => { this.frame = 0; this.render(); });
  }

  // ---------------------------------------------------------------- camera
  modelBox(): Box3 {
    const bb = app.regen.modelBBox();
    return new THREE.Box3(new THREE.Vector3(bb.minX / 1000, bb.minY / 1000, bb.minZ / 1000), new THREE.Vector3(bb.maxX / 1000, bb.maxY / 1000, bb.maxZ / 1000));
  }

  homeView(animate = true) {
    void animate;
    const box = this.modelBox();
    const c = box.getCenter(new THREE.Vector3());
    const r = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 3);
    const dir = new THREE.Vector3(1, -1, 0.85).normalize();
    this.target.copy(c);
    this.camPos.copy(c).addScaledVector(dir, r * 3);
    this.size = r * 0.75;
    if (this.phone && this.W < this.H) { this.zoomToBox(box); return; } // (higher than it is wide: the model's sides would be cut off)
    this.saveCamera();
    this.schedule();
  }

  restoreCam(c: SavedCam): void {
    this.target.fromArray(c.target); this.camPos.fromArray(c.pos); this.size = c.size;
  }

  saveCamera(): void {
    const c: SavedCam = { target: this.target.toArray(), pos: this.camPos.toArray(), size: this.size };
    app.cams?.set(this.id, c);
    const v = this.view;
    if (v && !viewing()) v.cam = c; // view state, deliberately outside undo (and left as it is in a project only looked at)
  }

  camera(): Camera {
    if (this.walk) return this.walk.camera(this.W / this.H);
    const v = this.view;
    const aspect = this.W / this.H;
    const dist = this.camPos.distanceTo(this.target);
    let cam: Camera;
    if (v?.persp) {
      cam = new THREE.PerspectiveCamera(50, aspect, Math.max(dist / 2000, 0.05), dist * 50 + 500);
    } else {
      const h = this.size, w = h * aspect;
      cam = new THREE.OrthographicCamera(-w, w, h, -h, -dist * 20 - 500, dist * 20 + 500);
    }
    cam.up.copy(UP);
    cam.position.copy(this.camPos);
    cam.lookAt(this.target);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    return cam;
  }

  orbit(dx: number, dy: number, pivot?: Vector3 | null): void {
    this.nav.touch(performance.now());
    const p = pivot || this.target;
    const yaw = -dx * 0.008, pitch = -dy * 0.008;
    const rot = (v: Vector3) => {
      const off = v.clone().sub(p);
      off.applyAxisAngle(UP, yaw);
      const fwd = this.target.clone().sub(this.camPos).normalize();
      const right = fwd.clone().cross(UP).normalize();
      const q = new THREE.Quaternion().setFromAxisAngle(right, pitch);
      const off2 = off.clone().applyQuaternion(q);
      return p.clone().add(off2);
    };
    const newPos = rot(this.camPos), newTarget = rot(this.target);
    const fwd = newTarget.clone().sub(newPos).normalize();
    if (Math.abs(fwd.z) > 0.995) { // stop at the poles
      const p2 = this.camPos.clone().sub(p).applyAxisAngle(UP, yaw).add(p);
      const t2 = this.target.clone().sub(p).applyAxisAngle(UP, yaw).add(p);
      this.camPos.copy(p2); this.target.copy(t2);
    } else { this.camPos.copy(newPos); this.target.copy(newTarget); }
    this.schedule();
  }

  pan(dx: number, dy: number): void {
    this.nav.touch(performance.now());
    const cam = this.camera();
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    const scale = this.view?.persp ? (this.camPos.distanceTo(this.target) * 2 * Math.tan((25 * Math.PI) / 180)) / this.H : (this.size * 2) / this.H;
    const delta = right.multiplyScalar(-dx * scale).add(up.multiplyScalar(dy * scale));
    this.camPos.add(delta); this.target.add(delta);
    this.schedule();
  }

  zoom(f: number, sx: number, sy: number): void {
    this.nav.touch(performance.now());
    const cam = this.camera();
    const ndc = new THREE.Vector2((sx / this.W) * 2 - 1, -(sy / this.H) * 2 + 1);
    if (this.view?.persp) {
      const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, cam);
      const hit = app.scene3d.intersect(ray)[0];
      const dist = hit ? hit.distance : this.camPos.distanceTo(this.target);
      const move = ray.ray.direction.clone().multiplyScalar(dist * (1 - 1 / f));
      this.camPos.add(move); this.target.add(move);
    } else {
      const before = new THREE.Vector3(ndc.x, ndc.y, 0).unproject(cam);
      this.size = Math.min(Math.max(this.size / f, 0.05), 5000);
      const cam2 = this.camera();
      const after = new THREE.Vector3(ndc.x, ndc.y, 0).unproject(cam2);
      const d = before.sub(after);
      this.camPos.add(d); this.target.add(d);
    }
    this.schedule();
  }

  zoomToFit(ids?: Set<string> | null): void {
    let box: Box3 | undefined;
    if (ids?.size) {
      box = new THREE.Box3();
      for (const id of ids) { const o = app.scene3d.objs.get(id); if (o) box.expandByObject(o.group); }
    }
    if (!box || box.isEmpty()) box = this.modelBox();
    this.zoomToBox(box);
  }

  // Look at a box (metres) from the current direction, filling the view.
  zoomToBox(box: Box3): void {
    const c = box.getCenter(new THREE.Vector3());
    const r = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 1);
    const dir = this.camPos.clone().sub(this.target).normalize();
    this.target.copy(c);
    this.camPos.copy(c).addScaledVector(dir, r * 3);
    // orthographic: the box's outline as seen from here, with a margin (a tall column or a long
    // wall fits as well as a flat building)
    const right = new THREE.Vector3().crossVectors(dir.clone().negate(), UP);
    if (right.lengthSq() < 1e-9) right.set(1, 0, 0);
    right.normalize();
    const up = new THREE.Vector3().crossVectors(right, dir.clone().negate()).normalize();
    const tan = Math.tan((25 * Math.PI) / 180), aspect = this.W / this.H || 1;
    let hu = 0, hr = 0, far = 0;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      const d = new THREE.Vector3(x - c.x, y - c.y, z - c.z);
      hu = Math.max(hu, Math.abs(d.dot(up)));
      hr = Math.max(hr, Math.abs(d.dot(right)));
      far = Math.max(far, d.dot(dir) + Math.max(Math.abs(d.dot(up)), Math.abs(d.dot(right)) / aspect) / tan);
    }
    this.size = Math.max(hu, hr / aspect, 0.5) * 1.15;
    // perspective on a phone, in a view higher than it is wide: as far away as its sides need
    if (this.phone && this.view?.persp && aspect < 1) this.camPos.copy(c).addScaledVector(dir, Math.max(far * 1.06, 2));
    this.saveCamera();
    this.schedule();
  }

  orientTo(dir: number[]): void {
    const d = new THREE.Vector3(...dir).normalize();
    if (Math.abs(d.z) > 0.999) d.set(0.0005, -0.0005, Math.sign(d.z)).normalize();
    const dist = Math.max(this.camPos.distanceTo(this.target), 10);
    this.camPos.copy(this.target).addScaledVector(d, dist);
    this.saveCamera();
    this.schedule();
  }

  // ---------------------------------------------------------------- rendering
  clipPlanes() {
    const sb = this.cut || this.view?.sectionBox;
    if (!sb) return [];
    const mn = sb.min.map((v: number) => v / 1000), mx = sb.max.map((v: number) => v / 1000);
    return [
      new THREE.Plane(new THREE.Vector3(1, 0, 0), -mn[0]), new THREE.Plane(new THREE.Vector3(-1, 0, 0), mx[0]),
      new THREE.Plane(new THREE.Vector3(0, 1, 0), -mn[1]), new THREE.Plane(new THREE.Vector3(0, -1, 0), mx[1]),
      new THREE.Plane(new THREE.Vector3(0, 0, 1), -mn[2]), new THREE.Plane(new THREE.Vector3(0, 0, -1), mx[2]),
    ];
  }

  // Millimetres per CSS pixel where the camera looks (nearer than that in perspective, so a light
  // frame leaves out only what is small on screen).
  mmPerPx(): number {
    const v = this.view;
    if (v?.persp) return (this.camPos.distanceTo(this.target) * 0.3 * 2 * Math.tan((25 * Math.PI) / 180) / this.H) * 1000;
    return ((this.size * 2) / this.H) * 1000;
  }

  render(): void {
    const v = this.view;
    if (!v || !this.el.isConnected || this.W < 2) return;
    const t0 = performance.now();
    const look = this.walk ? { light: false, scale: 1, edges: true, minPx: 0 } : this.nav.plan(t0); // light while the camera moves
    const sc: Scene3D = app.scene3d;
    const r = rendererFor(this, sc);
    if (!r) return; // (the graphics are gone for the moment: the view keeps its last picture)
    // (what the view hides is not built) a large project's elements are made a slice a frame: the
    // page keeps answering, and a note says how far it has got (the view draws once the scene is complete)
    const st = sc.sync(app.doc, app.regen, v.detail || 'medium', { view: v, temp: this.temp, budget: sliceFor(this) });
    if (!st.done) { this.showBuilding(st); this.schedule(); return; }
    // what the drawing tool would create, previewed in translucent blue
    const ghEls = app.tool?.drawsIn3d && app.ui?.activeView === this ? app.tool.ghosts?.(this) as GhostDraft[] | undefined : null;
    const gh = ghEls ? ghostParts(app.doc, ghEls, v.detail || 'medium', app.regen) : null;
    const ghost = gh?.parts.length ? { preview: { key: gh.key, parts: gh.parts, tint: true }, hideIds: gh.hide } : {};
    this.ghostHide = gh?.parts.length ? gh.hide : null;
    // hosts seen through: those of what is being drawn too, where its class says so
    const ghHosts = (ghEls || []).flatMap((e: GhostDraft) => (e.hostId && showsThrough(app.doc, e.cat, v) ? [e.hostId] : []));
    this.xrayIds = ghHosts.length ? new Set([...(this.xrayHosts(v) || []), ...ghHosts]) : this.xrayHosts(v);
    sc.syncOverlay();
    const overlay3d = overlays3d.all().some((o) => o.shown(v)); // tiles laid over the model (views.overlay3d)
    const hover = app.prefs?.hoverHighlight !== false && !this.drag ? this.hover : null;
    const hoverSub = hover ? this.hoverSub ?? null : null;
    // a model group under the pointer outlines all its members; while one is edited the rest is see-through
    const editGhost = editGhostIds();
    const xray = editGhost ? new Set([...(this.xrayIds || []), ...editGhost]) : this.xrayIds;
    // elements being dragged (or moved with the Move tool) render at their new place, from their own meshes
    const moving = this.drag?.mode === 'move3d' ? { ids: this.drag.ids, delta: this.drag.delta } : app.tool?.in3d && app.tool.preview3d?.();
    let shiftIds: Set<string> | null = null;
    if (moving && G.len(moving.delta) > 0.5) {
      shiftIds = new Set(moving.ids);
      for (const id of [...shiftIds]) for (const h of app.regen.hostedOf(id)) shiftIds.add(h.id);
    }
    sc.prepare(app.doc, v, { selection: app.selection, temp: this.temp, style: v.style, themed: true, xray, overlay3d, view3d: true, batch: true, batchBudget: sliceFor(this), ...(shiftIds ? { solo: shiftIds } : {}), hover, hoverSub, hoverIds: groupHoverIds(hover), ...ghost, ...(app.tool?.sceneOpts?.(this) || Object.assign({}, ...scene3dStyles.all().map((fn) => fn(this)))) });
    // a large project's batches are built a slice a frame, and the model drawn once they are all
    // there (drawing it after each slice was far slower where the browser draws without a graphics card)
    if (sc.batchesLeft) {
      const total = sc.batches.total();
      this.showBuilding({ done: false, at: total - sc.batchesLeft, total, what: 'Drawing the 3D view', unit: 'parts' });
      this.schedule();
      return;
    }
    this.showBuilding({ done: true });
    sc.markLinked(linkMarks(hover, hoverSub), app.regen);
    // the sun, where a plugin shows it in this view (views.sun in src/kernel/api.js), casting shadows
    const sun = sunStudies.all().map((fn) => fn(app.doc, v)).find(Boolean) || null;
    if (sun) {
      this.sunPos = sun.pos;
      sc.setSun(sun.dir, this.modelBox());
      if (look.light) sc.sun.castShadow = false; // no shadows while the camera moves
    } else { this.sunPos = null; sc.setSun(null); }
    // a light frame: fewer pixels, scaled up to the view when copied
    sizeRenderer(r, this.W, this.H, look.light ? Math.max(0.25, this.dpr * look.scale) : this.dpr);
    r.setScissorTest(false);
    r.clippingPlanes = this.clipPlanes();
    r.setClearColor(0x000000, 0);
    const cam = this.camera();
    this.cam = cam;
    const shifted: Group[] = [];
    for (const id of shiftIds || []) {
      const o = sc.objs.get(id);
      if (o) { o.group.position.set((moving as Moved3d).delta[0], (moving as Moved3d).delta[1], (moving as Moved3d).dz || 0); o.group.updateMatrix(); o.group.updateMatrixWorld(); shifted.push(o.group); }
    }
    this.walk?.stage(sc.scene); // the walking figure, in third person
    // (moved near zero while the sun casts shadows)
    sc.renderFrame(r, cam, { edges: look.edges, minSize: look.light ? minSizeMm(look.minPx, this.mmPerPx()) : 0 });
    this.walk?.unstage(sc.scene);
    if (sun) sc.setSun(null);
    for (const gr of shifted) { gr.position.set(0, 0, 0); gr.updateMatrix(); gr.updateMatrixWorld(); }
    blitTo(this.glc, r, this.W, this.H, this.dpr);
    this.nav.record(performance.now() - t0, look.light, waited(this, t0));
    // after a light frame, the full one once the camera has stopped
    clearTimeout(this.settleT);
    if (look.light) this.settleT = setTimeout(() => this.schedule(), HOLD + 20); else this.warmPicking();
    if (this.walk) { this.walk.overlay(); return; }
    this.drawOverlay(cam);
    if (overlaysShown()) drawCube(this, cam);
  }

  // While a large project's 3D view is being made (scene3d sync, a slice a frame): how far it has got.
  // (`building` is true until a frame shows the whole model.)
  showBuilding(st: Building): void {
    this.building = !st.done;
    if (st.done) { this.buildSince = 0; this.buildNote?.remove(); this.buildNote = null; return; }
    const now = performance.now();
    if (!this.buildSince) this.buildSince = now;
    if (now - this.buildSince < 300) return; // a short wait (an edit): no note
    if (!this.buildNote) {
      this.buildNote = document.createElement('div');
      this.buildNote.className = 'v3d-building';
      this.buildNote.setAttribute('role', 'status');
      this.el.append(this.buildNote);
    }
    const p = Math.round((100 * st.at) / Math.max(1, st.total));
    this.buildNote.innerHTML = `<span>${st.what || 'Making the 3D view'}: ${p}%</span><span class="pg-bar"><span class="pg-fill" style="width:${p}%"></span></span><small>${st.at.toLocaleString('en')} of ${st.total.toLocaleString('en')} ${st.unit || 'elements'}</small>`;
  }

  // While nothing moves, make what picking under the pointer needs (scene3d warmPicking), a
  // piece at a time, so the first hover over a large model does not wait for it.
  warmPicking(): void {
    if (this.warmT) return;
    const step = () => {
      this.warmT = 0;
      if (!this.el.isConnected) return;
      if (this.drag || this.walk || this.nav.moving(performance.now())) { this.warmT = setTimeout(step, 500); return; }
      if (app.scene3d.warmPicking()) this.warmT = setTimeout(step, 60);
    };
    this.warmT = setTimeout(step, 300);
  }

  // Hosts drawn see-through in this view: those of the elements it shows whose class says so here (CategoryDef.xrayHost).
  xrayHosts(v: ViewRec): Set<string> | null {
    const doc = app.doc;
    const cats = classesWith(doc, 'xrayHost').filter((c) => showsThrough(doc, c, v) && v.vg?.[c]?.visible !== false);
    const key = `${doc.epoch}|${cats.join()}|${this.temp ? JSON.stringify([...(this.temp.hideCats || []), ...(this.temp.isoCats || [])]) : ''}`;
    if (this.xrayCache?.key === key) return this.xrayCache.ids;
    const ids = new Set<string>();
    for (const c of cats) for (const r of doc.byCat(c)) if (r.hostId && elementShown(v, r, this.temp)) ids.add(r.hostId as string);
    this.xrayCache = { key, ids: ids.size ? ids : null };
    return this.xrayCache.ids;
  }

  project(p: PointLike, cam: Camera = this.cam): [number, number, number] {
    const v = new THREE.Vector3(p[0] / 1000, p[1] / 1000, p[2] / 1000).project(cam);
    return [(v.x + 1) / 2 * this.W, (1 - v.y) / 2 * this.H, v.z];
  }

  sectionBoxGrips(): BoxGrip[] {
    const sb = this.view?.sectionBox;
    if (!sb || !this.cam) return [];
    const c = sb.min.map((m: number, i: number) => (m + sb.max[i]) / 2);
    const out: BoxGrip[] = [];
    for (let ax = 0; ax < 3; ax++) for (const side of [0, 1]) {
      const p = [...c]; p[ax] = side ? sb.max[ax] : sb.min[ax];
      const n = [0, 0, 0]; n[ax] = side ? 1 : -1;
      const s = this.project(p);
      const s2 = this.project(p.map((x, i) => x + n[i] * 1000));
      out.push({ ax, side, p, s, dir: [s2[0] - s[0], s2[1] - s[1]] });
    }
    return out;
  }

  drawOverlay(cam: Camera): void {
    void cam;
    const ctx = ctx2d(this.over);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    this.hot = [];
    const v = this.view;
    if (v?.sectionBox && overlaysShown()) drawSectionBox(this, ctx, v.sectionBox);
    drawGrids(this, ctx);
    drawOutlines(this, ctx);
    if (overlaysShown()) drawClipZones3d(ctx, this); // Clip Zones as boxes (src/views/viewLinksDraw.js)
    const d = this.drag;
    if (d?.mode === 'shape') drawShapeDrag(this, ctx, d);
    else if (d?.mode === 'end') drawEndDrag(this, ctx, d);
    else if (d?.mode !== 'move3d') {
      for (const gp of shapeGrips(this)) drawArrow(ctx, gp.tip, gp.u, gp.hover);
      for (const ep of endGrips(this)) drawDot(ctx, ep.s, ep.hover);
    }
    if (!d && overlaysShown()) drawSelectionDims(this, ctx);
    if (app.tool?.in3d) {
      // plan tools draw on the working plane, as they would in a plan view
      if (app.tool.drawsIn3d && app.ui?.activeView === this) { this.planSetup(this.lastSx, this.lastSy); drawWorkPlane(this, ctx); }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const og = this.overlayGfx(ctx);
      app.tool.drawOverlay?.(og, this);
      const s = this.snapInfo;
      if (s?.kind && this.cursor && ['end', 'mid', 'int', 'center', 'perp', 'near'].includes(s.kind)) {
        if (s.z != null && Math.abs(s.z - this.workZ) > 1) {
          // a point above or below the working plane: show it, and where it lands on the plane
          const P = this.project([s.p[0], s.p[1], s.z]), Q = this.toScreen(s.p);
          ctx.strokeStyle = '#1f6fe5'; ctx.lineWidth = this.dpr; ctx.setLineDash([4 * this.dpr, 3 * this.dpr]);
          ctx.beginPath(); ctx.moveTo(P[0] * this.dpr, P[1] * this.dpr); ctx.lineTo(Q[0] * this.dpr, Q[1] * this.dpr); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#1f6fe5'; ctx.beginPath(); ctx.arc(Q[0] * this.dpr, Q[1] * this.dpr, 2.5 * this.dpr, 0, Math.PI * 2); ctx.fill();
          drawSnapGlyph(ctx, s.kind, [P[0] * this.dpr, P[1] * this.dpr], this.dpr);
        } else drawSnapGlyph(ctx, s.kind, this.xf(s.p), this.dpr);
      }
      ctx.restore();
    }
    if (overlaysShown()) viewWorkPlane()?.draw3d?.(ctx, this); // the view's working plane: a grid on it, and its name (views.workPlane)
    app.tool?.draw3d?.(ctx, this);
    if (overlaysShown()) for (const draw of markers3d.all()) draw(ctx, this); // what plugins mark over the view (markers: click one to review it)
    if (this.box) {
      const a = this.box.a, b = this.box.b;
      ctx.strokeStyle = '#1f6fe5'; ctx.setLineDash(b[0] < a[0] ? [5, 4] : []);
      ctx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      ctx.setLineDash([]);
    }
  }

  // ---------------------------------------------------------------- working plane
  // Plan tools (Move, Copy, Rotate, Mirror, Array, Align, Trim, Split, Offset) run in 3D on a
  // horizontal working plane at the storey of the selection (or of what is picked first): points
  // are where the cursor ray meets that plane, and snapping uses that storey's plan.
  workLevel(): LevelRec | null {
    const doc = app.doc;
    for (const id of [...app.selection, this.hover]) {
      const el = id && doc.el(id);
      const lv = el && (el.levelId || el.baseLevel || hostOf(doc, el)?.baseLevel);
      if (lv && doc.level(lv)) return doc.level(lv);
    }
    return doc.levels()[0] || null;
  }

  // Fix the working plane for the running tool and the px-per-mm scale near the cursor.
  planSetup(sx?: number, sy?: number, z?: number | null): void {
    if (z != null) this.workZ = z;
    else if (app.tool?.drawsIn3d) {
      this.wpTool = app.tool;
      this.wpLevel = app.doc.level(app.tool.planeLevel?.(this) || this.drawLevelId());
      const pz = app.tool.planeZ?.(this);
      this.workZ = Number.isFinite(pz) ? pz : this.wpLevel?.elevation || 0;
      // site work is placed where the ground is seen under the cursor
      if (app.tool.onGround && sx != null && sy != null) { const gz = this.groundUnder(sx, sy); if (gz != null) this.workZ = gz; }
    } else if (this.wpTool !== app.tool) {
      this.wpTool = app.tool;
      this.wpLevel = this.workLevel();
      this.workZ = this.wpLevel?.elevation || 0;
    }
    if (!this.cam) return;
    const p = this.toModel(sx ?? this.W / 2, sy ?? this.H / 2);
    const s0 = this.toScreen(p), s1 = this.toScreen([p[0] + 1000, p[1]]), s2 = this.toScreen([p[0], p[1] + 1000]);
    const k = (G.dist(s0, s1) + G.dist(s0, s2)) / 2000;
    if (Number.isFinite(k) && k > 1e-6) this.k = k;
  }

  // Height of the ground (terrain or road surface) under a screen point, or null: the
  // surface hit, or where the ray meets the terrain hidden behind something else.
  groundUnder(sx: number, sy: number): number | null {
    const hit = this.pick(sx, sy);
    const cat = hit && app.doc.el(hit.object.userData.id)?.cat;
    if (hit && (cat === 'topo' || (cat && categories.get(cat)?.ground))) return hit.point.z * 1000; // terrain, or a class that says its top is ground (a road)
    let z: number | null = null;
    for (let i = 0; i < 4; i++) {
      const p = this.toModel(sx, sy);
      const gz = app.regen.groundZ(p[0], p[1]);
      if (gz == null) break;
      z = gz; this.workZ = gz;
    }
    return z;
  }

  // screen px -> plan point on the working plane (mm)
  toModel(sx: number, sy: number): Vec2 {
    if (!this.cam) return [0, 0];
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((sx / this.W) * 2 - 1, -(sy / this.H) * 2 + 1), this.cam);
    const o = ray.ray.origin, d = ray.ray.direction;
    const z = this.workZ / 1000;
    if (Math.abs(d.z) < 1e-6) return this.lastPlan || [0, 0];
    const t = (z - o.z) / d.z;
    this.lastPlan = [(o.x + d.x * t) * 1000, (o.y + d.y * t) * 1000];
    return this.lastPlan;
  }

  toScreen(p: PointLike): [number, number] { const s = this.project([p[0], p[1], this.workZ]); return [s[0], s[1]]; }
  xf = (p: PointLike): [number, number] => { const s = this.toScreen(p); return [s[0] * this.dpr, s[1] * this.dpr]; };

  // The plan of the work level: ghosts, snapping and picking of plan-only elements.
  displayList(): ReturnType<typeof indexById> | null {
    const lv = this.wpLevel || this.workLevel();
    if (!lv) return null;
    const sub = app.tool?.onGround ? 'site' : 'floor'; // site work snaps to what the site plan shows
    const pv = [...app.doc.c.views.values()].find((x) => x.kind === 'plan' && x.levelId === lv.id && x.sub === sub)
      || [...app.doc.c.views.values()].find((x) => x.kind === 'plan' && x.levelId === lv.id && x.sub === 'floor')
      || [...app.doc.c.views.values()].find((x) => x.kind === 'plan' && x.levelId === lv.id);
    if (!pv) return null;
    const key = `${app.doc.epoch}|${pv.id}|${drawnKey()}`;
    if (this.planDL?.key !== key) {
      this.planCache ||= planCache();
      this.planDL = { key, dl: indexById(buildPlan(app.doc, app.regen, pv, { cache: this.planCache })) };
    }
    return this.planDL.dl;
  }

  // Elements under the cursor: 3D picks first (with their plan items, so tools can use wall
  // faces and centre lines), then plan-only elements such as grids on the working plane.
  hitTest(sx: number, sy: number, opts: { filter?: (it: HitItem) => boolean } = {}): PlanHit[] {
    const out: PlanHit[] = [];
    const dl = this.displayList();
    const hit = this.pick(sx, sy);
    if (hit) {
      const id = hit.object.userData.id;
      const el = app.doc.el(id);
      if (el) {
        const items = dl?.byId?.get(id) || [];
        const it = items.find((x: Item) => !opts.filter || opts.filter(x)) || (!opts.filter || opts.filter({ id, cat: el.cat }) ? (items[0] || null) : undefined);
        if (it !== undefined) out.push({ id, cat: el.cat, d: 0, it });
      }
    }
    const flat = CanvasView.prototype.hitTest.call(this, sx, sy, { ...opts, filter: (it: HitItem) => !solidsFor(it.cat ?? '')?.meshPick && (!opts.filter || opts.filter(it)) }); // (not the classes picked by their mesh only)
    for (const h of flat) if (!out.some((o) => o.id === h.id)) out.push(h);
    return out;
  }

  // A pointer event as plan tools expect it (plan point, snapped point, modifiers, and the
  // element and 3D point under the cursor).
  planEv(e: MouseEvent): PlanEvent {
    const r = this.over.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    this.lastSx = sx; this.lastSy = sy;
    this.planSetup(sx, sy);
    const raw = this.toModel(sx, sy);
    const hit = this.pick(sx, sy);
    const ev: PlanEvent = {
      view: this, sx, sy, x: raw[0], y: raw[1], raw, p: raw, hitRaw: hit ? [hit.point.x * 1000, hit.point.y * 1000] : null,
      hitId: hit?.object?.userData?.id || null, hitZ: hit ? hit.point.z * 1000 : null,
      button: e.button, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey, native: e,
    };
    this.withSnap(ev);
    this.cursor = ev.p;
    app.ui?.setCoords?.(ev.p, this);
    return ev;
  }

  // ---------------------------------------------------------------- drawing in 3D
  // Tools that create elements (drawsIn3d) work on a horizontal plane at the view's drawing level
  // (the Storey in Tool Options), raised to where the element goes (the tool's planeZ).
  drawLevelId(): string | null {
    const doc = app.doc;
    const v = this.view;
    if (v?.drawLevel && doc.level(v.drawLevel)) return v.drawLevel;
    const lv = this.guessLevel();
    if (lv && v) v.drawLevel = lv.id; // view state, outside undo like the camera
    return lv?.id || null;
  }

  // First use: the level of the selection, else of the plan last worked in, else the highest
  // level at or below what the camera looks at.
  guessLevel(): LevelRec | null {
    const doc = app.doc;
    for (const id of app.selection) {
      const el = doc.el(id);
      const lv = el && (el.levelId || el.baseLevel || hostOf(doc, el)?.baseLevel);
      if (lv && doc.level(lv)) return doc.level(lv);
    }
    if (app.lastPlanLevel && doc.level(app.lastPlanLevel)) return doc.level(app.lastPlanLevel);
    const levels = doc.levels();
    const z = this.target.z * 1000;
    return levels.filter((l: LevelRec) => l.elevation <= z + 1).pop() || levels[0] || null;
  }

  setDrawLevel(id: string): void {
    const v = this.view;
    if (!v || !app.doc.level(id)) return;
    v.drawLevel = id;
    this.planDL = null;
    app.tool?.levelChanged?.(this);
    app.ui?.refreshOptions?.();
    this.schedule();
  }

  /** The model's key points that snap in 3D (src/views/snap3d.js), kept until the model changes. */
  snapPts3d(): SnapPt3[] { return snapPts3d(this); }

  hotAt(sx: number, sy: number): HotSpot | null { return this.hot.find((h) => sx >= h.rect[0] && sx <= h.rect[2] && sy >= h.rect[1] && sy <= h.rect[3]) || null; }

  endGripAt(sx: number, sy: number): EndGrip | null { return endGrips(this).find((ep) => Math.hypot(ep.s[0] - sx, ep.s[1] - sy) < 9) || null; }

  // Arrow keys in 3D: move the selection along the plan axis nearest to the screen direction.
  nudgeVector(key: string, inc: number): number[] {
    const cam = this.cam || this.camera();
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    const fwd = this.target.clone().sub(this.camPos);
    let v: number[];
    if (key === 'ArrowRight' || key === 'ArrowLeft') v = [right.x, right.y];
    else { v = [up.x, up.y]; if (Math.hypot(v[0], v[1]) < 0.3) v = [fwd.x, fwd.y]; }
    if (key === 'ArrowLeft' || key === 'ArrowDown') v = [-v[0], -v[1]];
    return Math.abs(v[0]) >= Math.abs(v[1]) ? [Math.sign(v[0]) * inc, 0] : [0, Math.sign(v[1]) * inc];
  }

  lengthIncrement(): number { this.planSetup(); return CanvasView.prototype.lengthIncrement.call(this); }

  cubeClick(x: number, y: number): boolean {
    const f = cubeFacetAt(this, x, y);
    if (f) { this.turnTo(f.n); return true; }
    const c = compassAt(this, x, y);
    if (c) { this.lookFrom(c.dir); return true; }
    return false;
  }

  // Look from a side of the compass (N, E, S or W) at the current tilt (no steeper than 75°).
  lookFrom([dx, dy]: number[]): void {
    const d = this.camPos.clone().sub(this.target).normalize();
    const el = Math.min(Math.asin(Math.max(-1, Math.min(1, d.z))), (75 * Math.PI) / 180);
    this.turnTo([dx * Math.cos(el), dy * Math.cos(el), Math.sin(el)]);
  }

  // Turn the camera smoothly about the target to look along `dir` (from that side), the short way round.
  turnTo(dir: number[]): void {
    const sph = (v: Vector3) => [Math.atan2(v.y, v.x), Math.asin(Math.max(-1, Math.min(1, v.z)))];
    const off = this.camPos.clone().sub(this.target);
    const dist = Math.max(off.length(), 10);
    const [a0, e0] = sph(off.normalize());
    const to = new THREE.Vector3(...dir).normalize();
    const lim = (89.9 * Math.PI) / 180;
    let [a1, e1] = sph(to);
    if (Math.abs(to.z) > 0.999) a1 = a0; // straight up or down: keep the heading
    e1 = Math.max(-lim, Math.min(lim, e1));
    let da = a1 - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    const w = this.win();
    w.cancelAnimationFrame(this.turnAnim);
    const T = w.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 320;
    const t0 = performance.now();
    const step = () => {
      const k = T ? Math.min(1, (performance.now() - t0) / T) : 1;
      const ease = 1 - (1 - k) ** 3;
      const a = a0 + da * ease, e = e0 + (e1 - e0) * ease;
      this.camPos.copy(this.target).add(new THREE.Vector3(Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)).multiplyScalar(dist));
      if (k < 1) this.nav.touch(performance.now());
      this.render();
      if (k < 1) this.turnAnim = w.requestAnimationFrame(step);
      else { this.turnAnim = 0; if (!this.drag && !this.cubeDrag) this.nav.stop(); this.saveCamera(); this.schedule(); }
    };
    step();
  }

  // Fade the cube between see-through (0) and solid (1).
  cubeFocusTo(t: number): void {
    this.cubeFocusTarget = t;
    if (this.cubeFocusAnim) return;
    const w = this.win();
    const instant = w.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const step = () => {
      const f = this.cubeFocus || 0, d = this.cubeFocusTarget - f;
      this.cubeFocus = instant || Math.abs(d) < 0.03 ? this.cubeFocusTarget : f + d * 0.3;
      if (this.cam) drawCube(this, this.cam);
      this.cubeFocusAnim = this.cubeFocus !== this.cubeFocusTarget ? w.requestAnimationFrame(step) : 0;
    };
    this.cubeFocusAnim = w.requestAnimationFrame(step);
  }

  // ---------------------------------------------------------------- picking
  // What is under the pointer, nearest first, for Tab: each element the ray passes through, and for
  // a linked model the link as a whole followed by its element there. The first is what pick() gives.
  candidatesAt(sx: number, sy: number): Candidate3D[] {
    if (!this.cam) return [];
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((sx / this.W) * 2 - 1, -(sy / this.H) * 2 + 1), this.cam);
    const planes = this.clipPlanes();
    const first = this.pick(sx, sy);
    const hits = [first, ...app.scene3d.intersect(ray).filter((h: Hit) => planes.every((pl) => pl.distanceToPoint(h.point) >= -1e-4))].filter(Boolean) as Hit[];
    const out: Candidate3D[] = [], seen = new Set<string>();
    const add = (c: Candidate3D) => { const k = `${c.id}|${c.sub ?? ''}`; if (!seen.has(k)) { seen.add(k); out.push(c); } };
    for (const h of hits) {
      const id = h.object.userData.id;
      if (!id) continue;
      // what has no solid of its own but sits in this element (a recess cut into its slab): a click on
      // its faces there picks that first (inside3d in categories.register, src/kernel/api.js)
      const hel = app.doc.el(id), inside = hel && categories.get(hel.cat)?.inside3d;
      if (inside) {
        const rid = inside(hel, [h.point.x * 1000, h.point.y * 1000, h.point.z * 1000], { doc: app.doc, regen: app.regen });
        if (rid) add({ id: rid, sub: null });
      }
      add({ id, sub: null });
      const sub = ownerAt(h.object.userData.owners, h.faceIndex);
      if (sub != null) add({ id, sub });
      if (out.length >= 12) break;
    }
    // selecting: a model group comes first as a whole, then (Tab) its members, read-only; and not
    // what the selection switches leave out (pinned elements, links, PDFs)
    return !app.tool || app.tool.name === 'select' ? groupCandidates<Candidate3D>(pickable(out)) : out;
  }

  // Tab: the next of what is under the pointer.
  cycleHover(): void {
    if (!this.cands?.length) return;
    this.candIdx = (this.candIdx + 1) % this.cands.length;
    const c = this.cands[this.candIdx];
    this.setHover(c.id, c.sub ?? null);
    this.schedule();
    if (this.cands.length > 1) app.ui?.tabPosition?.(this.candIdx, this.cands.length);
  }

  // The first surface under a screen point (skipping element skipId), or null.
  pick(sx: number, sy: number, skipId?: string | null): Hit | null {
    if (!this.cam) return null;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((sx / this.W) * 2 - 1, -(sy / this.H) * 2 + 1), this.cam);
    const planes = this.clipPlanes();
    // elements a drawing preview stands in for (a wall getting a door) can still be picked
    const extra: Mesh[] = [];
    for (const id of this.ghostHide || []) for (const m of app.scene3d.objs.get(id)?.meshes || []) extra.push(m);
    const hits: Hit[] = app.scene3d.intersect(ray, extra).filter((h: Hit) => planes.every((pl) => pl.distanceToPoint(h.point) >= -1e-4));
    if (skipId) return hits.find((h) => h.object.userData.id !== skipId) || null;
    // an imported PDF is picked only where nothing else is under the pointer (Tab steps to it)
    const solid = hits.find((h) => !h.object.userData.pdf);
    if (solid && hits[0].object.userData.pdf) return solid;
    // a see-through host: what shows through it (a bar in its concrete) is picked before it
    const first = hits[0], v = this.view;
    if (first && v && this.xrayIds?.has(first.object.userData.id)) {
      const inside = hits.find((h) => h.distance - first.distance < 1.5 && showsThrough(app.doc, app.doc.el(h.object.userData.id)?.cat, v));
      if (inside) return inside;
    }
    return first || null;
  }

  boxSelect(a: number[], b: number[], crossing: boolean): string[] {
    const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
    const out: string[] = [];
    for (const [id, o] of app.scene3d.objs) {
      if (!o.group.visible) continue;
      const box = new THREE.Box3().setFromObject(o.group);
      if (box.isEmpty()) continue;
      const pts: number[][] = [];
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) pts.push(this.project([x * 1000, y * 1000, z * 1000]));
      const inside = (p: number[]) => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1;
      if (crossing ? pts.some(inside) || (Math.min(...pts.map((p) => p[0])) < x1 && Math.max(...pts.map((p) => p[0])) > x0 && Math.min(...pts.map((p) => p[1])) < y1 && Math.max(...pts.map((p) => p[1])) > y0) : pts.every(inside)) out.push(id);
    }
    return out;
  }

  // ---------------------------------------------------------------- events
  // The element under the pointer changed: outline it and tell the shell (status line, card).
  setHover(id: string | null, sub: number | null = null): void {
    if (id === this.hover && sub === this.hoverSub) return;
    if (!id) clearTimeout(this.hoverT);
    const redraw = id !== this.hover || (sub ?? null) !== (this.hoverSub ?? null);
    this.hover = id;
    this.hoverSub = sub; // an element inside a linked model
    app.ui?.setHoverInfo?.(id, sub);
    if (redraw) this.schedule();
  }

}
