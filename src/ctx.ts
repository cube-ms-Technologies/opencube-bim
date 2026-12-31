// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Shared application context. app.js fills it; every other module reads from it,
// so modules never import each other in a cycle just to reach the app. AppContext below says what
// each of its members is; src/plugin-api/app.ts (PluginApp) says what a plugin may rely on.
import { Emitter } from './core/events.js';
import type { commands } from './kernel/commands.js';
import type { ChangeLog } from './kernel/changelog.js';
import type { Shortcuts } from './kernel/keymap.js';
import type { Presence } from './kernel/presence.js';
import type { LocalDocumentStore } from './kernel/store.js';
import type { Regen } from './geometry/regen.js';
import type { Doc } from './model/doc.js';
import type { GroupEdit } from './model/groups.js';
import type { Pt } from './model/ops.js';
import type { ElementRecord } from './plugin-api/model.js';
import type { Clipboard } from './tools/modify.js';
import type { Tool } from './tools/tool.js';
import type { Browser } from './ui/browser.js';
import type { CommandLine } from './ui/cmdline.js';
import type { dialogs } from './ui/dialogs.js';
import type { FileManager } from './ui/files.js';
import type { Props } from './ui/props.js';
import type { Ribbon } from './ui/ribbon.js';
import type { Shell } from './ui/shell.js';
import type { ViewBar } from './ui/viewbar.js';
import type { SheetRef } from './views/annoDraw.js';
import type { Scene3D } from './views/scene3d.js';
import type { SavedCam } from './views/view3d.js';

/**
 * The user's preferences, kept in this browser (localStorage, src/app.js): each key is missing until
 * it is first set, and the app takes its default then. A plugin declares a key of its own by
 * augmenting this interface, as for AppContext.
 */
export interface Prefs {
  /** This browser's id, made once: the changes made here, and who is here (presence), carry it. */
  clientId?: string;
  /** The user's name, on their changes and new projects ('' or missing until they give one). */
  user?: string;
  /** The name last taken from the site that serves the app (takeGivenName, src/ui/welcome.js), so that one typed since is kept. */
  userGiven?: string;
  /** The theme chosen: 'system' (the default) follows the system's. */
  theme?: 'system' | 'light' | 'dark';
  /** Whether the app starts on the start screen (it does until its box there is cleared: src/ui/startScreen.js). */
  startScreen?: boolean;
  /** The viewer on phones and tablets (src/ui/mobile/viewer.js): whether its message was read, where its tools are ('bar',
   *  the default, along the bottom), and whether a tablet was moved on to the full editor (src/ui/device.js). */
  mobileTold?: boolean;
  viewerTools?: 'bar' | 'button' | 'column';
  fullEditor?: boolean;
  /** Where the tools are (src/ui/ribbon.js): the ribbon in full, small icons on one slim row, or a palette at the left with that row above. */
  uiMode?: 'minimal' | 'full' | 'palette';
  /** Whether the tools' names show with their icons, by layout (unsaid: in the ribbon only). */
  toolNames?: { full?: boolean; palette?: boolean; minimal?: boolean };
  /** Whether the interface was set up at a first visit (src/ui/setup.js), which is then not asked again. */
  setUp?: boolean;
  /** The ribbon's mode (src/ui/modes.js), and the tab last used in each: mode id -> tab id. */
  ribbonMode?: string;
  ribbonTabs?: { [mode: string]: string };
  /** The command line under the views is shown (the default), and whether a two-letter shortcut typed there runs without Enter. */
  cmdline?: boolean;
  cmdlineInstant?: boolean;
  /** How the mouse moves a view, and whether one letter starts a tool (src/ui/controls.js). */
  mouse?: 'pan' | 'orbit' | 'trackpad';
  oneLetter?: boolean;
  /** The keyboard shortcuts chosen in place of the ones commands come with (src/kernel/keymap.js). */
  shortcuts?: Shortcuts;
  /** Resting the pointer on an element shows its quick properties, and outlines it (both on by default). */
  hoverCard?: boolean;
  hoverHighlight?: boolean;
  /** The groups closed in Properties, and in Type Properties. */
  closedGroups?: string[];
  closedTypeGroups?: string[];
  /** The snap switches as last set (AppContext.snaps). */
  snaps?: Partial<SnapSettings>;
  /** Selection > what a click or a window may select (src/ui/selectable.js): pinned elements, linked models, the background storey's walls, imported PDFs. */
  selPinned?: boolean;
  selLinks?: boolean;
  selBackground?: boolean;
  selPdfs?: boolean;
  /** Walking through a 3D view: the plan in the corner (on by default), the person walking (src/views/people.js), two-point perspective. */
  walkMinimap?: boolean;
  walkPerson?: string;
  walkTwoPoint?: boolean;
  /** The class the object editor's last custom object was made as. */
  inPlaceCategory?: string;
}

