// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Import PDF: a page written by the app's own PDF writer is read with pdf.js, its lines found,
// placed flat in a plan and upright in a section, moved, turned, raised, mirrored, aligned by two
// points, scaled by a known length, faded by Graphic Override, saved, and deleted with its file.
//    node plugins/io-pdf-import/tests/pdf.mjs
import '../../../tests/harness.mjs';

const { newProject } = await import('../../../src/model/template.js');
const { Doc } = await import('../../../src/model/doc.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { app } = await import('../../../src/ctx.js');
const { buildPlan, sectionGeometry } = await import('../../../src/views/display.js');
const { buildSection } = await import('../../views-sections/sectionView.js');
const { sectionView } = await import('../../../src/model/views.js');
const { PdfWriter } = await import('../../print-view/pdf.js');
const { openBytes, bytesToB64, b64ToBytes, paperName, loadPdfjs } = await import('../pdfjs.js');
const { extractSegments, VectorIndex } = await import('../vectors.js');
const { pageEntry, processPixels } = await import('../raster.js');
const P = await import('../geom.js');
const { moveElements, rotateElements, raiseElements, mirrorPatch, deleteElements, moveInView } = await import('../../../src/model/ops.js');
const { setElementOverride, applyViewGraphics } = await import('../../../src/model/overrides.js');
const { INSTANCE } = await import('../../../src/model/params.js');
const { itemDistance } = await import('../../../src/views/canvasView.js');
const G = await import('../../../src/core/geom.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (a, b, t = 0.01) => Math.abs(a - b) <= t;
const ptNear = (a, b, t = 0.01) => a && b && near(a[0], b[0], t) && near(a[1], b[1], t);
const wait = async (cond, ms = 8000) => { const t0 = Date.now(); while (!cond()) { if (Date.now() - t0 > ms) return false; await new Promise((r) => setTimeout(r, 20)); } return true; };

// ---------------------------------------------------------------- a drawing: A3 landscape, 1 px = 1 mm on paper
const W = new PdfWriter({ title: 'test drawing' });
const ctx = W.page(420, 297, 1, 'Ground floor');
ctx.strokeStyle = '#000'; ctx.lineWidth = 0.35;
ctx.beginPath(); ctx.rect(110, 98.5, 200, 100); ctx.stroke(); // a 200 x 100 mm box centred on the sheet
ctx.beginPath(); ctx.moveTo(10, 10); ctx.lineTo(60, 10); ctx.stroke(); // 50 mm along the top left
ctx.beginPath(); ctx.arc(210, 148.5, 20, 0, Math.PI * 2); ctx.stroke(); // a circle about the centre
ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(420, 0); ctx.lineTo(420, 297); ctx.closePath(); ctx.clip(); // a clipping path: not drawn
ctx.fillStyle = '#000'; ctx.font = '5px Arial'; ctx.fillText('PLAN 1:100', 20, 280);
const bytes = await W.toBytes();
ok(bytes.length > 500, `the app writes a test PDF (${bytes.length} bytes)`);

// ---------------------------------------------------------------- reading it
const pdf = await openBytes(bytes);
ok(pdf.numPages === 1, 'pdf.js reads it: 1 page');
const page = await pdf.getPage(1);
const vp = page.getViewport({ scale: 1 });
const MM = 72 / 25.4; // points per mm
ok(near(vp.width, 420 * MM, 0.5) && near(vp.height, 297 * MM, 0.5), `page size ${vp.width.toFixed(1)} x ${vp.height.toFixed(1)} pt (A3 landscape)`);
ok(paperName(vp.width, vp.height) === 'A3 landscape, 420 x 297 mm', `named "${paperName(vp.width, vp.height)}"`);
const vec = await extractSegments(await loadPdfjs(), page);
// the box: 4 sides; the top-left line; the circle: curves as chords (4 per curve)
const box = [[-100, -50], [100, -50], [100, 50], [-100, 50]].map((q) => [q[0] * MM, q[1] * MM]);
const has = (a, b) => { for (let i = 0; i < vec.n; i++) { const s = [vec.segs[i * 4], vec.segs[i * 4 + 1], vec.segs[i * 4 + 2], vec.segs[i * 4 + 3]]; if ((ptNear([s[0], s[1]], a, 0.2) && ptNear([s[2], s[3]], b, 0.2)) || (ptNear([s[0], s[1]], b, 0.2) && ptNear([s[2], s[3]], a, 0.2))) return true; } return false; };
ok(box.every((p, i) => has(p, box[(i + 1) % 4])), 'the box is read as its 4 sides, in points from the page centre with y up');
ok(has([(10 - 210) * MM, (148.5 - 10) * MM], [(60 - 210) * MM, (148.5 - 10) * MM]), 'the line at the top left is where it is drawn');
ok(vec.n >= 5 + 8 && vec.n < 60 && !vec.capped, `${vec.n} segments in all (the circle as chords; the clipping path and the text left out)`);
const ix = new VectorIndex(vec.segs, [1, 0, 0, 1, 0, 0], 'x');
// (the writer rounds coordinates to a few hundredths of a point)
ok(ix.nearest([0, 50 * MM + 0.5], 2) && near(ix.nearest([0, 50 * MM + 0.5], 2).d, 0.5, 0.06), 'the grid index finds the nearest line');
ok(ix.nearest([0, 0], 2) === null, '...and nothing where there is none');

// ---------------------------------------------------------------- placing it flat in a plan
const doc = newProject({ clientId: 'pdf001', user: 'Test' });
app.doc = doc;
const regen = new Regen(doc);
app.regen = regen;
const L1 = doc.levels()[0], L2 = doc.levels()[1];
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.levelId === L1.id && v.sub !== 'ceiling');
const plan2 = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.levelId === L2.id && v.sub !== 'ceiling');
const scale = 100 * P.PT_MM; // drawn at 1:100
let fid, pid;
doc.run('Import PDF', () => {
  fid = doc.add('files', { kind: 'pdf', name: 'test.pdf', size: bytes.length, data: bytesToB64(bytes) }).id;
  pid = doc.addEl({ cat: 'pdf', name: 'test.pdf', fileId: fid, page: 1, w: vp.width, h: vp.height, scale, levelId: L1.id, p: [5000, 3000], rot: 0, offset: 0 }).id;
});
ok(doc.c.files.get(fid)?.data && b64ToBytes(doc.c.files.get(fid).data).length === bytes.length, 'the file is kept once in the files collection (base64)');
let dl = buildPlan(doc, regen, plan, {});
let img = dl.items.find((it) => it.t === 'img' && it.id === pid);
ok(!!img && img.z <= Math.min(...dl.items.filter((it) => it !== img).map((it) => it.z)), 'the page is a picture item under everything else in its storey\'s plan');
// the box (200 x 100 mm on paper at 1:100) is 20 x 10 m in the model, centred on p
const at = (q) => P.apply(img.m, q);
ok(ptNear(at([100 * MM, 50 * MM]), [5000 + 10000, 3000 + 5000], 0.5), 'a page point lands at the drawing scale: the box corner 10 m and 5 m from the centre');
ok(near(G.dist(img.corners[0], img.corners[1]), 42000, 1) && near(G.dist(img.corners[1], img.corners[2]), 29700, 1), 'the page is 42 x 29.7 m at 1:100');
ok(!buildPlan(doc, regen, plan2, {}).items.some((it) => it.id === pid), 'it is not in the plans of other storeys');
ok(itemDistance(img, [5000, 3000], 1) === 0 && itemDistance(img, [5000, 40000], 1) > 0, 'it is picked anywhere on the page');
ok(INSTANCE.pdf.find((p) => p.key === 'drawingScale').get(doc.el(pid)) === 100, 'Properties shows the drawing scale as 1 : 100');

