// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Base class for interactive tools. The active view forwards pointer events with snapped
// points in view coordinates (plan: model XY in mm; section: u along the section, z).
import { app, shell } from '../ctx.js';
import type { Doc } from '../model/doc.js';
import type { ElementDraft, Point2 } from '../plugin-api/model.js';
import type { ViewRecord } from '../plugin-api/declared.js';
import type { ViewController as PaneController } from '../ui/shell.js';
import type { DisplayList, SectionGeometry } from '../views/display.js';
import type { SnapView3d } from '../views/modelSnap.js';
import type { Item } from '../views/painter.js';
import type { PrepareOpts } from '../views/scene3d.js';
import type { View3D } from '../views/view3d.js';
import type { ContextTab, PointerInput, SnapResult, ToolOption, ToolOptionExtras, ToolView } from '../plugin-api/tools.js';

export class Tool {
  // What a tool may have besides the members every tool has: the views, the shell, the command line,
  // the ribbon and Properties ask the running tool for these where it has them.
  /** Whether it takes pointer events in 3D views (on the working plane, or through its 3D hooks). */
  declare in3d?: boolean;
  /** Whether it stays the running tool when a section or an elevation is made active. */
  declare inSections?: boolean;
  /** Whether it is a sketch: it stays on when other views are made active, and Esc does not end it (its tab's Finish or Cancel does). */
  get isSketch(): boolean { return false; }
  /** Whether, in a 3D view, it picks its points on the ground (the site), not on the working plane. */
  declare onGround?: boolean;
  /** The first point of what it is drawing, or null: a length typed on the command line goes on from it. */
  declare start0?: PointLike | null;
  /** How it draws ('line', 'rect', 'pick' or a mode of its own; null: none): the ribbon shows that button as on. */
  declare mode?: string | null;
  /** Its draw modes, for the ribbon's Draw panel: each one's mode, label and icon. */
  get drawModes(): [mode: string, label: string, icon: string][] | undefined { return undefined; }
  /** The Draw option of its options bar (Line, Rectangle, Pick Lines): a tool that has one gets the ribbon's Draw panel, unless it says noDrawPanel. */
  drawModeOptions?(): ToolOption;
  /** True for a line tool drawn by its points only (2D Symbol): the ribbon shows it no Draw panel. */
  declare noDrawPanel?: boolean;
  /** What it asks for first in its draw mode. */
  firstPrompt?(): string;
  /** Switches its draw mode. */
  setMode?(mode: string | null): void;
  /** A length typed on the command line: a segment that long, the way the pointer points. */
  onLength?(len: number): void;
  /** A right click in a view: true when it took it (no context menu then). */
  onRight?(e: PointerInput, v: ViewController): boolean;
  /** The storey of the working plane it draws on in a 3D view, where that is not the view's. */
  planeLevel?(v: ViewController): string | null | undefined;
  /** The view made active, or the view it works in, now stands on another storey (a plan made active, a 3D view's working plane moved). */
  levelChanged?(v: PaneController | null | undefined): void;
  /** A press in a 3D view, in CSS pixels, before the view's own handling: true when it took it (the view then sends it the move and the release). */
  on3dDown?(sx: number, sy: number, e: PointerEvent, v: ViewController): boolean | void;
  /** The pointer moves over a 3D view (or drags, after a press it took). */
  on3dMove?(sx: number, sy: number, e: PointerEvent, v: ViewController): void;
  /** The release of a press it took. */
  on3dUp?(sx: number, sy: number, e: PointerEvent, v: ViewController): void;
  /** A double click in a 3D view: true when it took it. */
  on3dDbl?(sx: number, sy: number, e: MouseEvent, v: ViewController): boolean | void;
  /** The elements clicked in a 3D view (or picked while walking), given to it in place of selecting them. */
  onPick3d?(ids: string[], e: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean }, v: ViewController): void;
  /** Draws over a 3D view, on its overlay's canvas (device pixels). */
  draw3d?(ctx: CanvasRenderingContext2D, v: ViewController): void;
  /** In a 3D view: the elements it is moving and how far (dz: up), drawn there at their new place; null while nothing moves. */
  preview3d?(): Moved3d | null;
  /** How a 3D view draws the model while it runs (the model ghosted, an element hidden, a preview). */
  sceneOpts?(v: View3D): PrepareOpts | null | undefined;
  /** How a section draws the model while it runs. */
  sectionSceneOpts?(v: ViewController): PrepareOpts | null | undefined;
  /** A plan's model drawn faint while it runs, but for the elements kept (keep); false: drawn as it is. */
  dimsBase?(v: ViewController): { keep?: readonly string[] } | boolean;
  /** A Modify command while it runs: true when it took it (the command does not run then). */
  sketchCommand?(id: string): boolean;
  /** Its own rows in Properties while nothing is selected: in body, with the panel's helpers (src/ui/props.js, Props). */
  propsPanel?(body: HTMLElement, props: unknown): void;

  declare acceptsLength: boolean;
  /** The CSS cursor over a view while it runs, which the views read. */
  declare cursor: string;
  declare label: string;
  declare name: string;
  declare prompt: string;
  /** The class whose types the type picker offers while this tool runs (none when null or unset). */
  declare typeCat?: string | null;
  /** What the tool keeps as its reference: a point snaps measure from (the base snapRef gives it), or the tool's own (Align's line, which it does not snap from). */
  declare ref?: unknown;
  /** Whether the tool places on the working plane of a 3D view. */
  declare drawsIn3d?: boolean;
  constructor() {
    this.name = 'tool';
    this.label = '';
    this.cursor = 'crosshair';
    this.prompt = '';
    this.acceptsLength = false;
    this.typeCat = null; // class whose types the type picker offers while this tool runs
  }

  get view(): ViewController | null { return shell().activeView as ViewController | null; }
  get doc(): Doc { return app.doc; }

  start() {}
  finish() {}
  // Return true when Esc only reset an operation in progress; false exits the tool.
  escape() { return false; }
  wantsSnap(v: ViewController): boolean;
  wantsSnap() { return true; }
  snapRef(v: ViewController): Point2 | null;
  snapRef(): Point2 | null { return (this.ref as Point2 | undefined) || null; }
  snapOpts(v: ViewController): SnapOptions;
  snapOpts(): SnapOptions { return {}; }
  onDown(e: PointerInput, v: ViewController): void;
  onDown() {}
  onMove(e: PointerInput, v: ViewController): void;
  onMove() {}
  onUp(e: PointerInput, v: ViewController): void;
  onUp() {}
  onDbl(e: PointerInput, v: ViewController): void;
  onDbl() {}
  onKey(ev: KeyboardEvent): boolean;
  onKey() { return false; }
  drawOverlay(g: OverlayGfx, v: ViewController): void;
  drawOverlay() {}
  options(): ToolOption[] { return []; }
  contextTab(): ContextTab | null { return null; }

  setPrompt(t: string) { this.prompt = t; shell().setPrompt(t); }
  redraw() { this.view?.schedule?.(); }
  exit() { shell().setTool(null); }

  // The storey a placement tool works on: the plan's storey, or, for tools that draw in 3D
  // (drawsIn3d), the storey of the 3D view's working plane.
  levelOf(v = this.view): string | null {
    if (v?.kind === 'plan') return v.view?.levelId ?? null;
    if (v?.kind === '3d' && this.drawsIn3d) return v.drawLevelId?.() ?? null;
    return null;
  }

  // The level for placement tools, or null (with a message) in views they can't draw in.
  planLevel(v = this.view) {
    const lv = this.levelOf(v);
    if (lv) return lv;
    shell().toast(this.drawsIn3d ? 'Open a plan or 3D view to use this tool.' : 'Open a plan view to use this tool.', 'warn');
    return null;
  }

  // Elevation (mm) of the horizontal plane a drawsIn3d tool picks points on in 3D: the level by
  // default; tools raise it to where the element goes (beam tops, duct centres, ceilings).
  planeZ(v?: ViewController | null): number { return app.doc.elev(this.levelOf(v)); }

  // Elements this tool would create now, for the 3D preview (plain element objects).
  ghosts(v: ViewController): ElementDraft[];
  ghosts() { return []; }
}

