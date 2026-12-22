// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Load Object as an action (src/kernel/actions.js); the command picks the file and asks whether to
// overwrite an object already loaded.
import { loadFamilyInto, parseFamilyFile } from '../families-runtime/eval.js';
                                                                       

function uniqueName(doc     , name        , cat        ) {
  const used = new Set([...(doc.c.families?.values() || [])].filter((f) => f.cat === cat).map((f) => f.name));
  if (!used.has(name)) return name;
  let i = 2;
  while (used.has(`${name} (${i})`)) i++;
  return `${name} (${i})`;
}

/** What objects.loadFamily gives: the object's id, name and class, and the ids of its types. */
                                                                                            
export const LOAD_FAMILY                                                                 = {
  title: 'Load Object',
  description: 'An object (a .ocobj file\'s text) loaded into the project with its types. One already loaded is overwritten, with its type values, when overwrite is true; else the object comes in as a new one under a name of its own. The result: the object\'s id, name and class, and its types.',
  input: { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string' }, overwrite: { type: 'boolean' } } },
  example: () => ({ text: JSON.stringify({ name: 'Bollard', cat: 'furniture', params: [], types: [{ name: 'Standard', values: {} }], solids: [] }) }),
  run: ({ text, overwrite = false }, { doc }) => {
    const fam = parseFamilyFile(text);
    if (fam.id && doc.family(fam.id)) { if (!overwrite) { fam.id = undefined; fam.name = uniqueName(doc, fam.name, fam.cat); } } else if (!fam.id) fam.name = uniqueName(doc, fam.name, fam.cat);
    if (!fam.id) fam.id = doc.newId('f');
    let ids           ;
    doc.run(`Load Object: ${fam.name}`, () => { ids = loadFamilyInto(doc, fam); });
    return { family: fam.id, name: fam.name, cat: fam.cat, types: ids };
  },
};