// its lines, once read (no browser: no pictures, only the lines)
const e = pageEntry(fid, 1, doc);
ok(await wait(() => e.state === 'ready' || e.state === 'failed') && e.state === 'ready' && e.vec.n === vec.n, `the page's lines are read for snapping (${e.vec?.n})`);
dl = buildPlan(doc, regen, plan, {});
img = dl.items.find((it) => it.t === 'img' && it.id === pid);
ok(dl.snaps.vecs?.includes(img), 'the plan carries the page for snapping');
const corner = [15000, 8000];
const pts = [], segs = [];
img.vec().near([corner[0] + 30, corner[1] - 20], 100, pts, segs);
ok(pts.some((s) => s.kind === 'end' && ptNear(s.p, corner, 10)) && segs.length >= 2, 'snapping finds the box corner (both its sides end there; the writer rounds its scale to 2.835 pt per mm)');

// ---------------------------------------------------------------- moving, turning, raising, mirroring
const centre = () => doc.el(pid).p;
const model = (q) => P.apply(P.planMatrix(doc, doc.el(pid)), q);
doc.run('Move', () => moveElements([pid], [1000, -500]));
ok(ptNear(centre(), [6000, 2500]), 'Move moves it');
const before = model([100 * MM, 50 * MM]);
doc.run('Rotate', () => rotateElements([pid], [6000, 2500], Math.PI / 2));
ok(near(doc.el(pid).rot, Math.PI / 2, 1e-9) && ptNear(model([100 * MM, 50 * MM]), G.rotate(before, Math.PI / 2, [6000, 2500]), 0.5), 'Rotate turns the page about the pick point');
doc.run('Raise', () => raiseElements([pid], 450));
ok(doc.el(pid).offset === 450 && near(P.axes3d(doc, doc.el(pid)).o[2], L1.elevation + 450), 'a vertical move raises it above its storey (3D)');
const q = [30 * MM, 20 * MM];
const was = model(q);
const mirrorAxis = (p) => [2 * 6000 - p[0], p[1]]; // about the vertical line x = 6000
doc.run('Mirror', () => doc.setEl(pid, mirrorPatch(doc.el(pid), mirrorAxis, Math.PI / 2)));
ok(doc.el(pid).mirrored && ptNear(model(q), mirrorAxis(was), 0.5), 'Mirror shows it back to front, every page point at its reflection');
doc.undo();
ok(!doc.el(pid).mirrored, 'and undo puts it back');

