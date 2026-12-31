// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The picture on the message of the first visit (./message.js): a laptop with a model on its screen, and a tick. Its
// colours are in styles/viewer-home.css, for both themes.
import { esc } from '../widgets.js';

/** The laptop, with `model` (an image's address; nothing where there is none) on its screen. */
export const laptop = (model: string | undefined): string => `<svg class="mvm-art" viewBox="0 0 320 156" aria-hidden="true">
<defs><linearGradient id="mvm-sky" x1="0" y1="0" x2="0" y2="1"><stop class="mvm-sky-a" offset="0"/><stop class="mvm-sky-b" offset="1"/></linearGradient>
<clipPath id="mvm-screen"><rect x="66" y="13" width="188" height="112" rx="5"/></clipPath></defs>
<rect class="mvm-case" x="59" y="6" width="202" height="126" rx="11"/>
<rect x="66" y="13" width="188" height="112" rx="5" fill="url(#mvm-sky)"/>
${model ? `<image clip-path="url(#mvm-screen)" href="${esc(model)}" x="70" y="17" width="180" height="112" preserveAspectRatio="xMidYMid meet"/>` : ''}
<path class="mvm-base" d="M34 132h252l15 11a5 5 0 0 1-3 9H22a5 5 0 0 1-3-9z"/>
<path class="mvm-lip" d="M134 132h52l-4 6h-44z"/>
<circle class="mvm-tick" cx="276" cy="28" r="23"/>
<path d="M265.5 28.5l7.5 7.5 14-14.5" fill="none" stroke="#fff" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
