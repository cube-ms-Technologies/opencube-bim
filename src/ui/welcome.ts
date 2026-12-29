// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The first time someone opens the app in a browser, it asks for their name: the profile picture
// shows its initials, and the name is recorded on their changes and as the author of new projects
// and IFC exports. Clicking the profile picture changes it later. Styles: styles/app.css (.wl-*).
// The site that serves the app can give it the person's name instead (takeGivenName), and it does not ask.
import { APP_NAME, initials, avatarColor, branding, openCubeMark } from './brand.js';
import { h } from './widgets.js';
import type { Prefs } from '../ctx.js';


/** A name worth keeping: trimmed, single spaces, at most 60 characters, with a letter or digit. */
export function cleanName(s: string | null | undefined) {
  const n = String(s || '').replace(/\s+/g, ' ').trim().slice(0, 60).trim();
  return /[\p{L}\p{N}]/u.test(n) ? n : '';
}

/**
 * Takes the name the site that serves the app gives, into the settings: where there is none yet, and again when the site
 * gives another than the one last taken from it. So a name typed here stays, and with none given nothing changes.
 * Whether it was taken.
 */
export function takeGivenName(prefs: Pick<Prefs, 'user' | 'userGiven'>, given: string | null | undefined): boolean {
  const name = cleanName(given), taken = prefs.userGiven;
  if (!name || (cleanName(prefs.user) && (!taken || taken === name))) return false;
  prefs.user = name;
  prefs.userGiven = name;
  return true;
}

/** The profile picture: initials on the name's colour, or an outline of a person before there is a name. */
export function paintAvatar(el: HTMLElement, name: string | null | undefined) {
  const n = cleanName(name);
  el.classList.toggle('anon', !n);
  if (n) {
    el.textContent = initials(n);
    el.style.background = avatarColor(n);
  } else {
    el.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8.5" r="3.6"/><path d="M5 19.5c1.2-3.4 3.9-5.2 7-5.2s5.8 1.8 7 5.2"/></svg>';
    el.style.background = '';
  }
}

/**
 * Ask for the person's name. `first`: the welcome on a first visit, which needs a name to go on;
 * otherwise a dialog to change it, which can be cancelled. Resolves with the name, or null.
 */
export function askName({ first = false, current = '' }: { first?: boolean; current?: string } = {}): Promise<string | null> {
  return new Promise((resolve) => {
    const av = h('div', { class: 'wl-av', 'aria-hidden': 'true' });
    const input = h('input', { type: 'text', id: 'wl-name', autocomplete: 'name', maxlength: '60', placeholder: 'First and last name', spellcheck: 'false' });
    input.value = current;
    const go = h('button', { type: 'submit', class: 'btn primary wl-go' }, first ? 'Continue' : 'Save');
    const err = h('div', { class: 'wl-err', role: 'alert' });
    const cancel = first ? null : h('button', { type: 'button', class: 'btn', onclick: () => done(null) }, 'Cancel');
    // the welcome carries the product's mark where the edition names one (the openCUBE mark, in the open edition)
    const mark = first && branding().mark === 'opencube' ? h('div', { class: 'wl-mark' }) : null;
    if (mark) mark.innerHTML = openCubeMark(34);
    const form = h('form', { class: 'wl-body', novalidate: 'novalidate' },
      mark, av,
      h('h2', { id: 'wl-title' }, first ? `Welcome to ${APP_NAME}` : 'Your name'),
      h('p', { class: 'wl-sub' }, first
        ? 'What should we call you? Your initials go on your profile picture, and your name on the changes you make and the projects you start.'
        : 'Your initials show on your profile picture, and your name on the changes you make and the projects you start.'),
      h('label', { class: 'wl-field', for: 'wl-name' }, 'Your name'),
      input, err,
      h('div', { class: 'wl-acts' }, cancel, go));
    const dlg = h('div', { class: 'dialog wl', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'wl-title' }, form);
    const back = h('div', { class: 'modal-back wl-back' }, dlg);
    const update = () => {
      const n = cleanName(input.value);
      paintAvatar(av, n);
      go.disabled = !n;
      if (n) err.textContent = '';
    };
    const done = (v: string | null) => { back.remove(); resolve(v); };
    form.onsubmit = (e) => {
      e.preventDefault();
      const n = cleanName(input.value);
      if (!n) { err.textContent = 'Type your name to continue.'; input.focus(); return; }
      done(n);
    };
    input.oninput = update;
    // the editor's shortcuts stay out of the field; Escape closes only the change dialog
    dlg.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape' && !first) done(null);
    });
    update();
    (document.getElementById('modal-root') || document.body).append(back);
    setTimeout(() => { input.focus(); input.select(); }, 30);
  });
}