// ---------------------------------------------------------------- Align PDF: two points to two points
const a1 = model([-100 * MM, -50 * MM]), a2 = model([100 * MM, -50 * MM]);
const b1 = [0, 0], b2 = [0, 30000]; // the box's bottom edge onto a 30 m line up the y axis
{
  const el = doc.el(pid);
  const da = G.sub(a2, a1), db = G.sub(b2, b1);
  const ang = Math.atan2(db[1], db[0]) - Math.atan2(da[1], da[0]);
  const k = G.len(db) / G.len(da);
  const c = G.add(b1, G.mul(G.rotate(G.sub(P.centreIn(doc, el), a1), ang), k));
  doc.run('Align PDF', () => doc.setEl(pid, P.similarityPatch(doc, el, { centre: c, ang, k })));
}
ok(ptNear(model([-100 * MM, -50 * MM]), b1, 0.5) && ptNear(model([100 * MM, -50 * MM]), b2, 0.5), 'Align PDF puts both picked points where they go (moved, turned and scaled)');
ok(near(INSTANCE.pdf.find((p) => p.key === 'drawingScale').get(doc.el(pid)), 150, 0.01), 'scaled to fit, it reads 1 : 150');
// Scale PDF: the box side (now 30 m) should be 20 m, about its first point
{
  const el = doc.el(pid);
  const s0 = model([-100 * MM, -50 * MM]), s1 = model([100 * MM, -50 * MM]);
  const k = 20000 / G.dist(s0, s1);
  doc.run('Scale PDF', () => doc.setEl(pid, P.similarityPatch(doc, el, { centre: G.add(s0, G.mul(G.sub(P.centreIn(doc, el), s0), k)), k })));
}
ok(ptNear(model([-100 * MM, -50 * MM]), b1, 0.5) && near(G.dist(model([-100 * MM, -50 * MM]), model([100 * MM, -50 * MM])), 20000, 0.5), 'Scale PDF makes a known length right, keeping its first point');

