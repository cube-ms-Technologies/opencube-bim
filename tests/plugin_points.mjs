// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Points a plugin uses in place of fields of the app of its own: node tests/plugin_points.mjs
//
//   tools.idle       what runs when no tool is set: Select, unless a plugin gives a tool (the object
//                    editor's while it edits a custom object); none once the plugin is unloaded
//   views.drawnFrom  what views draw from besides the project's records (a PDF's lines, the massing):
//                    the views' key changes when it does, and stops asking once the plugin is unloaded
//   icons.register   an icon of the plugin's own, drawn as the app's; not one the app has; gone once the
//                    plugin is unloaded
import './harness.mjs';

const { registerPlugin, plugins } = await import('../src/kernel/plugins.js');
const { idleTool, drawnKey } = await import('../src/kernel/api.js');
const { icon } = await import('../src/ui/icons.js');
const { app } = await import('../src/ctx.js');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

let editing = false, count = 0;
const tool = { name: 'probe idle' };
registerPlugin({
  id: 'probe-points',
  version: '1.0.0',
  activate(api) {
    api.tools.idle(() => (editing ? tool : null));
    api.views.drawnFrom(() => count);
    api.icons.register('probe-kiosk', '<rect x="6" y="6" width="20" height="20" fill="#fff"/>');
    try { api.icons.register('wall', '<circle cx="16" cy="16" r="8"/>'); } catch (e) { refused = e.message; }
  },
});
let refused = '';
const plain = icon('probe-kiosk');

ok(idleTool() === null, 'with no plugin giving one, no tool is set means Select');
const before = drawnKey();
await plugins.activate(['probe-points']);
ok(idleTool() === null, 'a plugin that gives no tool now leaves Select');
editing = true;
ok(idleTool() === tool, 'one that gives a tool has it run when no tool is set');
const k1 = drawnKey(); count++;
const k2 = drawnKey();
ok(k1 !== before && k2 !== k1, `the views' key changes when what a plugin's drawing depends on does (${JSON.stringify([before, k1, k2])})`);
ok(!('inPlaceIdle' in app) && !('massingEpoch' in app) && !('pdfEpoch' in app), 'no plugin keeps these on the app');
const own = icon('probe-kiosk', 16);
ok(plain === icon('no such icon') && own.includes('<rect x="6" y="6" width="20" height="20" style="fill:var(--icon-paper,#fff)"/>') && own.includes('width="16"'),
  'a plugin\'s own icon is drawn by its name, as the app\'s are (its white the theme\'s paper); before, the name drew the plain one');
ok(/already an icon named 'wall'/.test(refused) && !icon('wall').includes('<circle cx="16" cy="16" r="8"/>'), `a name the app's icons have is refused (${refused})`);
await plugins.deactivate('probe-points');
ok(idleTool() === null && drawnKey() === before, 'once the plugin is unloaded, neither is asked');
ok(icon('probe-kiosk') === plain, 'and its icon is gone');

if (fails) { console.log(`\n${fails} check(s) failed`); process.exit(1); }
console.log('\nALL PASS');