// Helpers for option bar controls.
export const opt = {
  select: <V extends string>(label: string, value: V, options: readonly (readonly [value: V, label: string])[], onChange: (value: V) => void, extra: ToolOptionExtras = {}): ToolOption => ({ kind: 'select', label, value, options, onChange, ...extra }),
  len: (label: string, value: number, onChange: (millimetres: number) => void, extra: ToolOptionExtras = {}): ToolOption => ({ kind: 'len', label, value, onChange, ...extra }),
  num: (label: string, value: number, onChange: (value: number) => void, extra: ToolOptionExtras = {}): ToolOption => ({ kind: 'num', label, value, onChange, ...extra }),
  check: (label: string, value: boolean, onChange: (on: boolean) => void, extra: ToolOptionExtras = {}): ToolOption => ({ kind: 'check', label, value, onChange, ...extra }),
  button: (label: string, onClick: () => void, extra: ToolOptionExtras = {}): ToolOption => ({ kind: 'button', label, onClick, ...extra }),
  text: (label: string, value: string, onChange: (text: string) => void, extra: ToolOptionExtras = {}): ToolOption => ({ kind: 'text', label, value, onChange, ...extra }),
  info: (label: string): ToolOption => ({ kind: 'info', label }),
  sep: (): ToolOption => ({ kind: 'sep' }),
};

