// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The plugin API: the user interface: dialog pieces (h, row, numIn, select, ...), dialogs, icons, the app's names, the
// shell's labels for views, hover cards, progress.
// Part of the plugin API with src/plugin.js. Provisional (docs/PLUGINS.md, What a plugin imports): a plugin
// may import what it exports, but any release may change it. The files it takes them from are the core's own.
// docs/PLUGIN-API.md lists every name (node tools/plugin-api.mjs --write).
export { shell } from '../ctx.js';
export { APP_NAME, BUILD, branding } from '../ui/brand.js';
export { progressPanel } from '../ui/busy.js';
export { confirm, modal } from '../ui/dialogs.js';
export { dragMode, wheelMove } from '../ui/controls.js';
export { byId, ctx2d, part } from '../ui/dom.js';
export { describe } from '../ui/hovercard.js';
export { icon } from '../ui/icons.js';
export { note, viewKindLabel } from '../ui/props.js';
export { idCard } from '../ui/propsheet.js';
export { viewIcon, viewTitle } from '../ui/shell.js';
export { PREFS_KEY } from '../ui/theme.js';
export { check, download, esc, h, listbox, m2, numIn, pct, pickFile, row, select, textIn } from '../ui/widgets.js';

// Types of the core's that plugins use (types only: nothing runs). They keep their meaning as the names above do.
export type { ViewController } from '../ui/shell.js';
