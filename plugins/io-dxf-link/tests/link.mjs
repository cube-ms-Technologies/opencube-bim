// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Link DXF: a linked drawing drawn where it was placed, and moved, turned and mirrored as one thing,
// its lines, arcs and texts where the same move, turn or mirror takes them; its texts aligned as the file
// aligns them (left, centred or right of their point).
// node plugins/io-dxf-link/tests/link.mjs
import '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { actions } = await import('../../../src/kernel/actions.js');
const { newProject } = await import('../../../src/model/template.js');
const ops = await import('../../../src/model/ops.js');
const G = await import('../../../src/core/geom.js');
const { planCadLinks } = await import('../plan.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'dxl001', user: 'Test' });
app.doc = doc; app.ui = { toast() {} };
actions.setContext(() => ({ doc }));
// a line, an L-shaped polyline, a quarter arc and a text, in millimetres
const dxf = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES',
  '0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '1000', '21', '0',
  '0', 'LWPOLYLINE', '8', '0', '90', '3', '70', '0', '10', '0', '20', '500', '10', '2000', '20', '500', '10', '2000', '20', '1500',
  '0', 'ARC', '8', '0', '10', '3000', '20', '0', '40', '400', '50', '0', '51', '90',
  '0', 'TEXT', '8', '0', '10', '100', '20', '100', '40', '250', '1', 'NORTH', '50', '0',
  '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
const { id } = await actions.run('io.linkDXF', { text: dxf, name: 'site.dxf', center: [5000, 2000] });
doc.run('Place', () => doc.setEl(id, { scale: 2, rot: 0.3 })); // (scaled and turned already, as a link may be)

const near = (p, q) => G.dist(p, q) < 1e-6;
// what the plan draws of a link: its items
const drawn = (linkId) => { const out = []; planCadLinks({ view: { levelId: doc.el(linkId).levelId }, all: [doc.el(linkId)], shown: () => true, push: (it) => out.push(it), pt() {}, seg() {} }); return out; };
// the points that say where each item is: a line's ends, a polyline's points, an arc's centre and ends, a text's
// place and the end of a line along it as long as it is high (its reading direction)
const arcEnds = (it) => [G.add(it.c, [it.r * Math.cos(it.a0), it.r * Math.sin(it.a0)]), G.add(it.c, [it.r * Math.cos(it.a1), it.r * Math.sin(it.a1)])];
// a text's box: the corners of the size x size square it starts with, on the side of the line it stands on
function textBox(it) {
  const d = [Math.cos(it.rot), Math.sin(it.rot)], n = [-d[1], d[0]];
  const along = it.align === 'right' ? -it.size : it.size, up = it.base === 'top' ? -it.size : it.size;
  return [it.p, G.add(it.p, G.mul(d, along)), G.add(it.p, G.mul(n, up)), G.add(G.add(it.p, G.mul(d, along)), G.mul(n, up))];
}
const where = (it) => (it.t === 'line' ? [it.a, it.b] : it.t === 'pl' ? it.pts : it.t === 'arc' ? [it.c, ...arcEnds(it)] : textBox(it));
const sameSet = (ps, qs) => ps.length === qs.length && ps.every((p) => qs.some((q) => near(p, q))) && qs.every((q) => ps.some((p) => near(p, q)));
// every item drawn after is the one before taken by fn: the same points, and an arc that runs the same way round
function follows(before, after, fn) {
  if (before.length !== after.length || before.length !== 4) return false;
  return before.every((b, i) => {
    const a = after[i];
    if (a.t !== b.t || !sameSet(where(b).map(fn), where(a))) return false;
    if (b.t === 'arc') return near(G.add(a.c, [a.r * Math.cos((a.a0 + a.a1) / 2), a.r * Math.sin((a.a0 + a.a1) / 2)]), fn(G.add(b.c, [b.r * Math.cos((b.a0 + b.a1) / 2), b.r * Math.sin((b.a0 + b.a1) / 2)])));
    return true;
  });
}

const placed = drawn(id);
ok(placed.length === 4 && near(placed[0].a, G.add(G.rotate([0, 0], 0.3), doc.el(id).offset)), 'the link draws its line, polyline, arc and text where it is placed, scaled and turned');

// moved
let before = drawn(id);
doc.run('Move', () => ops.moveElements([id], [1500, -700]));
ok(follows(before, drawn(id), (p) => G.add(p, [1500, -700])), 'moved, it is drawn where the move takes it');

// turned about a point away from it
before = drawn(id);
const c = [-2000, 3000], ang = Math.PI / 2;
doc.run('Rotate', () => ops.rotateElements([id], c, ang));
ok(follows(before, drawn(id), (p) => G.rotate(p, ang, c)), 'turned about a point, it is drawn where the turn takes it: turned with it, not only moved');

// mirrored, the link itself and as a copy (the Mirror tool's default)
const axis = [[1000, -500], [3000, 2500]];
const mirror = (p) => G.mirror(p, axis[0], axis[1]);
before = drawn(id);
let copies;
doc.run('Mirror', () => { copies = ops.mirrorElements([id], axis[0], axis[1], true); });
const copy = copies.get(id);
ok(copy && follows(before, drawn(copy), mirror) && follows(before, drawn(id), (p) => p), 'a mirrored copy is the drawing turned over about the axis: its lines, its arc running the other way round, its text\'s place; the link stays');
doc.run('Mirror', () => ops.mirrorElements([id], axis[0], axis[1], false));
const flipped = drawn(id);
ok(follows(before, flipped, mirror), 'mirrored in place, it is drawn turned over the same way');
const text = flipped.find((it) => it.t === 'text');
ok(text && Math.cos(text.rot) >= 0, 'and its text still reads forwards, in the place of its mirror image');
doc.run('Mirror', () => ops.mirrorElements([id], axis[0], axis[1], false));
ok(follows(before, drawn(id), (p) => p) && !doc.el(id).mirrored, 'mirrored again, it is as it was');
doc.run('Mirror', () => { copies = ops.mirrorElements([id], [0, 0], [1000, 0], true); });
const under = drawn(copies.get(id)), backwards = under.find((it) => it.t === 'text');
// (about the x axis, a text along the angle a reads along -a in the image: backwards here)
ok(follows(before, under, (p) => [p[0], -p[1]]) && Math.cos(-before.find((it) => it.t === 'text').rot) < 0 && Math.cos(backwards.rot) >= 0 && backwards.align === 'right',
  'mirrored where its text\'s image would read backwards, the text reads forwards, ending where the image starts');

// a text centred or ended at its point in the file is drawn so (and, read back along its line, the other way)
{
  const aligned = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES',
    '0', 'TEXT', '8', '0', '10', '0', '20', '0', '11', '500', '21', '0', '40', '250', '1', 'MIDDLE', '50', '0', '72', '1',
    '0', 'TEXT', '8', '0', '10', '0', '20', '400', '11', '900', '21', '400', '40', '250', '1', 'END', '50', '0', '72', '2',
    '0', 'MTEXT', '8', '0', '10', '0', '20', '800', '40', '250', '71', '3', '1', 'NOTE', '50', '0',
    '0', 'TEXT', '8', '0', '10', '0', '20', '1200', '40', '250', '1', 'START', '50', '0',
    '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
  const { id: tid } = await actions.run('io.linkDXF', { text: aligned, name: 'notes.dxf', center: [0, 0] });
  const aligns = (linkId) => Object.fromEntries(drawn(linkId).filter((it) => it.t === 'text').map((it) => [it.text, it.align]));
  const plain = aligns(tid);
  ok(plain.MIDDLE === 'center' && plain.END === 'right' && plain.NOTE === 'right' && plain.START === 'left', `texts are drawn as the file aligns them (${JSON.stringify(plain)})`);
  let mc;
  doc.run('Mirror', () => { mc = ops.mirrorElements([tid], [0, 0], [0, 1000], true); }); // (about the y axis: their images read backwards)
  const back = aligns(mc.get(tid));
  ok(back.MIDDLE === 'center' && back.END === 'left' && back.START === 'right', `turned over to read back along their lines, the other way (${JSON.stringify(back)})`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
