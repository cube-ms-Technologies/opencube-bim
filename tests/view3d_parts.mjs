// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The parts a 3D view draws of an element (getParts in src/views/scene3d.js), from what its class
// registered (solids.register): a class whose parts function gives null, as the plugin API lets it,
// has nothing drawn, and the view goes on.
//    node tests/view3d_parts.mjs
import './harness.mjs';

const { plugins } = await import('../src/kernel/plugins.js');
const { getParts } = await import('../src/views/scene3d.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// a plugin's classes: one whose parts function gives null (nothing to draw yet), one that gives a part
plugins.register({
  id: 'test-kiosk-solids', name: 'Kiosk solids', version: '1.0.0',
  activate(api) {
    api.categories.register('kioskNone', { label: 'Kiosks Not Built' });
    api.categories.register('kioskBox', { label: 'Kiosks' });
    api.solids.register('kioskNone', () => null);
    api.solids.register('kioskBox', () => [{ mat: 'm-concrete', pos: [0, 0, 0, 1000, 0, 0, 0, 1000, 0] }]);
  },
});
await plugins.activate(['test-kiosk-solids']);

let parts = null, err = null;
try { parts = getParts({ id: 'k1', cat: 'kioskNone' }, { sig: 'k1-1' }, 'medium'); } catch (e) { err = e; }
ok(!err && Array.isArray(parts) && !parts.length, `a class whose parts function gives null: no parts, no error (${err?.message || `${parts?.length} parts`})`);
parts = getParts({ id: 'k2', cat: 'kioskBox' }, { sig: 'k2-1' }, 'medium');
ok(parts.length === 1 && parts[0].pos.length === 9, `a class that gives a part: that part (${parts.length})`);

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
