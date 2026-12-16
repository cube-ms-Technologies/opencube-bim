// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A DXF drawn upside down (extrusion 0,0,-1, as a drawing mirrored in some programs is): what is
// drawn in its own frame (a block's insertion, a circle, a polyline) comes out with its x the other
// way, and what the file gives in world coordinates (an ellipse, a spline, a multiline text's point)
// where the file puts it. A text drawn so is mirror writing seen from above: it takes the place of its
// mirror image and still reads forwards.
// node tests/dxf_extrusion.mjs
import './harness.mjs';

const { parseDXF } = await import('../src/io/dxf.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6;
const show = (p) => `(${p.map((x) => Math.round(x * 10) / 10).join(', ')})`;

const down = ['230', '-1'];
const dxf = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC',
  // a block: a line 100 long along its x
  '0', 'SECTION', '2', 'BLOCKS', '0', 'BLOCK', '8', '0', '2', 'B1', '10', '0', '20', '0',
  '0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '100', '21', '0', '0', 'ENDBLK', '0', 'ENDSEC',
  '0', 'SECTION', '2', 'ENTITIES',
  '0', 'INSERT', '8', 'ins', '2', 'B1', '10', '1000', '20', '500', '50', '0', ...down,
  '0', 'INSERT', '8', 'turned', '2', 'B1', '10', '1000', '20', '800', '50', '30', ...down,
  '0', 'CIRCLE', '8', 'circle', '10', '1000', '20', '0', '40', '100', ...down,
  '0', 'ELLIPSE', '8', 'ellipse', '10', '5000', '20', '0', '11', '100', '21', '0', '40', '0.5', '41', '0', '42', String(2 * Math.PI), ...down,
  '0', 'ELLIPSE', '8', 'half', '10', '5000', '20', '1000', '11', '100', '21', '0', '40', '0.5', '41', '0', '42', String(Math.PI), ...down,
  '0', 'SPLINE', '8', 'spline', '70', '0', '11', '1000', '21', '2000', '11', '1500', '21', '2500', ...down,
  '0', 'MTEXT', '8', 'mtext', '10', '5000', '20', '300', '40', '100', '1', 'Hello', ...down,
  '0', 'TEXT', '8', 'text', '10', '1000', '20', '3000', '40', '100', '1', 'ABC', ...down,
  '0', 'TEXT', '8', 'text30', '10', '1000', '20', '3500', '40', '100', '50', '30', '1', 'ABC', ...down,
  '0', 'TEXT', '8', 'textR', '10', '0', '20', '0', '11', '1000', '21', '4000', '72', '2', '40', '100', '1', 'ABC', ...down,
  '0', 'INSERT', '8', 'tag', '2', 'B1', '66', '1', '10', '3000', '20', '3000', '50', '0', ...down,
  '0', 'ATTRIB', '8', 'attrib', '10', '3000', '20', '3200', '40', '100', '1', 'D1', '2', 'TAG', '50', '30', ...down,
  '0', 'SEQEND', '8', 'tag',
  '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
const { entities } = parseDXF(dxf);
const on = (layer) => entities.filter((e) => e.layer === layer);

const [ins] = on('ins'), [turned] = on('turned');
ok(ins && near(ins.a, [-1000, 500]) && near(ins.b, [-1100, 500]), `a block inserted upside down is at its point with its x the other way: ${ins && `${show(ins.a)} to ${show(ins.b)}`} (want (-1000, 500) to (-1100, 500))`);
const want = [-1000 - 100 * Math.cos(Math.PI / 6), 800 + 100 * Math.sin(Math.PI / 6)];
ok(turned && near(turned.a, [-1000, 800]) && near(turned.b, want), `and turned by 30 degrees in its frame: ${turned && `${show(turned.a)} to ${show(turned.b)}`} (want (-1000, 800) to ${show(want)})`);
const [circle] = on('circle');
ok(circle && near(circle.c, [-1000, 0]), `a circle drawn so is at its centre with its x the other way: ${circle && show(circle.c)}`);
const xs = (e) => e.pts.map((p) => p[0]), ys = (e) => e.pts.map((p) => p[1]);
const [ell] = on('ellipse'), [half] = on('half');
ok(ell && Math.abs(Math.min(...xs(ell)) - 4900) < 1 && Math.abs(Math.max(...xs(ell)) - 5100) < 1, `an ellipse (its centre and axis in world coordinates) is where the file puts it: x ${ell && `${Math.round(Math.min(...xs(ell)))} to ${Math.round(Math.max(...xs(ell)))}`} (want 4900 to 5100)`);
ok(half && Math.max(...ys(half)) <= 1000 + 1e-6 && Math.min(...ys(half)) < 1000 - 49, `and half of one goes round the other way, below its axis: y ${half && `${Math.round(Math.min(...ys(half)))} to ${Math.round(Math.max(...ys(half)))}`} (want 950 to 1000)`);
const [spline] = on('spline');
ok(spline && near(spline.pts[0], [1000, 2000]) && near(spline.pts.at(-1), [1500, 2500]), `a spline (its points in world coordinates) is where the file puts it: ${spline && `${show(spline.pts[0])} to ${show(spline.pts.at(-1))}`}`);
const [mtext] = on('mtext');
ok(mtext && near(mtext.p, [5000, 300]), `a multiline text (its point in world coordinates) is where the file puts it: ${mtext && show(mtext.p)} (want (5000, 300))`);

// texts: in the frame of extrusion (0, 0, -1) x is the world's -x and y the world's y (the arbitrary axis
// algorithm), so a text at (1000, 3500) turned by 30 degrees has its line at (-1000, 3500) running at 150
// degrees, its letters standing up at 60 degrees, written backwards: read forwards in that place, it runs
// back along its line, at -30 degrees, and ends at its point (aligned right)
const deg = (r) => Math.round((r * 180) / Math.PI * 1e6) / 1e6;
const [text] = on('text'), [text30] = on('text30'), [textR] = on('textR'), attrib = on('tag').find((e) => e.t === 'text'); // (an attribute is drawn on its block's layer)
const reads = (e, p, rot, align) => e && near(e.p, p) && Math.abs(Math.cos(e.rot - (rot * Math.PI) / 180) - 1) < 1e-9 && e.align === align;
ok(reads(text, [-1000, 3000], 0, 'right'), `a text drawn so, along the file's x, ends at its point and reads forwards: ${text && `${show(text.p)} at ${deg(text.rot)} degrees, ${text.align}`} (want (-1000, 3000) at 0, right)`);
ok(reads(text30, [-1000, 3500], -30, 'right'), `and one turned by 30 degrees reads back along its line: ${text30 && `${show(text30.p)} at ${deg(text30.rot)} degrees, ${text30.align}`} (want (-1000, 3500) at -30, right)`);
ok(reads(textR, [-1000, 4000], 0, 'left'), `one aligned right at its point starts there: ${textR && `${show(textR.p)}, ${textR.align}`} (want (-1000, 4000), left)`);
ok(reads(attrib, [-3000, 3200], -30, 'right'), `and a block's attribute drawn so is read the same way: ${attrib && `${show(attrib.p)} at ${deg(attrib.rot)} degrees, ${attrib.align}`} (want (-3000, 3200) at -30, right)`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
