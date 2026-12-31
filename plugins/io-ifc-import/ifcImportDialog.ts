// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Import IFC (Link & Import > Import IFC, or Open with an .ifc file): one file or several (each
// discipline's model in turn), into a new project or into the open one, with a progress panel, a busy
// cursor and Cancel; each file is one undoable step, and a summary of every file, with why any failed,
// comes at the end. A reference import is read in the background (./ifcBackground.js); a native one is
// made on the page, by the readers the classes register there, as the action io.importIFC makes it.
// Also: an .ifc file opened with Open (an IFC project file opens as the project it carries), and the
// background read of a file whose last open did not finish (./probe.js).
import { app } from '../../src/plugin.js';
import { newProject, type Doc } from '../../src/plugin/model.js';
import { unpack } from '../../src/plugin/io.js';
import { progressPanel, shell } from '../../src/plugin/ui.js';
import { FORMAT } from '../../src/model/doc.js';
import { actions, ActionError } from '../../src/kernel/actions.js';
import { checkIFCText, importIFC, readProjectFile, releaseWebIFC } from './ifcImport.js';
import { importInBackground, phaseLabel } from './ifcBackground.js';
import { markOpening, clearOpening, didNotFinish, probeIFC, probeSettings } from './probe.js';
import type { ImportResult } from './ifcImport.js';

/** How to import the chosen files (askOptions): converted or as a reference, into a new project or the open one. */
interface Choice { mode: 'native' | 'reference'; newProject: boolean }
/** What came of a file: what it made, why it failed, or that it was not read. */
interface FileResult { name: string; res?: ImportResult; error?: string; cancelled?: boolean }
/** The dialog a dialog's buttons close (app.dialogs.modal). */
interface ModalApi { close(): void }

export const IFC_ACCEPT = '.ifc,.ifczip,.zip';

function pickFiles(multiple = true) {
  return new Promise<File[]>((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = IFC_ACCEPT;
    inp.multiple = multiple;
    inp.onchange = () => resolve([...(inp.files || [])]);
    inp.click();
  });
}

const MBs = (n: number) => `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)} MB`;
const fmtTime = (ms: number) => (ms < 1000 ? `${Math.max(1, Math.round(ms))} ms` : `${(ms / 1000).toFixed(1)} s`);
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/** The IFC file to read: the file itself, or the .ifc inside a .zip or .ifczip. Other files are
 *  read when they start like an IFC file (STEP), whatever their name. -> { file } or { error } */
export async function ifcOf(file: File): Promise<{ file: File; error?: undefined } | { error: string; file?: undefined }> {
  if (/\.(zip|ifczip)$/i.test(file.name)) {
    const inner = await unpack(file, ['.ifc']);
    return inner ? { file: inner } : { error: `${file.name} has no .ifc file inside.` };
  }
  if (/\.ifc$/i.test(file.name)) return { file };
  if (/\.ifcxml$/i.test(file.name)) return { error: `${file.name} is IFC-XML, which is not read here. Export the model as .ifc (STEP) instead.` };
  let head = '';
  try { head = await file.slice(0, 64).text(); } catch { /* unreadable */ }
  if (/^\s*ISO-10303-21/.test(head)) return { file };
  return { error: `${file.name} is not an IFC file (.ifc, .ifczip, or a .zip with an .ifc inside).` };
}

/** Why a file failed, in words that say what to do. */
export function failureText(msg = '') {
  if (/memory|allocation failed|out of bounds|Aborted\(OOM\)|Invalid array length/i.test(msg)) {
    return `The browser ran out of memory reading this file (${msg}). Close other tabs that have large models open and try again, import the file into a project of its own, or ask for the model split by storey or zone.`;
  }
  if (/dynamically imported module|importing a module script failed|fetching of the wasm|^(failed to fetch|load failed|networkerror)/i.test(msg)) {
    return 'A part of the app did not arrive. Check the connection and try again, or load the page again.';
  }
  return msg || 'The file could not be read.';
}

