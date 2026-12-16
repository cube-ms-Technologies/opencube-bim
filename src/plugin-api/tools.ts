// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Tools: what runs while the user draws or picks in a view (src/tools/tool.js, the base class every
// tool of the app extends). A view forwards pointer events to the running tool with the point under
// the pointer, snapped; the shell asks it for its options and its prompt.
import type { Disposer, KeyedPoint } from './core.js';
import type { ClassId, ElementDraft, Point2, ViewRecord } from './model.js';

/** A view's controller as a tool sees it: the plan, section or 3D view the pointer is in. */
export interface ToolView {
  /** The id of the view it shows. */
  readonly id: string;
  /** The kind of view: 'plan', 'section', '3d' or a plugin's kind. */
  readonly kind: string;
  /** The view record it shows (undefined once that view is deleted). */
  readonly view: ViewRecord | undefined;
  /** Asks for a redraw on the next frame. */
  schedule(full?: boolean): void;
}

/** What a snap found: the point it gives, and what it snapped to (the details belong to the view). */
export interface SnapResult {
  /** The snapped point, in the view's coordinates. */
  readonly p: Point2;
  /** What else the view says of the snap. */
  readonly [detail: string]: unknown;
}

/** A pointer event as a tool receives it, in the view's coordinates (plan: model x, y in mm; section: along it, and z). */
export interface PointerInput {
  /** The view the pointer is in. */
  readonly view: ToolView;
  /** The pointer, in pixels from the view's top-left corner. */
  readonly sx: number;
  /** The pointer, in pixels from the view's top-left corner. */
  readonly sy: number;
  /** The point under the pointer, not snapped. */
  readonly x: number;
  /** The point under the pointer, not snapped. */
  readonly y: number;
  /** The point under the pointer, not snapped. */
  readonly raw: Point2;
  /** The point to use: snapped where the tool wants snaps and Alt is not held, else `raw`. */
  readonly p: Point2;
  /** What `p` snapped to, when it did. */
  readonly snap?: SnapResult;
  /** The mouse button (0 is the main one). */
  readonly button: number;
  /** Whether Shift was held. */
  readonly shift: boolean;
  /** Whether Ctrl (Cmd on a Mac) was held. */
  readonly ctrl: boolean;
  /** Whether Alt was held. */
  readonly alt: boolean;
  /** The browser's event. */
  readonly native: MouseEvent;
  /** In a 3D view: the plan point of the face under the pointer, or null. */
  readonly hitRaw?: Point2 | null;
  /** In a 3D view: the element whose face is under the pointer, or null. */
  readonly hitId?: string | null;
  /** In a 3D view: the height of the face under the pointer, or null. */
  readonly hitZ?: number | null;
}

/** The view's painter a tool draws its overlay with (src/views/painter.js); its shape is not part of this API yet. */
export type OverlayGraphics = unknown;

/** Fields every option of the options bar may carry besides its own. */
export interface ToolOptionExtras {
  /** A CSS class for its control. */
  readonly cls?: string;
  /** Anything else the options bar reads. */
  readonly [extra: string]: unknown;
}

/** A control of the options bar while a tool runs (src/tools/tool.js, `opt`, makes each kind). */
export type ToolOption =
  | (ToolOptionExtras & { readonly kind: 'select'; readonly label: string; readonly value: string | number; readonly options: readonly (readonly [value: string | number, label: string])[]; onChange(value: string): void })
  | (ToolOptionExtras & { readonly kind: 'len'; readonly label: string; readonly value: number; onChange(millimetres: number): void })
  | (ToolOptionExtras & { readonly kind: 'num'; readonly label: string; readonly value: number; onChange(value: number): void })
  | (ToolOptionExtras & { readonly kind: 'check'; readonly label: string; readonly value: boolean; onChange(on: boolean): void })
  | (ToolOptionExtras & { readonly kind: 'text'; readonly label: string; readonly value: string; onChange(text: string): void })
  | (ToolOptionExtras & { readonly kind: 'button'; readonly label: string; onClick(): void })
  | { readonly kind: 'info'; readonly label: string }
  | { readonly kind: 'sep' };

/** A button of a tool's tab that runs a function of the tool's own (a draw mode, Finish, Cancel). */
export interface ContextTabButton {
  /** What it says. */
  readonly label: string;
  /** Its icon (a name from src/ui/icons.js). */
  readonly icon?: string;
  /** A large button (small when not given). */
  readonly big?: boolean;
  /** Shown as on (the draw mode the tool is in). */
  readonly on?: boolean;
  /** What a click does. */
  run(): void;
}

