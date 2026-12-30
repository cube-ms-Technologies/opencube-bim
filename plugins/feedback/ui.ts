// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Feedback dialog: the site's form, or a box to write in with the ways to send it, and beside it what the person can
// add. The form is another site's page, which cannot see the app: details are copied into it, and files uploaded, by hand.
import { app } from '../../src/plugin.js';
import { packProject, saveFile, zipFiles } from '../../src/plugin/io.js';
import { APP_NAME, h, modal } from '../../src/plugin/ui.js';
import { details, mailTo, picture, places, reportAt } from './report.js';

/** The files the person asked for, saved to their computer; what to say of it. */
async function saveFiles(project: boolean, text: string): Promise<string> {
  const shot = await picture();
  if (!project) {
    if (!shot) return 'This view cannot be saved as a picture. Open a plan, section or 3D view first.';
    await saveFile(`${APP_NAME} feedback.jpg`, shot, 'image/jpeg');
    return 'Picture saved to your computer. Add it to your feedback.';
  }
  if (!app.doc) return 'No project is open.';
  const packed = await packProject(app.doc.toJSON());
  const data = packed instanceof Blob ? packed : new Blob([packed], { type: 'application/json' });
  const files = [
    { name: 'details.txt', text },
    { name: /zip/.test(data.type) ? 'project.zip' : 'project.json', data: new Uint8Array(await data.arrayBuffer()) },
    ...(shot ? [{ name: 'view.jpg', data: new Uint8Array(await shot.arrayBuffer()) }] : []),
  ];
  await saveFile(`${APP_NAME} feedback.zip`, new Blob([zipFiles(files) as BlobPart], { type: 'application/zip' }), 'application/zip');
  return 'Saved to your computer. Add the file to your feedback.';
}

/** File > Send Feedback, and the button. */
export function openFeedback() {
  const to = places();
  const said = h('p', { class: 'fb-said', role: 'status' });
  const text = h('textarea', { id: 'fb-details', rows: '9', spellcheck: 'false', 'aria-label': 'Technical details' });
  text.value = details();
  const copy = h('button', { class: 'btn', id: 'fb-copy', type: 'button' }, 'Copy details');
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(text.value); said.textContent = 'Copied. Paste them into your feedback.'; } catch {
      text.focus(); text.select();
      said.textContent = 'Selected. Press Ctrl+C, then paste them into your feedback.';
    }
  };
  const project = h('input', { type: 'checkbox', id: 'fb-project' });
  const save = h('button', { class: 'btn', id: 'fb-save', type: 'button' }, 'Save picture');
  project.onchange = () => { save.textContent = project.checked ? 'Save picture and project' : 'Save picture'; };
  save.onclick = async () => {
    save.disabled = true;
    try { said.textContent = await saveFiles(project.checked, text.value); } catch (e) {
      said.textContent = `Could not save: ${(e as Error).message}`;
    } finally { save.disabled = false; }
  };
  const aside = h('aside', { class: 'fb-side' },
    h('h3', {}, 'Technical details'),
    h('p', {}, 'These help us find a problem',
      to.form ? '. The form cannot see them, so copy them into it.' : ', and go with your message.',
      ' Change or delete anything you would rather not share.'),
    text, copy,
    h('h3', {}, 'Picture and project'),
    h('p', {}, 'Not included unless you add them. Save them to your computer, then ', to.form ? 'upload the file in the form.' : 'attach the file.'),
    h('label', { class: 'fb-check' }, project, 'Include my project'),
    save, said);

  if (to.form) {
    const frame = h('iframe', { src: to.form, title: 'Feedback form', referrerpolicy: 'no-referrer', allow: 'clipboard-write' });
    const main = h('div', { class: 'fb-main' }, frame,
      h('p', {}, 'The form is a page of another site, which sees that you opened it. The app adds nothing to it. If it does not show, ',
        h('a', { href: to.form, target: '_blank', rel: 'noopener noreferrer' }, 'open it in a new tab'), '.'));
    const both = h('div', { class: 'fb fb-form' }, main, aside);
    return modal({ title: 'Send Feedback', width: 'min(1120px, 96vw)', build: (b) => b.append(both), buttons: [{ label: 'Close', primary: true }] });
  }

  const message = h('textarea', { id: 'fb-message', rows: '8', placeholder: 'What happened, or what would you like to see?' });
  // (links, their addresses written as they are followed, so that a mail program or a tab opens as from any page)
  const way = (id: string, label: string, primary: boolean, address: () => string, blank: boolean) => {
    const tab = blank ? { target: '_blank', rel: 'noopener noreferrer' } : {};
    const a = h('a', { id, class: `btn${primary ? ' primary' : ''}`, href: address(), ...tab }, label);
    const write = () => { a.href = address(); };
    message.addEventListener('input', write);
    text.addEventListener('input', write);
    return a;
  };
  const ways = h('div', { class: 'fb-ways' },
    to.email ? way('fb-email', 'Write an Email', true, () => mailTo(to.email, message.value, text.value), false) : null,
    to.issues ? way('fb-public', 'Post a Public Report', !to.email, () => reportAt(to.issues, message.value, text.value), true) : null);
  const main = h('div', { class: 'fb-main' },
    h('label', { for: 'fb-message' }, 'Your feedback'), message, ways,
    h('p', {}, 'Nothing is sent from here.',
      to.email ? ` Write an Email opens your mail program with a message to ${to.email}, which you send.` : '',
      to.issues ? ' Post a Public Report opens the project\'s list of reports in a new tab, where anyone can read what you post.' : '',
      to.issues ? ' It needs an account there.' : ''));
  const all = h('div', { class: 'fb' }, main, aside);
  const dlg = modal({ title: 'Send Feedback', width: 'min(820px, 96vw)', build: (b) => b.append(all), buttons: [{ label: 'Close' }] });
  message.focus();
  return dlg;
}
