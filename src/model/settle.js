// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What follows an edit, inside it. At the end of the outermost edit (Doc.commit calls Doc.settle,
// set in Shell.attachDoc), its transaction still open, each step looks at what the edit changed
// and changes what has to follow, so one Undo takes back the edit and what followed it. The
// steps, lowest order first: what plugins bring (ops.settle in src/kernel/api.js: locked and
// equally spaced dimensions hold, 10; beam layouts lay their beams out again, 60), and the core's
// own: views follow their View Standard, their Clip Zone and their parent plan (50); what is hosted by
// an element whose shape changed, where its plugin is not loaded, is marked to be made again (90).
import { settlers } from '../kernel/api.js';
import { settleViews } from './viewLinks.js';
import { isForeign } from './foreign.js';
import { hostsOf } from './hosts.js';
                                        
                                                  

/** A step of what follows an edit: it looks at what the open transaction changed, and changes what has to follow. */
                                                                  

export function settleEdit(doc     , regen       , tx    )       {
  const steps                                      = [...settlers.all().map((fn)                       => [fn.order ?? 100, fn                         ]), [50, () => settleViews(doc, tx)], [90, () => markHosted(doc, tx)]];
  for (const [, step] of steps.sort((a, b) => a[0] - b[0])) step(doc, regen, tx);
}

// An element whose plugin is not loaded cannot be made again here when its host changes shape (a
// column made taller, with its reinforcement). It is marked `needsRegen` and keeps its shape; its
// plugin makes it again when the project is opened where it is loaded (settlePending in ./ops.js).
// Not where the element itself was changed in the same edit: it was carried along with its host.
function markHosted(doc     , tx    )       {
  const changed = new Set        ();
  for (const ch of tx.changes.values()) if (ch.coll === 'elements' && ch.before && doc.el(ch.id)) changed.add(ch.id);
  if (!changed.size) return;
  for (const e of doc.elements()) {
    if (e.needsRegen || e.viewId || changed.has(e.id) || !isForeign(e)) continue;
    if (hostsOf(e).some((h) => changed.has(h))) doc.setEl(e.id, { needsRegen: true });
  }
}
