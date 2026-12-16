// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Arcs of any angle are drawn in one step (src/core/geom.js arcSpan): a plan's painter, a view's clipping
// to a rectangle, a tool's overlay and the object editor's panes each bring the angles within one turn,
// where they turned an end round a turn at a time (an angle of 1e12, as a formula may give, never ended).
// Arcs of ordinary angles draw as they did.
// Run:  node tests/arcs.mjs
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const ROOT = fileURLToPath(new URL('..', import.meta.url));

// Each drawing of an arc, given its two angles: what it hands the canvas (its angles), or what clipping makes of it.
// It runs in a process of its own, so that one that does not end is stopped (and fails) rather than stopping this test.
const DRAW = `
await import('./tests/harness.mjs');
const { paintItem } = await import('./src/views/painter.js');
const { clipItemsToRect } = await import('./src/views/itemMath.js');
const { CanvasView } = await import('./src/views/canvasView.js');
const { drawItem } = await import('./plugins/object-editor/objectEditor/panes.js');
const arcs = [];
const ctx = new Proxy({ arc: (x, y, r, s, e, ccw) => arcs.push([s, e, ccw]), measureText: () => ({ width: 0 }) }, { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true });
const out = {};
for (const [name, [a0, a1]] of Object.entries(JSON.parse(process.argv[1], (k, v) => (typeof v === 'string' ? Number(v) : v)))) {
  const it = { t: 'arc', c: [0, 0], r: 1000, a0, a1, stroke: '#000', w: 'thin' };
  arcs.length = 0;
  paintItem(ctx, it, (p) => p, { k: 1 });
  drawItem(ctx, it, (p) => p, 1, '#000', 1);
  CanvasView.prototype.overlayGfx.call({ dpr: 1, xf: (p) => p, k: 1 }, ctx).arc([0, 0], 1000, a0, a1);
  const clipped = clipItemsToRect([it], { minX: 0, minY: -2000, maxX: 2000, maxY: 2000 });
  out[name] = { arcs: arcs.map((a) => a.slice()), clipped: clipped.map((c) => c.pts?.length ?? c.t) };
}
console.log(JSON.stringify(out));
process.exit(0);
`;
const T = Math.PI * 2;
const cases = { quarter: [0, Math.PI / 2], wrapped: [1.5 * Math.PI, 0.5 * Math.PI], large: [1e12, 0], below: [0, -1e12], endless: [Infinity, 0], none: [NaN, 1] };
// (the angles go as text: JSON has no Infinity or NaN)
const r = spawnSync(process.execPath, ['--input-type=module', '-e', DRAW, JSON.stringify(cases, (_k, v) => (typeof v === 'number' ? String(v) : v))], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
let got = null;
try { got = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { /* none */ }
ok(r.status === 0 && got, `every drawing of an arc ends, whatever its angles${r.status === 0 ? '' : ` (it was stopped after a minute${r.signal ? `: ${r.signal}` : ''}${r.stderr ? `; ${r.stderr.trim().split('\n').pop()}` : ''})`}`);
if (got) {
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  const drawn = (name, s, e) => got[name].arcs.length === 3 && got[name].arcs.every(([x, y, ccw]) => near(-x, s) && near(-y, e) && ccw === true);
  ok(drawn('quarter', 0, Math.PI / 2) && drawn('wrapped', 1.5 * Math.PI, 2.5 * Math.PI), 'an arc of ordinary angles is handed the canvas as before (one whose end is below its start, past a turn)');
  const turn = (name) => got[name].arcs.length === 3 && got[name].arcs.every(([x, y]) => -y - -x >= 0 && -y - -x <= T + 1e-9);
  ok(turn('large') && turn('below') && got.large.clipped.length > 0 && got.below.clipped.length > 0, 'one of angles a turn and more apart is drawn within a turn, and clipped to a rectangle as one');
  ok(!got.endless.arcs.length && !got.none.arcs.length && !got.endless.clipped.length && !got.none.clipped.length, 'one of angles that are not numbers to subtract draws nothing');
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
