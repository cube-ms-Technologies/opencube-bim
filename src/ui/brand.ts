// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Branding: the product's name, the openCUBE mark, the edition's own logo and page icon, and the line
// icons of the shell (portal bar, project window). Ribbon tool icons are in icons.js.
// The values here are defaults: src/main.js applies the edition manifest's `branding` through
// setBranding before the app is loaded, so every module reads the edition's values.
export let APP_NAME = 'openCUBE BIM';
let about = 'building information modelling in the browser for architects and engineers.';
let links: BrandLink[] = [];
// the maker's name, shown beside the product (theme names, Walk's figures); '' for none
let maker = '';
// the mark it shows (in the portal bar where it gives no logo of its own): 'opencube' (the openCUBE mark), or '' for none
let mark = '';
// what About says of the build's terms: its copyright line, its licence ({ label, url }, url optional) and
// the address of its source code; '' and null where the edition says none
let copyright = '';
let licence: BrandLicence | null = null;
let sourceUrl = '';
// where people can write to its makers ('' for none)
let email = '';
// the edition's own logo, drawn in the portal bar in place of the mark (null for none), and its page icon ('' for none)
let logo: BrandLogo | null = null;
let icon = '';
const isUrl = (u: unknown): u is string => typeof u === 'string' && /^https?:\/\/\S+$/.test(u);
/** A link About shows: its label and its address. */
export interface BrandLink { label: string; url: string }
/** The licence About names: its label, and the address of its text ('' for none). */
export interface BrandLicence { label: string; url: string }
/** The edition's logo: its file (ownFile), its alt text ('' for the maker's name, else the product's), the height it is drawn at in pixels, and its width over its height (null: the file's own). */
export interface BrandLogo { src: string; alt: string; height: number; aspect: number | null }
/** An edition's branding as its manifest gives it: each field is checked before it is taken. */
export interface BrandingIn {
  name?: unknown; about?: unknown; links?: unknown; maker?: unknown; mark?: unknown;
  copyright?: unknown; licence?: { label?: unknown; url?: unknown } | null; sourceUrl?: unknown; email?: unknown;
  logo?: { src?: unknown; alt?: unknown; height?: unknown; aspect?: unknown } | null; icon?: unknown;
}

