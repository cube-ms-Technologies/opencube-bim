// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The tool that places a door or a window: over a plain wall it previews the insert with its
// distances to the wall's ends; over a curtain wall it previews it where the cursor is too, in red,
// with why it cannot go there.
// node plugins/arch-openings/tests/tool.mjs
import '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { newProject } = await import('../../../src/model/template.js');
const { HostedTool } = await import('../tool.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'otool1', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
app.ui = { toast() {}, toolType() { return null; } };
const [L1, L2] = doc.levels();
const types = doc.typesOf('wall');
let cw, plain;
doc.run('Walls', () => {
  cw = doc.addEl({ cat: 'wall', typeId: types.find((t) => t.curtain).id, a: [0, 0], b: [9000, 0], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id;
  plain = doc.addEl({ cat: 'wall', typeId: types.find((t) => !t.curtain).id, a: [0, 4000], b: [9000, 4000], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id;
});
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === L1.id);

// the plan the tool is used in, and what its overlay draws there: every point it puts on the canvas,
// the temporary dimensions and the texts
const points = [], dims = [], texts = [];
const v = { kind: 'plan', id: plan.id, view: doc.view(plan.id), k: 0.05, dpr: 1, xf: (p) => { points.push(p); return [p[0] * 0.05, -p[1] * 0.05]; } };
const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, val) => { o[k] = val; return true; } });
const gfx = { ctx, tempDim: (a, b, label) => dims.push([a, b, label]), text: (p, text) => texts.push([p, text]) };
const finite = (p) => Array.isArray(p) && p.every(Number.isFinite);
const hover = (at) => {
  points.length = dims.length = texts.length = 0;
  const tool = new HostedTool('door');
  tool.redraw = () => {};
  tool.onMove({ raw: at }, v);
  tool.drawOverlay(gfx, v);
  return tool.loc;
};

const P = hover([4000, 4000]);
ok(P?.w.id === plain && !P.error && P.t === 4000 && points.length > 0 && points.every(finite) && dims.length === 2 && dims.every(([a, b]) => finite(a) && finite(b)), 'over a plain wall: the door is previewed where the cursor is, with its distances to the wall\'s ends');
const C = hover([4000, 0]);
ok(C?.w.id === cw && /glazed facade/.test(C.error || ''), `over a curtain wall: it cannot go there (${C?.error})`);
ok(C?.t === 4000 && points.length > 0 && points.every(finite) && dims.every(([a, b]) => finite(a) && finite(b)) && texts.length === 1 && finite(texts[0][0]),
  `and the preview and the reason why are drawn where the cursor is (${points.filter((p) => !finite(p)).length} of ${points.length} points not a number, the text at ${texts[0]?.[0]})`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