export function levelOptions(withNone?: string) {
  const out: [id: string, name: string][] = withNone ? [['', withNone]] : [];
  for (const l of app.doc.levels()) out.push([l.id, l.name]);
  return out;
}

// ---------------------------------------------------------------- types
/** A point as the painter and the views take one: [x, y] (a 3D view's model point [x, y, z] too). */
export type PointLike = readonly number[];

/** What a tool asks of the snap (snapOpts): ids it ignores, points and lines of its own to snap to, no angle steps. */
export interface SnapOptions {
  /** Elements not snapped to (those being moved). */
  ignoreIds?: ReadonlySet<string>;
  /** Points of the tool's own to snap to, with their kind ('end', 'mid', 'center'). */
  extraPts?: { p: PointLike, kind: string }[];
  /** Lines of the tool's own to snap to. */
  extraSegs?: { a: PointLike, b: PointLike }[];
  /** No angle and length steps from the reference point. */
  noAngle?: boolean;
}

/** An item of a view's display list (src/views/display.js): what it draws (t), the element it draws, and its kind's own fields. */
export interface DisplayItem {
  /** What it is drawn as: 'line', 'pl', 'poly', 'text', ... or a kind a plugin registers (display.registerItem). */
  t: string;
  /** The element it draws (none for what only shows, such as a background). */
  id?: string;
  /** The class of the element it draws. */
  cat: string;
  /** Which element inside that one (a linked model's), where it draws one. */
  sub?: number;
  /** The fields of its kind (a line's a and b, a polyline's pts, ...). */
  [field: string]: unknown;
}

/** An element under the pointer (hitTest): its id and class, how far, and the item it was found by (null for one picked in 3D that the plan does not draw). */
export interface ViewHit {
  id: string;
  cat: string;
  d: number;
  it: Item | null;
  /** An element inside it (a linked model's), for a candidate. */
  sub?: number | null;
  /** A member of a model group, reached with Tab. */
  member?: boolean;
}

/** A section's or an elevation's line in plan (src/views/display.js, sectionGeometry): from a to b, looking to the left. */
export type { SectionGeometry };

/** An area in plan: its outline and the holes in it (as regen gives a slab's or a room's). */
export interface PlanShape { outer: Point2[]; holes?: Point2[][] }

/** A box in plan. */
export interface Bbox { minX: number; minY: number; maxX: number; maxY: number }

/**
 * A view's controller as the app's tools use it: a plan, a section or another 2D view
 * (src/views/canvasView.js and those that extend it), or a 3D view (src/views/view3d.js), where tools
 * work on the working plane: a controller as the shell drives it (src/ui/shell.js), with what tools
 * ask of it. The members a kind of view does not have are optional.
 */
