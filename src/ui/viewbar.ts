// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// View Control Bar at the bottom of the drawing area.
import { app, shell } from '../ctx.js';
import { viewing } from './device.js';
import { viewKinds } from '../kernel/api.js';
import { icon } from './icons.js';
import { tempBarButton } from './viewLinks.js';
import type { PatchOf } from '../model/doc.js';
import { keyNow, keyTip, mouseStyle } from './controls.js';

const SCALES = [10, 20, 25, 50, 75, 100, 150, 200, 250, 500, 1000];

export class ViewBar {
  declare el: HTMLElement;
  /** The frame it is drawn again in, or 0 when none is asked for. */
  declare frame: number;
  constructor(el: HTMLElement) { this.el = el; }

  refresh() {
    if (viewing()) return; // (not on screen in the viewer)
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.render(); });
  }

  btn(ic: string, title: string, on: boolean, run: (e: MouseEvent) => void) {
    const b = document.createElement('button');
    b.innerHTML = icon(ic, 15);
    b.title = title;
    if (on) b.classList.add('on');
    b.onclick = run;
    return b;
  }

  sep() { const s = document.createElement('span'); s.className = 'vb-sep'; return s; }

  set(patch: PatchOf<'views'>, name = 'View Properties') {
    const v = shell().activeView?.view;
    if (v) app.doc.run(name, () => app.doc.patch('views', v.id, patch));
  }

  render() {
    const el = this.el;
    el.innerHTML = '';
    const c = shell().activeView;
    const v = c?.view;
    if (!v) return;
    if (v.kind === 'plan' || v.kind === 'section') {
      const s = document.createElement('select');
      s.title = 'View Scale';
      for (const x of SCALES) { const o = document.createElement('option'); o.value = x as unknown as string; o.textContent = `1 : ${x}`; s.append(o); }
      s.value = (v.scale || 100) as unknown as string;
      s.onchange = () => this.set({ scale: Number(s.value) }, 'View Scale');
      el.append(s, this.sep());
    }
    if (v.kind !== 'schedule' && !viewKinds.get(v.kind)?.holds) { // (a table, or paper that views are placed on, has no Level of Detail)
      for (const [d, lab] of [['coarse', 'Low'], ['medium', 'Medium'], ['fine', 'High']] as const) {
        const b = document.createElement('button');
        b.textContent = lab;
        b.title = `Level of Detail: ${lab}`;
        if ((v.detail || 'medium') === d) b.classList.add('on');
        b.onclick = () => this.set({ detail: d }, 'Level of Detail');
        el.append(b);
      }
      el.append(this.sep());
    }
    if (v.kind === '3d' || v.kind === 'section') {
      const s = document.createElement('select');
      s.title = 'Visual Style';
      for (const [k, lab] of [['wireframe', 'Wireframe'], ['hidden', 'Hidden Line'], ['shaded', 'Shaded'], ['consistent', 'Flat Colours']]) { const o = document.createElement('option'); o.value = k; o.textContent = lab; s.append(o); }
      s.value = v.style || (v.kind === '3d' ? 'shaded' : 'hidden');
      s.onchange = () => this.set({ style: s.value }, 'Visual Style');
      el.append(s, this.sep());
    }
    if (v.kind === 'plan' || v.kind === 'section') {
      el.append(this.btn('crop', 'Clip View', v.kind === 'plan' ? !!v.cropOn : v.cropOn !== false, () => {
        if (v.kind === 'plan' && !v.crop) {
          const dl = c.displayList?.();
          const b = dl?.bounds;
          this.set({ cropOn: true, cropVisible: true, crop: b ? { minX: b.minX - 1000, minY: b.minY - 1000, maxX: b.maxX + 1000, maxY: b.maxY + 1000 } : null }, 'Clip View');
        } else this.set({ cropOn: v.kind === 'plan' ? !v.cropOn : v.cropOn === false }, 'Clip View');
      }));
      el.append(this.btn('detailcoarse', 'Show/Hide View Clipping', v.kind === 'plan' ? !!v.cropVisible : v.cropVisible !== false, () => this.set({ cropVisible: v.kind === 'plan' ? !v.cropVisible : v.cropVisible === false }, 'View Clipping Visible')));
      el.append(this.sep());
    }
    if (v.kind === '3d') {
      el.append(this.btn('sectionbox', 'Clipping Box', !!v.sectionBox, () => app.commands.run('sectionBox')));
      el.append(this.btn('orbit', `Orbit (left-drag orbits; ${mouseStyle() === 'orbit' ? 'middle mouse' : 'Shift+middle mouse'} always orbits)`, app.navMode === 'orbit', () => { app.navMode = app.navMode === 'orbit' ? null : 'orbit'; this.render(); }));
      el.append(this.btn('pan', `Pan (left-drag pans; ${mouseStyle() === 'orbit' ? 'Shift+middle mouse' : 'middle mouse'} always pans)`, app.navMode === 'pan', () => { app.navMode = app.navMode === 'pan' ? null : 'pan'; this.render(); }));
      if (app.commands.get('walk')) el.append(this.btn('walk', c.walk ? 'Exit Walk (Esc)' : `Walk${keyTip('WK')}: walk through the model in first or third person`, !!c.walk, () => app.commands.run('walk')));
      el.append(this.sep());
    }
    if (v.kind !== 'schedule') {
      el.append(this.btn('isolate', 'Hide / Isolate Temporarily', !!c.temp, (e) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        shell().menu(r.left, r.top - 150, [
          { label: 'Isolate Layer', key: keyNow('IC'), run: () => app.commands.run('isolateCategory') },
          { label: 'Hide Layer', key: keyNow('HC'), run: () => app.commands.run('tempHideCategory') },
          { label: 'Isolate Elements', key: keyNow('HI'), run: () => app.commands.run('isolateElements') },
          { label: 'Hide Elements', key: keyNow('HH'), run: () => app.commands.run('tempHideElements') },
          { label: 'Show All Again', key: keyNow('HR'), disabled: !c.temp, run: () => app.commands.run('resetTemp') },
        ]);
      }));
      const temp = tempBarButton(this, v); // Temporary Settings (src/ui/viewLinks.js)
      if (temp) el.append(temp);
      el.append(this.btn('thinlines', `Hairlines${keyTip('TL')}`, !!app.thinLines, () => app.commands.run('thinLines')));
      el.append(this.btn('zoomfit', `Zoom to Fit${keyTip('ZF')}`, false, () => app.commands.run('zoomFit')));
    }
    if (v.kind === 'plan') {
      const lvl = app.doc.level(v.levelId);
      const span = document.createElement('span');
      span.style.cssText = 'margin-left:auto;color:var(--muted);padding-right:6px';
      span.textContent = `${v.discipline || 'Architectural'} · ${lvl?.name || ''}`;
      el.append(span);
    }
  }
}
