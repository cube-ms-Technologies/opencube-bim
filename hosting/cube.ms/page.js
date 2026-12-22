// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The script of the cube.ms pages that launch the editor, /open and /open/bim (hosting/cube.ms/README.md):
// hosting/cube.ms/prepare.mjs puts it beside the editor as cube-page.js, and the custom code of those pages loads it
// at the end of their body:
//   <script src="/open/bim/app/cube-page.js" defer></script>
// It acts on the pages' openCUBE BIM launchers alone: a button that opens a dialog (command="show-modal"), reads
// "Launch in Browser", and whose dialog links to openCUBE BIM on GitHub. The rest of a page (openCUBE CAD's dialog)
// is left as it is, and so is a page with no launcher.
//   signed in to CUBE   a launcher opens the editor in the same tab, instead of its dialog
//   signed out          the dialog's first action is a link to sign in to CUBE, which brings the visitor to the
//                       editor once signed in, and its link to GitHub comes second. While the dialog still says the
//                       editor is coming soon, it says how to start instead; wording written since in Webflow is kept
// The editor's page sends someone not signed in to /open/bim#sign-in (hosting/cube.ms/gate.js): there the dialog
// opens at once, or the editor, for someone who has signed in since.
// Signed in is read as the site's own script in the head of each page reads it: the cookie cube_logged_in=1, which
// CUBE sets on cube.ms when someone signs in and clears when they sign out; each time it is needed, so a visitor who
// signs in in another tab is seen as signed in on a page opened before.
// One classic script with no dependency, which leaves nothing global; loaded twice, it does what it does once.
// tests/hosting_cube_ms_page.mjs checks it, in a browser.
(() => {
  // (the editor's address has no last slash: www.cube.ms redirects one that ends in a slash to it)
  const MOUNT = '/open/bim/app';
  // (CUBE's sign-in page at the top of app.cube.ms sends whoever signs in there, or is signed in already, on to
  // redirectUrl, the full address of another site among them; its other address, /newSignIn, loses redirectUrl
  // for someone signed in, whom CUBE moves to the top with /newSignIn itself as the place to come back to)
  const SIGN_IN = `https://app.cube.ms/?redirectUrl=${encodeURIComponent(`https://www.cube.ms${MOUNT}`)}`;
  const GITHUB = 'a[href^="https://github.com/cube-ms-Technologies/opencube-bim"]';
  // (what the dialog says in place of Webflow's wording, while that still says the editor is coming soon)
  const TITLE = 'Open openCUBE BIM in your browser';
  const TEXT = 'Sign in with your CUBE account to start modelling. '
    + 'The full source code is on GitHub too, so you can also run openCUBE BIM on your own machine.';
  const signedIn = () => /(?:^|;\s*)cube_logged_in=1(?:;|$)/.test(document.cookie);

  /** The dialog a launcher opens; null for any other element. */
  const dialogOf = (el) => {
    if (!(el instanceof HTMLButtonElement) || el.getAttribute('command') !== 'show-modal') return null;
    if (!/^launch in browser ?(?:-+>|→)?$/i.test(el.textContent.replace(/\s+/g, ' ').trim())) return null;
    const dialog = document.getElementById(el.getAttribute('commandfor') || '');
    return dialog?.tagName === 'DIALOG' && dialog.querySelector(GITHUB) ? dialog : null;
  };
  const dialogs = [...new Set([...document.querySelectorAll('button[command="show-modal"]')].map(dialogOf).filter(Boolean))];
  if (!dialogs.length) return;

  // Signed in, a launcher's click is cancelled here, before any handler of the page sees it: the browser then gives
  // the dialog no command, and webflow.js, which opens the dialog where the browser cannot, leaves a cancelled click
  // alone. The click goes on to the page's other handlers, so the site's analytics still count it. One cancelled
  // already is left as it is (this script loaded twice opens the editor once); should a handler stop the click
  // before it gets here, the command it gives the dialog is taken instead.
  const openEditor = (e) => {
    if (e.defaultPrevented) return;
    e.preventDefault();
    location.assign(MOUNT);
  };
  window.addEventListener('click', (e) => {
    if (signedIn() && dialogOf(e.target instanceof Element ? e.target.closest('button') : null)) openEditor(e);
  }, true);
  for (const dialog of dialogs) {
    dialog.addEventListener('command', (e) => {
      if (e.command === 'show-modal' && signedIn() && dialogOf(e.source)) openEditor(e);
    });
  }

  // Signed out, each dialog leads with the way in: its link to GitHub among its actions (else the one it has) is
  // given the Sign in link before it, and is made secondary.
  if (!signedIn()) {
    for (const dialog of dialogs) {
      if (dialog.querySelector(`a[href="${SIGN_IN}"]`)) continue; // (done already: the script is loaded twice)
      const github = dialog.querySelector(`.os-modal_actions ${GITHUB}`) || dialog.querySelector(GITHUB);
      const signIn = document.createElement('a');
      signIn.href = SIGN_IN;
      signIn.className = 'hero-ai_button w-button';
      signIn.textContent = 'Sign in →';
      github.before(signIn);
      github.classList.add('is-secondary');
      const title = dialog.querySelector('.os-proj_title');
      const text = dialog.querySelector('.os-proj_text');
      if (title && /soon/i.test(title.textContent)) {
        title.textContent = TITLE;
        if (text) text.textContent = TEXT;
      }
    }
  }

  // Where the editor's page sends someone not signed in: the address loses #sign-in first, either way.
  if (location.hash === '#sign-in') {
    history.replaceState(history.state, '', `${location.pathname}${location.search}`);
    if (signedIn()) location.replace(MOUNT);
    else if (!dialogs[0].open) dialogs[0].showModal();
  }
})();