// A file of the build's own that the branding names (its logo, its icon): a path in the app's folder, where
// index.html is ("editions/<id>/logo.svg"), to an SVG or PNG. Never an address (so never the network's), a
// path out of the folder (..), from its top (/) or to a hidden name (.x); nothing that is not a plain name.
// tools/build.mjs carries these files into a build by the same rule.
const OWN_FILE = /^(?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.(?:svg|png)$/i;
/** The path if it names a file of the build's own (an SVG or PNG in the app's folder), else ''. */
export const ownFile = (p: unknown): string => (typeof p === 'string' && OWN_FILE.test(p.trim()) ? p.trim() : '');
// the heights a logo is drawn at: the portal bar is 34 pixels high at its smallest (the mark is drawn at 22)
const LOGO_H = { min: 12, max: 34, mark: 22 };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
// (what an edition gives that is not a file of its own is left out, and said so on the console)
const refused = (key: string, v: unknown) => console.warn(`branding.${key}: ${String(JSON.stringify(v)).slice(0, 100)} is not a file of this build (a path in the app's folder to an SVG or PNG), so it is left out.`);
function takeLogo(l: BrandingIn['logo']): BrandLogo | null {
  if (l == null) return null;
  const src = ownFile(l.src);
  if (!src) { refused('logo.src', l.src); return null; }
  return {
    src,
    alt: typeof l.alt === 'string' ? l.alt.trim() : '',
    height: positive(l.height) ? clamp(Math.round(l.height), LOGO_H.min, LOGO_H.max) : LOGO_H.mark,
    aspect: positive(l.aspect) ? clamp(l.aspect, 0.1, 20) : null,
  };
}

/** The app's name with "a" or "an" before it, as a sentence needs ("an openCUBE BIM project"). */
export const aApp = () => `${/^[aeiou]/i.test(APP_NAME) ? 'an' : 'a'} ${APP_NAME}`;

/** Take an edition's branding: { name, about, links: [{ label, url }], maker, mark, copyright, licence: { label, url }, sourceUrl, email, logo: { src, alt, height, aspect }, icon }. What it leaves out stays as it is. */
export function setBranding(b: BrandingIn | null = {}) {
  if (typeof b?.name === 'string' && b.name.trim()) APP_NAME = b.name.trim();
  if (typeof b?.about === 'string') about = b.about;
  if (typeof b?.maker === 'string') maker = b.maker.trim();
  if (typeof b?.mark === 'string') mark = b.mark.trim();
  if (Array.isArray(b?.links)) links = b.links.filter((l) => l && isUrl(l.url)).map((l) => ({ label: String(l.label || l.url), url: String(l.url) }));
  if (typeof b?.copyright === 'string') copyright = b.copyright.trim();
  if (b?.licence === null) licence = null;
  else if (typeof b?.licence?.label === 'string' && b.licence.label.trim()) licence = { label: b.licence.label.trim(), url: isUrl(b.licence.url) ? b.licence.url : '' };
  if (typeof b?.sourceUrl === 'string') sourceUrl = isUrl(b.sourceUrl) ? b.sourceUrl : '';
  if (typeof b?.email === 'string') email = /^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/.test(b.email.trim()) ? b.email.trim() : '';
  if (b && 'logo' in b) logo = takeLogo(b.logo);
  if (b && 'icon' in b) { icon = ownFile(b.icon); if (!icon && b.icon) refused('icon', b.icon); }
}
/** The edition's logo as it is drawn: its alt text the maker's name or the product's where it gives none. */
const logoNow = (): BrandLogo | null => logo && { ...logo, alt: logo.alt || maker || APP_NAME };
/** The branding taken: what About shows of the product ({ name, about, links, maker, mark, copyright, licence, sourceUrl, email }), and the edition's logo and page icon. */
export const branding = () => ({ name: APP_NAME, about, links, maker, mark, copyright, licence, sourceUrl, email, logo: logoNow(), icon });
/** The third-party notices, beside the page in every build (tools/notices.mjs writes them). */
export const NOTICES_PAGE = 'THIRD-PARTY-NOTICES.md';
/** The names of the light and dark themes: the maker's ("Acme Light"), or plain where there is none. */
export const themeNames = () => ({ light: `${maker ? `${maker} ` : ''}Light`, dark: `${maker ? `${maker} ` : ''}Dark` });
export const VERSION = '0.1.0';
/** Version, commit and build date, where a build of the site stamps them in the page; plain VERSION when run from the repo. */
export const BUILD = (typeof document !== 'undefined' && document.querySelector<HTMLMetaElement>('meta[name="opencube-build"]')?.content) || `${VERSION} (local)`;
/** The commit a build was made from, where tools/build.mjs stamped one (a checkout with no changes): '' otherwise. */
export const COMMIT = ((typeof document !== 'undefined' && document.querySelector<HTMLMetaElement>('meta[name="opencube-commit"]')?.content) || '').match(/^[0-9a-f]{40}$/)?.[0] || '';
/** Where the source code of what runs is: the edition's source at the build's commit where both are known and the
 *  source is on GitHub or GitLab, else the edition's source address as it is. */
export function sourceOf(url: string, commit = COMMIT): string {
  if (!url || !commit) return url;
  const m = /^(https:\/\/(github\.com|gitlab\.com)\/[\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(url);
  return m ? `${m[1]}/${m[2] === 'gitlab.com' ? '-/tree' : 'tree'}/${commit}` : url;
}

let seq = 0; // (gradient ids, unique per use)

// The openCUBE mark (the design's final vector, 1000 x 698.52): the CUBE mark's slab and gap with a square pit,
// walls and floor, its top cut at the CUBE mark's height; each piece with the CUBE logo's gradient, over its own
// bounds. Shown where an edition names it in its branding (mark: 'opencube').
const OC_W = 1000, OC_H = 698.52;
const OC_PIECES = [
  'M500 505.99L982.05 227.67L587.71 0H412.29L17.95 227.67ZM437.37 93.59H562.63L794.87 227.67L500 397.91L205.13 227.67Z',
  'M482.05 688.16V537.07L0 258.76V409.85Z',
  'M1000 409.85V258.76L517.95 537.07V688.16Z',
  'M553.02 129.49H517.95V223.08H527.94L629.49 281.71L723.08 227.67Z',
  'M446.98 129.49L276.92 227.67L370.51 281.71L472.06 223.08H482.05V129.49Z',
  'M500 356.47L593.59 302.43L518.32 258.97H481.68L406.41 302.43Z',
];
const OC_STOPS = '<stop offset="0.385" stop-color="#6BBBE3"/><stop offset="0.922" stop-color="#4794BA"/>';
function ocBody(id: string) {
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">${OC_STOPS}</linearGradient></defs>`
    + OC_PIECES.map((d) => `<path d="${d}" fill="url(#${id})" fill-rule="evenodd"/>`).join('');
}
/** The openCUBE mark, `height` pixels high. */
export function openCubeMark(height = 20) {
  return `<svg class="ocube-mark" width="${Math.round((height * OC_W) / OC_H * 10) / 10}" height="${height}" viewBox="0 0 ${OC_W} ${OC_H}" role="img" aria-label="openCUBE">${ocBody(`oc${++seq}`)}</svg>`;
}

// The page's icon: the openCUBE mark in its square where the edition names it, else a plain cube.
const OPENCUBE_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1282.05 1282.05"><g transform="translate(141.03 291.76)">${ocBody('g')}</g></svg>`;
const PLAIN_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#4794ba" stroke-width="1.7" stroke-linejoin="round"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/></svg>';
/** The page's icon for the branding taken, as a data: address for <link rel="icon">. */
export function pageIcon() {
  const svg = mark === 'opencube' ? OPENCUBE_ICON : PLAIN_ICON;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/**
 * Give the page its icon (<link rel="icon">): pageIcon() at once, then the edition's own icon once its
 * file has loaded. Where it does not load, the openCUBE mark or the plain cube stays.
 */
export function showPageIcon(link: HTMLLinkElement) {
  link.href = pageIcon();
  if (!icon) return;
  const file = icon;
  const probe = document.createElement('img');
  probe.onload = () => { link.href = file; };
  probe.src = file;
}

/**
 * Fill the portal bar's brand (#brand): the edition's logo where it gives one, else the openCUBE mark
 * where it names it; with neither, the brand is hidden, and the divider after it. A logo whose file does
 * not load gives way to what is there without one. The logo is an <img> made here, its path and alt text
 * set as attributes, never written into HTML.
 */
export function showBrand(el: HTMLElement) {
  const without = () => {
    if (mark === 'opencube') { el.innerHTML = openCubeMark(22); el.title = APP_NAME; }
    else { el.hidden = true; if (el.nextElementSibling?.classList.contains('pb-div')) (el.nextElementSibling as HTMLElement).hidden = true; }
  };
  const L = logoNow();
  if (!L) { without(); return; }
  const img = document.createElement('img');
  img.className = 'pb-logo';
  img.alt = L.alt;
  img.height = L.height;
  if (L.aspect) img.width = Math.round(L.height * L.aspect);
  img.draggable = false;
  img.onerror = () => { img.remove(); without(); };
  img.src = L.src;
  el.title = APP_NAME;
  el.append(img);
}

// Shell icons: 24 grid, 1.7 stroke, round caps.
const UI: { [name: string]: string } = {
  search: '<circle cx="11" cy="11" r="7"/><path d="M16 16l5 5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7v.5"/><circle cx="12" cy="17.5" r=".8" fill="currentColor"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.6" r=".9" fill="currentColor"/>',
  dots: '<circle cx="12" cy="5.5" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="18.5" r="1.2" fill="currentColor"/>',
  save: '<path d="M4 4h13l3 3v13H4z"/><path d="M8 4v5h8V4M8 20v-6h8v6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  upload: '<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5"/><path d="M4 15v5h16v-5"/>',
  download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5"/><path d="M4 15v5h16v-5"/>',
  open: '<path d="M3 6h6l2 2h10v12H3z"/><path d="M3 10h18"/>',
  folder: '<path d="M3 6h6l2 2h10v11H3z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  chevron: '<path d="M8 10l4 4 4-4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  restore: '<path d="M4 12a8 8 0 1 0 2.3-5.7"/><path d="M4 4v4h4"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  model: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  keys: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8"/>',
  book: '<path d="M4 5.5A2 2 0 0 1 6 4h5v15H6a2 2 0 0 0-2 1zM20 5.5A2 2 0 0 0 18 4h-5v15h5a2 2 0 0 1 2 1z"/>',
  plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>',
  out: '<path d="M14 5h5v5M19 5l-8 8M17 14v5H5V7h5"/>',
  next: '<path d="M9 6l6 6-6 6"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  cross: '<path d="M6 6l12 12M18 6L6 18"/>',
  expand: '<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>',
};
export function uiIcon(name: string, size = 18) {
  return `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${UI[name] || UI.help}</svg>`;
}

/** A project file's icon (a page with a folded corner and a cube, coloured by type). */
export function fileIcon(size = 18) {
  return `<svg class="ico ft-ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="var(--ft-bim)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M12 10.5l3.5 2v4L12 18.5l-3.5-2v-4z"/><path d="M8.5 12.5l3.5 2 3.5-2M12 14.5v4"/></svg>`;
}

const CUBE = 88, CUBE_DX = CUBE * Math.cos(Math.PI / 6); // (the side of a cube below, and half its width as drawn)
/** An open cube, the mark's own shape, with the middle of its opening at cx, cy: its sides are coloured by class (styles/start.css). */
function openCube(cx: number, cy: number): string {
  const at = (x: number, y: number, z: number) => `${(cx + (x - y) * CUBE_DX / CUBE).toFixed(1)} ${(cy + (x + y) / 2 - z).toFixed(1)}`;
  const face = (part: string, ...pts: [number, number, number][]) => `<path class="sa-${part}" d="M${pts.map((p) => at(...p)).join('L')}Z"/>`;
  const A = CUBE, i = 12, o = A - i; // (its wall is 12 thick)
  // (it is as deep as it is wide: all that shows of its inside is the two far walls, each half of the opening)
  return face('left', [0, A, A], [A, A, A], [A, A, 0], [0, A, 0]) + face('right', [A, 0, A], [A, A, A], [A, A, 0], [A, 0, 0])
    + face('rim', [0, 0, A], [A, 0, A], [A, A, A], [0, A, A]) + face('in1', [i, i, A], [i, o, A], [o, o, A]) + face('in2', [i, i, A], [o, i, A], [o, o, A]);
}
/** Rows of open cubes on a sheet of w by h, fading in from the left between two places. `tones` names those a shade stronger, by row and place in it. */
function cubeRows(cls: string, w: number, h: number, from: number, full: number, tones: { [at: string]: string }): string {
  let cubes = '';
  for (let row = -1; row * CUBE * 1.5 < h; row++) {
    for (let n = 0; ; n++) {
      const x = w - 532 - 6 * CUBE_DX + (2 * n + Math.abs(row % 2)) * CUBE_DX, tone = tones[`${row} ${n}`];
      if (x > w + CUBE_DX) break;
      const shows = tone ? 1 : Math.min(1, (x - from) / (full - from));
      if (shows > 0.05) cubes += `<g class="sa-${tone ?? 'pale'}" opacity="${shows.toFixed(2)}">${openCube(x, 44 + row * CUBE * 1.5)}</g>`;
    }
  }
  return `<svg class="ss-art ${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">${cubes}</svg>`;
}
/** The start screen's picture: rows of open cubes, three of them a shade stronger. There are more of them, not larger ones, on a large screen. */
export function startArt(): string {
  return cubeRows('ss-art-small', 880, 440, 400, 630, { '1 5': 'deep', '0 6': 'mid', '2 6': 'mid' })
    + cubeRows('ss-art-large', 1500, 640, 560, 1060, { '2 5': 'deep', '1 4': 'mid', '3 6': 'mid', '0 7': 'mid' });
}
/** What stands for a project that has no picture: one open cube. */
export const cubeTile = () => `<svg class="ss-art" viewBox="-200 -120 400 280" aria-hidden="true"><g class="sa-mid">${openCube(0, 0)}</g></svg>`;

/** A sparkle: the mark of What's new. */
export const SPARKLE = '<svg class="ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5l1.6 4.6 4.6 1.6-4.6 1.6L12 15.9l-1.6-4.6-4.6-1.6 4.6-1.6z"/><path d="M18.5 14.5l.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7z"/></svg>';
export const WIN_MIN = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M2.5 7h9"/></svg>';
export const WIN_MAX = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="2.5" y="2.5" width="9" height="9" rx="1"/></svg>';
export const WIN_RESTORE = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="2.5" y="4.5" width="7" height="7" rx="1"/><path d="M4.5 4.5V3a.5.5 0 0 1 .5-.5h6a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-.5.5H9.5"/></svg>';
export const WIN_CLOSE = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8"/></svg>';

/** Initials and a stable avatar colour for a person's name. */
export function initials(name: string | null | undefined) {
  const p = String(name || '?').trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] || '?') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}
// (each at least 4.5:1 against the white of the initials on it, WCAG 1.4.3)
const AVATARS = ['#2f7aa0', '#3c7c9c', '#1f5f80', '#537e68', '#8467a9', '#a26744', '#3c7c8c', '#65768a'];
export function avatarColor(name: string | null | undefined) {
  let h = 0;
  for (const c of String(name || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATARS[h % AVATARS.length];
}
