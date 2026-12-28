// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The first script of the page at open.cube.ms (hosting/open.cube.ms/prepare.mjs bundles it into open-cube-ms.js): it
// gives the page the name of the person the site signed in.
import { person, givePageName } from './person.mjs';

givePageName(document, person(document.cookie, 'bim')?.name);
