// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Which system a run belongs to, and what systems are called (systemAssigner in
// plugins/mep-core/network.js). Runs that carry air or water take a system type: the one set on
// them, else the one a new run starts with. A system of connected runs is named after its type
// and numbered: "Supply Air 2".
import { DOMAIN_OF } from '../mep-core/public.js';
import { SYSTEM_BY_CLS, SYSTEM_KIND, DEFAULT_SYSTEM } from './catalog.js';
import type { SystemAssigner } from '../mep-core/network.js';

export const assigner: SystemAssigner = {
  /** The system type of a run. */
  ofRun(doc, el) {
    const dflt = DEFAULT_SYSTEM[DOMAIN_OF[el.cat]];
    return dflt ? (el.system && doc.type(el.system) ? el.system : dflt) : null;
  },
  /** The system type for a system classification (a component's connector names one). */
  ofConnector: (cls) => (cls ? SYSTEM_BY_CLS[cls] || null : null),
  /** The system type a new run of this class starts with (null for a class that takes none). */
  startsWith: (cat) => DEFAULT_SYSTEM[DOMAIN_OF[cat]] || null,
  /** The system types a run of this class can take. */
  typesFor: (doc, cat) => (SYSTEM_KIND[DOMAIN_OF[cat]] && doc ? doc.typesOf(SYSTEM_KIND[DOMAIN_OF[cat]]) : []),
  /** Names the systems that have a type, numbered per type in the order given. */
  name(systems) {
    const counters = new Map();
    for (const s of systems) {
      if (!s.sys) continue;
      const n = (counters.get(s.sysId) || 0) + 1;
      counters.set(s.sysId, n);
      s.name = `${s.sys.name} ${n}`;
    }
  },
};
