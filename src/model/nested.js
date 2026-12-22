// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Elements that hold elements of their own, which can be picked but not changed (a linked model's
// elements): nested.register(cat, { ... }) in src/kernel/api.js says which classes do, and what is
// inside them.
import { nested } from '../kernel/api.js';
                                    

/** One element inside another, as a selection id: '<element id>:<index>'. It is read-only: tools that
 *  change elements skip it, as it is not an element of the project. */
export const subRef = (id        , sub                 )         => `${id}:${sub}`;
export function parseSubRef(id         , doc             )                                     {
  const m = /^(.+):(\d+)$/.exec(String(id));
  return m && nested.has(doc?.el(m[1])?.cat          ) ? { id: m[1], sub: Number(m[2]) } : null;
}

/** The inner element under a triangle: owners holds [first triangle, element index] pairs in triangle
 *  order for one part. */
export function ownerAt(owners                                      , tri                           )                {
  if (!owners?.length || tri == null) return null;
  let lo = 0, hi = owners.length / 2 - 1, best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (owners[mid * 2] <= tri) { best = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return best < 0 ? null : owners[best * 2 + 1];
}