const LABELS: { [kind: string]: string } = { level: 'Storeys', grid: 'Grids', wall: 'Walls', door: 'Doors', window: 'Windows', opening: 'Wall openings', floor: 'Slabs', roof: 'Roofs', stair: 'Stairs', column: 'Columns', beam: 'Beams', footing: 'Footings', room: 'Rooms', generic: 'Generic objects (imported geometry)',
  duct: 'Ducts', pipe: 'Pipes', cableTray: 'Cable trays', conduit: 'Conduits', airTerminal: 'Air terminals', mechEquip: 'Mechanical equipment', plumbFixture: 'Sanitary fixtures',
  sprinkler: 'Sprinklers', lightFixture: 'Light fixtures', elecFixture: 'Electrical outlets', elecEquip: 'Electrical equipment' };
const elementCount = (res: ImportResult) => Object.entries(res?.created || {}).filter(([k]) => !k.startsWith('type:') && k !== 'level').reduce((s, [, v]) => s + v, 0);

/** Ask how to import the chosen files. -> { mode, newProject } or null */
function askOptions(files: File[]) {
  const h = app.dialogs.h;
  // Files already imported into this project: the next discipline goes into it too, by default
  // (a new project in its place would leave the earlier ones only in the browser's recent list).
  let imported = false;
  for (const e of app.doc?.elements() || []) if (e.ifcGuid) { imported = true; break; }
  return new Promise<Choice | null>((resolve) => {
    let modeRef: HTMLInputElement, intoCurrent: HTMLInputElement;
    app.dialogs.modal({
      title: files.length > 1 ? `Import IFC: ${files.length} files` : `Import IFC: ${files[0].name}`, width: 540,
      build: (b: HTMLElement) => {
        b.innerHTML = '';
        const radio = (name: string, checked: boolean, label: string, disabled = false): [HTMLInputElement, HTMLLabelElement] => {
          const r = h('input', { type: 'radio', name, disabled });
          r.checked = checked;
          return [r, h('label', { style: 'width:auto;display:flex;gap:6px;align-items:flex-start' }, r, h('span', {}, label))];
        };
        const [, l1] = radio('ifc-mode', true, 'Convert to native elements (walls, doors, windows, slabs, roofs, stairs, columns, beams, footings, rooms, grids, storeys, ducts, pipes, cable trays, fixtures). Everything else becomes generic imported geometry.');
        const [n2, l2] = radio('ifc-mode', false, 'Reference only (everything as generic geometry, plus storeys and grids), read in the background.');
        const [, l3] = radio('ifc-target', !(app.doc && imported), files.length > 1 ? 'Open as a new project (every chosen file goes into it)' : 'Open as a new project');
        const [p2, l4] = radio('ifc-target', !!(app.doc && imported), `Import into the current project${app.doc ? ` (${app.doc.info.name})` : ''}`, !app.doc);
        modeRef = n2; intoCurrent = p2;
        const total = files.reduce((s, f) => s + f.size, 0);
        const list = h('div', { class: 'pg-list', style: 'margin:0 0 10px' });
        for (const f of files) list.append(h('div', { class: 'pg-row' }, h('span', { class: 'pg-name', title: f.name }, f.name), h('span', { class: 'pg-st' }, MBs(f.size))));
        b.append(
          list,
          h('div', { class: 'row', style: 'flex-direction:column;align-items:stretch;gap:6px' }, l1, l2),
          h('div', { class: 'row', style: 'flex-direction:column;align-items:stretch;gap:6px;margin-top:8px' }, l3, l4),
          h('div', { class: 'note' }, `Files are read one after another (${MBs(total)} in all). A reference import is read in the background: the page stays usable and Cancel stops it at any time. Converting to native elements keeps the page busy while each file is converted; Cancel stops before the next file. IFC storeys become storeys here (matched by elevation when importing into a project). Each file is one undoable step.`),
        );
      },
      buttons: [
        { label: 'Import', primary: true, run: () => resolve({ mode: modeRef.checked ? 'reference' : 'native', newProject: !intoCurrent.checked }) },
        { label: 'Cancel', run: () => resolve(null) },
      ],
      onClose: () => resolve(null),
    });
  });
}

