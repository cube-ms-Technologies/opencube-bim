// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// How many faces the large custom objects of a project may have together. An object's own are held to
// MOST_OBJECT_SIDES (forms.js), about as many as can be worked out while the page waits, so ten such objects took ten
// times as long. An object of up to MOST_SMALL faces is never counted, however many there are: one modelled by
// hand has a few hundred, a vase turned from a profile of a hundred points under ten thousand.
import { MOST_SIDES } from './forms.js';
import type { Family, FamilySolid } from './build.js';

/** The most faces an object may have and not be counted as a large one; and the most the large ones may have in all. */
export const MOST_SMALL = 20000, MOST_LARGE = 300000;

const points = (loops: readonly (readonly unknown[] | undefined)[] | undefined) => (loops || []).reduce((n, l) => n + (l?.length ?? 0), 0);

/** About how many faces a form has, from the points it is sketched with (its formulas are not worked out). */
function facesOf(s: FamilySolid): number {
  switch (s.kind) {
    case 'extrusion': return 4 * points(s.loops ?? [s.profile as unknown[]]);
    case 'blend': return 3 * points([s.base, s.top]);
    case 'revolve': return 96 * points(s.loops);
    case 'sweep': return 2 * (s.path?.length ?? 0) * (s.profileSpec ? (s.profileSpec.kind === 'circle' ? 24 : 4) : points(s.profile as unknown[][]));
    default: return 200; // (a box, a cylinder)
  }
}
/** About how many faces an object's forms have (one past MOST_SIDES is not made, and counts as none). */
export function objectFaces(fam: Pick<Family, 'solids'> | null | undefined): number {
  return (fam?.solids || []).reduce((n, s) => { const f = facesOf(s); return f > MOST_SIDES * 2 ? n : n + Math.min(f, MOST_SIDES); }, 0);
}

/**
 * Throws, saying why, where an object is a large one and the large ones before it in the project leave no room
 * for it. The first is always made. families: the definition of each custom object of the project, in its order, up to it.
 */
export function checkLarge(own: Family, families: Iterable<Family | null>): void {
  const faces = objectFaces(own);
  if (faces <= MOST_SMALL) return;
  let before = 0;
  for (const f of families) {
    const n = objectFaces(f);
    if (n > MOST_SMALL) before += n;
    if (before && before + faces > MOST_LARGE) {
      const say = (x: number) => x.toLocaleString('en');
      throw new Error(`it has about ${say(faces)} faces, and with the ${say(before)} of the large custom objects before it`
        + ` that is more than the ${say(MOST_LARGE)} they may have in all`);
    }
  }
}