// ---------------------------------------------------------------- Graphic Override and visibility
doc.run('Override', () => setElementOverride(doc, plan.id, [pid], { transparency: 60, halftone: true }));
dl = buildPlan(doc, regen, doc.view(plan.id), {});
img = dl.items.find((it) => it.t === 'img' && it.id === pid);
ok(near(img.fa, 0.4) && img.ht, 'Graphic Override fades the picture (transparency 60%) and halftones it');
doc.run('Own', () => doc.setEl(pid, { transparency: 25 }));
img = buildPlan(doc, regen, doc.view(plan.id), {}).items.find((it) => it.t === 'img' && it.id === pid);
ok(near(img.alpha, 0.75), 'its own Transparency sets the picture\'s opacity');
doc.run('Hide', () => doc.patch('views', plan.id, { vg: { ...(doc.view(plan.id).vg || {}), pdf: { visible: false } } }));
ok(!buildPlan(doc, regen, doc.view(plan.id), {}).items.some((it) => it.id === pid), 'turning off the Imported PDFs layer hides it');
doc.undo(); doc.undo(); doc.undo();
doc.run('This view', () => doc.setEl(pid, { viewId: plan.id }));
const other = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.levelId === L1.id && v.id !== plan.id);
ok(!other || !buildPlan(doc, regen, other, {}).items.some((it) => it.id === pid), 'a page for one view only is not in the storey\'s other plans');
doc.undo();

// ---------------------------------------------------------------- upright in a section
let sec;
doc.run('Section', () => { sec = doc.add('views', sectionView(doc, [0, -5000], [20000, -5000], 'Section A', { depth: 30000 })); });
const geo = sectionGeometry(doc, regen, sec);
let uid;
doc.run('Import PDF', () => {
  uid = doc.addEl({ cat: 'pdf', name: 'elev.pdf', fileId: fid, page: 1, w: vp.width, h: vp.height, scale: 50 * P.PT_MM, levelId: L1.id, upright: true, p: G.add(geo.a, G.mul(geo.d, 8000)), offset: 4000, rot: Math.atan2(geo.d[1], geo.d[0]) }).id;
});
let sdl = buildSection(doc, regen, sec, geo, {});
let simg = sdl.items.find((it) => it.t === 'img' && it.id === uid);
ok(!!simg, 'an upright page shows in the section it faces');
const uz = (q2) => P.apply(simg.m, q2);
ok(ptNear(uz([0, 0]), [8000, L1.elevation + 4000], 0.5) && ptNear(uz([100 * MM, 50 * MM]), [8000 + 5000, L1.elevation + 4000 + 2500], 0.5), 'its page points land in the section at 1:50 (u along the view, z up)');
const A3 = P.axes3d(doc, doc.el(uid));
ok(near(A3.ex[2], 0) && near(A3.ey[2], 50 * P.PT_MM, 1e-9), 'in 3D it stands upright');
const fp = buildPlan(doc, regen, plan, {}).items.find((it) => it.id === uid);
ok(fp?.t === 'line', 'plans show where an upright page stands, as a line');
// align in the section: move, turn in its plane and scale by two points in (u, z)
{
  const el = doc.el(uid);
  const s1 = uz([-100 * MM, -50 * MM]), s2 = uz([100 * MM, -50 * MM]);
  const t1 = [2000, 0], t2 = [2000 + 7000, 7000]; // 45 degrees up, 9.9 m long
  const ang = Math.atan2(t2[1] - t1[1], t2[0] - t1[0]) - Math.atan2(s2[1] - s1[1], s2[0] - s1[0]);
  const k = G.dist(t1, t2) / G.dist(s1, s2);
  const c = G.add(t1, G.mul(G.rotate(G.sub(P.centreIn(doc, el, geo), s1), ang), k));
  doc.run('Align PDF', () => doc.setEl(uid, P.similarityPatch(doc, el, { centre: c, ang, k }, geo)));
  sdl = buildSection(doc, regen, sec, geo, {});
  simg = sdl.items.find((it) => it.t === 'img' && it.id === uid);
  ok(simg && ptNear(P.apply(simg.m, [-100 * MM, -50 * MM]), t1, 0.5) && ptNear(P.apply(simg.m, [100 * MM, -50 * MM]), t2, 0.5), 'Align PDF in a section moves, turns (in the page\'s plane) and scales an upright page');
}
// moving it in the section: along the view and up
{
  const before2 = P.apply(simg.m, [0, 0]);
  doc.run('Move', () => moveInView([uid], [1000, 500], sec, geo));
  simg = buildSection(doc, regen, sec, geo, {}).items.find((it) => it.t === 'img' && it.id === uid);
  ok(ptNear(P.apply(simg.m, [0, 0]), [before2[0] + 1000, before2[1] + 500], 0.5), 'Move in the section moves it along the view and raises it');
}
// turned away from the section's direction, the section no longer sees it face on
doc.run('Turn', () => rotateElements([uid], doc.el(uid).p, 0.3));
ok(!buildSection(doc, regen, sec, geo, {}).items.some((it) => it.id === uid), 'turned out of the view\'s plane, the section leaves it out');

