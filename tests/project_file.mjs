// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Project files of large projects (src/io/projectFile.js): plain JSON as always, made a record at a
// time; a project with a lot of imported geometry is a ZIP of project.json + geometry.bin that reads back
// as the same plain records, opened whole under a .zip name too, its project.json alone refused; adopting
// records made elsewhere; the autosave of a large project, which writes change sets after its snapshot
// (src/ui/files.js) and is restored to the same records; and Save in a project format that writes bytes,
// which says how large the file is.
// Run:  node tests/project_file.mjs
import './harness.mjs';

const { Doc } = await import('../src/model/doc.js');
const { same } = await import('../src/kernel/changes.js');
const { newProject } = await import('../src/model/template.js');
const { buildSampleProject } = await import('../plugins/sample-project/sample.js');
const { packProject, readProject, projectParts, isZipFile, zipEntries, entryStream, crc32, ZIP_JSON, ZIP_BIN, ZIP_FROM, zip } = await import('../src/io/projectFile.js');

// A ZIP's stored entries read from the start of the file, local header after local header, as a
// streaming reader reads them (not from the central directory, as the app does): [{ name, bytes }].
async function storedEntries(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer()), dv = new DataView(buf.buffer);
  const out = [];
  for (let p = 0; p + 30 <= buf.length && dv.getUint32(p, true) === 0x04034b50;) {
    const method = dv.getUint16(p + 8, true), csize = dv.getUint32(p + 18, true), nl = dv.getUint16(p + 26, true), xl = dv.getUint16(p + 28, true);
    const name = new TextDecoder().decode(buf.subarray(p + 30, p + 30 + nl));
    const start = p + 30 + nl + xl;
    if (method === 0) out.push({ name, bytes: buf.subarray(start, start + csize) });
    p = start + csize;
  }
  return out;
}

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const who = { clientId: 'pf0001', user: 'File Test' };

// ---------------------------------------------------------------- records made elsewhere
{
  const d = newProject(who, { name: 'T' });
  const n = d.undoStack.length;
  const rec = { id: 'given1', cat: 'generic', mesh: { pos: [0, 0, 0, 1, 0, 0, 0, 1, 0] }, place: { t: [5, 5, 0], r: 0 } };
  d.run('Adopt', () => d.adopt('elements', rec));
  ok(d.el('given1') === rec && d.undoStack.length === n + 1, 'a record made elsewhere is adopted as it is (not copied), in one undoable step');
  ok(d.undo() === 'Adopt' && !d.el('given1') && d.redo() === 'Adopt' && same(d.el('given1'), rec), 'and is undone and redone');
  const e0 = d.epoch;
  d.run('Edit', () => d.patchMeta('project.settings', { note: 'x' }));
  d.markSaved(e0);
  ok(d.dirty, 'saved at an earlier epoch, an edit made while the file was written stays unsaved');
  ok(d.approxBytes() > 1000, `the records' size can be told without making them text (${d.approxBytes()} bytes)`);
}

// ---------------------------------------------------------------- plain projects stay plain JSON
{
  const doc = buildSampleProject(who);
  const json = doc.toJSON();
  const blob = await packProject(json);
  ok(!(await isZipFile(blob)), 'a project without a lot of imported geometry is saved as plain JSON, as before');
  const text = await blob.text();
  ok(text === JSON.stringify(json), 'the same text the app always wrote, made a record at a time');
  ok((await packProject(json, { text: true })) === text, 'and handed back as text when asked, where it is small');
  const back = await readProject(blob);
  ok(same(back.elements, json.elements) && same(back.meta, json.meta), 'and reads back');
}

// ---------------------------------------------------------------- projects with a lot of geometry are a ZIP
function geometryProject() {
  const doc = newProject(who, { name: 'Geometry' });
  doc.run('Meshes', () => {
    for (let i = 0; i < 300; i++) {
      const n = 9 * (400 + (i % 7) * 50);
      const pos = new Array(n);
      for (let k = 0; k < n; k++) pos[k] = Math.round(((i * 1000 + k) * 0.37 - 5000) * 100) / 100;
      doc.addEl({ cat: 'generic', name: `m${i}`, mesh: { pos }, place: { t: [i * 10, 0, 0], r: 0 }, props: { 'Pset.Name': `Element ${i}` } });
    }
    doc.addEl({ cat: 'generic', name: 'small', mesh: { pos: [0, 0, 0, 1, 0, 0, 0, 1, 0] }, place: { t: [0, 0, 0], r: 0 } });
  });
  return doc;
}
async function roundTrip(compress) {
  const doc = geometryProject();
  const json = doc.toJSON();
  let calls = 0;
  const blob = await packProject(json, { compress, onProgress: () => { calls++; } });
  ok(await isZipFile(blob), `with ${ZIP_FROM.toLocaleString('en')} numbers or more in long lists the file is a ZIP (${(blob.size / 1024).toFixed(0)} KB${compress ? ', deflated' : ', stored'})`);
  ok(calls > 0, 'it says how far it has got while it writes');
  const entries = await zipEntries(blob);
  ok(entries.has(ZIP_JSON) && entries.has(ZIP_BIN) && (compress || entries.get(ZIP_BIN).method === 0), 'of project.json and geometry.bin');
  if (!compress) {
    const zipped = await storedEntries(blob);
    const text = new TextDecoder().decode(zipped.find((f) => f.name === ZIP_JSON)?.bytes);
    ok(zipped.some((f) => f.name === ZIP_BIN) && JSON.parse(text).geometry, 'a standard ZIP reader opens it too (stored entries, read from their local headers)');
  }
  const back = new Doc(await readProject(blob), who);
  let exact = 0;
  for (const el of doc.elements()) { const b = back.el(el.id); if (b && same(el, b) && (!el.mesh || Array.isArray(b.mesh.pos))) exact++; }
  ok(exact === doc.c.elements.size, `every record reads back exactly, its meshes as plain lists of numbers (${exact}/${doc.c.elements.size})`);
  return blob;
}
await roundTrip(false);
const zipped = await roundTrip(true);