/** Which snaps are on (Settings > Snaps): each kind of point, the angle and length steps, and all of them (enabled). */
export interface SnapSettings {
  enabled: boolean;
  end: boolean;
  mid: boolean;
  int: boolean;
  center: boolean;
  perp: boolean;
  near: boolean;
  angle: boolean;
  length: boolean;
}

/** A snap override for the next pick (SE, SM, ...): the one kind of point snapped to, or 'off' for none. */
export type SnapOverride = 'end' | 'mid' | 'int' | 'center' | 'near' | 'perp' | 'off';

/** What a left-drag does in a view, when it neither selects nor runs the tool (the view bar's Orbit and Pan). */
export type NavMode = 'orbit' | 'pan';

/** Where a plan, section or drafting view looks: its centre (mm) and its scale (px per mm). */
export interface PlanCamera { cx: number; cy: number; k: number }

/**
 * Each tool's settings, remembered while the app runs, so a tool starts as it was last left: a key is
 * missing until its tool first sets it. The kernel's tools' keys are here; a plugin declares its tools'
 * keys by augmenting this interface, as for AppContext.
 */
export interface ToolMemory {
  /** Offset: the distance (mm). */
  offsetDist?: number;
  /** Clip Zone: whether the view it is drawn in is clipped to it. */
  clipZoneTie?: boolean;
  /** A line tool's line style, by the class it draws: `${cat}Style` (dlineStyle, modelLineStyle). */
  [lineStyle: `${string}Style`]: string | undefined;
}

/** What src/ui/commands.js adds to the command registry: the interface's own helpers. */
export interface CommandHelpers {
  /** Starts the placement tool for a class (Create Same Type), the one for this element where a class has several. */
  runForCat(cat: string, el?: ElementRecord): void;
  /** Moves the selected elements by d (mm, in plan). */
  nudge(d: Pt): void;
  /** Raises the selected elements by dz (mm). */
  nudgeUp(dz: number): void;
}

/**
 * The app's shared context (`app`): the open project, the selection, the interface and what goes
 * with them.
 *
 * The members without a `?` are set as the app starts (src/app.js) and its first project opens, and are
 * there from then on: doc, regen and selection are null until the app has started and a project is open
 * (and tool is not set), and every module reads them only after that, so none of them is typed as
 * possibly missing. ui is the exception: plugins are activated before the interface is made, and a
 * plugin's activate() is the code most likely to reach for it too soon, so it is typed as possibly
 * missing, and code that runs only once the app has started reaches it through shell(), which says so when
 * it is not there yet. The other members with
 * a `?` are set by some code or a plugin when it needs them, and may be missing.
 *
 * A plugin that keeps something of its own on `app` declares it, where it sets it, by augmenting this
 * interface, which is stripped with the other types:
 * `declare module '../../src/ctx.js' { interface AppContext { kioskCount?: number } }`
 * (the path is the one to src/ctx.js from the plugin's module). A member not declared is an error.
 */
