// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Ribbon modes: the mode dropdown at the start of the tab row picks what you are doing, and the
// tabs beside it change to that work. Views and Edit (and the "Selected: ..." tab that comes with a
// selection) are there in every mode. Tab ids are the ribbon's (src/ui/ribbon.js); a plugin's own tab
// says the mode it is in (ribbon.addTab's mode and at). A tab with
// nothing on it but Select is not shown, nor a mode none of whose tabs is, and what a mode is for is
// said from the tabs it shows (src/ui/ribbon.js: shownTabs, shownModes, modeHint): an edition shows
// and promises only what it has.
export const MODES = [
  { id: 'build', label: 'Build', icon: 'modebuild', tabs: ['architecture', 'structure', 'systems', 'site', 'setout'] },
  { id: 'concept', label: 'Conceptualize', icon: 'mass', tabs: ['massing'] },
  { id: 'analyze', label: 'Analyze', icon: 'sun', tabs: ['environment', 'checks'] },
  { id: 'document', label: 'Documentation', icon: 'sheet', tabs: ['annotate', 'issue'] },
  { id: 'exchange', label: 'Import & Export', icon: 'linkmodel', tabs: ['insert', 'export'] },
  { id: 'project', label: 'File & Settings', icon: 'save', tabs: ['manage', 'settings'] },
];
/** Tabs every mode has, after its own. */
export const COMMON_TABS = ['view', 'modify'];
export const DEFAULT_MODE = 'build';
/** Tabs whose id was another before, by that id: the tab last used in a mode may be kept in a browser under it. */
export const FORMER_TABS: ReadonlyMap<string, string> = new Map([['sheets', 'issue']]);
