// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Object Editor logic without a browser:  node plugins/object-editor/tests/object_editor.mjs
// Formula-aware moving and mirroring of fields, sketched forms whose points and sweep profile sizes
// are formulas, voids keeping their outlines, and renaming a property inside sketched forms.
import '../../../tests/harness.mjs';

const { shiftExpr, negExpr, subExpr, PANE_WP, project, unproject } = await import('../objectEditor/util.js');
const { evaluateFamily } = await import('../../families-runtime/build.js');
const { evaluate } = await import('../../families-runtime/expr.js');
const { renameParam, countRefs, checkParamName } = await import('../objectEditor/values.js');
const { profileLoops } = await import('../../families-runtime/forms.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const vals = { Width: 1200, Depth: 700, 'Leg Size': 60, Height: 750 };
const E = (s) => evaluate(String(s), (n) => vals[n], Object.keys(vals));

// ---- moving fields keeps formulas
ok(shiftExpr('100', 50) === '150' && shiftExpr('0', -25.5) === '-25.5', 'a number moves by the distance');
ok(shiftExpr('Width / 2', 10) === 'Width / 2 + 10' && E(shiftExpr('Width / 2', 10)) === 610, 'a formula gains "+ d"');
ok(shiftExpr('Width / 2 - 25', 10) === 'Width / 2 - 15' && shiftExpr('Width / 2 - 25', 25) === 'Width / 2', 'a trailing constant is adjusted rather than piling up');
ok(E(shiftExpr('-(Width / 2 - [Leg Size] / 2)', 30)) === -570 + 30, 'a bracketed formula moves correctly');
ok(E(shiftExpr('if(Width > 1000, 5, 6)', 4)) === 9, 'a function call moves correctly');
ok(shiftExpr('Height - [Leg Size]', -100) === 'Height - [Leg Size] - 100' && E('Height - [Leg Size] - 100') === 590, 'subtracting keeps left-to-right sense');

// ---- mirroring fields keeps formulas
ok(negExpr('150') === '-150' && negExpr('-150') === '150' && negExpr('0') === '0', 'a number flips sign');
ok(negExpr('-(Width / 2 - [Leg Size] / 2)') === 'Width / 2 - [Leg Size] / 2', 'a negated formula loses its minus');
ok(negExpr('Width') === '-Width' && negExpr('[Leg Size]') === '-[Leg Size]', 'a single name gets a minus');
ok(E(negExpr('Width / 2 - 30')) === -570 && negExpr('Width / 2 - 30') === '-(Width / 2 - 30)', 'anything else is wrapped');
ok(negExpr('-(a) + (b)') === '-(-(a) + (b))', 'an unbalanced "-(...)" is not stripped');
ok(subExpr('-100', '300') === '-400' && E(subExpr('-(Width)', 'Height')) === -1950, 'a - b for mirrored cylinders');

// ---- the views' planes
ok(project('front', 1, 2, 3).join() === '1,3' && project('side', 1, 2, 3).join() === '2,3' && unproject('side', 5, 6).join() === '0,5,6', 'views project and unproject X/Y/Z');
ok(PANE_WP.front.n.join() === '0,1,0' && PANE_WP.side.u.join() === '0,1,0', 'Front forms extrude along Y, Right forms are drawn in Y/Z');

// ---- sketched forms with formula points and a formula sweep profile
const fam = {
  cat: 'furniture',
  params: [{ name: 'Width', kind: 'len' }, { name: 'Depth', kind: 'len' }, { name: 'Leg Size', kind: 'len' }, { name: 'Height', kind: 'len' }],
  types: [{ name: 'T', values: { Width: 1200, Depth: 700, 'Leg Size': 60, Height: 750 } }],
  solids: [
    { kind: 'extrusion', loops: [[['-Width / 2', '-Depth / 2'], ['Width / 2', '-Depth / 2'], ['Width / 2', 'Depth / 2'], ['-Width / 2', 'Depth / 2']]], from: '0', to: 'Height', wp: PANE_WP.plan },
    { kind: 'blend', base: [['-100', '-100'], ['100', '-100'], ['100', '100'], ['-100', '100']], top: [['-[Leg Size]', '-[Leg Size]'], ['[Leg Size]', '-[Leg Size]'], ['[Leg Size]', '[Leg Size]'], ['-[Leg Size]', '[Leg Size]']], from: '0', to: '300', wp: PANE_WP.plan },
    { kind: 'revolve', loops: [[['0', '0'], ['Leg Size', '0'], ['0', '400']]], axis: [['0', '0'], ['0', '400']], a0: '0', a1: '360', wp: PANE_WP.front },
    { kind: 'sweep', path: [['0', '0'], ['Width', '0']], closed: false, profileSpec: { kind: 'rect', w: '[Leg Size]', h: 'Leg Size * 2', just: 'bottom' }, wp: PANE_WP.plan },
    { kind: 'box', x: '0', y: '0', z: '700', w: '200', d: '200', h: '100', void: true },
  ],
  symbolic: [],
};
const ev = evaluateFamily(fam, fam.types[0].values);
ok(ev.solids.slice(0, 4).every((s) => s.part && !s.error), `extrusion, blend, revolve and sweep build from formulas (${ev.solids.map((s) => s.error || 'ok').join(', ')})`);
const xs = (s) => { const p = s.part?.pos || s.voidPart?.pos; let a = Infinity, b = -Infinity; for (let i = 0; i < p.length; i += 3) { a = Math.min(a, p[i]); b = Math.max(b, p[i]); } return b - a; };
ok(Math.abs(xs(ev.solids[0]) - 1200) < 1e-6, 'the extrusion is as wide as Width');
const zs = (s) => { const p = s.part.pos; let b = -Infinity; for (let i = 2; i < p.length; i += 3) b = Math.max(b, p[i]); return b; };
ok(Math.abs(zs(ev.solids[3]) - 120) < 1e-6, 'the sweep profile\'s height follows its formula (Leg Size x 2)');
const ev2 = evaluateFamily(fam, { ...fam.types[0].values, Width: 1500 });
ok(Math.abs(xs(ev2.solids[0]) - 1500) < 1e-6 && Math.abs(xs(ev2.solids[3]) - 1500) < 1e-6, 'changing Width resizes the sketched extrusion and lengthens the sweep');
ok(ev.solids[4].void && ev.solids[4].plan?.t === 'poly' && ev.solids[4].front && !ev.solids[4].part, 'a void keeps its outlines (to draw and pick) and has no part');
ok(ev.solids[0].cut === true, 'the void cuts the solids');
ok(profileLoops({ kind: 'circle', d: 50 })[0].length === 24 && profileLoops({ kind: 'rect', w: 40, h: 20, just: 'center' })[0][0].join() === '-20,-10', 'sweep profiles from their spec');

// ---- renaming a property inside sketched forms
const f2 = structuredClone(fam);
ok(countRefs(f2, 'Leg Size') === 11, `the property is used in 11 fields (8 blend points, a revolve point, 2 profile sizes) (${countRefs(f2, 'Leg Size')})`);
renameParam(f2, 'Leg Size', 'Post');
ok(f2.solids[1].top[0].join() === '-Post,-Post' && f2.solids[2].loops[0][1][0] === 'Post' && f2.solids[3].profileSpec.w === 'Post' && f2.solids[3].profileSpec.h === 'Post * 2' && f2.solids[3].profileSpec.kind === 'rect', 'renaming reaches sketch points and sweep profile sizes, not their settings');
ok(f2.types[0].values.Post === 60 && !('Leg Size' in f2.types[0].values), 'and the type values');
ok(checkParamName(f2, 'post') !== '' && checkParamName(f2, 'A [b]') !== '' && checkParamName(f2, 'Seat Height') === '', 'property names are checked');

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exitCode = fails ? 1 : 0;
