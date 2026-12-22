// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Export PDF: the view that is open, or the one named, as a PDF file. A kind of view that writes
// its own does (views.output in src/kernel/api.js; a sheet at its paper size); any other is one
// page, fitted to A3.
import { app } from '../../src/plugin.js';
import { saveFile } from '../../src/plugin/io.js';
import { viewOutput } from '../../src/kernel/api.js';
import { shell } from '../../src/plugin/ui.js';
                                                              
                                                                      

/** The file's name: the project's and the view's, without what a file name cannot have. */
export function pdfName(doc     , v         ) {
  const s = `${doc.info?.name || 'Project'} - ${v.name || ''}`
    .replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').replace(/^[-_ .]+|[-_ .]+$/g, '').replace(/([-_ ])\1+/g, '$1').replace(/-\s*-/g, '-');
  return s || 'View';
}

export async function exportPDF(viewId                = null) {
  const v = app.doc.view(viewId || shell().activeView?.id);
  if (!v) { shell().toast('Open a view to write it as PDF.', 'warn'); return; }
  const own = viewOutput(v.kind, 'pdf')                        ;
  if (own) { await own(v); return; }
  shell().toast(`Writing ${v.name} as PDF…`);
  try {
    const { viewPDF } = await import('./viewPdf.js');
    const data = await viewPDF(v.id);
    await saveFile(`${pdfName(app.doc, v)}.pdf`, data, 'application/pdf');
  } catch (err) {
    console.error(err);
    shell().toast(`Could not write the PDF: ${(err         ).message}`, 'err');
  }
}
