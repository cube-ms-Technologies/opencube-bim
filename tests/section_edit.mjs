// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Editing in sections: vertical moves become offsets, copies follow: node tests/section_edit.mjs
import './harness.mjs';

const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { app } = await import('../src/ctx.js');
const { moveInView, copyInView, raiseElements } = await import('../src/model/ops.js');
const { sectionGeometry } = await import('../src/views/display.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'sect01', user: 'Test' });
app.doc = doc;
const fresh = () => { app.regen = new Regen(doc); return app.regen; };
fresh();
const [L1, L2] = doc.levels();
const ids = {};
doc.run('t', () => {
  ids.w = doc.addEl({ cat: 'wall', typeId: 'wt-brick230', a: [0, 0], b: [8000, 0], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id;
  ids.u = doc.addEl({ cat: 'wall', typeId: 'wt-brick230', a: [0, 4000], b: [8000, 4000], baseLevel: L1.id, baseOffset: 0, height: 2500, loc: 'center' }).id;
  ids.d = doc.addEl({ cat: 'window', typeId: 'wn-cs1200', hostId: ids.w, t: 2000, sill: 900 }).id;
  ids.view = doc.add('views', { kind: 'section', name: 'S1', a: [-1000, -2000], b: [9000, -2000], depth: 8000, scale: 100 }).id;
});
fresh();
const view = doc.view(ids.view);
const geo = sectionGeometry(doc, app.regen, view);
ok(Math.abs(geo.d[0] - 1) < 1e-9 && geo.look[1] > 0.99, 'section looks north along +x');
// move the window right 500 and up 300 in the section
doc.run('m', () => moveInView([ids.d], [500, 300], view, geo));
fresh();
ok(doc.el(ids.d).sill === 1200 && Math.abs(doc.el(ids.d).t - 2500) < 0.5, `window moved along the wall and up (t ${doc.el(ids.d).t}, sill ${doc.el(ids.d).sill})`);
// raise the level-constrained wall: base and top offsets move, its window rides along
doc.run('m', () => moveInView([ids.w], [0, 600], view, geo));
fresh();
const w = doc.el(ids.w);
ok(w.baseOffset === 600 && w.topOffset === 600 && doc.el(ids.d).sill === 1800, `wall raised with its window (base ${w.baseOffset}, top ${w.topOffset}, sill ${doc.el(ids.d).sill})`);
// the unconnected wall keeps its height
doc.run('m', () => raiseElements([ids.u], -200));
fresh();
ok(doc.el(ids.u).baseOffset === -200 && doc.el(ids.u).height === 2500, 'unconnected wall keeps its height when lowered');
// copy wall + window up a storey and along
let map;
doc.run('c', () => { map = copyInView([ids.w, ids.d], [1000, 3000], view, geo); });
fresh();
const cw = doc.el(map.get(ids.w)), cd = doc.el(map.get(ids.d));
ok(cw && cd && cd.hostId === cw.id, 'copied window is hosted by the copied wall');
ok(cw.a[0] === 1000 && cw.baseOffset === 3600 && cd.sill === 4800, `copy moved along and up (x ${cw.a[0]}, base ${cw.baseOffset}, sill ${cd.sill})`);
// view-specific text moves in the view's own coordinates
doc.run('t', () => { ids.txt = doc.addEl({ cat: 'text', viewId: ids.view, p: [100, 200], text: 'Note' }).id; });
doc.run('m', () => moveInView([ids.txt], [50, 70], view, geo));
ok(doc.el(ids.txt).p[0] === 150 && doc.el(ids.txt).p[1] === 270, 'section text moves in section coordinates');
// levels move vertically
doc.run('m', () => moveInView([L2.id], [999, 150], view, geo));
ok(doc.el(L2.id).elevation === L2.elevation + 150, 'level moved up by the vertical part only');
console.log(fails ? `${fails} FAILURES` : 'ALL PASS');
process.exit(fails ? 1 : 0);
