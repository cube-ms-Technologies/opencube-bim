// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A plugin, and the `api` its activate(api) is given (src/kernel/api.js). The points PluginPoints
// names are typed strictly; the others are as declared.ts declares them.
import type { PluginApi as DeclaredPluginApi } from './declared.js';
import type { CommandRegistry, RibbonRegistry, ShortcutRegistry } from './commands.js';
import type { Disposer, PluginIdentity } from './core.js';
import type { ProjectJson } from './model.js';
import type { PanelRegistry, PropertiesRegistry, SettingsRegistry } from './panels.js';
import type { ToolRegistry } from './tools.js';

/** The points of `api` this folder types strictly: the plugin itself, commands, tools and UI panels. */
export interface PluginPoints {
  /** This plugin's id and version. */
  readonly plugin: PluginIdentity;
  /** The settings the edition gave this plugin. */
  readonly config: Readonly<Record<string, unknown>>;
  /** Whether another plugin is loaded: register what depends on an optional plugin only when it is. */
  has(id: string): boolean;
  /** Something to do when the plugin is unloaded (a listener to remove, a timer to stop); returns `fn`. */
  onDeactivate(fn: Disposer): Disposer;
  /** Commands. */
  readonly commands: CommandRegistry;
  /** Keyboard shortcuts for commands. */
  readonly shortcuts: ShortcutRegistry;
  /** Where commands show as buttons. */
  readonly ribbon: RibbonRegistry;
  /** Tools. */
  readonly tools: ToolRegistry;
  /** Panels of the window. */
  readonly panels: PanelRegistry;
  /** Sections of Properties. */
  readonly properties: PropertiesRegistry;
  /** The Settings tab and panel. */
  readonly settings: SettingsRegistry;
}

/**
 * What activate(api) is given: every contribution point, each registration taken out again when the
 * plugin is unloaded. Strict where PluginPoints says; the other points (classes, geometry, views,
 * IFC, actions, ...) are as declared.ts declares them, looser where a shape belongs to the class that
 * makes it.
 */
export type PluginApi = PluginPoints & Omit<DeclaredPluginApi, keyof PluginPoints>;

/** What a plugin's index exports by default (plugins/<id>/plugin.json says the same of it). */
export interface Plugin {
  /** Lowercase letters, digits and dashes; the name of the plugin's folder. */
  id: string;
  /** Its version, such as '1.0.0'. */
  version?: string;
  /** The version of the records it writes, a whole number from 1 (1 when not given). */
  schemaVersion?: number;
  /** Plugins loaded first; the app does not start without them. */
  requires?: readonly string[];
  /** Plugins loaded first when present: ask api.has(id) before relying on one. */
  optional?: readonly string[];
  /** It may register nothing where it starts (one that works only on some pages, or a placeholder). */
  dormant?: boolean;
  /** Brings a project written at an older schemaVersion up to date before it is loaded: replace records in `json`, do not change them in place. */
  migrate?(json: ProjectJson, from: number): void;
  /** Registers what the plugin brings. */
  activate(api: PluginApi): void | Promise<void>;
  /** Anything to do on unload besides what was registered through `api` (that is taken out anyway). */
  deactivate?(): void | Promise<void>;
}
