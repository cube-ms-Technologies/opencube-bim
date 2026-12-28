// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Who open.cube.ms signed in (hosting/open.cube.ms/README.md). Beside its session the site sets a cookie that the page's
// scripts may read: base64url of the JSON { email, firstName, lastName }. It says whom to greet, never what someone may
// do: anyone can change their own.

/** The person a page's cookies name for the app `app`: { email, name }, each '' where the account has none; null where
 *  there is no such cookie, or one that cannot be read. */
export function person(cookies, app) {
  const start = `__Host-user-${app}=`;
  const held = cookies.split('; ').find((c) => c.startsWith(start));
  if (!held) return null;
  try {
    const bytes = Uint8Array.from(atob(held.slice(start.length).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const { email, firstName, lastName } = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    const text = (v) => (typeof v === 'string' ? v.trim() : '');
    return { email: text(email), name: `${text(firstName)} ${text(lastName)}`.trim() };
  } catch { return null; }
}

/** Gives the page the person's name, where the app looks for one (src/app.ts): <meta name="opencube-user">. */
export function givePageName(document, name) {
  if (!name) return;
  const meta = document.createElement('meta');
  meta.name = 'opencube-user';
  meta.content = name;
  document.head.append(meta);
}
