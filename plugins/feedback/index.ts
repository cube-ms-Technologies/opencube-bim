// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Feedback button, at the top right and in the File menu. Feedback goes to the edition's repository on GitHub as a
// report, or as an email to its makers (the edition's branding: sourceUrl, email), written by the app and sent by the
// person. With neither there is no button. The app itself sends nothing: report.ts says what it offers to add.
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
    if (!to.email && !to.issues) return;
    api.whatsNew.notes(WHATS_NEW_NOTES);
    api.icons.register('feedback', '<path d="M5 6h22v16H15l-6 6v-6H5z"/><path style="stroke:var(--icon-accent,#3d8dbb)" d="M10 11.5h12M10 16.5h8"/>');
    api.commands.register('feedback', {
      label: 'Send Feedback', also: ['Report a Problem', 'Suggest an Idea'], icon: 'feedback', path: 'File',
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
