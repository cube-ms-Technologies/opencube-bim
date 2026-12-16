#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 CDBE Technologies Private Limited

# Serves the app on this computer and opens it in the browser (double-click on macOS). It needs
# Python 3 (serve.py) and Node.js 22.18 or later (the app is TypeScript: Node strips its types as
# each file is served).
cd "$(dirname "$0")" || exit 1
if ! command -v python3 >/dev/null 2>&1; then
  printf '\n  Python 3 is needed to serve the app and was not found.\n  Install it from https://www.python.org/downloads/, then start this again.\n\n'
  exit 1
fi
if ! command -v node >/dev/null 2>&1; then
  printf '\n  Node.js 22.18 or later is needed too and was not found: the app is TypeScript, and Node\n  strips its types as each file is served. Install it from https://nodejs.org/ (the LTS\n  release), then start this again.\n\n'
  exit 1
fi
# (one that is there but too old to strip TypeScript's types, as serve.py asks it to)
if [ "$(node -p "typeof require('node:module').stripTypeScriptTypes" 2>/dev/null)" != "function" ]; then
  printf '\n  Node.js %s is here, but 22.18 or later is needed: an older one cannot strip the app'"'"'s\n  types as each file is served. Install a newer one from https://nodejs.org/ (the LTS\n  release), then start this again.\n\n' "$(node --version 2>/dev/null)"
  exit 1
fi
python3 serve.py 8790 || { printf "\n  The app's server stopped: what it said is above.\n\n"; exit 1; }
