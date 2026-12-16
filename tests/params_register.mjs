// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What params.register takes (src/kernel/api.js): node tests/params_register.mjs
//
// A class's properties, `instance`, are a list (the app reads them as one). A plugin that gives a
// function in its place (as params.forAll takes) does not start, and is told why; nothing of it stays
// registered.
import './harness.mjs';

const { plugins } = await import('../src/kernel/plugins.js');
const { params } = await import('../src/kernel/api.js');
const { INSTANCE } = await import('../src/model/params.js');

let fails = 0;
const ok = (c, msg) => { if (c) console.log('PASS', msg); else { fails++; console.log('FAIL', msg); } };
const refusal = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };

const SIDE = { key: 'side', label: 'Side', group: 'Dimensions', kind: 'len', get: (e) => e.side ?? 2000, set: (v) => ({ side: v }) };
plugins.register({ id: 'demo-list', version: '1.0.0', activate(api) { api.params.register('demoList', { instance: [SIDE] }); } });
plugins.register({ id: 'demo-fn', version: '1.0.0', activate(api) { api.params.register('demoFn', { instance: () => [SIDE] }); } });
await plugins.activate(['demo-list']);
ok(INSTANCE.demoList?.[0]?.key === 'side', 'a class\'s properties given as a list are its elements\' properties');
const e = await refusal(() => plugins.activate(['demo-fn']));
ok(/params\.register\('demoFn'\): instance is a list/.test(e?.message || ''), `given as a function, the plugin does not start and is told why (${e?.message})`);
ok(!plugins.isActive('demo-fn') && !params.has('demoFn') && INSTANCE.demoFn === undefined, 'and nothing of it stays registered');

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
