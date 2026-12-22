// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Values from a project that go into CSS or an SVG paint, checked first: a colour, or one of a few
// words. What a file holds is then only ever a value, never more CSS ("#fff;background-image:url(...)"
// is no colour, and "center;background:url(...)" no alignment).

/** A colour as projects keep them, '#rgb' up to '#rrggbbaa'; `fallback` for anything else. */
export const cssColor = (v         , fallback = '')         => (typeof v === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(v) ? v : fallback);

/** `v` when it is one of `words`; `fallback` for anything else. */
export const cssWord = (v         , words                   , fallback        )         => (typeof v === 'string' && words.includes(v) ? v : fallback);
