// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What a helper left out of its result because part of it failed, for whoever is working out the whole
// to tell the user: the regenerator (an element's geometry), the 3D view (an element's parts) and a
// print or PDF of a view listen; a helper that gives a partial result says what it left out (partFailed).
// It is said on the console too: where nobody listens, only there.

const listening: string[][] = [];

/** Part of a result could not be worked out: what (in words a user reads after "could not be drawn, or only
 *  in part:"), and the error, whose message is added to it. */
export function partFailed(what: string, err?: unknown): void {
  const why = err === undefined ? what : `${what} (${err instanceof Error ? err.message : String(err)})`;
  console.warn(why, err ?? '');
  listening.at(-1)?.push(why);
}

/** Runs fn, adding to `told` what failed in part while it ran (and not what a listener nested in it heard). */
export function noticing<T>(told: string[], fn: () => T): T {
  listening.push(told);
  try { return fn(); } finally { listening.pop(); }
}
