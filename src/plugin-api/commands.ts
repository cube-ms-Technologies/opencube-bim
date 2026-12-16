// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Commands, and where they show: the ribbon, the quick access bar and keyboard shortcuts
// (src/kernel/commands.js, src/ui/ribbon.js). docs/PLUGINS.md, "Commands, ribbon, shortcuts, tools".
import type { Disposer, KeyedPoint } from './core.js';
import type { ClassId, ElementRecord } from './model.js';

/** What `api.commands.register(id, def)` takes: a named operation the ribbon, menus, shortcuts and search run. */
export interface CommandDefinition {
  /** What the ribbon, menus and search call it (the id when not given). */
  label?: string;
  /** Its icon (a name from src/ui/icons.js). */
  icon?: string;
  /**
   * Runs the command with whatever its caller passes (the Project Explorer passes a view's id). A
   * promise is awaited, and a throw or a rejection is shown to the user as the command failing.
   */
  run(...args: unknown[]): unknown;
  /** Its own keyboard shortcuts, such as ['WA']. */
  keys?: readonly string[];
  /** Where it is, for search ('Edit > Transform'). */
  path?: string;
  /** Other names search finds it by. */
  also?: readonly string[];
  /** A line the ribbon's tooltip adds. */
  tip?: string;
  /** The class of the elements it makes: it is off for users who may not make them, and Create Same Type runs it. */
  creates?: ClassId;
  /** With `creates`: which elements of that class Create Same Type starts this command for. */
  makes?(el: ElementRecord): boolean;
  /** The kind of view it makes or opens: it is hidden while no plugin shows that kind. */
  opens?: string;
  /** false keeps it out of the command line (it needs something picked first: a view, a sheet, a place). */
  typed?: boolean;
  /** The format it writes, as About names it ('DXF'). */
  exports?: string;
  /** Its button shows as on while this says so. */
  active?(): boolean;
}

/** A command as the registry holds it: its definition with the id, label and keys filled in. */
export interface RegisteredCommand extends CommandDefinition {
  /** The id it was registered under. */
  readonly id: string;
  /** Its label, or its id when it was given none. */
  readonly label: string;
  /** Its own keyboard shortcuts (an empty list when it has none). */
  readonly keys: readonly string[];
  /** The plugin that registered it (none for the kernel's own commands). */
  readonly plugin?: string;
}

/** What `commands.setState` asks for: hide a command, or switch it off with the reason shown to the user. */
export interface CommandStateRequest {
  /** Hides it from the ribbon, menus, shortcuts and search. */
  readonly hidden?: boolean;
  /** Shows it switched off. */
  readonly disabled?: boolean;
  /** Why it is off, said when someone tries it. */
  readonly reason?: string;
}

/** A command's state right now: what every setState asked for, the views it needs and what the user may edit. */
export interface CommandState {
  /** Whether it is hidden. */
  readonly hidden: boolean;
  /** Whether it is switched off. */
  readonly disabled: boolean;
  /** Why it is off ('' when it is not, or when no reason was given). */
  readonly reason: string;
}

/** `api.commands`: the command registry. */
export interface CommandRegistry {
  /** Adds a command. Throws when the id is taken or the definition has no `run`. */
  register(id: string, def: CommandDefinition): Disposer;
  /** Hides or switches off a command until the disposer is called; the ribbon, menus, shortcuts and search follow it. */
  setState(id: string, state: CommandStateRequest): Disposer;
  /** A command's state right now. */
  stateOf(id: string): CommandState;
  /** A command by id, any plugin's or the kernel's. */
  get(id: string): RegisteredCommand | undefined;
  /** Runs a command as a click would: nothing when it is unknown, hidden or off. Returns what its `run` returned. */
  run(id: string, ...args: unknown[]): unknown;
}

/** `api.shortcuts`: keys that run a command besides its own (`register('KK', 'auditKiosk')`). */
export type ShortcutRegistry = KeyedPoint<string>;

/** A split button: the top runs the first command, its arrow lists them all. */
export interface RibbonSplitButton {
  /** The commands, by id. */
  readonly split: readonly string[];
  /** What the arrow's list calls each one (their labels when not given). */
  readonly labels?: readonly string[];
  /** What the button is called. */
  readonly title?: string;
}

/** A ribbon item: a command id (a large button), a stack of them (small buttons), or a split button; null keeps a place for another plugin's item. */
export type RibbonItem = string | null | readonly (string | null)[] | RibbonSplitButton;

/** A ribbon panel: its title and its items. */
export type RibbonPanel = readonly [title: string, items: readonly RibbonItem[]];

/** A tab of the ribbon. */
export interface RibbonTab {
  /** Its id, which `addPanel` names. */
  readonly id: string;
  /** What the tab says. */
  readonly label: string;
  /** Its panels in order; null keeps a place for another plugin's panel. */
  readonly panels: readonly (RibbonPanel | null)[];
  /** The mode it is in (src/ui/modes.js: build, concept, analyze, document, exchange, project); build when not said. */
  readonly mode?: string;
  /** Its place among the mode's tabs, from 0; after them when not said. */
  readonly at?: number;
}

/** Panels the ribbon shows while one kind of thing is selected. */
export interface ContextualPanels {
  /** The kind of selection (a class, or what its `contextTab` says). */
  readonly kind: string;
  /** The panels, in order. */
  readonly panels: readonly RibbonPanel[];
  /** Their place among the selection's panels (at, at + 1, ...); after the others when not given. */
  readonly at?: number;
}

/** Where an item goes among others: `at`, counted from 0; at the end when not given. */
export interface Placement {
  /** The place, counted from 0. */
  readonly at?: number;
}

/** `api.ribbon`: where commands show as buttons. */
export interface RibbonRegistry {
  /** Adds a tab. */
  addTab(tab: RibbonTab): Disposer;
  /** Adds a panel to a tab (its own or another plugin's), at its place among the tab's panels. */
  addPanel(tabId: string, panel: RibbonPanel, placement?: Placement): Disposer;
  /** Adds panels shown while one kind of thing is selected. */
  addContextual(def: ContextualPanels): Disposer;
  /** Adds a command's button to the quick access bar beside Undo and Redo. */
  addQuick(command: string, placement?: Placement): Disposer;
}
