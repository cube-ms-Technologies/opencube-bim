// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Saving a project (src/ui/files.js), and what this browser keeps of it (src/kernel/store.js):
//   opened    a project opened while another is still being saved keeps its own file
//   refused   a write the browser refuses (its storage full) fails, where it was taken as done: the
//             autosave of a large project then writes a snapshot, and gives back the project as it was (as it does
//             where another tab took its autosave over);
//             the user is told once, with what to do, not at every autosave (nor by an error left unheard)
//   recent    two projects of one name are two entries of Recent projects; one kept again (saved, or
//             opened from there) replaces its own
//   extras    what plugins keep in a project file (files.projectExtra) is worked out for a format that
//             keeps it, and not for one that says it keeps none (extras: false)
// Run:  node tests/project_save.mjs
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { memoryKV, idbKV } = await import('../src/kernel/store.js');
const { files, autosaveJSON } = await import('../src/ui/files.js');
const { projectFormats, projectExtras } = await import('../src/kernel/api.js');
const { projectFile, setProjectFile } = await import('../src/io/save.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const kv0 = files.store.kv;
files.store.kv = memoryKV();
app.ui = { toast() {}, setPrompt() {}, updateTitle() {}, closeMenus() {}, attachDoc(d) { app.doc = d; app.regen = new Regen(d); } };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const fmt = files.saveFormat();
// a file the browser writes to (a handle of the File System Access API), slow to start writing
const written = [];
const fileHandle = (name, ms = 0) => ({
  name,
  async createWritable() { await pause(ms); return { async write() { written.push(name); }, async close() {}, async abort() {} }; },
});

// ---------------------------------------------------------------- a project opened while another is saved
{
  const a = newProject({ clientId: 'save01', user: 'Asha' }, { name: 'Project A' });
  app.ui.attachDoc(a);
  const fileA = fileHandle(`A${fmt.ext}`, 100);
  files.handle = fileA;
  const saving = files.writeProject(a, { handle: fileA, name: fileA.name, fmt, epoch: a.epoch, t0: performance.now() });
  await pause(20);
  // File > New while A is still being written
  files.handle = null; files.savedName = null;
  const b = newProject({ clientId: 'save02', user: 'Asha' }, { name: 'Project B' });
  app.ui.attachDoc(b);
  await saving;
  ok(written.includes(fileA.name) && !a.dirty, 'the first project is written to its file');
  ok(files.handle === null && files.savedName === null, 'the project opened meanwhile does not take its file');
  // the same with a project opened from its own file
  const fileB = fileHandle(`B${fmt.ext}`);
  app.ui.attachDoc(a);
  const again = files.writeProject(a, { handle: fileA, name: fileA.name, fmt, epoch: a.epoch, t0: performance.now() });
  await pause(20);
  files.handle = fileB; files.savedName = null;
  app.ui.attachDoc(b);
  await again;
  ok(files.handle === fileB, 'a project opened from a file keeps that file');
}

// ---------------------------------------------------------------- refused
// IndexedDB as the browser has it, enough for idbKV: a transaction completes, or, while `full`, is aborted
// with the error the browser gives when its storage is full
let full = false;
const fakeIDB = () => {
  const data = new Map();
  const later = (fn) => setTimeout(fn, 0);
  const db = {
    close() {},
    createObjectStore() {},
    transaction() {
      const tx = { error: null, oncomplete: null, onerror: null, onabort: null };
      const put = new Map(), gone = new Set();
      tx.objectStore = () => ({
        put(v, k) { put.set(k, structuredClone(v)); gone.delete(k); },
        delete(k) { gone.add(k); put.delete(k); },
        get(k) { const r = {}; later(() => { r.result = data.get(k); r.onsuccess?.(); }); return r; },
      });
      later(() => {
        if (full && (put.size || gone.size)) { tx.error = new DOMException('The quota has been exceeded.', 'QuotaExceededError'); tx.onerror?.(); tx.onabort?.(); return; }
        for (const [k, v] of put) data.set(k, v);
        for (const k of gone) data.delete(k);
        tx.oncomplete?.();
      });
      return tx;
    },
  };
  return { open() { const req = {}; later(() => { req.result = db; req.onupgradeneeded?.(); req.onsuccess?.(); }); return req; } };
};
{
  const none = idbKV('test-none');
  ok(await none.set('k', 1).then(() => true, () => false), 'with no IndexedDB, a write does nothing and does not fail');
  globalThis.indexedDB = fakeIDB();
  const kv = idbKV('test');
  await kv.set('k', 1);
  full = true;
  const refused = await kv.set('k', 2).then(() => null, (e) => e);
  full = false;
  ok(refused?.name === 'QuotaExceededError' && (await kv.get('k')) === 1, 'a write the browser refuses fails, and what was kept stays');
  // the autosave of a large project, one of whose writes is refused
  files.store.kv = kv;
  const doc = newProject({ clientId: 'save03', user: 'Asha' }, { name: 'Large' });
  app.ui.attachDoc(doc);
  const [L1, L2] = doc.levels();
  const wall = (y) => doc.addEl({ cat: 'wall', typeId: doc.defaultType('wall').id, a: [0, y], b: [5000, y], baseLevel: L1.id, topLevel: L2.id, loc: 'center' }).id;
  doc.run('Large', () => doc.patchMeta('note', { text: 'x'.repeat(17 << 20) })); // (16 MB of text or more: only change sets after its snapshot)
  await files.autosaveNow();
  let a, b;
  doc.run('Wall A', () => { a = wall(0); });
  full = true;
  const warn = console.warn, toast = app.ui.toast, said = [];
  console.warn = () => {}; // (the autosave says on the console that it failed)
  app.ui.toast = (m, kind) => said.push([m, kind]);
  const quiet = (p) => p.then(() => true, () => false); // (the shell does not wait for an autosave: one that rejects goes unheard)
  const heard = [await quiet(files.autosaveNow())];
  doc.run('Wall A2', () => wall(1000));
  heard.push(await quiet(files.autosaveNow()));
  const going = await files.remember(doc).then(() => true, () => false);
  full = false;
  doc.run('Wall B', () => { b = wall(4000); });
  await files.autosaveNow();
  const back = autosaveJSON(await files.store.load(`autosave:${doc.session}`));
  ok(back.elements[a] && back.elements[b], 'after an autosave whose write was refused, the next one keeps all that was done');
  ok(heard.every(Boolean) && said.length === 1 && /could not keep the autosave of "Large": its storage is full.*Ctrl\+S/.test(said[0][0]),
    `refused twice, the user is told once what to do${said.length ? ` ("${said[0][0].slice(0, 70)}...", ${said.length} time(s))` : ', and was not'}`);
  full = true;
  doc.run('Wall C', () => wall(8000));
  heard.push(await quiet(files.autosaveNow()));
  full = false;
  ok(heard.every(Boolean) && said.length === 2, 'and again when it fails after one was written');
  console.warn = warn; app.ui.toast = toast;
  // another tab goes on with it, and takes this autosave over: from then on it is kept whole again, not as changes to a copy that is gone
  await files.autosaveNow();
  const key = `autosave:${doc.session}`;
  for (const k of [key, `${key}/changes`]) await kv.delete(k);
  await files.listAutosave(key, null);
  let last;
  doc.run('Wall D', () => { last = wall(12000); });
  await files.autosaveNow();
  const anew = await files.store.load(key);
  ok(!!anew?.snapshot && !!autosaveJSON(anew).elements[last] && !files.autosavePending(), 'one whose autosave another tab took over is kept whole at the next edit');
  // a picture that comes in while an autosave looks whether its copy is still there: the picture itself is kept, not only that there is one
  const list = files.autosaves;
  let hash;
  files.autosaves = function () { files.autosaves = list; doc.run('Picture', () => { hash = doc.addAsset('data:image/png;base64,AAAA'); }); return list.call(this); };
  doc.run('Wall E', () => wall(16000));
  await files.autosaveNow();
  await files.autosaveNow();
  files.autosaves = list;
  const pictured = autosaveJSON(await files.store.load(key));
  ok(!!hash && !!pictured.assets?.[hash] && !!pictured.blobs?.[hash], 'a picture added while an autosave of it is being written is in the next one, with its data');
  ok(going, 'Recent projects not kept does not stop what was asked (a new project, another opened)');
  delete globalThis.indexedDB;
}

// ---------------------------------------------------------------- map coordinates
// A terrain imported from a survey without moving it keeps its points where they were surveyed (E 500 km,
// N 5,000 km) when the project is saved as text and opened again, and when its autosave is opened
{
  const { IMPORT_POINTS } = await import('../plugins/civil-terrain/actions.js');
  const { packProject, readProject } = await import('../src/io/projectFile.js');
  const { buildProject } = await import('../src/io/openProject.js');
  const { Doc } = await import('../src/model/doc.js');
  const who = { clientId: 'save05', user: 'Asha' };
  const doc = newProject(who, { name: 'Survey' });
  app.ui.attachDoc(doc);
  const text = ['1 500100 5000100 10.0', '2 500140 5000100 10.5', '3 500100 5000130 11.2', '4 500140 5000130 12.0', '5 500120 5000115 11.0'].join('\n');
  const { id } = IMPORT_POINTS.run({ text, recenter: false }, { doc });
  const pts = JSON.stringify(doc.el(id).points);
  ok(doc.el(id).points[0][1] === 5000100000, `the survey is imported where it was surveyed (${JSON.stringify(doc.el(id).points[0])})`);
  const reopened = new Doc(await readProject(new Blob([await packProject(doc.toJSON(), { text: true })])), who);
  ok(JSON.stringify(reopened.el(id)?.points) === pts, `saved as the project's text and opened again, its points are where they were (${JSON.stringify(reopened.el(id)?.points?.[0])})`);
  const kv = files.store.kv;
  files.store.kv = memoryKV();
  await files.autosaveNow();
  const auto = await files.store.load(`autosave:${doc.session}`);
  const { doc: restored, regen } = await buildProject({ read: () => autosaveJSON(auto), identity: who });
  ok(JSON.stringify(restored.el(id)?.points) === pts && !!regen?.get(id), `and opened from its autosave, they are too, and it is worked out (${JSON.stringify(restored.el(id)?.points?.[0])})`);
  files.store.kv = kv;
}

// ---------------------------------------------------------------- recent
files.store.kv = kv0; // (the browser's own, where Recent projects are kept)
{
  globalThis.indexedDB = fakeIDB();
  const { recentEntries, recentText } = await import('../src/ui/recent.js');
  const recent = async () => Promise.all((await recentEntries(files.store.kv)).map(async (r) => ({ ...r, json: await recentText(files.store.kv, r) })));
  const first = newProject({ clientId: 'save04', user: 'Asha' }, { name: 'Project Name' });
  first.run('Edit', () => first.patchMeta('info', { client: 'First' }));
  await files.remember(first); // (as File > New does with the project it discards)
  const second = newProject({ clientId: 'save05', user: 'Asha' }, { name: 'Project Name' });
  await files.remember(second);
  const two = await recent();
  ok(two.length === 2 && JSON.parse(two[1].json).meta.info.client === 'First', 'two projects of one name are both kept in Recent projects');
  const back = two[1] && await files.loadText(two[1].json, two[1].name); // (opened from Recent projects, and kept again)
  if (back) await files.remember(back);
  const after = await recent();
  ok(after.length === 2 && JSON.parse(after[0].json).meta.info.client === 'First' && after[1].json === two[0].json, 'one opened from there and kept again replaces its own entry, and goes to the top');
  delete globalThis.indexedDB;
}

// ---------------------------------------------------------------- extras
{
  const doc = newProject({ clientId: 'save06', user: 'Asha' }, { name: 'Extras' });
  app.ui.attachDoc(doc);
  let worked = 0, handed = null;
  const offs = [
    projectExtras.register('test-extra', { write: async () => { worked++; return { n: 1 }; }, read: async () => {} }),
    projectFormats.register('test-keeps', { ext: '.keeps', label: 'Keeps extras', write: (_d, _r, { extras }) => { handed = extras; return 'x'; } }),
    projectFormats.register('test-none', { ext: '.none', label: 'Keeps none', extras: false, write: (_d, _r, { extras }) => { handed = extras; return 'x'; } }),
  ];
  const was = projectFile();
  setProjectFile('test-keeps');
  await files.projectData(doc, app.regen);
  ok(worked === 1 && handed?.['test-extra']?.n === 1, 'a format that keeps what plugins keep in a project file is handed it');
  setProjectFile('test-none');
  await files.projectData(doc, app.regen);
  await files.projectText(doc, app.regen);
  ok(worked === 1 && handed && !Object.keys(handed).length, 'one that keeps none (extras: false) is handed none, and it is not worked out');
  setProjectFile(was);
  for (const off of offs) off();
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
