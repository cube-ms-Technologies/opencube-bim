// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The colours a person's initials are shown on (avatarColor, src/ui/brand.js) stand out from the white
// of the initials, 4.5 to 1 at least (WCAG 1.4.3): node tests/avatar_colours.mjs
const { avatarColor } = await import('../src/ui/brand.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
// (names enough to give every colour of the list)
const colours = new Set(Array.from({ length: 200 }, (_, i) => avatarColor(`Person ${i}`)));
const low = [...colours].map((c) => [c, 1.05 / (lum(c) + 0.05)]).filter(([, r]) => r < 4.5);
ok(colours.size >= 6 && !low.length, `each of the ${colours.size} avatar colours is 4.5:1 or more against white${low.length ? `: ${low.map(([c, r]) => `${c} ${r.toFixed(2)}`).join(', ')}` : ''}`);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
