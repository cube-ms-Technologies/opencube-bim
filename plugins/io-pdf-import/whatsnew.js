// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new of this plugin: its notes in the app's entries, [entry, place in it, text]
// (src/ui/whatsnew.js has the entries; a build shows a note where its plugin is loaded).
export default [
  ['2026-12-01-review-fixes', 5, 'Closing Import PDF with Escape or its × gives back the memory the PDF took, as Cancel does. Before, it stayed taken until the page was reloaded.'],
  ['2026-11-17-review-fixes', 21, 'Importing a PDF with no pages says so.'],
  ['2026-11-07-import-pdf', 0, 'Import PDF (Link & Import > PDF, File > Import PDF, or IP) brings a page of a PDF drawing into the project: pick the page from its thumbnails and the scale it was drawn at. In a plan or 3D view it lies flat on the storey, under the model; in a section or elevation it stands upright in the plane of the view.'],
  ['2026-11-07-import-pdf', 1, 'PDFs show in 3D views too, where they were placed: flat on their storey (raise one with Height Above Storey) or standing upright. Show in 3D turns that off.'],
  ['2026-11-07-import-pdf', 2, 'Line it up with Align PDF (AP): two points on the PDF to two points in the model, turned and, if you like, scaled to fit. Scale PDF (PS) sets its scale from a length you know. Move, Rotate, Mirror, Align (AL) and dragging work on it in plans, sections and 3D, and its lines snap and can be picked by Align and Pick Lines.'],
  ['2026-11-07-import-pdf', 3, 'Graphics: Transparency, White Is See-Through and Greyscale in Properties; per view, the Imported PDFs layer in Graphic Settings (visibility, halftone, transparency) and Graphic Override for one PDF. It stays sharp as you zoom in, and is drawn light on dark on the dark canvas.'],
  ['2026-11-07-import-pdf', 4, 'The PDF is kept in the project file, once however many of its pages you import, and goes when its last page is deleted. Issued and exported PDFs show it; DXF leaves it out.'],
];
