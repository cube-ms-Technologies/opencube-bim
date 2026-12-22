// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// PDF reading for Import PDF: pdf.js (Mozilla, Apache 2.0; vendor/pdfjs, its legacy build) loaded on
// first use, the project's PDF files and their open documents.
//
// A project keeps each imported PDF once, as a record in the 'files' collection:
//   { id, kind: 'pdf', name, size, data (the file, base64) }
// PDF elements (cat 'pdf') point at one by fileId and pick a page. The record never changes after
// import, so moving or restyling a PDF never copies the file.
                                                       
                                                             
                                                                                                   

/** A page's viewport in pdf.js: its size, and the matrix from the page's user space to it. */
                                         
/** A page of an open document. */
                                     
/** An open document. */
                                             
/** pdf.js itself: vendor/pdfjs/pdf.min.mjs, as loadPdfjs loads it (its declarations: pdfjs-dist's, beside it). */
                                    
/** What reading a project's PDF files needs of its document: the 'files' collection. */
                                                                                                     
/** Node's Buffer, where there is no window (the tests): the part of it used here. */
                                                                                                                                               

const BASE = new URL('../../vendor/pdfjs/', import.meta.url);
let libP                           = null;

/** pdf.js itself, loaded once. */
export function loadPdfjs()                    {
  libP ||= import(new URL('pdf.min.mjs', BASE).href).then((lib          ) => {
    lib.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', BASE).href;
    return lib;
  }).catch((e) => { libP = null; throw e; });
  return libP;
}

// fonts the PDF names but does not carry, character maps for Asian text, the decoders of JPEG 2000 and JBIG2
// pictures (scanned drawings) and of colour profiles (WebAssembly, with JavaScript where that cannot run), and
// the CMYK profile pictures in print colours are shown with. pdf.js 5 and later run no code made from a file.
const docOptions = () => {
  const local = BASE.protocol === 'file:';
  const dir = (d        ) => (local ? decodeURIComponent(new URL(d, BASE).pathname).replace(/^\/([a-z]:)/i, '$1') : new URL(d, BASE).href);
  return { standardFontDataUrl: dir('standard_fonts/'), cMapUrl: dir('cmaps/'), cMapPacked: true, wasmUrl: dir('wasm/'), iccUrl: dir('iccs/') };
};

/** Let go of what pdf.js opened for a document (its worker's copy of the file); a second time does nothing. */
export function release(pdf                                  ) {
  pdf?.loadingTask.destroy().catch(() => {});
}

/** Open PDF bytes (a copy is handed to pdf.js, which takes ownership of what it is given). */
export async function openBytes(bytes                          , password         ) {
  const lib = await loadPdfjs();
  const task = lib.getDocument({ data: new Uint8Array(bytes), ...docOptions(), ...(password ? { password } : {}) });
  return task.promise;
}

// ---------------------------------------------------------------- base64
export function bytesToB64(u8            ) {
  if (typeof Buffer !== 'undefined' && typeof window === 'undefined') return Buffer.from(u8).toString('base64');
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)                       );
  return btoa(s);
}
export function b64ToBytes(b64        ) {
  if (typeof Buffer !== 'undefined' && typeof window === 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// ---------------------------------------------------------------- the project's files
export const fileRec = (doc                                 , id        ) => doc?.c.files?.get(id) || null;

const OPEN = new Map                                                                  (); // file id -> { data (the record's string, to notice a different file), promise }

/** The open pdf.js document of a project file (cached; null when there is no such file). */
export function openFile(doc                                 , fileId        )                                {
  const rec = fileRec(doc, fileId);
  if (!rec?.data) return Promise.resolve(null);
  const hit = OPEN.get(fileId);
  if (hit && hit.data === rec.data) return hit.promise;
  const promise = openBytes(b64ToBytes(rec.data)).catch((e) => { console.warn('PDF could not be read', e); return null; });
  OPEN.set(fileId, { data: rec.data, promise });
  return promise;
}

/** Forget open documents of files no longer in the project. */
export function closeUnused(doc              ) {
  for (const [id, o] of OPEN) {
    if (fileRec(doc, id)) continue;
    OPEN.delete(id);
    o.promise.then(release).catch(() => {});
  }
}

/** Page size as shown (after the page's own rotation), in PDF points (1/72 inch). */
export function pageSize(page           ) {
  const vp = page.getViewport({ scale: 1 });
  return { w: vp.width, h: vp.height };
}

// Paper sizes, to name a page: ISO A and B, ANSI and ARCH, either way round (mm).
const PAPERS                                                = [['A0', 841, 1189], ['A1', 594, 841], ['A2', 420, 594], ['A3', 297, 420], ['A4', 210, 297], ['B1', 707, 1000], ['B2', 500, 707],
  ['ANSI A', 215.9, 279.4], ['ANSI B', 279.4, 431.8], ['ANSI C', 431.8, 558.8], ['ANSI D', 558.8, 863.6], ['ANSI E', 863.6, 1117.6],
  ['ARCH C', 457.2, 609.6], ['ARCH D', 609.6, 914.4], ['ARCH E', 914.4, 1219.2]];
export const PT_MM = 25.4 / 72;

/** 'A1 landscape, 841 x 594 mm' for a page of w x h points. */
export function paperName(w        , h        ) {
  const W = w * PT_MM, H = h * PT_MM;
  const lo = Math.min(W, H), hi = Math.max(W, H);
  const hit = PAPERS.find(([, a, b]) => Math.abs(a - lo) < 4 && Math.abs(b - hi) < 4);
  const size = `${Math.round(W)} x ${Math.round(H)} mm`;
  return hit ? `${hit[0]} ${W > H ? 'landscape' : 'portrait'}, ${size}` : size;
}
