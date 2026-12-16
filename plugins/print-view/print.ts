// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Printing through the browser's print dialog (Save as PDF works there): a view is rendered to a
// high-resolution image fitted to an A3 page. (A schedule is printed as a table: schedule.js.)
import { app } from '../../src/plugin.js';
import { APP_NAME, ctx2d, esc, shell } from '../../src/plugin/ui.js';
import { paintViewport, viewportInfo } from '../../src/plugin/views.js';
import { noticing } from '../../src/plugin/geometry.js';
import { framed } from '../../src/io/save.js';
import { viewOutput } from '../../src/kernel/api.js';
import type { PointLike } from '../../src/core/geom.js';
import type { ViewRec } from '../../src/plugin/model.js';

/** A page to print: a picture of it (a URL) and its size in mm. */
export interface PrintPage { url: string; w: number; h: number }

const STD_SCALES = [1, 2, 5, 10, 20, 25, 50, 75, 100, 150, 200, 250, 500, 1000, 2000, 2500, 5000, 10000];
export const MAX_PX = 9000;

export function toBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The page image could not be created.'))), 'image/png'));
}

// Print arbitrary HTML in a hidden iframe; resolves after the print dialog closes.
export function printHTML(html: string, onDone?: () => void) {
  return new Promise<void>((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none';
    document.body.appendChild(iframe);
    const gone = () => { iframe.remove(); onDone?.(); resolve(); };
    const d = iframe.contentDocument;
    if (!d) { gone(); return; }
    d.open();
    d.write(html);
    d.close();
    const imgs = [...d.images];
    Promise.all(imgs.map((img) => (img.complete ? null : new Promise((r) => { img.onload = r; img.onerror = r; })))).then(() => {
      const w = iframe.contentWindow;
      if (!w) { gone(); return; }
      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        setTimeout(() => { iframe.remove(); onDone?.(); }, 500);
        resolve();
      };
      w.addEventListener('afterprint', cleanup, { once: true });
      w.focus();
      w.print();
      setTimeout(cleanup, 5 * 60 * 1000);
    });
  });
}

export function printPages(pages: PrintPage[], title: string) {
  const sizes = [...new Set(pages.map((p) => `${p.w}x${p.h}`))];
  const css = [
    'html,body{margin:0;padding:0;background:#fff}',
    `@page{size:${pages[0].w}mm ${pages[0].h}mm;margin:0}`,
    ...sizes.map((s, i) => { const [w, h] = s.split('x'); return `@page s${i}{size:${w}mm ${h}mm;margin:0}.s${i}{page:s${i};width:${w}mm;height:${h}mm}`; }),
    '.pg{overflow:hidden;break-after:page;page-break-after:always}.pg:last-child{break-after:auto;page-break-after:auto}',
    'img{display:block;width:100%;height:100%}',
  ].join('\n');
  const body = pages.map((p) => `<div class="pg s${sizes.indexOf(`${p.w}x${p.h}`)}"><img src="${p.url}" alt=""></div>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head><body>${body}</body></html>`;
  return printHTML(html, () => { for (const p of pages) if (p.url.startsWith('blob:')) URL.revokeObjectURL(p.url); });
}

// Print a single view fitted to an A3 landscape page.
export async function printView(viewId: string, dpi = 200) {
  const v: ViewRec | undefined = app.doc.view(viewId);
  if (!v) return;
  // kinds that print themselves (views.output in src/kernel/api.js): a sheet at its paper size, a schedule as a table
  const own = viewOutput(v.kind, 'print');
  if (own) { await own(v, dpi); return; }
  const W = 420, H = 297, mw = 396, mh = 258;
  let scaleOverride = null;
  let size3d = null;
  const info = viewportInfo(viewId);
  if (!info) { app.ui?.toast?.('This view cannot be printed.', 'warn'); return; }
  if (info.kind === '3d') {
    size3d = [mw, mh];
  } else if (info.scale && (info.w > mw || info.h > mh)) {
    const need = info.scale * Math.max(info.w / mw, info.h / mh);
    scaleOverride = STD_SCALES.find((s) => s >= need) || Math.ceil(need);
  }
  const ppm = Math.min(dpi / 25.4, MAX_PX / W);
  const c = document.createElement('canvas');
  c.width = Math.round(W * ppm);
  c.height = Math.round(H * ppm);
  const ctx = ctx2d(c);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  const xf = (p: PointLike) => [p[0] * ppm, (H - p[1]) * ppm];
  const told: string[] = []; // (what could not be drawn: said, not left out of the print unseen)
  noticing(told, () => paintViewport(ctx, { id: 'print', viewId, x: W / 2, y: H / 2 + 8, scaleOverride, size3d }, xf, ppm, Math.max(1, ppm / 4), {}));
  if (told.length) app.ui?.toast(`Part of ${v.name || 'the view'} could not be printed: ${[...new Set(told)].join('; ')}.`, 'warn');
  const info2 = app.doc.info || {};
  const scale = scaleOverride || info.scale; // (the view at the scale it fits at: viewportInfo gave it at its own)
  ctx.fillStyle = '#000';
  ctx.font = `600 ${3.2 * ppm}px Arial, Helvetica, sans-serif`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(v.name || '', ppm * 12, (H - 12) * ppm);
  ctx.font = `${2.4 * ppm}px Arial, Helvetica, sans-serif`;
  ctx.fillText(`${info2.name || ''}${scale ? `   Scale 1 : ${scale}` : ''}${scaleOverride && scaleOverride !== v.scale ? ' (scaled to fit A3)' : ''}`, 12 * ppm, (H - 7) * ppm);
  const blob = await toBlob(c);
  await printPages([{ url: URL.createObjectURL(blob), w: W, h: H }], v.name || 'View');
}

/** Printing goes through the browser's print dialog, which a page shown inside another page cannot open. */
export function canPrint() {
  if (!framed()) return true;
  shell().toast(`Printing is not available while ${APP_NAME} is shown inside another page. Open it in its own browser tab to print or save PDFs.`, 'warn');
  return false;
}

/** Print: the view that is open. */
export async function print() {
  const c = shell().activeView;
  if (!c || !canPrint()) return;
  printView(c.id);
}
