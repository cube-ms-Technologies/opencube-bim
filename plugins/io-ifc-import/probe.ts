// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// An IFC file that stopped the page as it opened, and reading one in the background.
//
// web-ifc reads a file in one call that does not return until it is done; on some files it takes minutes or
// never returns (before 0.0.81, a text never closed in the middle of the data; still, a shape built of
// shapes that each hold the one below twice, many levels deep), and the page stops responding until the
// tab is closed. Open marks a file before it is read and clears the mark once it is read or refused,
// so a mark still there when the same file is opened again means the last open did not finish. Then the
// file can be read in the background first (./probe-worker.js: web-ifc opens it and works out its
// geometry, away from the page), with a time limit, and is opened as usual only if that finishes.
const MARK = 'ifc-opening';

/** Marks a file as being opened (its name and size). */
export function markOpening(file: File) {
  try { localStorage.setItem(MARK, JSON.stringify({ name: file.name, size: file.size, time: Date.now() })); } catch { /* storage blocked: no mark */ }
}
/** The file opened, or was refused: the mark goes. */
export function clearOpening() {
  try { localStorage.removeItem(MARK); } catch { /* storage blocked */ }
}
/** Whether the last open, of this same file, did not finish. */
export function didNotFinish(file: File) {
  try {
    const m = JSON.parse(localStorage.getItem(MARK) || 'null');
    return !!m && m.name === file.name && m.size === file.size;
  } catch { return false; }
}

/** How long a file may take in the background: a minute, and 3 s a megabyte more, at most 15 minutes. */
export const probeSettings = { limit: (size: number) => Math.min(15 * 60e3, 60e3 + (size / 1e6) * 3000) };

/**
 * Reads an IFC file in a worker: { ms, meshes } once web-ifc has opened it and worked out its geometry.
 * Refused with the reason when it cannot read the file, and when it has not finished within limit ms
 * (the worker is ended). stop() ends it at once (refused with stopped: true).
 */
export function probeIFC(bytes: Uint8Array, { limit = probeSettings.limit(bytes.byteLength) }: { limit?: number } = {}) {
  let stop = () => {};
  const done = new Promise<{ ms: number; meshes: number }>((resolve, reject) => {
    const t0 = Date.now();
    const worker = new Worker(new URL('./probe-worker.js', import.meta.url), { type: 'module' });
    const end = (fn: typeof resolve | typeof reject, v: { ms: number; meshes: number } | Error) => { clearTimeout(timer); worker.terminate(); fn(v as never); };
    const timer = setTimeout(() => end(reject, Object.assign(new Error(`web-ifc did not finish reading it in ${Math.round(limit / 1000)} s. The file may be damaged`), { timedOut: true })), limit);
    stop = () => end(reject, Object.assign(new Error('Stopped'), { stopped: true }));
    worker.onmessage = ({ data }) => end(data.ok ? resolve : reject, data.ok ? { ms: Date.now() - t0, meshes: data.meshes } : new Error(data.error));
    worker.onerror = (e) => { e.preventDefault?.(); end(reject, new Error(e.message || 'the background reader could not start')); };
    const copy = bytes.slice(); // (the worker is given a copy: the page keeps the bytes to open)
    worker.postMessage({ bytes: copy }, [copy.buffer]);
  });
  return { done, stop: () => stop() };
}
