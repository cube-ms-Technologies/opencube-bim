// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Snapping in a plan (CanvasView.snap in src/views/canvasView.ts): what the pointer snaps to among the
// points and lines drawn, in order of rank, what the settings, the one-off override and a tool's own
// options leave out, the angle and length steps from a reference point, and lining up with a point
// the pointer rested on.
//    node tests/plan_snap.mjs
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { CanvasView } = await import('../src/views/canvasView.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (p, q, tol = 1e-6) => !!p && Math.abs(p[0] - q[0]) <= tol && Math.abs(p[1] - q[1]) <= tol;

// a plan at 1 px a mm, the model's origin in the middle of a 1000 px square: snaps reach 10 mm
const ALL = { enabled: true, end: true, center: true, mid: true, int: true, perp: true, near: true, angle: true, length: true };
const view = (snaps = {}) => {
  const dl = { snaps: { pts: snaps.pts || [], segs: snaps.segs || [] } };
  return Object.assign(Object.create(CanvasView.prototype), { k: 1, cx: 0, cy: 0, W: 1000, H: 1000, recentPts: [], displayList: () => dl });
};
const at = (v, x, y, ref = null, opts = {}) => v.snap(500 + x, 500 - y, ref, opts); // the pointer over model point (x, y)
const reset = (snaps = {}) => { app.snaps = { ...ALL, ...snaps }; app.snapOverride = null; };

// points: an end, a centre, a middle (which ranks after an end or a centre the same distance away)
reset();
let v = view({ pts: [{ kind: 'end', p: [3, 0], id: 'a' }] });
let s = at(v, 0, 0);
ok(s.kind === 'end' && near(s.p, [3, 0]) && s.id === 'a', `the pointer snaps to an end 3 mm away (${s.kind})`);
ok(v.recentPts.some((q) => near(q, [3, 0])), 'the point snapped to is remembered for lining up with later');
ok(at(view({ pts: [{ kind: 'end', p: [11, 0], id: 'a' }] }), 0, 0).kind === null, 'an end 11 mm away is too far');
ok(at(view({ pts: [{ kind: 'center', p: [0, 4], id: 'c' }] }), 0, 0).kind === 'center', 'the pointer snaps to a centre');
v = view({ pts: [{ kind: 'end', p: [8, 0], id: 'a' }, { kind: 'mid', p: [1, 0], id: 'b' }] });
ok(at(v, 0, 0).kind === 'mid', 'a middle much nearer wins over an end');
v = view({ pts: [{ kind: 'end', p: [2, 0], id: 'a' }, { kind: 'mid', p: [1, 0], id: 'b' }] });
ok(at(v, 0, 0).kind === 'end', 'an end about as near wins over a middle');

// lines: where two cross, square to the reference point, and else on the nearest
const cross = [{ a: [-50, 2], b: [50, 2], id: 'h' }, { a: [2, -50], b: [2, 50], id: 'v' }];
s = at(view({ segs: cross }), 0, 0);
ok(s.kind === 'int' && near(s.p, [2, 2]), `the pointer snaps to where two lines cross (${s.kind})`);
const line = [{ a: [-50, 5], b: [50, 5], id: 'l' }];
s = at(view({ segs: line }), 0, 0, [3, -100]);
ok(s.kind === 'perp' && near(s.p, [3, 5]) && s.id === 'l', `from a reference point, square to a line (${s.kind})`);
s = at(view({ segs: line }), 0, 0);
ok(s.kind === 'near' && near(s.p, [0, 5]) && s.id === 'l' && s.seg === line[0], `else on the nearest line (${s.kind})`);
ok(!view({ segs: line }).recentPts.length && !(() => { const w = view({ segs: line }); at(w, 0, 0); return w.recentPts.length; })(), 'a point on a line is not remembered');
s = at(view({ segs: line }), 0, 0, [-400, 0]);
ok(s.kind === 'near' && near(s.p, [0, 5]) && s.raw && !s.id, `on a line from a reference point, no angle step is taken (${s.kind})`);

// what is left out: snaps off, one kind of snap off, the override, a tool's exclusions and the elements it moves
const pair = { pts: [{ kind: 'end', p: [8, 0], id: 'a' }, { kind: 'mid', p: [1, 0], id: 'b' }] };
reset({ enabled: false });
s = at(view(pair), 0, 0, [-500, 0]);
ok(s.kind === null && near(s.p, [0, 0]) && near(s.raw, [0, 0]), 'with snaps off the pointer stays where it is, steps and all');
reset({ mid: false });
ok(at(view(pair), 0, 0).kind === 'end', 'a kind of snap turned off is passed over');
reset(); app.snapOverride = 'end';
ok(at(view(pair), 0, 0).kind === 'end', 'the one-off override snaps to its kind alone');
reset(); app.snapOverride = 'off';
ok(at(view(pair), 0, 0).kind === null, 'the override "off" turns snaps off for the once');
reset();
ok(at(view(pair), 0, 0, null, { exclude: ['mid'] }).kind === 'end', "a tool's own exclusion is passed over");
ok(at(view(pair), 0, 0, null, { ignoreIds: new Set(['a', 'b']) }).kind === null, 'the elements being moved are not snapped to');
s = at(view(), 0, 0, null, { extraPts: [{ kind: 'end', p: [0, 6], id: 'x' }] });
ok(s.kind === 'end' && s.id === 'x', "a tool's own points are snapped to");

// steps from a reference point: the angle to 15 degree steps, the length to the plan's increment
reset();
s = at(view(), 1002, 30, [0, 0]);
ok(s.kind === 'angle' && near(s.p, [1000, 0], 1e-6) && s.track?.length === 1, `the angle and length step (${s.kind} at ${s.p.map(Math.round)})`);
s = at(view(), 1002, 30, [0, 0], { angleStep: 90 });
ok(s.kind === 'angle' && near(s.p, [1000, 0], 1e-6), 'a tool can ask for steps of its own');
reset({ length: false });
s = at(view(), 1002, 30, [0, 0]);
ok(s.kind === 'angle' && Math.abs(Math.hypot(...s.p) - Math.hypot(1002, 30)) < 1e-6 && Math.abs(s.p[1]) < 1e-6, 'with length steps off only the angle steps');
reset({ angle: false });
s = at(view(), 1002, 30, [0, 0]);
ok(s.kind === null && near(s.p, [1002, 30]), 'with angle steps off the pointer stays where it is');
reset();
s = at(view(), 1002, 30, [0, 0], { noAngle: true });
ok(s.kind === null && near(s.p, [1002, 30]), 'a tool can ask for no steps');
s = at(view(), 0.5, 0.5, [0, 0]);
ok(s.kind === null && near(s.p, [0.5, 0.5]), 'no steps that near the reference point');

// lining up with a point the pointer rested on, across or along, with a reference point or without
v = view(); v.recentPts = [[300, 200]];
s = at(v, 302, 50);
ok(s.kind === 'align' && near(s.p, [300, 50]) && s.track?.length === 1, `in line with a remembered point (${s.kind})`);
s = at(v, 100, 203);
ok(s.kind === 'align' && near(s.p, [100, 200]), 'across from a remembered point');
s = at(v, 302, 400, [0, 0]);
ok(s.kind === 'align' && near(s.p, [300, 400]), 'in line with a remembered point, from a reference point off the angle steps');
s = at(v, 200, 100);
ok(s.kind === null && near(s.p, [200, 100]), 'nowhere near anything, the pointer stays where it is');

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
