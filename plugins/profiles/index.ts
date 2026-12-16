// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Profiles: the 2D sections that railings, facade bars, slab edges and other plugins' classes are swept from, kept
// as types of class `profile` (./profiles.js), with their picker, editor and dialogs (./ui.js), and
// the two kits a project loads the first time something needs them.
import { builtinTypeParams } from '../../src/model/params.js';
import { profileRefs, profileContent, PROFILE_TYPES, migrateKitFlags } from './profiles.js';
import { profilePicker, editProfile, profilesDialog, importProfileDXF, newProfile } from './ui.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { SAVE_PROFILE, DELETE_PROFILE, DUPLICATE_PROFILE, PROFILE_FROM_DXF } from './actions.js';
import type { SavedProject } from './profiles.js';
import type { Plugin, PluginApi, ProjectJson } from '../../src/plugin-api/index.js';
import type { ParamsDef } from '../../src/plugin-api/declared.js';
import type { PresetSettings } from './profiles.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface TypeFields {
    usage?: string;
    outer?: number[][];
    holes?: number[][][];
    preset?: PresetSettings | null;
  }
}

export default {
  id: 'profiles',
  version: '1.0.0',
  // 2: which kits a project has is this plugin's own setting, 'profiles.settings', not the project's
  schemaVersion: 2,
  migrate(json: ProjectJson, from: number) { if (from < 2) migrateKitFlags(json as unknown as SavedProject); },
  requires: [],
  optional: [],
  activate(api: PluginApi) {
    api.whatsNew.notes(WHATS_NEW_NOTES); // (what is new of it: ./whatsnew.js)
    // the class: types only; a profile's Type Settings are its outline, the Profile Editor
    api.categories.register('profile', { order: 800, label: 'Profiles', one: 'Profile', group: 'family', typed: 350, typeSettings: (typeId) => { editProfile(typeId); return true; } });
    api.params.register('profile', { type: builtinTypeParams as ParamsDef['type'] });
    // a property of kind 'profile' (a railing's top rail, a facade's bars, a slab's edge): a picker with New and Edit
    api.params.input('profile', (value, onChange, p) => profilePicker(value as string, onChange, p));
    // the profiles a type uses: Purge Unused keeps them
    api.types.refs(profileRefs);
    // the built-in profiles, first in their kit (railings, facades, slab edges and other plugins add the rest)
    api.onDeactivate(profileContent.add({ kit: 'profiles', order: 10, types: PROFILE_TYPES }));
    for (const [id, def] of Object.entries({ save: SAVE_PROFILE, delete: DELETE_PROFILE, duplicate: DUPLICATE_PROFILE, fromDXF: PROFILE_FROM_DXF })) api.actions.register(`profiles.${id}`, def);
    api.commands.register('importProfile', { label: 'Import Profile (DXF)', icon: 'loadprofile', path: 'Link & Import > Library', run: () => importProfileDXF() });
    api.commands.register('newProfile', { label: 'New Profile', icon: 'profile', path: 'File > New', run: () => newProfile() });
    api.commands.register('profiles', { label: 'Profiles', icon: 'profile', path: 'File > Settings', run: () => profilesDialog() });
  },
} satisfies Plugin;
