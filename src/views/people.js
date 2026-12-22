// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The people you can walk as in third person (Settings > Walk): Microsoft Rocketbox avatars (MIT
// License), each with a logo printed on the back of its top; this repository does not carry them. An edition can
// leave them out (the kernel's "walkPeople": false): Walk is then in first person only.
// Only the one chosen is downloaded, the first time it is seen. `pace` is how fast its walk and
// run move the feet (m/s), which the legs are timed to.

/** How fast a person's walk and run move the feet, in m/s. */
                                                   
/** A person to walk as: its id (its files' name), its name, the avatar it is made from and its pace. */
                                                                              

const MEN       = { walk: 1.01, run: 3.07 }, WOMEN       = { walk: 1.21, run: 3.16 };
export const PEOPLE           = [
  { id: 'blue-shirt', name: 'Blue shirt', from: 'Male_Adult_08', pace: MEN },
  { id: 'pink-blazer', name: 'Pink blazer', from: 'Female_Adult_05', pace: WOMEN },
  { id: 'hi-vis', name: 'Hi-vis vest', from: 'Construction_Female_01', pace: WOMEN },
  { id: 'coveralls', name: 'Blue coveralls', from: 'Construction_Male_03', pace: MEN },
  { id: 'suit', name: 'Black suit', from: 'Business_Female_01', pace: WOMEN },
  { id: 'suit-tie', name: 'Suit and tie', from: 'Business_Male_01', pace: MEN },
];
export const DEFAULT_PERSON = 'blue-shirt';
let offered = true;
/** Whether Walk offers third person (the edition's "walkPeople" setting; src/builtin.js). */
export const setWalkPeople = (on         )       => { offered = on !== false; };
export const thirdPersonOffered = ()          => offered;
export const personOf = (id        )         => PEOPLE.find((p) => p.id === id) || PEOPLE.find((p) => p.id === DEFAULT_PERSON) || PEOPLE[0];
export const personUrl = (id        )         => new URL(`../../vendor/people/${personOf(id).id}.glb`, import.meta.url).href;
export const personThumb = (id        )         => new URL(`../../vendor/people/thumbs/${personOf(id).id}.jpg`, import.meta.url).href;
