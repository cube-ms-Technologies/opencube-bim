// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Profiles as actions (src/kernel/actions.js): saving one (new or changed), deleting, duplicating,
// and reading the outline of a DXF drawing. The profile editor and the Profiles dialog run them.
import { addProfile, updateProfile, deleteProfile, shapeFromDXF, profileElements, usageOf } from './profiles.js';
import type { PresetSettings, ProfileType } from './profiles.js';
import type { ActionContext, ActionDef, Doc } from '../../src/plugin-api/declared.js';

const POINT = { type: 'array', minItems: 2, items: { type: 'number' } };
const LOOP = { type: 'array', items: POINT };
const profileOf = (doc: Doc, id: string) => { const t = doc.type(id); if (t?.cat !== 'profile') throw new Error(`There is no profile '${id}'.`); return t; };
const firstProfile = ({ doc }: ActionContext) => ({ profile: doc.typesOf('profile')[0]?.id || '' });

export const SAVE_PROFILE: ActionDef<{ profile?: string; name: string; usage?: string; outer: number[][]; holes?: number[][][]; preset?: PresetSettings | null }, { id: string; elements: number }> = {
  title: 'Save Profile',
  description: `A new profile, or the profile given changed: its name (one no other profile has), usage (rail, baluster, bar, edge, generic, or one a loaded plugin adds), outline (outer: points in mm) and holes, and the preset it came from. The elements that use it follow. The result: its id and how many elements use it.`,
  input: {
    type: 'object', additionalProperties: false, required: ['name', 'outer'],
    properties: { profile: { type: 'string' }, name: { type: 'string' }, usage: { type: 'string' }, outer: LOOP, holes: { type: 'array', items: LOOP }, preset: { type: ['string', 'null'] } },
  },
  example: () => ({ name: 'Square 50', usage: 'generic', outer: [[-25, -25], [25, -25], [25, 25], [-25, 25]] }),
  run: ({ profile, name, usage, outer, holes = [], preset }, { doc }) => {
    const was = profile ? profileOf(doc, profile) : null;
    // (a usage no loaded plugin brings: only the one a profile has already)
    if (usage && !usageOf(usage) && usage !== was?.usage) throw new Error(`No usage '${usage}': rail, baluster, bar, edge, generic or a plugin's.`);
    const nm = String(name).trim() || 'Profile';
    if (doc.typesOf('profile').some((x) => x.name === nm && x.id !== profile)) throw new Error(`A profile is already called "${nm}".`);
    const id = doc.run(profile ? 'Edit Profile' : 'New Profile', () => {
      if (profile) { updateProfile(doc, profile, { name: nm, usage, outer, holes, preset }); return profile; }
      return addProfile(doc, { name: nm, usage, outer, holes, preset: preset ?? null }).id;
    });
    return { id, elements: profileElements(doc, id).length };
  },
};

export const DELETE_PROFILE: ActionDef<{ profile: string; replaceWith?: string }, { deleted: string }> = {
  title: 'Delete Profile',
  description: 'Deletes a profile; the types that use it take replaceWith (another profile) or their own default shape. A class whose types need a profile (one a plugin registers with needsProfile) needs a replacement.',
  input: { type: 'object', additionalProperties: false, required: ['profile'], properties: { profile: { type: 'string' }, replaceWith: { type: 'string' } } },
  example: ({ doc }) => ({ profile: doc.typesOf('profile').at(-1)?.id || '' }),
  run: ({ profile, replaceWith }, { doc }) => {
    profileOf(doc, profile);
    doc.run('Delete Profile', () => deleteProfile(doc, profile, replaceWith || null));
    return { deleted: profile };
  },
};

export const DUPLICATE_PROFILE: ActionDef<{ profile: string }, { id: string; name: string }> = {
  title: 'Duplicate Profile',
  description: 'A copy of a profile, named after it with "copy". The result: its id and name.',
  input: { type: 'object', additionalProperties: false, required: ['profile'], properties: { profile: { type: 'string' } } },
  example: firstProfile,
  run: ({ profile }, { doc }) => {
    const t = profileOf(doc, profile);
    let c!: ProfileType;
    doc.run('Duplicate Profile', () => { c = addProfile(doc, { name: `${t.name} copy`, usage: t.usage, outer: t.outer, holes: t.holes, preset: t.preset }); });
    return { id: c.id, name: c.name };
  },
};

export const PROFILE_FROM_DXF: ActionDef<{ text: string }, ReturnType<typeof shapeFromDXF>> = {
  title: 'Profile from DXF',
  description: 'The closed outline of a DXF drawing (polylines, circles, or lines and arcs end to end): the largest loop is the outline (outer), loops inside it are holes, in mm from the file\'s units; a drawing far from its origin is moved to its centre (moved). error says what could not be read. Nothing is saved: profiles.save does that.',
  input: { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string' } } },
  example: () => ({ text: '0\nSECTION\n2\nENTITIES\n0\nCIRCLE\n8\n0\n10\n0\n20\n0\n40\n25\n0\nENDSEC\n0\nEOF\n' }),
  run: ({ text }) => JSON.parse(JSON.stringify(shapeFromDXF(text))),
};
