// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the command line takes typed text as (src/ui/cmdline.js parsePoint): a comma between two numbers is a
// point's, as in 12000,4500 and @3000,0; a number with a decimal comma and a unit after it, as 2,5 m, is
// that length, as a Length field reads it, not the point x 2 mm, y 5 m; with # before it, or three digits
// or more after the comma (1,500 m; 12000,4500 mm), it is still a point, as it was.
// Run:  node tests/cmdline_points.mjs
import './harness.mjs';

const { parsePoint, isValue } = await import('../src/ui/cmdline.js');
const { parseLen } = await import('../src/core/units.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

ok(same(parsePoint('12000,4500', null), { p: [12000, 4500] }) && same(parsePoint('2,5', null), { p: [2, 5] }), 'x,y is a point (12000,4500; 2,5)');
ok(same(parsePoint('@3000,0', [1000, 1000]), { p: [4000, 1000] }) && same(parsePoint('@2,5 m', [0, 0]), { p: [2, 5000] }), 'and @dx,dy one from the last point, a unit or not');
for (const [t, mm] of [['2,5 m', 2500], ['2,5m', 2500], ['-2,5 m', -2500], ['0,25 m', 250], ['2,5 mm', 2.5]]) {
  ok(parsePoint(t, [0, 0]) === null && isValue(t) && parseLen(t) === mm, `"${t}" is the length ${mm} mm, not a point`);
}
for (const [t, p] of [['#2,5 m', [2, 5000]], ['1,500 m', [1, 500000]], ['12000,4500 mm', [12000, 4500]], ['100,500 cm', [100, 5000]]]) {
  ok(same(parsePoint(t, [0, 0]), { p }), `"${t}" is still the point ${p}`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