// A native import of one file on the page, after the background read of a file whose last open did not
// finish. The file's bytes go to the import as they are, once whatever may refuse the action io.importIFC
// (./actions.js) has let it run: through the action they would be base64, a copy of the file as text and
// another decoded from it, which a large file does not fit in memory for. Done or failed, the page lets web-ifc
// go (its memory grew to the file's size and does not shrink), to load it again for the next file. -> the
// import's result, or null (not read).
export async function importOnPage(file: File, doc: Doc, { mode, say }: { mode: 'native' | 'reference'; say: (phase: string) => void }): Promise<ImportResult | null> {
  say('read');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!(await readyToRead(file, bytes))) return null;
  say('convert');
  await tick(50); // (the panel says so before the page is busy)
  try {
    const refused = actions.why('io.importIFC', { mode }, { doc });
    if (refused) {
      app.bus?.emit('actionRefused', { id: 'io.importIFC', input: { mode }, reason: refused });
      throw new ActionError(refused, 'refused', 'io.importIFC');
    }
    return await importIFC(bytes, doc, { mode });
  } finally { clearOpening(); releaseWebIFC(); }
}

/** Import IFC files (or the IFC in a .zip or .ifczip); Open passes the file it already picked. */
export async function importIFCDialog(given?: File | File[]) {
  const files = given ? (Array.isArray(given) ? given : [given]) : await pickFiles();
  if (!files?.length) return;
  const choice = await askOptions(files);
  if (!choice) return;
  if (choice.newProject && app.files?.confirmDiscard && !(await app.files.confirmDiscard())) return;
  const names = files.map((f) => f.name);
  const panel = progressPanel({
    title: files.length > 1 ? `Importing ${files.length} IFC files` : `Importing ${files[0].name}`, items: names as never[], // (src/ui/busy.js is not type-checked yet: TypeScript reads its items as a list of nothing)
    note: 'Cancel stops the file being read; files already imported stay in the project.',
  });
  const results: FileResult[] = [];
  let doc = choice.newProject ? null : app.doc;
  let attached = !choice.newProject;
  const t0 = Date.now();
  for (let i = 0; i < files.length; i++) {
    const name = names[i];
    if (panel.signal.aborted) { panel.item(i, 'Cancelled'); results.push({ name, cancelled: true }); continue; }
    panel.item(i, 'Reading', 'pg-run');
    const say = (phase: string, done = 0, total = 0) => { panel.set(`${name}: ${phaseLabel(phase)}`, done, total); panel.item(i, phaseLabel(phase), 'pg-run'); };
    say('read');
    const ti = Date.now();
    try {
      const src = await ifcOf(files[i]);
      if (!src.file) throw new Error(src.error || 'The file could not be read.');
      const file = src.file;
      if (!doc) doc = newProject(app.identity, { name: name.replace(/\.(ifc|ifczip|zip)$/i, ''), levels: [] });
      const res = choice.mode === 'reference'
        ? await importInBackground(file, doc, { signal: panel.signal, onProgress: (p) => say(p.phase, p.done, p.total) })
        : await importOnPage(file, doc, { mode: choice.mode, say });
      if (!res) { panel.item(i, 'Not read'); results.push({ name, cancelled: true }); continue; }
      res.ms = Date.now() - ti;
      if (!attached) {
        doc.undoStack = []; doc.redoStack = [];
        if (app.files) { app.files.handle = null; app.files.savedName = null; }
        shell().attachDoc(doc, { fresh: true });
        attached = true;
      }
      panel.item(i, `Done: ${elementCount(res).toLocaleString()} elements, ${fmtTime(res.ms)}`, 'pg-ok');
      results.push({ name, res });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') { panel.item(i, 'Cancelled'); results.push({ name, cancelled: true }); continue; }
      console.error(err);
      panel.item(i, 'Failed', 'pg-err');
      results.push({ name, error: failureText((err as Error)?.message || String(err)) });
    }
  }
  panel.close();
  const ok = results.filter((r) => r.res);
  if (ok.length) for (const c of shell().controllers?.values() || []) c.zoomToFit?.();
  const failed = results.filter((r) => r.error).length, cancelled = results.filter((r) => r.cancelled).length;
  shell().setPrompt(`Imported ${ok.length} of ${files.length} IFC file${files.length === 1 ? '' : 's'} in ${fmtTime(Date.now() - t0)}${failed ? `; ${failed} failed` : ''}${cancelled ? `; ${cancelled} not read` : ''}.`);
  showSummary(results);
}