// ---------------------------------------------------------------- saving, and deleting with the file
const json = JSON.parse(JSON.stringify(doc.toJSON()));
const again = new Doc(json);
ok(again.c.files.get(fid)?.data === doc.c.files.get(fid).data && again.el(pid)?.cat === 'pdf', 'the project file keeps the PDF and its pages');
doc.run('Delete', () => deleteElements([pid]));
ok(doc.c.files.has(fid), 'the file stays while another page uses it');
doc.run('Delete', () => deleteElements([uid]));
ok(!doc.c.files.has(fid), 'deleting the last page that uses it removes the file');
doc.undo();
ok(doc.c.files.has(fid) && doc.el(uid), 'undo brings both back');

// ---------------------------------------------------------------- pictures: white see-through, grey, dark canvas
const px = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255, 128, 128, 128, 255]);
processPixels(px, { knock: true });
ok(px[3] === 0 && px[4] === 0 && px[7] === 255 && px[8] === 255 && px[9] === 0 && px[11] === 255 && near(px[15], 127, 1) && px[12] === 0, 'white goes see-through, black and red stay, grey becomes half-transparent black');
const py = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 128, 0, 0, 255]);
processPixels(py, { invert: true });
ok(py[0] === 255 && py[4] === 0 && py[8] === 255 && near(py[9], 127, 1), 'on the dark canvas black lines turn white and dark red light red (hue kept)');
const pz = new Uint8ClampedArray([255, 0, 0, 255]);
processPixels(pz, { grey: true });
ok(pz[0] === pz[1] && pz[1] === pz[2] && near(pz[0], 76, 1), 'greyscale');

// ---------------------------------------------------------------- applyViewGraphics leaves other items alone
const items = [{ id: pid, t: 'img', cat: 'pdf', corners: [] }];
applyViewGraphics(doc, regen, { id: 'none', vg: {} }, items);
ok(items[0].fa == null, 'without an override the picture is drawn as it is');

// ---------------------------------------------------------------- the Import PDF dialog closed without importing
// (what pdf.js opened for it is let go however it closes: Escape or its × close it as Cancel does, with its onClose;
// pdf.js 5 and later let go of a document through the task that opened it)
{
  const { importPdf } = await import('../ui.js');
  const proto = Object.getPrototypeOf(pdf.loadingTask);
  const own = proto.destroy, destroyed = new Set();
  proto.destroy = function () { destroyed.add(this); return own.call(this); };
  const dialogs = [];
  const file = new File([bytes], 'drawing.pdf', { type: 'application/pdf' });
  app.ui = { activeView: { kind: 'plan', view: plan, cx: 0, cy: 0 }, toast() {} };
  app.dialogs = { h: () => ({}), modal: (o) => { dialogs.push(o); return { close() {} }; } };
  globalThis.document = { createElement: () => { const inp = { files: [file], click() { inp.onchange(); } }; return inp; } };
  try {
    await importPdf();
    const opened = dialogs.length === 1 && destroyed.size === 0;
    dialogs[0].onClose?.(); // (Escape, or the ×)
    ok(opened && destroyed.size === 1, 'Import PDF closed with Escape or its × lets go of the PDF it opened');
    await importPdf();
    dialogs[1].buttons.find((b) => b.label === 'Cancel').run?.();
    dialogs[1].onClose?.();
    ok(dialogs.length === 2 && destroyed.size === 2, 'and so does Cancel, as before');
  } finally {
    proto.destroy = own;
    delete globalThis.document;
  }
}

await pdf.loadingTask.destroy();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
