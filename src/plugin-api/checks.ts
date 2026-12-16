// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The plugin API's types held to the kernel's own code. Each line below fails `tsc -p .` when the
// kernel no longer has what a type here says it has (a method renamed or removed, a point that gained
// or lost a function, a result that may be missing where the type says it is always there), or when
// what the kernel hands a plugin no longer fits where the type says it goes (the model's document and
// regeneration where a declared Doc or Regen is taken, the context an action runs with).
// Types only: nothing here runs, and nothing is exported.
import type { pluginApi } from '../kernel/api.js';
import type { app } from '../ctx.js';
import type { Doc, Tx } from '../model/doc.js';
import type { Regen } from '../geometry/regen.js';
import type { Tool } from '../tools/tool.js';
import type { Shell } from '../ui/shell.js';
import type { PluginApp, AppUi } from './app.js';
import type { CommandRegistry, RibbonRegistry, ShortcutRegistry } from './commands.js';
import type { ActionContext, Doc as DeclaredDoc, Regen as DeclaredRegen, Transaction } from './declared.js';
import type { ModelDocument } from './model.js';
import type { PanelRegistry, PropertiesRegistry, SettingsRegistry } from './panels.js';
import type { PluginPoints } from './plugin.js';
import type { PluginTool, ToolRegistry } from './tools.js';

// `Actual` has every member `Expected` declares, of a type that fits.
type Conforms<Expected, Actual extends Expected> = Actual;
// `A` and `B` name the same members: a point declared here covers all of the kernel's point.
type SameKeys<A, B> = [Exclude<keyof A, keyof B>, Exclude<keyof B, keyof A>] extends [never, never] ? true : false;
type Holds<T extends true> = T;
// Not `any`: every check below would pass against `any`, so each shape checked is first held to this.
type NotAny<T> = 0 extends 1 & T ? false : true;

/** The api src/kernel/api.js builds for a plugin. */
type KernelApi = ReturnType<typeof pluginApi>['api'];

type _inferred = [
  Holds<NotAny<KernelApi>>, Holds<NotAny<Doc>>, Holds<NotAny<Regen>>, Holds<NotAny<Tool>>, Holds<NotAny<Shell>>, Holds<NotAny<typeof app>>,
  Holds<NotAny<KernelApi['commands']>>, Holds<NotAny<KernelApi['shortcuts']>>, Holds<NotAny<KernelApi['ribbon']>>,
  Holds<NotAny<KernelApi['tools']>>, Holds<NotAny<KernelApi['panels']>>, Holds<NotAny<KernelApi['properties']>>,
  Holds<NotAny<KernelApi['settings']>>, Holds<NotAny<Shell['win']>>, Holds<NotAny<(typeof app)['bus']>>,
];

// ---------------------------------------------------------------- the api's points
type _points = Conforms<PluginPoints, KernelApi>;
type _commands = [Conforms<CommandRegistry, KernelApi['commands']>, Holds<SameKeys<CommandRegistry, KernelApi['commands']>>];
type _shortcuts = [Conforms<ShortcutRegistry, KernelApi['shortcuts']>, Holds<SameKeys<ShortcutRegistry, KernelApi['shortcuts']>>];
type _ribbon = [Conforms<RibbonRegistry, KernelApi['ribbon']>, Holds<SameKeys<RibbonRegistry, KernelApi['ribbon']>>];
type _tools = [Conforms<ToolRegistry, KernelApi['tools']>, Holds<SameKeys<ToolRegistry, KernelApi['tools']>>];
type _panels = [Conforms<PanelRegistry, KernelApi['panels']>, Holds<SameKeys<PanelRegistry, KernelApi['panels']>>];
type _properties = [Conforms<PropertiesRegistry, KernelApi['properties']>, Holds<SameKeys<PropertiesRegistry, KernelApi['properties']>>];
type _settings = [Conforms<SettingsRegistry, KernelApi['settings']>, Holds<SameKeys<SettingsRegistry, KernelApi['settings']>>];

// ---------------------------------------------------------------- the model, tools and the app
// (the collections of `c` are also checked against COLLS, by tests/typescript.mjs)
type _doc = Conforms<ModelDocument, Doc>;
type _tool = Conforms<PluginTool, Tool>;
type _ui = Conforms<AppUi, Shell>;
type _app = Conforms<PluginApp, typeof app>;

// ---------------------------------------------------------------- the declared types
// The model's document and regeneration go wherever the declared Doc and Regen are taken, what
// follows an edit is given the document's open transaction (src/model/settle.js), and an action runs
// with the app, its document and its regeneration (src/kernel/actions.js), signal and emit only where
// its caller passes them.
type _declared = [
  Conforms<DeclaredDoc, Doc>,
  Conforms<DeclaredRegen, Regen>,
  Conforms<Transaction, Tx>,
  Conforms<ActionContext, { app: typeof app; doc: Doc; regen: Regen }>,
];

/** Every check above, named once so that each is used (tsconfig.json's noUnusedLocals); nothing reads it. */
export type AllChecks = [_inferred, _points, _commands, _shortcuts, _ribbon, _tools, _panels, _properties, _settings, _doc, _tool, _ui, _app, _declared];