// files written by builds that kept imported meshes as Float32Arrays read back as plain lists, to a hundredth of a millimetre
{
  const f32 = new Float32Array([1234.56, 0.01, 99999.99, 3.3, 4.4, 5.5, 6.6, 7.7, 8.8]);
  const project = { format: 'opencube-bim', version: 1, elements: { g1: { id: 'g1', cat: 'generic', mesh: { pos: { $bin: 0, type: 'f32', offset: 0, length: 9 } }, place: { t: [0, 0, 0], r: 0 } } }, geometry: { entry: ZIP_BIN, bytes: 36, arrays: 1 } };
  const blob = await zip([{ name: ZIP_JSON, blob: new Blob([JSON.stringify(project)]) }, { name: ZIP_BIN, blob: new Blob([new Uint8Array(f32.buffer)]) }]);
  const json = await readProject(blob);
  ok(Array.isArray(json.elements.g1.mesh.pos) && json.elements.g1.mesh.pos[0] === 1234.56 && json.elements.g1.mesh.pos[2] === 99999.99 && !('geometry' in json), 'a file with Float32 geometry (an earlier compact save) opens, its numbers plain again');
}

// a damaged file says so
{
  const cut = zipped.slice(0, zipped.size - 30);
  let msg = '';
  try { await readProject(cut); } catch (e) { msg = e.message; }
  ok(/damaged|incomplete/.test(msg), `a damaged file is reported as damaged ("${msg}")`);
  let msg2 = '';
  try { await readProject(new Blob(['{ not json'])); } catch (e) { msg2 = e.message; }
  ok(/not an? .* project/.test(msg2), `a file that is not JSON says so ("${msg2}")`);
}

// a compact file under a .zip name (as a copy sent with a report is) opens whole; its project.json alone is refused
{
  const { app } = await import('../src/ctx.js');
  const { fileOpeners } = await import('../src/kernel/api.js');
  const { Regen } = await import('../src/geometry/regen.js');
  const { files } = await import('../src/ui/files.js');
  const ui0 = app.ui, doc0 = app.doc, regen0 = app.regen, remember0 = files.remember;
  const said = [];
  app.ui = { toast: (m) => said.push(m), setPrompt() {}, updateTitle() {}, attachDoc(d) { app.doc = d; app.regen = new Regen(d); } };
  app.doc = null;
  files.remember = async () => {};
  // an edition whose own files are the project's JSON opens them through files.openProjectJSON: its opener where the
  // edition the test runs in has one, else one made here for the test (and taken out after)
  const off = fileOpeners.has('.json') ? () => {} : fileOpeners.register('.json', { label: 'Project data', open: (f, h) => files.openProjectJSON(f, h) });
  // (one just large enough to be compact, which opens without a progress panel)
  const doc = newProject(who, { name: 'Report' });
  doc.run('Meshes', () => { for (let i = 0; i < 240; i++) doc.addEl({ cat: 'generic', name: `m${i}`, mesh: { pos: Array.from({ length: 9 * 486 }, (_, k) => Math.round(((i * 1000 + k) * 0.37 - 5000) * 100) / 100) }, place: { t: [i * 10, 0, 0], r: 0 } }); });
  const packed = await packProject(doc.toJSON());
  await files.openFile(new File([packed], 'Report-model.zip'));
  const opened = app.doc ? [...app.doc.elements()].filter((e) => e.mesh) : [];
  ok(await isZipFile(packed) && opened.length === 240 && opened.every((e) => Array.isArray(e.mesh.pos)), `a compact file named .zip opens whole: every mesh a list of numbers (${opened.filter((e) => Array.isArray(e.mesh.pos)).length} of ${opened.length})${said.length ? `; said: ${said.join(' | ')}` : ''}`);
  off();
  let msg = '';
  try { await readProject(await new Response(entryStream((await zipEntries(packed)).get(ZIP_JSON))).blob()); } catch (e) { msg = e.message; }
  ok(/whole file/.test(msg), `its project.json alone is refused, not read with its geometry missing ("${msg}")`);
  app.ui = ui0; app.doc = doc0; app.regen = regen0; files.remember = remember0;
}

