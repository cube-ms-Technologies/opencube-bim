// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Saving files the app makes, and reading a file packed in a ZIP (Open, Import IFC and Load
// Family take a .zip holding the file, as people often send models zipped).
import { app } from '../ctx.js';
import { APP_NAME } from '../ui/brand.js';
import { device } from '../ui/device.js';
import { zipEntries, entryStream } from './projectFile.js';
import { projectFormats } from '../kernel/api.js';
import { storageKey } from '../kernel/namespace.js';

// ---------------------------------------------------------------- the project's file format
// The format Save writes: the files.projectFormat the edition's manifest names ("projectFile"; the open
// edition's is "ifc"). null where it names none.
let chosenFormat: string | null = null;
export const setProjectFile = (id: string | null | undefined) => { chosenFormat = id || null; };
export const projectFile = () => chosenFormat;
/** The format Save writes, as its plugin registered it ({ ext, label, mime, write }); null where the edition names none, or no loaded plugin registers the one it names. */
export const projectFormat = () => (chosenFormat && projectFormats.get(chosenFormat)) || null;

/** True when the app runs inside another page's frame, where file pickers and printing are refused. */
export function framed() {
  try { return window.self !== window.top; } catch { return true; }
}

// ---------------------------------------------------------------- picking a file to open
// Where available (Chrome, Edge) the File System Access picker is used, since its handle lets the
// app re-read the file later (Save, linked models). Some browsers, embedded ones especially, hand
// out a handle and then refuse to read it; there the standard chooser is used from then on.
const FSA_KEY = storageKey('filepicker');
const fsaRefused = () => { try { return localStorage.getItem(FSA_KEY) === 'standard'; } catch { return false; } };
const refuseFSA = () => { try { localStorage.setItem(FSA_KEY, 'standard'); } catch { /* private mode: asked again next time */ } };

function chooser(accept: string) {
  return new Promise<File | null>((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.hidden = true;
    const done = (file: File | null) => { inp.remove(); resolve(file); };
    inp.onchange = () => done(inp.files?.[0] || null);
    inp.oncancel = () => done(null);
    document.body.append(inp); // (some phones say nothing of what is chosen in one that is not in the page)
    inp.click();
  });
}

// The picked file could not be read. A file chooser only opens from a click, so one more click,
// on this dialog's button, opens the standard one.
function chooseAgain(accept: string) {
  return new Promise<PickedFile | null>((resolve) => {
    const h = app.dialogs.h;
    app.dialogs.modal({
      title: 'Choose the file again', width: 440,
      build: (b: HTMLElement) => b.append(
        h('p', {}, `This browser let you pick the file but would not let ${APP_NAME} read it.`),
        h('p', { class: 'note' }, `Choose it once more with the standard file chooser. ${APP_NAME} uses that chooser in this browser from now on.`)),
      buttons: [
        { label: 'Choose File…', primary: true, run: () => { chooser(accept).then((file) => resolve(file ? { file, handle: null } : null)); } },
        { label: 'Cancel', run: () => resolve(null) },
      ],
    });
  });
}

/** Ask for a file to open: { file, handle (null without one) }, or null when cancelled.
 *  types: the File System Access picker's types; accept: the same as an input's accept. A phone or a tablet is asked for
 *  any file: many know no .ifc and would grey out the very files that open here (Open says what a wrong one is). */
export async function pickFileToOpen({ types, accept }: { types: { description?: string, accept: Record<string, string[]> }[], accept: string }): Promise<PickedFile | null> {
  const any = device() !== 'computer';
  if (!any && window.showOpenFilePicker && !framed() && !fsaRefused()) {
    let handle: FileSystemFileHandle;
    try {
      [handle] = await window.showOpenFilePicker({ types });
    } catch (e) {
      if ((e as Error | undefined)?.name === 'AbortError') return null;
      refuseFSA();
      return chooseAgain(accept);
    }
    try {
      return { file: await handle.getFile(), handle };
    } catch {
      refuseFSA();
      return chooseAgain(accept);
    }
  }
  const file = await chooser(any ? '' : accept);
  return file ? { file, handle: null } : null;
}

// The types a download keeps: those of the files the app and its plugins write, none of which a browser runs.
// Any other (text/html, image/svg+xml, an XML type, none at all) is downloaded as plain bytes, so a link to
// the file can never open as a page of this site, whatever a caller or a plugin passes.
const KEPT_TYPES = /^\s*(?:application\/(?:octet-stream|json|pdf|zip|x-step)|text\/(?:plain|csv))\s*(?:;|$)/i;
/** The type a download is given: `type` where it is one of KEPT_TYPES, else application/octet-stream. */
export const downloadType = (type: string) => (KEPT_TYPES.test(type) ? type : 'application/octet-stream');
/** What a download holds: the data, typed by downloadType (a Blob whose own type is not kept is retyped). */
export function downloadBlob(data: BlobPart | Uint8Array, type = 'application/octet-stream'): Blob {
  if (!(data instanceof Blob)) return new Blob([data as BlobPart], { type: downloadType(type) });
  return downloadType(data.type) === data.type ? data : data.slice(0, data.size, 'application/octet-stream');
}

/** Download a file; resolves its name. A type that is not one of KEPT_TYPES is given as application/octet-stream. */
export async function saveFile(name: string, data: BlobPart | Uint8Array, type = 'application/octet-stream') {
  const blob = downloadBlob(data, type);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  return name;
}

// How far a file in a .zip may unpack: to FREE_UNPACKED whatever it packs to, and past that to no more
// than MOST_PACKED times its packed size. The size a ZIP says (up to 4 GB) is the file's own word. An IFC
// file packs 10 to 20 times (each line has its own number; one of long repeated texts made to pack well,
// about 235), so a file that says more is one made to fill the browser's memory, and is not unpacked.
export const FREE_UNPACKED = 256 << 20, MOST_PACKED = 200;
const sized = (n: number) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)} MB`);

/**
 * A picked file as it is, or the first file inside it with one of `exts` when it is a .zip. Only that
 * file is unpacked, to no more than the size the ZIP says it has (src/io/projectFile.ts, zipEntries),
 * and not when that size is more than such a file could pack into (FREE_UNPACKED, MOST_PACKED).
 */
export async function unpack(file: File | null | undefined, exts: readonly string[]) {
  if (!file || !/\.(zip|ifczip)$/i.test(file.name)) return file; // .ifczip: an IFC file in a ZIP
  try {
    const entries = await zipEntries(file);
    const hit = [...entries.values()].find((e) => !e.name.endsWith('/') && exts.some((x) => e.name.toLowerCase().endsWith(x)));
    if (!hit) { app.ui?.toast?.(`${file.name} has no ${exts.join(', ')} file inside.`, 'err'); return null; }
    if (hit.size > FREE_UNPACKED && hit.size > MOST_PACKED * hit.data.size) {
      const why = `says it unpacks from ${sized(hit.data.size)} to ${sized(hit.size)}, more than ${MOST_PACKED} times over, which no model packs into`;
      app.ui?.toast?.(`${file.name} is not opened: its ${hit.name} ${why}.`, 'err');
      return null;
    }
    return new File([await new Response(entryStream(hit)).blob()], hit.name.split('/').pop() || hit.name);
  } catch (e) { app.ui?.toast?.(`${file.name}: ${(e as Error).message}.`, 'err'); return null; }
}

/** A file picked to open, with the File System Access handle it came with (null without one). */
export interface PickedFile { file: File; handle: FileSystemFileHandle | null }
