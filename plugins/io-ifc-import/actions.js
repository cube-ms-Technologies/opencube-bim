// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Import IFC as an action (src/kernel/actions.js); the dialog picks the file and the mode, and makes a
// new project for it when asked (passing it as ctx.doc).
                                                                  
                                                     

/** The action's input: the file's text, or its bytes in base64; and how to import it. */
                                                                                     

// (a byte at a time into one array: Uint8Array.from with a function holds every character as a value
// of its own first, many times the file's size)
function fromBase64(b64        ) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const IMPORT_IFC                         = {
  title: 'Import IFC',
  description: 'An IFC2x3 or IFC4 model into the project, from the file\'s text (text) or its bytes in base64 (data): as native elements (levels, grids, walls with their types, doors and windows, slabs, roofs, stairs, columns, beams, footings, rooms, MEP), everything else as imported geometry (mode native, the default), or all of it as a reference (mode reference). One undo step. The result: what was made of each kind, the schema, warnings and the time taken (ms).',
  input: { type: 'object', additionalProperties: false, properties: { text: { type: 'string' }, data: { type: 'string' }, mode: { enum: ['native', 'reference'] } } },
  example: () => ({ text: "ISO-10303-21;\nHEADER;FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');FILE_NAME('a.ifc','2026-01-01T00:00:00',(''),(''),'','','');FILE_SCHEMA(('IFC4'));ENDSEC;\nDATA;\n#1=IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'A',$,$,$,$,$,$);\nENDSEC;\nEND-ISO-10303-21;\n" }),
  run: async ({ text, data, mode = 'native' }, { doc }) => {
    if ((text == null) === (data == null)) throw new Error('Give the IFC file as text or as data (base64), one of them.');
    const bytes = text != null ? new TextEncoder().encode(text) : fromBase64(data ?? '');
    const { importIFC, releaseWebIFC } = await import('./ifcImport.js');
    try {
      const r = await importIFC(bytes, doc       , { mode });
      return JSON.parse(JSON.stringify({ created: r.created, schema: r.schema || null, warnings: r.warnings || [], ms: r.ms }));
    } finally { releaseWebIFC(); } // (its memory given back, as after an import from the dialog: ./ifcImportDialog.js)
  },
};
