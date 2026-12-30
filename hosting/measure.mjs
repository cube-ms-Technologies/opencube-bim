// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What a site that counts its visits (hosting/README.md) tells Google Analytics of the page, and what it never does.
//
// The page's first script (start.mjs) starts Google's tag here, before anything of the app has run: it gives the tag its
// commands in window.dataLayer and loads gtag.js for the data stream. What the tag is told is set once, before it starts,
// for every event it sends to whatever it sends to: the title the page was built with; the address without what follows
// # and without its query, but for the tags of a campaign that brought someone (utm_source and the others, and gclid);
// and the site the person came from, without its page or query. The app names its window after the project that is
// open (src/ui/shell.ts), and the tag would read that title with each event: so no name of a project or of a file is
// sent, nor what a link put in an address, where the site's Google Analytics property keeps off the four settings
// hosting/README.md names (What is measured), whose events would send them of their own. Google signals and ad
// personalisation are off. The tag keeps its cookies where Google Analytics keeps them anywhere, on the site's domain:
// where the site counts its other pages with the same Google Analytics, someone who goes from them to the editor is
// one visitor, in one visit. Nobody is named: no user id, email or name, and no event of the app's own.

/** Google's tag: the script that sends Google Analytics what the page pushes to window.dataLayer. */
export const GOOGLE_TAG = 'https://www.googletagmanager.com/gtag/js';
// the parts of the query that are kept: a campaign's tags (utm_source, utm_medium, utm_campaign...) and an ad's (gclid)
const CAMPAIGN = /^(?:utm_\w+|gclid)$/;

/** The address of the page at `href` as Google is told it: without what follows #, nor its query but for a campaign's tags. */
export function addressOf(href) {
  const url = new URL(href);
  url.search = new URLSearchParams([...url.searchParams].filter(([key]) => CAMPAIGN.test(key))).toString();
  url.hash = '';
  return url.href;
}

/** Where someone came from as Google is told it: the site of the address `referrer` (https://<host>/), without its page,
 *  its query or what follows #; '' for none, and for an address with no host. A browser gives the whole address of a
 *  page on the same host, or of one whose policy lets it, and a query there can hold anything (a code that signs
 *  someone in). */
export function referrerOf(referrer) {
  try {
    const { protocol, host } = new URL(referrer);
    return host ? `${protocol}//${host}/` : '';
  } catch { return ''; }
}

/** What the tag is told: of the page in the window `win`, as it is now; and that Google signals and ad personalisation
 *  are off. */
export function settingsOf(win) {
  const { document } = win;
  return {
    page_title: document.title, page_location: addressOf(win.location.href), page_referrer: referrerOf(document.referrer),
    allow_google_signals: false, allow_ad_personalization_signals: false,
  };
}

/** Starts Google's tag in the window `win` for the data stream `id` (G-...), and tells it what settingsOf says, for every
 *  event. */
export function measure(win, id) {
  const settings = settingsOf(win);
  win.dataLayer ??= [];
  const { dataLayer } = win;
  function gtag() {
    // biome-ignore lint/complexity/noArguments: Google's tag takes a command only as the arguments of a call, not as an array
    dataLayer.push(arguments);
  }
  // (set comes before the tag starts, as Google's reference has it for what is set for the page: it holds for every
  // event and every destination, one the site adds to its Google tag among them. The data stream's own config says the
  // same, and sends its first page view)
  gtag('set', settings);
  gtag('js', new Date());
  gtag('config', id, { ...settings });
  const script = win.document.createElement('script');
  script.async = true;
  script.src = `${GOOGLE_TAG}?id=${encodeURIComponent(id)}`;
  win.document.head.append(script);
}
