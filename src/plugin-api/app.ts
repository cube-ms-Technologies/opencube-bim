// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The app as a plugin's code reaches it at run time: `app` from src/plugin.js (src/ctx.js). Plugins
// are activated before the app starts, so inside activate() there is no project and no interface
// yet; commands, tools, panels and listeners run after it has started. src/plugin-api/checks.ts holds
// `app` to PluginApp. A plugin uses `app` as src/plugin.js types it, not as a PluginApp, whose `doc`
// a function taking declared.Doc does not take (docs/PLUGINS.md, Types).
import type { Disposer } from './core.js';
import type { ModelDocument } from './model.js';
import type { PluginTool, ToolView } from './tools.js';

/** The app's events: 'command', 'selection', 'docchange', 'ready', 'actionRefused' and others. */
export interface EventBus {
  /** Listens to an event; the payload is whatever its sender passed, so narrow it before use. */
  on(event: string, listener: (payload: unknown) => void): Disposer;
  /** Sends an event to its listeners (a listener that throws is logged, and the others still run). */
  emit(event: string, payload?: unknown): void;
}

/** How a toast message looks: plain, information, a warning or an error. */
export type ToastKind = '' | 'info' | 'warn' | 'err';

/** The panels of the window (src/ui/layout/manager.js). */
export interface PanelWindows {
  /** Shows a panel, or hides it when it is showing. */
  toggle(id: string): void;
  /** Shows a panel, opening it at its spot when it is not open. */
  show(id: string): void;
  /** Closes a panel. */
  close(id: string): void;
  /** Whether a panel is open. */
  isOpen(id: string): boolean;
}

/** The interface, as tools, commands and panels use it (src/ui/shell.js). */
export interface AppUi {
  /** A short message at the bottom of the window. */
  toast(message: string, kind?: ToastKind): void;
  /** Makes this the running tool, or goes back to selecting with null. */
  setTool(tool: PluginTool | null): void;
  /** Starts a registered tool (api.tools) with these arguments: the tool, or null when the id is unknown. */
  startTool(id: string, ...args: unknown[]): PluginTool | null;
  /** Selects these ids (elements, views, or '<prefix>:...' for other kinds). */
  setSelection(ids: readonly string[]): void;
  /** Sets the status bar's prompt ('Ready' for an empty one). */
  setPrompt(text: string): void;
  /** Builds the options bar again from the running tool's options(). */
  refreshOptions(): void;
  /** The view with the focus, or null. */
  readonly activeView: ToolView | null;
  /** The panels of the window. */
  readonly win: PanelWindows;
}

/** `app`: the open project, the selection, the events and the interface. */
export interface PluginApp {
  /** The open project; null until the first project opens (and so inside activate()). */
  readonly doc: ModelDocument | null;
  /** The ids selected; null until the app has started. Change it with `ui.setSelection`. */
  readonly selection: ReadonlySet<string> | null;
  /** The app's events. */
  readonly bus: EventBus;
  /** The interface; not there until the app has started (and so not inside activate()). */
  readonly ui?: AppUi;
}
