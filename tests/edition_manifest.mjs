// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What an edition's manifest is (checkManifest, src/kernel/editions.js): node tests/edition_manifest.mjs
//
// An id, a list of plugins, a branding that is a record where there is one, and under any other key
// the settings of the plugin of that name, which it reads as api.config: a record too. A manifest
// that is not one is refused, saying why, and nothing of it is loaded.
import './harness.mjs';

const { checkManifest, loadEdition } = await import('../src/kernel/editions.js');
const { plugins, PluginError } = await import('../src/kernel/plugins.js');

let fails = 0;
const ok = (c, msg) => { if (c) console.log('PASS', msg); else { fails++; console.log('FAIL', msg); } };
const refusal = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };

const manifest = (more) => ({ id: 'demo', plugins: ['demo-a'], branding: { name: 'Demo' }, ...more });
ok(checkManifest(manifest({ 'demo-a': { size: 2 } }))?.id === 'demo', "a manifest with a plugin's settings as a record is one");
const notRecords = [['a text', 'big'], ['a list', ['big']], ['a number', 2], ['true', true], ['null', null]];
const taken = notRecords.filter(([, v]) => { try { checkManifest(manifest({ 'demo-a': v })); return true; } catch (e) { return !(e instanceof PluginError && e.message.includes('demo-a')); } });
ok(!taken.length, `one whose settings for a plugin are not a record is refused, naming the plugin${taken.length ? ` (not: ${taken.map(([w]) => w).join(', ')})` : ''}`);
let loaded = 0;
const e = await refusal(() => loadEdition(manifest({ 'demo-a': 'big' }), { base: 'https://example.org/', load: async () => { loaded++; return { default: { id: 'demo-a', version: '1.0.0', activate() {} } }; } }));
ok(e instanceof PluginError && loaded === 0 && !plugins.get('demo-a'), 'and nothing of it is loaded');

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