// slices: the JSON is built in parts, with pauses
{
  const doc = buildSampleProject(who);
  let calls = 0;
  const { parts, records } = await projectParts(doc.toJSON(), { sliceMs: 0, onProgress: () => { calls++; } });
  ok(calls > 10 && parts.length >= 1 && records >= doc.c.elements.size, `the JSON is made a slice at a time (${calls} pauses for ${records} records)`);
}
ok(crc32(new TextEncoder().encode('The quick brown fox jumps over the lazy dog')) === 0x414fa339, 'CRC-32 matches the ZIP standard');

// ---------------------------------------------------------------- the autosave of a large project
{
  const { app } = await import('../src/ctx.js');
  const { memoryKV } = await import('../src/kernel/store.js');
  const { files, autosaveJSON } = await import('../src/ui/files.js');
  const kv0 = files.store.kv, ui0 = app.ui, doc0 = app.doc;
  files.store.kv = memoryKV();
  app.ui = { toast() {}, setPrompt() {}, updateTitle() {}, attachDoc() {} };
  // a project of more than 16 MB of text: after its snapshot, only change sets are written
  const doc = newProject(who, { name: 'Large' });
  doc.run('Import', () => {
    for (let i = 0; i < 40; i++) doc.addEl({ cat: 'generic', name: `g${i}`, mesh: { pos: Array.from({ length: 80000 }, (_, k) => Math.round(k * 1.37 * 100) / 100) }, place: { t: [i * 1000, 0, 0], r: 0 } });
  });
  app.doc = doc;
  await files.autosaveNow();
  const key = `autosave:${doc.session}`;
  const first = await files.store.load(key);
  const wall = doc.byCat('generic')[3];
  doc.run('Rename', () => doc.setEl(wall.id, { name: 'renamed' }));
  doc.run('Add', () => doc.addEl({ cat: 'generic', name: 'late', mesh: { pos: [0, 0, 0, 1, 0, 0, 0, 1, 0] }, place: { t: [0, 0, 0], r: 0 } }));
  doc.run('Remove', () => doc.delEl(doc.byCat('generic')[5].id));
  doc.undo(); doc.redo();
  await files.autosaveNow();
  const later = await files.store.load(key);
  ok(first.snapshot === later.snapshot && later.changes.length === 5, `after its snapshot only the change sets are written (${later.changes.length} change sets, the snapshot as it was)`);
  const back = new Doc(autosaveJSON(later), who);
  const same2 = [...doc.c.elements.keys()].every((id) => same(back.el(id), doc.el(id))) && back.c.elements.size === doc.c.elements.size;
  ok(same2 && back.el(wall.id).name === 'renamed', 'restored, the snapshot with its change sets is the project as it was last');
  // too many change sets: a new snapshot
  for (let i = 0; i < 210; i++) doc.run(`Edit ${i}`, () => doc.setEl(wall.id, { name: `n${i}` }));
  await files.autosaveNow();
  const fresh = await files.store.load(key);
  ok(fresh.snapshot !== first.snapshot && !fresh.changes.length && JSON.parse(fresh.snapshot).elements[wall.id].name === 'n209', 'past 200 change sets a new snapshot is written in their place');
  files.store.kv = kv0; app.ui = ui0; app.doc = doc0;
}

// ---------------------------------------------------------------- Save in a format that writes bytes
{
  const { app } = await import('../src/ctx.js');
  const { memoryKV } = await import('../src/kernel/store.js');
  const { files } = await import('../src/ui/files.js');
  const { projectFormats } = await import('../src/kernel/api.js');
  const { projectFile, setProjectFile } = await import('../src/io/save.js');
  const { Regen } = await import('../src/geometry/regen.js');
  const kv0 = files.store.kv, ui0 = app.ui, doc0 = app.doc, regen0 = app.regen, format0 = projectFile();
  files.store.kv = memoryKV();
  let said = '';
  app.ui = { toast() {}, setPrompt(t) { said = t; }, updateTitle() {}, attachDoc() {} };
  // a plugin's project format whose file is its bytes (files.projectFormat: text, bytes or a Blob)
  const bytes = new Uint8Array(3 * 1024).fill(7);
  const drop = projectFormats.register('bytes-test', { ext: '.bin', label: 'Bytes', write: () => bytes });
  setProjectFile('bytes-test');
  const doc = newProject(who, { name: 'Bytes' });
  app.doc = doc; app.regen = new Regen(doc);
  const written = [];
  const handle = { name: 'Bytes.bin', createWritable: async () => ({ write: async (d) => { written.push(d); }, close: async () => {}, abort: async () => {} }) };
  await files.writeProject(doc, { handle, name: 'Bytes.bin', fmt: files.saveFormat(), epoch: doc.epoch, t0: performance.now() });
  ok(written[0] === bytes, 'Save writes the bytes the format gives');
  ok(said === 'Saved Bytes.bin (3 KB).', `and says how large the file is (${said})`);
  drop(); setProjectFile(format0);
  files.store.kv = kv0; app.ui = ui0; app.doc = doc0; app.regen = regen0;
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