function showSummary(results: FileResult[]) {
  const h = app.dialogs.h;
  app.dialogs.modal({
    title: results.length > 1 ? `IFC import: ${results.length} files` : `IFC import: ${results[0].name}`, width: 560,
    build: (b: HTMLElement) => {
      b.innerHTML = '';
      for (const r of results) {
        const box = h('div', { class: 'ifc-sum', style: 'margin-bottom:12px' });
        if (results.length > 1) box.append(h('div', { style: 'font-weight:600;margin-bottom:4px' }, r.name));
        if (r.cancelled) { box.append(h('div', { class: 'note' }, 'Not read: nothing from this file was added.')); b.append(box); continue; }
        if (r.error) { box.append(h('div', { style: 'color:var(--danger)' }, `Not imported. ${r.error}`)); b.append(box); continue; }
        const res = r.res;
        if (!res) continue;
        const types = Object.entries(res.created).filter(([k]) => k.startsWith('type:')).reduce((s, [, v]) => s + v, 0);
        box.append(h('div', { class: 'note' }, [res.schema || 'IFC', res.ms != null && fmtTime(res.ms), `${types} new types`].filter(Boolean).join(' · ')));
        const tbl = h('table', { class: 'grid' }, h('tr', {}, h('th', {}, 'Created'), h('th', {}, 'Count')));
        for (const [k, v] of Object.entries(res.created)) if (!k.startsWith('type:')) tbl.append(h('tr', {}, h('td', {}, LABELS[k] || k), h('td', {}, v.toLocaleString())));
        box.append(tbl);
        if (res.warnings.length) {
          box.append(h('div', { class: 'note', style: 'margin-top:6px' }, `${res.warnings.length} warning(s):`));
          const ul = h('ul', { style: 'max-height:120px;overflow:auto;margin:4px 0;padding-left:18px;color:var(--muted)' });
          for (const w of res.warnings) ul.append(h('li', {}, w));
          box.append(ul);
        }
        b.append(box);
      }
    },
    buttons: [{ label: 'Close', primary: true }],
  });
}

// ------------------------------------------------------------------ an .ifc file opened with Open
/**
 * An .ifc (or .ifczip) file opened with Open: an IFC project file opens as the project it carries (what
 * another tool added to it is read from its geometry, as an import is); any other IFC file goes to the
 * Import IFC dialog, or, with asks: false (a file opened to look at, on a phone), straight into a project
 * of its own. The page lets web-ifc go once it has read the file (as importOnPage does).
 */
export async function openIFCFile(given?: File | null, handle: FileSystemFileHandle | null = null, { asks = true }: { asks?: boolean } = {}) {
  const file = await unpack(given instanceof Blob ? given : (await pickFiles(false))[0], ['.ifc']);
  if (!file) return;
  let project: Awaited<ReturnType<typeof readProjectFile>> = null, bytes: Uint8Array | null;
  try { bytes = new Uint8Array(await file.arrayBuffer()); } catch (e) { shell().toast(`Could not read the file: ${(e as Error).message}`, 'err'); return; }
  if (!asks) markOpening(file); else if (!(await readyToRead(file, bytes))) return;
  try {
    shell().setPrompt(`Reading ${file.name}…`);
    project = await readProjectFile(bytes);
  } catch (err) {
    clearOpening();
    releaseWebIFC();
    shell().toast(`Could not open ${file.name}: ${failureText((err as Error).message)}`, 'err');
    return;
  }
  if (!project) { clearOpening(); releaseWebIFC(); bytes = null; await (asks ? importIFCDialog(file) : openToLook(file)); return; }
  try {
    if (app.files?.confirmDiscard && !(await app.files.confirmDiscard())) return;
    // (a project file is one by its own mark, openCUBE_Project: its data is this app's project, whatever
    // format id the version that wrote it put in the data)
    project.json.format = FORMAT;
    // what another program added is read before the project is shown: a file whose additions cannot be read
    // (more than can be built, say) is not opened, and the open project stays as it was, rather than opened
    // without them, to be saved back to the file without them
    let n = 0;
    const foreign = project.foreign;
    const prepare = foreign.size ? async (doc: Doc) => {
      const res = await importIFC(bytes as Uint8Array, doc, { only: foreign });
      doc.undoStack = []; doc.redoStack = [];
      n = Object.entries(res.created).filter(([k]) => !k.startsWith('type:') && k !== 'level').reduce((t, [, v]) => t + v, 0);
    } : undefined;
    const doc = await app.files.loadProject(project, file.name, file === given ? handle : null, { prepare });
    if (doc && n) shell().toast(`${n} element${n === 1 ? '' : 's'} another program added to the file ${n === 1 ? 'was' : 'were'} read from ${n === 1 ? 'its' : 'their'} geometry.`);
  } finally { clearOpening(); releaseWebIFC(); }
}

