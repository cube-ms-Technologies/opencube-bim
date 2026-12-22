// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Types that come from a library of objects (type.lib): their geometry and connectors, from whichever
// library holds them (catalog.library in src/kernel/api.js).
import { typeLibraries } from '../kernel/api.js';
                                        
                                                                                 

/** The family of a library type, or null when the type is not from a library that is loaded. */
export function libraryFamily(t         )                       {
  for (const lib of typeLibraries.all()) { const f = lib.family?.(t); if (f) return f; }
  return null;
}

/** Its connectors (a sanitary fixture's water inlet and waste outlet), in the type's own frame. */
export function libraryConns(t         )                              {
  for (const lib of typeLibraries.all()) { const c = lib.conns?.(t); if (c?.length) return c; }
  return [];
}