export interface ViewController extends ToolView, PaneController {
  /** The view record it shows (undefined once that view is deleted). */
  readonly view: ViewRecord | undefined;
  /** Its element, which the window layout places. */
  readonly el: HTMLElement;
  /** CSS pixels per millimetre (in a 3D view, on the working plane). */
  readonly k: number;
  /** Its size in CSS pixels (what picking in it reads: src/views/pick3d.js). */
  readonly W: number;
  readonly H: number;
  /** Device pixels per CSS pixel. */
  readonly dpr: number;
  /** The point under the pointer, snapped, or null when it is not over the view. */
  readonly cursor: Point2 | null;
  /** What the point under the pointer snapped to, or null. */
  readonly snapInfo: SnapResult | null;
  /** The element under the pointer that is highlighted, and the element inside it (a linked model's). */
  hover: string | null;
  hoverSub?: number | null;
  /** The walls Tab offers as one chain, highlighted. */
  chainHover?: ReadonlySet<string> | null;
  /** The selection window being dragged, in screen pixels. */
  box?: { a: PointLike, b: PointLike } | null;
  /** A point in screen pixels from the view's top left corner. */
  toScreen(p: PointLike): [number, number];
  /** A point in device pixels (what the painter's context draws in). */
  xf(p: PointLike): [number, number];
  /** The elements under a screen point, the one a click takes first. */
  hitTest(sx: number, sy: number, opts?: { tolPx?: number, filter?: (it: DisplayItem) => boolean }): ViewHit[];
  /** What Tab steps through at a screen point: hitTest's elements, and the elements inside a linked model. */
  candidates?(sx: number, sy: number): ViewHit[];
  /** The point to use at a screen point: snapped, measured from ref. */
  snap(sx: number, sy: number, ref: Point2 | null, opts: SnapOptions): SnapResult;
  /** The ids inside (window) or touching (crossing) a screen rectangle. */
  boxSelect(a: PointLike, b: PointLike, crossing: boolean): string[];
  /** What it draws, or null before it can. */
  displayList?(): DisplayList | null | undefined;
  /** A section's line in plan (sections and elevations). */
  geometry?(): SectionGeometry | null;
  /** The plan box of an element the view shows without items of its own. */
  elementBox?(id: string): Bbox | null;
  /** Steps to the next element under the pointer (3D views). */
  cycleHover?(): void;
  /** Zooms to show the whole view. */
  zoomToFit?(): void;
  /** Where the camera is, in metres (3D views). */
  readonly camPos?: { x: number, y: number, z: number };
  /** A model point [x, y, z] (mm) in screen pixels, with its depth (-1 to 1 in front of the camera) (3D views). */
  project?(p: PointLike): [number, number, number];
  /** The storey of the working plane (3D views). */
  drawLevelId?(): string | null;
}

/** Elements a tool is moving in a 3D view (Tool.preview3d): which, and how far in plan (delta) and up (dz, mm). */
export interface Moved3d { ids: readonly string[] | null; delta: PointLike; dz?: number }

/** A 3D view's controller, as tools that work in one use it: it projects model points and has a working plane. */
export type View3dController = ViewController & Required<Pick<ViewController, 'project' | 'drawLevelId' | 'camPos'>> & SnapView3d;

/** How the painter draws a line or a shape: its colour, its width (CSS pixels), its dashes and its fill (none where null or missing). */
export interface Ink {
  color?: string;
  w?: number;
  dash?: readonly number[];
  fill?: string | null;
}

/** What a tool draws its overlay with, in the view's coordinates (src/views/canvasView.js, overlayGfx). */
export interface OverlayGfx {
  readonly ctx: CanvasRenderingContext2D;
  readonly view: ViewController;
  readonly dpr: number;
  readonly k: number;
  line(a: PointLike, b: PointLike, o?: Ink): void;
  pl(pts: readonly PointLike[], closed: boolean, o?: Ink): void;
  /** A circle of radius rModel (mm), or of px CSS pixels. */
  circle(c: PointLike, rModel: number, o?: Ink & { px?: number }): void;
  arc(c: PointLike, r: number, a0: number, a1: number, o?: Ink): void;
  /** Text at a point; returns its width in CSS pixels. */
  text(p: PointLike, str: string, o?: { bold?: boolean | null, px?: number, align?: CanvasTextAlign, base?: CanvasTextBaseline, rot?: number, bg?: string, color?: string }): number;
  /** A rectangle in screen pixels. */
  screenRect(x: number, y: number, w: number, h: number, o?: { fill?: string, color?: string }): void;
  /** A grip: a dot, or a triangle pointing along dir. */
  grip(p: PointLike, o?: { r?: number, shape?: string, dir?: PointLike, fill?: string }): void;
  /** A pinned element's pin. */
  pinToggle(p: PointLike): void;
  /** A dimension segment's lock: closed when locked. */
  lockToggle(p: PointLike, locked?: boolean): void;
  /** A dimension's equal-spacing switch: filled when on. */
  eqToggle(p: PointLike, on?: boolean): void;
  /** A wall end's join control: filled when the end joins. */
  joinToggle(p: PointLike, joined?: boolean): void;
  /** A flip control: a double arrow along dir. */
  flipArrows(p: PointLike, dir: PointLike): void;
  /** A temporary dimension from a to b, offset in screen pixels; editable ones take a click. Returns its label's screen rectangle, or null. */
  tempDim(a: PointLike, b: PointLike, label: string, o?: { offset?: number, color?: string, editable?: boolean, onClick?: (ev: PointerInput) => void }): number[] | null;
}