/**
 * An IFC file opened to look at: into a project of its own with nothing to choose, and a summary only where it
 * failed. Always as native elements: they have their types, sizes and kinds, to read and to hide by, and of a file
 * of 17.7 MB they took less time (11 s against 15 s, on a processor slowed four times) and less memory (117 MB
 * against 181 MB) than the reference import. One that did not finish the last time is read again without a question:
 * the viewer says so before it is asked to (src/ui/mobile/open.js).
 */
async function openToLook(file: File) {
  const panel = progressPanel({ title: `Opening ${file.name}`, note: 'A large file can take a minute, and the screen may stand still while it is read.' });
  const say = (phase: string) => panel.set(phaseLabel(phase));
  try {
    const doc = newProject(app.identity, { name: file.name.replace(/\.(ifc|ifczip|zip)$/i, ''), levels: [] });
    const res = await importOnPage(file, doc, { mode: 'native', say });
    if (!res || panel.signal.aborted) return;
    doc.undoStack = []; doc.redoStack = [];
    app.files.handle = null; app.files.savedName = null;
    shell().attachDoc(doc, { fresh: true });
    for (const c of shell().controllers.values()) c.zoomToFit?.();
  } catch (e) {
    console.error(e);
    showSummary([{ name: file.name, error: failureText((e as Error)?.message || String(e)) }]);
  } finally { panel.close(); }
}

/**
 * Before a file is read on the page (./probe.js): one whose last open did not finish (the page may have
 * stopped responding) can be read in the background first. Marks the file, and says whether to go on;
 * false when the user declined, stopped it, or the background read found the file could not be read
 * (said in a toast).
 */
export async function readyToRead(file: File, bytes: Uint8Array) {
  let wellFormed = true;
  try { checkIFCText(bytes); } catch { wellFormed = false; } // (refused as it is read, in a moment, as before)
  if (!wellFormed || !didNotFinish(file)) { markOpening(file); return true; }
  const h = app.dialogs.h;
  const limit = probeSettings.limit(bytes.byteLength);
  const mins = Math.max(1, Math.round(limit / 60e3));
  const choice = await new Promise<'background' | 'usual' | null>((resolve) => {
    app.dialogs.modal({
      title: `Open ${file.name}`, width: 520,
      build: (b: HTMLElement) => b.append(
        h('p', {}, 'The last time this file was opened, it did not finish: the page may have stopped responding.'),
        h('p', {}, `Open it in the background? This takes longer: the file is first read away from the page, which keeps responding, and is opened only when that finishes. If it has not finished in ${mins} minute${mins === 1 ? '' : 's'}, opening stops and nothing is changed.`)),
      buttons: [
        { label: 'Open in Background', primary: true, run: () => resolve('background') },
        { label: 'Open as Usual', run: () => resolve('usual') },
        { label: 'Cancel', run: () => resolve(null) },
      ],
      onClose: () => resolve(null),
    });
  });
  if (!choice) return false;
  if (choice === 'usual') { markOpening(file); return true; }
  const run = probeIFC(bytes, { limit });
  let shown = null as ModalApi | null;
  app.dialogs.modal({
    title: `Reading ${file.name} in the background`, width: 460,
    build: (b: HTMLElement, api: ModalApi) => {
      shown = api;
      const t0 = Date.now();
      const line = h('p', {}, 'Reading the file…');
      b.append(line, h('p', { class: 'note' }, 'You can go on working. The file opens when it has been read.'));
      const timer = setInterval(() => { if (!line.isConnected) { clearInterval(timer); return; } line.textContent = `Reading the file… ${Math.round((Date.now() - t0) / 1000)} s`; }, 1000);
    },
    buttons: [{ label: 'Stop', run: () => run.stop() }],
    onClose: () => run.stop(),
  });
  try {
    const { ms } = await run.done;
    shown?.close();
    shell().setPrompt(`${file.name} was read in the background in ${fmtTime(ms)}. Opening it…`);
    markOpening(file);
    return true;
  } catch (e) {
    shown?.close();
    if ((e as { stopped?: boolean }).stopped) { shell().setPrompt(`Stopped reading ${file.name}.`); return false; }
    clearOpening();
    shell().toast(`${file.name} could not be opened: ${(e as Error).message}.`, 'err');
    return false;
  }
}
