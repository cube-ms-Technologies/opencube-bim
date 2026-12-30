// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What can go with someone's feedback, and where it can go. The details are text the person sees and can change
// before it goes anywhere: the version, the browser, how large the project is, the last steps and errors of this
// visit. They leave out the project's name, its views' names, the page's address and who the person is.
import { app } from '../../src/plugin.js';
import { APP_NAME, BUILD, branding } from '../../src/plugin/ui.js';

/** Where feedback can go: the site's form, an email address, and the page that starts a public report ('' for none of each). */
export interface Places { form: string; email: string; issues: string }

/** The form the page gives, only as an https address; the email and the public list of the edition's branding. */
export function places(): Places {
  const given = typeof document === 'undefined' ? '' : document.querySelector<HTMLMetaElement>('meta[name="opencube-feedback"]')?.content ?? '';
  const { email, sourceUrl } = branding();
  const repo = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+?(?=(?:\.git)?\/?$)/.exec(sourceUrl)?.[0];
  return { form: /^https:\/\/\S+$/.test(given) ? given : '', email, issues: repo ? `${repo}/issues/new` : '' };
}

const MOST_STEPS = 30, MOST_ERRORS = 5;
const steps: string[] = [], errors: string[] = [];
function keep(list: string[], line: string, most: number) {
  if (list.at(-1) === line) return;
  list.push(line);
  if (list.length > most) list.shift();
}
function failed(e: unknown, where: string) {
  const message = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  if (!message.trim()) return; // (what a browser's extension throws with nothing to say)
  const stack = e instanceof Error ? (e.stack ?? '').split('\n').filter((l) => /^\s*at |@/.test(l)) : [];
  const at = stack.slice(0, 4).map((l) => l.trim().replaceAll(location.origin, ''));
  keep(errors, [`${where}: ${message}`, ...at].join('\n  '), MOST_ERRORS);
  keep(steps, `error in ${where}`, MOST_STEPS);
}

/** Keeps the last steps and errors in memory, for details(), until the function it returns is called. */
export function record(): () => void {
  const onError = ({ error, message }: { error?: unknown; message: string }) => failed(error ?? message, 'the page');
  const onReject = ({ reason }: { reason?: unknown }) => failed(reason, 'the page');
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onReject);
  const offs = [
    app.bus.on('command', ({ label }: { label: string }) => keep(steps, label, MOST_STEPS)),
    app.bus.on('commandError', ({ err, label }: { err: unknown; label: string }) => failed(err, label)),
    app.bus.on('docchange', (evt?: { kind?: string; name?: string }) => {
      if (!evt?.name || evt.kind === 'remote') return;
      const how = evt.kind === 'undo' ? 'undid ' : evt.kind === 'redo' ? 'redid ' : 'edit: ';
      keep(steps, `${how}${evt.name}`, MOST_STEPS);
    }),
  ];
  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onReject);
    for (const off of offs) off();
    steps.length = errors.length = 0;
  };
}

function projectSize(): string {
  const d = app.doc;
  if (!d) return 'none open';
  const count = new Map<string, number>();
  for (const e of d.c.elements.values()) count.set(e.cat, (count.get(e.cat) ?? 0) + 1);
  const most = [...count].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([cat, n]) => `${n} ${cat}`).join(', ');
  return `${d.c.elements.size} elements${most ? ` (${most})` : ''}, ${d.c.views.size} views, ${d.levels().length} storeys`;
}

/** The details, as the text that is offered. */
export function details(): string {
  return [
    `Version: ${APP_NAME} ${BUILD}`,
    `Browser: ${navigator.userAgent}`,
    `Window: ${window.innerWidth} x ${window.innerHeight} at ${window.devicePixelRatio || 1}x`,
    `Project: ${projectSize()}`,
    `Errors: ${errors.length ? `\n${errors.join('\n')}` : 'none'}`,
    `Last steps: ${steps.length ? `\n${steps.join('\n')}` : 'none'}`,
  ].join('\n');
}

/** Text cut to what an address can carry once it is written in it, saying so where it was. */
export function fitting(text: string, most: number): string {
  if (encodeURIComponent(text).length <= most) return text;
  const end = '\n(cut short)', chars = [...text];
  let lo = 0, hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (encodeURIComponent(chars.slice(0, mid).join('') + end).length <= most) lo = mid; else hi = mid - 1;
  }
  return chars.slice(0, lo).join('') + end;
}
const both = (message: string, more: string) => [message.trim(), more.trim()].filter(Boolean).join('\n\n----\n');
/** The address that opens an email to `to` with the feedback written in it (mail programs take about 2,000 characters). */
export function mailTo(to: string, message: string, more: string): string {
  const body = fitting(both(message, more), 1800).replaceAll('\n', '\r\n');
  return `mailto:${to}?subject=${encodeURIComponent(`${APP_NAME} feedback`)}&body=${encodeURIComponent(body)}`;
}
/** The address that opens a public report with the feedback written in it. */
export const reportAt = (issues: string, message: string, more: string) => `${issues}?body=${encodeURIComponent(fitting(both(message, more), 6000))}`;

/** The view that is open as a picture (JPEG, at most 1600 pixels wide); null for a view that is a table. */
export async function picture(): Promise<Blob | null> {
  const pane = app.ui?.activeView?.el;
  if (!pane) return null;
  const R = pane.getBoundingClientRect();
  const drawn = [...pane.querySelectorAll('canvas')].filter((c) => c.width > 0 && c.getBoundingClientRect().width > 0);
  if (!drawn.length || !R.width) return null;
  const k = Math.min(window.devicePixelRatio || 1, 1600 / R.width);
  const out = document.createElement('canvas');
  out.width = Math.round(R.width * k);
  out.height = Math.round(R.height * k);
  const g = out.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, out.width, out.height);
  for (const c of drawn) {
    const r = c.getBoundingClientRect();
    g.drawImage(c, (r.left - R.left) * k, (r.top - R.top) * k, r.width * k, r.height * k);
  }
  return new Promise((done) => out.toBlob(done, 'image/jpeg', 0.85));
}
