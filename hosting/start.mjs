// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The first script of the page where a site serves the app (hosting/prepare.mjs bundles it into site.js): it gives the
// page the name of the person the site signed in. prepare.mjs puts in USER_COOKIE, the cookie that names that person.
import { person, givePageName } from './person.mjs';

givePageName(document, person(document.cookie, USER_COOKIE)?.name);
