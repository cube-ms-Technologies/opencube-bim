// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A 3D frame and the matrices of what it draws (src/views/scene3d.js, src/views/still.js):
//   node tests/scene3d_frame.mjs
//
// Before every frame three.js brings the world matrix of each object in the scene up to date (WebGLRenderer.render
// walks the scene: scene.updateMatrixWorld()). The elements' objects stay where they are, so that walk does not go
// into them (with tens of thousands of elements it was most of three.js's time in a frame): their world matrices are
// worked out when they are built, built again or moved. What is not an element's (the lights and the sun, a preview,
// a plugin's object, the walking figure, the merged batches) still follows where it is put, frame by frame; and in
// a browser, elements dragged in a 3D view are drawn where the drag has them.
import './harness.mjs';
import fs from 'node:fs';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const THREE = await import('three');
const { app } = await import('../src/ctx.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { Scene3D } = await import('../src/views/scene3d.js');
const { plugins } = await import('../src/kernel/plugins.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// what three.js's renderer does to the matrices before it draws a frame (vendor/three.module.js, WebGLRenderer.render),
// standing in for it where there is no WebGL
const THREE_SRC = fs.readFileSync(new URL('../vendor/three.module.js', import.meta.url), 'utf8');
ok(THREE_SRC.includes('if ( scene.matrixWorldAutoUpdate === true ) scene.updateMatrixWorld();') && THREE_SRC.includes('if ( camera.parent === null && camera.matrixWorldAutoUpdate === true ) camera.updateMatrixWorld();'),
  'three.js\'s renderer walks the scene for its world matrices before each frame, as the stand-in here does');
let frames = 0;
const renderer = {
  clippingPlanes: [],
  render(scene, cam) {
    if (scene.matrixWorldAutoUpdate === true) scene.updateMatrixWorld();
    if (cam.parent === null && cam.matrixWorldAutoUpdate === true) cam.updateMatrixWorld();
    frames++;
  },
};
const cam = new THREE.PerspectiveCamera(50, 1.5, 0.1, 10000);
cam.position.set(3000, -100, 50);
cam.lookAt(3000, 0, 0);

// every call of updateMatrixWorld, by object (three.js's own, which a frame's walk makes on each object it goes into)
const proto = THREE.Object3D.prototype, umw = proto.updateMatrixWorld;
const calls = new Map();
proto.updateMatrixWorld = function (force) { calls.set(this, (calls.get(this) || 0) + 1); return umw.call(this, force); };

// a plugin's object (views.object3d): a sign whose style puts it at a height of its record's, as a plugin may
plugins.register({
  id: 'test-frame-signs', name: 'Frame signs', version: '1.0.0',
  activate(api) {
    api.categories.register('frameSign', { label: 'Frame Signs' });
    api.views.object3d('frameSign', {
      sig: (_doc, el) => `${el.at}`,
      build: (_doc, el, _dark, origin) => {
        const group = new THREE.Group();
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(100, 100, 100), new THREE.MeshBasicMaterial());
        mesh.position.set(el.at[0] - origin[0], el.at[1] - origin[1], -origin[2]);
        mesh.userData = { id: el.id };
        group.add(mesh);
        return { group, meshes: [mesh] };
      },
      style: (o, el) => { o.meshes[0].position.z = (el.lift || 0) - app.scene3d.origin[2]; },
      dispose: () => {},
    });
  },
});
await plugins.activate(['test-frame-signs']);

// a project 3 km from its zero (so the scene's origin is not zero): two walls and a sign
const doc = newProject({ clientId: 'frame01', user: 'Tester' });
app.doc = doc;
app.regen = new Regen(doc);
doc.bus.on('change', (evt) => app.regen.invalidate(evt.changes));
const [L1, L2] = doc.levels();
const wt = doc.typesOf('wall').find((t) => !t.curtain);
const X = 3e6;
let w1, w2, sign;
doc.run('Walls', () => {
  w1 = doc.addEl({ cat: 'wall', typeId: wt.id, a: [X, 0], b: [X + 6000, 0], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id;
  w2 = doc.addEl({ cat: 'wall', typeId: wt.id, a: [X, 4000], b: [X + 6000, 4000], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id;
  sign = doc.addEl({ cat: 'frameSign', at: [X + 1000, 2000], lift: 0 }).id;
});
const view = [...doc.c.views.values()].find((v) => v.kind === '3d') || { id: 'v3d', kind: '3d', style: 'shaded', edges: true, vg: {}, hidden: [] };
const sc = new Scene3D();
app.scene3d = sc;

// the matrix that puts the scene's millimetres, measured from its origin, in world metres
const placed = () => new THREE.Matrix4().makeScale(0.001, 0.001, 0.001).setPosition(sc.origin[0] / 1000, sc.origin[1] / 1000, sc.origin[2] / 1000);
const same = (m, e, t = 1e-9) => m.elements.every((v, i) => Math.abs(v - e.elements[i]) <= t);
const objectsOf = (id) => { const out = []; sc.objs.get(id)?.group.traverse((o) => out.push(o)); return out; };
const elementObjects = () => [w1, w2].flatMap(objectsOf);
// a world box from an object's own triangles and its world matrix as it stands (not worked out again here)
const worldBox = (m) => new THREE.Box3().setFromBufferAttribute(m.geometry.attributes.position).applyMatrix4(m.matrixWorld);
const frame = () => {
  sc.sync(doc, app.regen, 'medium', { view });
  sc.prepare(doc, view, { selection: new Set(), style: 'shaded', view3d: true, batch: true });
  calls.clear();
  sc.renderFrame(renderer, cam);
};

// ---------------------------------------------------------------- built: placed at once
sc.sync(doc, app.regen, 'medium', { view });
ok(sc.origin[0] === X && sc.objs.has(w1) && sc.objs.has(w2), `the walls are built, measured from an origin near them (${sc.origin})`);
const m1 = sc.objs.get(w1).meshes[0];
ok(same(m1.matrixWorld, placed()), `a wall just built has its world matrix, before any frame (scale ${m1.matrixWorld.elements[0]}, x ${m1.matrixWorld.elements[12]})`);
let b = worldBox(m1);
ok(Math.abs(b.min.x - X / 1000) < 0.01 && Math.abs(b.max.x - (X + 6000) / 1000) < 0.01, `and is where it is, in world metres (x ${b.min.x.toFixed(3)} to ${b.max.x.toFixed(3)})`);

// ---------------------------------------------------------------- a frame: no walk through the elements
frame();
const elWalked = () => elementObjects().reduce((n, o) => n + (calls.get(o) || 0), 0);
ok(frames === 1 && elementObjects().length >= 6 && elWalked() === 0,
  `a frame works out no element object's world matrix again (${elWalked()} calls on ${elementObjects().length} objects)`);
ok((calls.get(sc.scene) || 0) === 1 && (calls.get(sc.sun) || 0) === 1 && (calls.get(sc.batches.root) || 0) === 1, 'it still walks the scene, its lights and the merged batches');
const chunks = () => sc.batches.root.children;
ok(chunks().length > 0 && chunks().every((c) => same(c.matrixWorld, placed())), `the merged batches are placed as the elements are (${chunks().length} chunks)`);
ok(same(m1.matrixWorld, placed()), 'the wall keeps its world matrix through the frame');
frame();
ok(elWalked() === 0, 'nor does the next frame');

// ---------------------------------------------------------------- moved: built again, placed at once
doc.run('Move', () => doc.setEl(w1, { a: [X + 1000, 0], b: [X + 7000, 0] }));
sc.sync(doc, app.regen, 'medium', { view });
const m1b = sc.objs.get(w1).meshes[0];
b = worldBox(m1b);
ok(m1b !== m1 && same(m1b.matrixWorld, placed()) && Math.abs(b.min.x - (X + 1000) / 1000) < 0.01 && Math.abs(b.max.x - (X + 7000) / 1000) < 0.01,
  `a wall moved is built again and placed at once, before any frame (x ${b.min.x.toFixed(3)} to ${b.max.x.toFixed(3)})`);
frame();
const cb = new THREE.Box3();
for (const c of chunks()) if (c.isMesh) cb.union(worldBox(c));
ok(elWalked() === 0 && chunks().every((c) => same(c.matrixWorld, placed())) && Math.abs(cb.max.x - (X + 7000) / 1000) < 0.01,
  `its batch is built again and placed, and the frame walks no element object (batches to x ${cb.max.x.toFixed(3)})`);
// picking finds it where it is now
const ray = new THREE.Raycaster(new THREE.Vector3((X + 6500) / 1000, -5, 1), new THREE.Vector3(0, 1, 0));
const hit = sc.intersect(ray)[0];
ok(hit?.object.userData.id === w1 && Math.abs(hit.point.x - (X + 6500) / 1000) < 1e-6, `picking meets the moved wall where it is (${hit?.object.userData.id === w1 ? 'the wall' : hit?.object.userData.id})`);

// ---------------------------------------------------------------- the origin moves: everything placed again
doc.run('Far', () => { doc.setEl(w1, { a: [X + 2e6, 0], b: [X + 2e6 + 6000, 0] }); doc.setEl(w2, { a: [X + 2e6, 4000], b: [X + 2e6 + 6000, 4000] }); doc.setEl(sign, { at: [X + 2e6 + 1000, 2000] }); });
frame();
const m1c = sc.objs.get(w1).meshes[0];
b = worldBox(m1c);
ok(sc.origin[0] !== X && same(m1c.matrixWorld, placed()) && Math.abs(b.min.x - (X + 2e6) / 1000) < 0.01 && chunks().every((c) => same(c.matrixWorld, placed())),
  `with the model moved 2 km the origin moves (${sc.origin[0]}), and the walls and batches are placed from it`);

// ---------------------------------------------------------------- what is not an element's still follows
// the sun of a sun study, and the ground that catches its shadows
const box = new THREE.Box3(new THREE.Vector3((X + 2e6) / 1000, 0, 0), new THREE.Vector3((X + 2e6 + 6000) / 1000, 4, 3));
sc.setSun([0.3, -0.5, 0.8], box);
sc.sun.castShadow = false; // (no shadows here: the scene is not drawn moved back)
frame();
const at = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
ok(at(sc.sun).distanceTo(sc.sun.position) < 1e-9 && at(sc.sun.target).distanceTo(box.getCenter(new THREE.Vector3())) < 1e-9 && at(sc.shadowPlane).distanceTo(sc.shadowPlane.position) < 1e-9,
  'the sun, where it shines at and the shadows\' ground follow where a sun study puts them');
sc.setSun(null);
// a sun study's frame, drawn moved back by the origin: everything with it, the elements too, and put back after
sc.setSun([0.3, -0.5, 0.8], box);
let during = null;
const r2 = { ...renderer, render(scene, c) { renderer.render(scene, c); during = { el: sc.objs.get(w1).meshes[0].matrixWorld.elements[12], sun: at(sc.sun).x }; } };
sc.prepare(doc, view, { selection: new Set(), style: 'shaded', view3d: true, batch: true });
sc.renderFrame(r2, cam);
const back = sc.origin[0] / 1000;
ok(during && Math.abs(during.el) < 1e-9 && Math.abs(during.sun - (sc.sun.position.x - back)) < 1e-9 && same(sc.objs.get(w1).meshes[0].matrixWorld, placed()),
  `a sun study's frame draws the elements and the sun moved back by the origin, and puts them back (x ${during?.el} while drawn)`);
sc.setSun(null);
// a preview shown in place of what is drawn (a drawing tool's, an editor's), moved
const part = { mat: 'm-default', pos: [X + 2e6, 0, 0, X + 2e6 + 1000, 0, 0, X + 2e6, 1000, 0] };
sc.prepare(doc, view, { selection: new Set(), style: 'shaded', view3d: true, batch: true, preview: { key: 'p1', parts: [part], tint: true } });
sc.renderFrame(renderer, cam);
const pm = sc.preview.meshes[0];
ok(same(pm.matrixWorld, placed()) && Math.abs(worldBox(pm).min.x - (X + 2e6) / 1000) < 1e-6, 'a preview is placed as the elements are');
sc.preview.group.position.set(500, 0, 0);
sc.renderFrame(renderer, cam);
ok(Math.abs(worldBox(pm).min.x - (X + 2e6 + 500) / 1000) < 1e-6, 'and follows when it is moved');
// a plugin's object, which its style moves
ok(sc.objs.get(sign)?.own && Math.abs(at(sc.objs.get(sign).meshes[0]).z) < 1e-9, 'a plugin\'s object is built and placed');
doc.run('Lift', () => doc.setEl(sign, { lift: 1500 }));
frame();
ok(Math.abs(at(sc.objs.get(sign).meshes[0]).z - 1.5) < 1e-9, `and follows when its plugin moves it (z ${at(sc.objs.get(sign).meshes[0]).z.toFixed(3)})`);
// a figure added to the scene (the walking person, in third person), and a part of it that moves (a leg)
const figure = new THREE.Group(), leg = new THREE.Object3D();
figure.add(leg);
leg.position.set(0, 0, 0.4);
sc.scene.add(figure);
figure.position.set(10, 20, 0);
frame();
ok(at(leg).distanceTo(new THREE.Vector3(10, 20, 0.4)) < 1e-9, 'a figure added to the scene is where it is put');
figure.position.set(11, 20, 0);
leg.rotation.y = Math.PI / 2;
leg.position.set(0, 0.2, 0.4);
frame();
ok(at(leg).distanceTo(new THREE.Vector3(11, 20.2, 0.4)) < 1e-9, 'and follows it, and the parts of it that move, frame by frame');
sc.scene.remove(figure);
proto.updateMatrixWorld = umw;

// ---------------------------------------------------------------- in a browser: elements dragged in a 3D view
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { /* said below */ }
const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
if (!chromium || !python) {
  console.log(`SKIP elements dragged in a 3D view (${!chromium ? 'Playwright is not installed' : 'Python 3 is not installed'})`);
} else {
  const ROOT = fileURLToPath(new URL('..', import.meta.url));
  const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); }); });
  const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
  process.on('exit', () => server.kill());
  const base = `http://127.0.0.1:${port}`;
  const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
  for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
    await page.goto(`${base}/index.html?nostart`);
    await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
    const got = await page.evaluate(async () => {
      const app = window.opencubeApp, doc = app.doc;
      const [L1, L2] = doc.levels();
      const wt = doc.typesOf('wall').find((t) => !t.curtain);
      let id;
      doc.run('Wall', () => { id = doc.addEl({ cat: 'wall', typeId: wt.id, a: [0, 0], b: [6000, 0], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id; });
      app.commands.run('view3d');
      const c = app.ui.activeView;
      const settle = async () => { for (let i = 0; i < 200; i++) { await new Promise((r) => requestAnimationFrame(r)); if (!c.frame && !c.building && !app.scene3d.syncJob && !app.scene3d.batchesLeft) return; } };
      await settle();
      const sc = app.scene3d;
      // a frame drawn by three.js's own renderer: what it walks of the wall's objects
      const THREE = await import('three');
      const proto = THREE.Object3D.prototype, umw = proto.updateMatrixWorld;
      const mine = new Set();
      sc.objs.get(id).group.traverse((o) => mine.add(o));
      let walked = 0, all = 0;
      proto.updateMatrixWorld = function (force) { all++; if (mine.has(this)) walked++; return umw.call(this, force); };
      try { c.render(); } finally { proto.updateMatrixWorld = umw; }
      const x = () => sc.objs.get(id).meshes[0].matrixWorld.elements[12];
      // the x of the wall's mesh as each frame is drawn (three.js brings the world matrices up to date as it draws)
      const seen = [];
      const r = sc.getRenderer(), draw = r.render;
      r.render = function (...a) { draw.apply(this, a); seen.push(x()); };
      try {
        const before = x();
        c.drag = { mode: 'move3d', ids: [id], delta: [2000, 0], dz: 0 };
        seen.length = 0;
        c.render();
        const dragged = seen.at(-1);
        c.drag = null;
        seen.length = 0;
        c.render();
        return { kind: c.kind, walked, all, objects: mine.size, before, dragged, after: seen.at(-1), now: x() };
      } finally { r.render = draw; }
    });
    ok(got.kind === '3d' && got.objects >= 3 && got.all > 0 && got.walked === 0,
      `in a browser, a 3D view's frame walks none of an element's objects for their world matrices (${got.walked} calls on its ${got.objects}; ${got.all} in all)`);
    ok(Math.abs(got.before) < 1e-9 && Math.abs(got.dragged - 2) < 1e-9,
      `a wall dragged 2 m in a 3D view is drawn 2 m along while the drag lasts (x ${got.before} then ${got.dragged})`);
    ok(Math.abs(got.after) < 1e-9 && Math.abs(got.now) < 1e-9, `and where it is once the drag is over (x ${got.after}, ${got.now})`);
  } finally {
    await browser.close();
  }
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
