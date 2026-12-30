// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The first script of the page where a site serves the app (hosting/prepare.mjs bundles it into site.js): it gives the
// page the name of the person the site signed in, reports the app's faults with Sentry, as reports.mjs says, and counts
// the page's visits with Google Analytics, as measure.mjs says.
// prepare.mjs puts in USER_COOKIE, the cookie that names that person ('' for none), SENTRY_DSN, where reports go ('' for
// nowhere), SITE_HOST, the one host they may come from and visits are counted at, GA_MEASUREMENT_ID, the data stream
// that counts them ('' for none), and RELEASE, the version.
import { init, captureException, captureMessage, globalHandlersIntegration } from '@sentry/browser';
import { measure } from './measure.mjs';
import { person, givePageName } from './person.mjs';
import { browserOf, PRINTED, reporter } from './reports.mjs';

const who = USER_COOKIE ? person(document.cookie, USER_COOKIE) : null;
givePageName(document, who?.name);

// (there alone: a copy served anywhere else reports nothing, whatever it was made ready with)
if (SENTRY_DSN && SITE_HOST && location.protocol === 'https:' && location.hostname === SITE_HOST) {
  const self = document.currentScript.src, base = new URL('./', self).href;
  const report = reporter({ base, self, email: who?.email, browser: browserOf(navigator.userAgent), online: () => navigator.onLine });
  init({
    dsn: SENTRY_DSN, release: RELEASE, environment: 'open',
    // errors alone: no timing, recording, clicks or lines printed before, which hold names of files and of what is in them
    defaultIntegrations: false, integrations: [globalHandlersIntegration()], maxBreadcrumbs: 0,
    sendDefaultPii: false, sendClientReports: false, attachStacktrace: true,
    // (were this to throw, Sentry would report that in its own way, with all it gathered)
    beforeSend(event, hint) { try { return report(event, hint); } catch { return null; } },
  });
  // The app prints what goes wrong in what it catches, and prints an error alone where it tells the person of it
  // (src/kernel/commands.ts), with a word before it where it does not (src/core/events.ts). What it goes on without it
  // prints as a warning (an element it cannot draw, a project it cannot open, an autosave it cannot write), and tells the
  // person: an error in one is heard as one it told them of, and a warning with no error in it is none.
  const { error, warn } = console;
  const hear = (said, told) => {
    const err = said.find((x) => x instanceof Error);
    if (err) captureException(err, { data: { told } });
    return !!err;
  };
  console.error = (...said) => { error.apply(console, said); if (!hear(said, said.length === 1)) captureMessage(PRINTED, 'error'); };
  console.warn = (...said) => { warn.apply(console, said); hear(said, true); };
}

// (there alone, as reports: a copy served anywhere else counts no visits, whatever it was made ready with)
if (GA_MEASUREMENT_ID && SITE_HOST && location.protocol === 'https:' && location.hostname === SITE_HOST) measure(window, GA_MEASUREMENT_ID);