/** An item of a panel of a tool's tab: a command id (a large button), a button of the tool's own, or a stack of them (small buttons). */
export type ContextTabItem = string | ContextTabButton | ContextTabSplit | readonly (string | ContextTabButton)[];

/** A split button of a tool's tab: its top runs the first item, its arrow lists them all (command ids or buttons of the tool's own), with these labels. */
export interface ContextTabSplit {
  /** What it lists, the first on its top. */
  readonly split: readonly (string | ContextTabButton)[];
  /** What the list says of each, in order. */
  readonly labels?: readonly string[];
  /** Its title. */
  readonly title?: string;
}

/** A panel of a tool's tab. */
export interface ContextTabPanel {
  /** Its title. */
  readonly title: string;
  /** Its items, in order. */
  readonly items: readonly ContextTabItem[];
}

/**
 * The tab a tool puts on the ribbon while it runs, in place of the selection's: its title and its
 * panels (src/ui/ribbon.js, refreshContext). A class's tab for a selection of its elements is another
 * thing: the kind of contextual panels it takes, and a title (categories.register, contextTab).
 */
export interface ContextTab {
  /** The tab's title ('Sketch: Floor Boundary'). */
  readonly title: string;
  /** Its panels, in order. */
  readonly panels: readonly ContextTabPanel[];
}

/**
 * A tool, as the app drives it. Every member is optional to the app; a tool that extends the base
 * class `Tool` (src/plugin/tools.js) has them all and overrides what it needs.
 */
export interface PluginTool {
  /** A name for the tool. */
  name?: string;
  /** What the tool is called. */
  label?: string;
  /** The CSS cursor over a view while it runs. */
  cursor?: string;
  /** What the status bar asks of the user. */
  prompt?: string;
  /** Whether a length typed on the command line goes to the tool. */
  acceptsLength?: boolean;
  /** The class whose types the type picker offers while it runs, or null. */
  typeCat?: ClassId | null;
  /** Whether it takes pointer events in 3D views. */
  in3d?: boolean;
  /** Whether it places on the working plane of a 3D view. */
  drawsIn3d?: boolean;
  /** Called once it is the running tool. */
  start?(): void;
  /** Called when another tool takes over. */
  finish?(): void;
  /** Esc: true when it only reset an operation in progress, false to leave the tool. */
  escape?(): boolean;
  /** Whether points are snapped for it in this view. */
  wantsSnap?(view: ToolView): boolean;
  /** The point snaps are measured from (for angles and lengths), or null. */
  snapRef?(view: ToolView): Point2 | null;
  /** Options for the snap. */
  snapOpts?(view: ToolView): object;
  /** A button is pressed in a view. */
  onDown?(ev: PointerInput, view: ToolView): void;
  /** The pointer moves over a view. */
  onMove?(ev: PointerInput, view: ToolView): void;
  /** A button is released in a view. */
  onUp?(ev: PointerInput, view: ToolView): void;
  /** A double click in a view. */
  onDbl?(ev: PointerInput, view: ToolView): void;
  /** A right click: true when the tool took it (no context menu then). */
  onRight?(ev: PointerInput, view: ToolView): boolean;
  /** A key: true when the tool took it. */
  onKey?(event: KeyboardEvent): boolean;
  /** Draws what the tool shows over a view (rubber bands, previews). */
  drawOverlay?(g: OverlayGraphics, view: ToolView): void;
  /** The options bar's controls while it runs. */
  options?(): readonly ToolOption[];
  /** The ribbon tab it brings while it runs, or null for the one the ribbon makes for it (Select, its draw modes). */
  contextTab?(): ContextTab | null;
  /** The elements it would make now, for the preview in the 3D view it draws in (a tool that draws in 3D). */
  ghosts?(view: ToolView): readonly ElementDraft[];
}

/** What `api.tools.register(id, def)` takes: how to make the tool when `app.ui.startTool(id, ...args)` starts it. */
export interface ToolDefinition {
  /** Makes a new tool, given what `startTool` was passed after the id. */
  create(...args: unknown[]): PluginTool;
  /** The class of the elements it makes: it is off for users who may not make them. */
  creates?: ClassId;
}

/** `api.tools`: the tools `app.ui.startTool` starts by id. */
export interface ToolRegistry extends KeyedPoint<ToolDefinition> {
  /** What runs when no tool is set, in place of Select, while fn gives one (the object editor's tool while it edits a custom object). */
  idle(fn: () => PluginTool | null): Disposer;
}