export interface AppContext {
  /** The open project. */
  doc: Doc;
  /** What is worked out from the open project's records: geometry, shared results, the ground. */
  regen: Regen;
  /** The ids selected: elements, views, and '<prefix>:...' for other kinds. Changed with ui.setSelection. */
  selection: Set<string>;
  /** The app's events: 'command', 'selection', 'docattach', 'docchange', 'viewactivate', 'ready', 'actionRefused', 'prefs', ... */
  bus: Emitter;
  /** The user's preferences, saved in this browser every ten seconds and as the page closes. */
  prefs: Prefs;
  /** Who is using the app: this browser's id and the user's name ('' until they give one). */
  identity: { clientId: string; user: string };
  /** Which snaps are on. */
  snaps: SnapSettings;
  /** The snap override for the next pick, or null. */
  snapOverride: SnapOverride | null;
  /** The type each class's placement tool places: class -> type id (missing: the class's default type). */
  toolTypes: { [cat: string]: string | undefined };
  /** Each tool's remembered settings. */
  toolMemory: ToolMemory;
  /** Where each view looked when it was last shown: view id -> its camera (a 3D view's, or a plan's, section's or drafting view's). */
  cams: Map<string, SavedCam | PlanCamera>;
  /** What a left-drag does in a view: orbit or pan, or null for neither. */
  navMode: NavMode | null;
  /** Every line drawn one pixel wide (Hairlines). */
  thinLines: boolean;
  /** The theme shown: the preference, with 'system' resolved (src/ui/theme.js). */
  theme: 'light' | 'dark';
  /** Who else is here, and what they are doing. */
  presence: Presence;
  /** The 3D scene the 3D views draw. */
  scene3d: Scene3D;
  /** The command registry, with the interface's helpers. */
  commands: typeof commands & CommandHelpers;
  /** The dialogs (src/ui/dialogs.js). */
  dialogs: typeof dialogs;
  /** Project files, autosave and recent projects. */
  files: FileManager;
  /** The document store of this browser (files.store): autosaves and saved versions. */
  store: LocalDocumentStore;
  /** The interface: the views, the status bar, menus and the running tool's options. Not there until the app has
   *  started, so not in a plugin's activate(): code that runs only once it has (a tool, a command, a panel) uses shell(). */
  ui?: Shell;
  /** The Properties panel. */
  props: Props;
  /** The project browser. */
  browser: Browser;
  /** The bar of the active view's controls. */
  viewbar: ViewBar;
  /** The ribbon. */
  ribbon: Ribbon;
  /** The command line under the views. */
  cmdline: CommandLine;
  /** The running tool (Select when no other runs). */
  tool: Tool;

  /** The open project's change log; there once a project has opened, and made again for each. */
  changelog?: ChangeLog;
  /** The Edit Group session under way, or null (src/model/groups.js). */
  groupEdit?: GroupEdit | null;
  /** What Copy took, for Paste. */
  clip?: Clipboard;
  /** The storey of the plan last made active: a 3D view draws on it. */
  lastPlanLevel?: string;
  /** The name of the grid line last placed: the next one counts on from it. */
  lastGridName?: string;
  /**
   * Where each view is placed, for the markers that refer to it (a section head's view and sheet numbers): view id ->
   * its place, from the plugin that places views (sheets); null while no project is open.
   */
  sheetNumbers?: () => Map<string, SheetRef> | null;
}

export const app = {
  doc: null,        // model/doc.js Doc
  regen: null,      // geometry/regen.js Regen
  selection: null,  // Set of element ids
  bus: new Emitter(), // core/events.js Emitter: 'command', 'selection', 'docattach', 'docchange', 'viewactivate', 'ready', 'actionRefused', ...
} as unknown as AppContext;

/** The interface, for code that runs only once the app has started (a tool, a command, a panel, a dialog): app.ui,
 *  or an error that says it is not there yet (as in a plugin's activate(), which runs before it is made). */
export function shell(): Shell {
  const ui = app.ui;
  if (!ui) throw new Error("The interface is not there yet: this runs only once the app has started (not in a plugin's activate()).");
  return ui;
}
