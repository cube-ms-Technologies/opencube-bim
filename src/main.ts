// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Start-up: reads the edition's manifest (its plugins and name: src/kernel/editions.js) and starts
// the app in it (src/app.js). The edition is the one the address names (?edition=open), else the
// page's <meta name="opencube-edition">, else `open`. The name, and the namespace the edition's earlier
// builds kept things under (src/kernel/namespace.js), are set before any app module loads, so each reads
// the right one.
import { setBranding, APP_NAME, showPageIcon } from './ui/brand.js';
import { setFormerNamespace, carryOverStorage } from './kernel/namespace.js';
import { notArrived } from './core/failures.js';

// what the page shows when the app does not start: the reason, in words, and a way to try again
function didNotStart(err: unknown) {
  console.error(err);
  const box = document.createElement('div');
  box.id = 'did-not-start';
  box.setAttribute('role', 'alert');
  box.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:24px;background:#fff;color:#1f2933;font:15px/1.5 system-ui,sans-serif';
  const inner = document.createElement('div'), head = document.createElement('h1'), why = document.createElement('p'), again = document.createElement('button');
  inner.style.maxWidth = '640px';
  head.style.cssText = 'font-size:18px;margin:0 0 8px';
  head.textContent = `${APP_NAME} did not start`;
  why.style.margin = '0 0 16px';
  why.textContent = notArrived(err)
    ? 'A part of the app did not arrive. Check the connection and load the page again.'
    : String((err as Error | null | undefined)?.message || err);
  again.type = 'button';
  again.style.cssText = 'min-height:44px;padding:0 18px;border:1px solid #9aa5b1;border-radius:8px;background:#fff;'
    + 'color:inherit;font:inherit;font-weight:600;cursor:pointer';
  again.textContent = 'Load the page again';
  again.onclick = () => location.reload();
  inner.append(head, why, again);
  box.append(inner);
  document.body.append(box);
  document.body.classList.add('started');
}

const named = new URLSearchParams(location.search).get('edition') || document.querySelector<HTMLMetaElement>('meta[name="opencube-edition"]')?.content || 'open';
try {
  // (a name, never an address: what is loaded is a manifest this build was given)
  if (!/^[a-z][a-z0-9-]*$/.test(named)) throw new Error(`'${named}' is not the name of an edition.`);
  const res = await fetch(new URL(`../editions/${named}.json`, import.meta.url));
  if (!res.ok) throw new Error(`There is no edition '${named}' here.`);
  const manifest = await res.json();
  setBranding(manifest.branding);
  // what the edition's earlier builds kept in this browser carries over, before anything reads it
  setFormerNamespace(manifest.kernel?.formerly);
  carryOverStorage();
  document.title = APP_NAME;
  // the page's icon: the edition's own where it gives one, else the openCUBE mark or a plain cube (showPageIcon in ui/brand.js)
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (icon) showPageIcon(icon);
  const { start } = await import('./app.js');
  await start(manifest);
} catch (err) {
  didNotStart(err);
}
