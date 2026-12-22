// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// One view (any that is not a sheet) as a PDF page: fitted to A3 at a standard scale, its lines as
// lines, with its name and scale under it.
import { app } from '../../src/plugin.js';
import { paintViewport, viewportInfo, projector } from '../../src/plugin/views.js';
import { noticing } from '../../src/plugin/geometry.js';
import { PdfWriter } from './pdf.js';
                                                        
                                                         

export const PPM = (72 / 25.4) * 4; // virtual pixels per paper mm on a PDF page (1 px = 1/4 pt)

/** A PDF of one view fitted to an A3 page (any view that is not a sheet). */
export async function viewPDF(viewId        ) {
  const v                      = app.doc.view(viewId);
  if (!v) throw new Error(`There is no view ${viewId}`);
  const W = 420, H = 297, mw = 396, mh = 250;
  const STD = [1, 2, 5, 10, 20, 25, 50, 75, 100, 150, 200, 250, 500, 1000, 2000, 2500, 5000, 10000];
  const info = viewportInfo(viewId);
  if (!info) throw new Error('This view cannot be written to PDF.');
  let scaleOverride = null, size3d = null;
  if (info.kind === '3d') size3d = [mw, mh];
  else if (info.scale && !info.legend && (info.w > mw || info.h > mh)) {
    const need = info.scale * Math.max(info.w / mw, info.h / mh);
    scaleOverride = STD.find((s) => s >= need) || Math.ceil(need);
  }
  const doc                                     = app.doc.info || {}; // (Project Details)
  const w = new PdfWriter({ title: `${doc.name || 'Project'} - ${v.name}`, author: doc.author || '' }); // (the project's author, as Project Details says)
  const ctx = w.page(W, H, PPM, v.name);
  const xf = (p           ) => [p[0] * PPM, (H - p[1]) * PPM];
  const told           = []; // (what could not be drawn: said, not left out of the PDF unseen)
  noticing(told, () => paintViewport(ctx, { id: 'pdf', viewId, x: W / 2, y: H / 2 + 8, scaleOverride, size3d }, xf, PPM, PPM / 4, { projector: projector() }));
  if (told.length) app.ui?.toast(`Part of ${v.name || 'the view'} could not be put in the PDF: ${[...new Set(told)].join('; ')}.`, 'warn');
  ctx.fillStyle = '#000';
  ctx.font = `600 ${3.2 * PPM}px Arial, Helvetica, sans-serif`;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(v.name || '', 12 * PPM, (H - 12) * PPM);
  ctx.font = `${2.4 * PPM}px Arial, Helvetica, sans-serif`;
  const scale = scaleOverride || (info.legend ? null : info.scale); // (the view at the scale it fits at: viewportInfo gave it at its own)
  ctx.fillText(`${doc.name || ''}${scale ? `   Scale 1 : ${scale}` : ''}${scaleOverride && scaleOverride !== v.scale ? ' (scaled to fit A3)' : ''}`, 12 * PPM, (H - 7) * PPM);
  return w.toBytes();
}
