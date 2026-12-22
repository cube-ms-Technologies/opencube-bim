// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The sign-in gate of the editor at www.cube.ms (hosting/cube.ms/README.md): hosting/cube.ms/prepare.mjs writes it
// into the release as cube-gate.js, and its tag before the page's first script, so it runs before anything else
// of the page. The editor there is for people signed in to CUBE, which sets the cookie cube_logged_in=1 on cube.ms
// when someone signs in and clears it when they sign out. Without it, the page stops loading and goes to the
// openCUBE BIM page, which asks them to sign in (#sign-in).
// The page is served at /open/bim/app alone: www.cube.ms answers an address that ends in a slash with a redirect
// to the same address without it, so the gate must never send anyone to /open/bim/app/, which would come straight
// back here. The page finds its files through the <base> that prepare.mjs gives it.
// This asks people to sign in; it locks nothing. The app is free software (AGPL-3.0-only) that anyone may run,
// and the cookie is one anyone can set.
if (!/(?:^|;\s*)cube_logged_in=1(?:;|$)/.test(document.cookie)) {
  window.stop();
  location.replace('https://www.cube.ms/open/bim#sign-in');
}
