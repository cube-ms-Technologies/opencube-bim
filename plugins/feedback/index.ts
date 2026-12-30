// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Feedback button, at the top right and in the File menu. Where feedback goes is not in the app's code:
//   a form     where the site that serves the app gives one (<meta name="opencube-feedback">, which hosting/prepare.mjs
//              writes), shown inside the app
//   otherwise  an email to the edition's makers or a report in their public list (the edition's branding: email,
//              sourceUrl), each written by the app and sent by the person
// With none of the three there is no button. The app itself sends nothing: report.ts says what it offers to add.
import { app, lazy } from '../../src/plugin.js';
import { places, record } from './report.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import type { Plugin } from '../../src/plugin-api/index.js';

export default {
  id: 'feedback',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api) {
    const to = places();
    if (!to.form && !to.email && !to.issues) return;
    api.whatsNew.notes(WHATS_NEW_NOTES);
    api.commands.register('feedback', {
      label: 'Send Feedback', also: ['Report a Problem', 'Suggest an Idea'], icon: 'text', path: 'File',
      run: lazy(() => import('./ui.js'), 'openFeedback'),
    });
    api.fileMenu.add({ order: 805, label: 'Send Feedback...', command: 'feedback' });
    if (typeof document === 'undefined') return;
    api.onDeactivate(record());
    api.styles.add(new URL('./feedback.css', import.meta.url));
    const button = document.createElement('button');
    button.id = 'feedback-btn';
    button.type = 'button';
    button.title = 'Report a problem or an idea';
    button.textContent = 'Feedback';
    button.onclick = () => app.commands.run('feedback');
    document.querySelector('.pb-tools')?.prepend(button);
    api.onDeactivate(() => button.remove());
  },
} satisfies Plugin;
