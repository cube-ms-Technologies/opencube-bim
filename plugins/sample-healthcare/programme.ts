// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What is in the rooms: each kind of room is a kit for half a bay (3.6 m), a storey is a list of kinds, bay by
// bay, and a building is a list of storeys: the clinic and the hospital.

/** What half a bay of a kind of room holds. Places are [s, v]: s from the middle of its bay, v from the corridor. */
export interface Kit {
  name: string;
  /** The room is a whole bay (no wall in the middle), or open to the corridor. */
  whole?: boolean;
  open?: boolean;
  /** A room of its own with a water closet and a basin. */
  ensuite?: boolean;
  /** A basin only. */
  basin?: boolean;
  /** What plant stands in it (clinic.ts). */
  plant?: 'water' | 'gas';
  /** How far in the supply diffusers are, and the air each gives (L/s). */
  supply: number[];
  air: number;
  /** Medical gases: how far in its outlets are. */
  gas?: number[];
  lights: [s: number, v: number][];
  sprinklers: number[];
  sockets: number[];
  data: number[];
  furniture: [typeId: string, s: number, v: number, turn: number][];
}

const LIGHTS: Kit['lights'] = [[900, 3600], [900, 5700], [2700, 5900]];
const base = { supply: [4200], air: 90, lights: LIGHTS, sprinklers: [2000, 4800], sockets: [2600, 5200], data: [3000] };
const DESK: Kit['furniture'] = [['fu-desk', 1500, 5200, 0], ['fu-chair', 1500, 5900, 0], ['fu-chair', 1500, 4500, 2]];

export const KITS = {
  ward: { ...base, name: 'Patient Room', ensuite: true, gas: [4500], sprinklers: [900, 3700, 6100], sockets: [3700, 4000, 5600, 5900], data: [3400, 6100],
    furniture: [['fu-hospital-bed', 2400, 4850, 3], ['fu-lounge', 1300, 6500, 0], ['fu-chair', 600, 4300, 1]] },
  icu: { ...base, name: 'Intensive Care', basin: true, air: 140, supply: [3000, 5200], gas: [3800, 5600], sprinklers: [1500, 4100, 6200],
    sockets: [3000, 3300, 3500, 5900, 6200, 6400], data: [3150, 6050], furniture: [['fu-hospital-bed', 2400, 4850, 3], ['fu-desk', 900, 6500, 0]] },
  theatre: { ...base, name: 'Operating Theatre', whole: true, air: 280, supply: [2600, 4000, 5400], gas: [3200, 4400],
    lights: [[700, 2400], [700, 3300], [700, 4800], [700, 5700], [2100, 2400], [2100, 5700]], sprinklers: [1500, 3500, 6000],
    sockets: [2000, 2300, 5000, 5300], data: [2600, 5600], furniture: [['fu-table', 2550, 6300, 0], ['fu-operating-table', 0, 3900, 0]] },
  recovery: { ...base, name: 'Recovery', whole: true, basin: true, gas: [3000, 5200], data: [4100], sockets: [2300, 3700, 4500, 5900],
    furniture: [['fu-hospital-bed', 2400, 3000, 3], ['fu-hospital-bed', 2400, 5200, 3]] },
  emergency: { ...base, name: 'Emergency Bay', basin: true, gas: [4500], sockets: [2600, 5600],
    furniture: [['fu-hospital-bed', 2400, 4850, 3], ['fu-chair', 900, 4500, 0]] },
  consult: { ...base, name: 'Consulting Room', basin: true, furniture: DESK },
  imaging: { ...base, name: 'Imaging', whole: true, air: 200, supply: [2800, 5200], sockets: [2000, 2300, 5000, 5300],
    furniture: [['fu-table', 1800, 6200, 0]] },
  lab: { ...base, name: 'Laboratory', whole: true, basin: true, air: 160, sockets: [1500, 2100, 2700, 3300, 3900, 4500],
    furniture: [['fu-table', 1800, 3000, 0], ['fu-table', 1800, 4600, 0], ['fu-table', 1800, 6200, 0]] },
  office: { ...base, name: 'Office', furniture: DESK },
  waiting: { ...base, name: 'Waiting Area', whole: true, open: true, supply: [2600, 5200], lights: [...LIGHTS, [2950, 1300], [900, 1300]],
    furniture: [['fu-seats', 1800, 2200, 0], ['fu-seats', 1800, 4600, 2]] },
  water: { ...base, name: 'Water Plant Room', whole: true, plant: 'water', furniture: [] },
  gas: { ...base, name: 'Medical Gas Room', whole: true, plant: 'gas', furniture: [] },
} satisfies { [kind: string]: Kit };
export type Kind = keyof typeof KITS;

/** A storey above ground: its name, its height, and its rooms along each front, bay by bay from the west. */
export interface Floor { name: string; height: number; N: Kind[]; S: Kind[] }
const eight = (k: Kind): Kind[] => Array.from({ length: 8 }, () => k);
const HOSPITAL_FLOORS: Floor[] = [
  {
    name: 'Ground Floor', height: 4800,
    N: ['consult', 'consult', 'consult', 'imaging', 'imaging', 'lab', 'lab', 'office'],
    S: ['emergency', 'emergency', 'emergency', 'waiting', 'waiting', 'waiting', 'consult', 'consult'],
  },
  {
    name: 'Level 1 - Surgery', height: 4800,
    N: ['theatre', 'theatre', 'theatre', 'theatre', 'theatre', 'theatre', 'recovery', 'recovery'],
    S: ['recovery', 'recovery', 'consult', 'waiting', 'waiting', 'waiting', 'lab', 'lab'],
  },
  { name: 'Level 2 - Intensive Care', height: 4200, N: eight('icu'), S: ['icu', 'icu', 'icu', 'icu', 'waiting', 'office', 'office', 'consult'] },
  { name: 'Level 3 - Wards', height: 4200, N: eight('ward'), S: eight('ward') },
  { name: 'Level 4 - Wards', height: 4200, N: eight('ward'), S: eight('ward') },
];

/** The rooms of the core, bay by bay, on each side. */
export type CoreKind = 'stair' | 'toilets' | 'nurse' | 'shaft' | 'lifts' | 'lift' | 'electrical' | 'data' | 'utility' | 'store';
export const CORE_NAMES: { [K in CoreKind]: string } = {
  stair: 'Stair', toilets: 'Toilets', nurse: 'Nurse Station', shaft: 'Services Shaft', lifts: 'Lifts', lift: 'Lift', electrical: 'Electrical Room',
    data: 'Data Room', utility: 'Utility', store: 'Store',
};

/**
 * A building: its bays (7.2 m each), its floors from the ground up, and its core. The shafts are in one bay on both
 * sides, and so are the electrical and the data room.
 */
export interface Building {
  name: string;
  number: string;
  bays: number;
  /** Its plant is in a basement and on the roof; or, without one, in rooms on the ground floor and on the roof. */
  basement?: { name: string; height: number };
  floors: Floor[];
  core: { N: CoreKind[]; S: CoreKind[] };
  /** The storey with a 3D view of its own services. */
  shown: number;
  /** The storeys and bays on the south whose rooms have a balcony; the grid line a helipad is over; the bays ambulances stop at. */
  balconies?: { storey: number; bays: number[] }[];
  helipad?: number;
  ambulances?: [from: number, to: number];
}
export const HOSPITAL: Building = {
  name: 'Sample Hospital', number: 'S-003', bays: 8, basement: { name: 'Basement - Plant', height: 4800 }, floors: HOSPITAL_FLOORS, shown: 4,
  balconies: [4, 5].map((storey) => ({ storey, bays: [0, 1, 2] })), helipad: 5, ambulances: [0, 3],
  core: {
    N: ['stair', 'toilets', 'nurse', 'shaft', 'lifts', 'electrical', 'nurse', 'store'],
    S: ['store', 'toilets', 'utility', 'shaft', 'lifts', 'data', 'utility', 'stair'],
  },
};
export const CLINIC: Building = {
  name: 'Sample Clinic', number: 'S-002', bays: 5, shown: 2, balconies: [{ storey: 2, bays: [0, 1] }],
  floors: [
    { name: 'Ground Floor', height: 4800, N: ['water', 'imaging', 'lab', 'consult', 'consult'], S: ['gas', 'emergency', 'waiting', 'waiting', 'consult'] },
    { name: 'Level 1 - Day Surgery', height: 4200, N: ['theatre', 'theatre', 'recovery', 'consult', 'office'],
      S: ['ward', 'ward', 'waiting', 'waiting', 'consult'] },
  ],
  core: {
    N: ['stair', 'electrical', 'shaft', 'nurse', 'store'],
    S: ['toilets', 'data', 'shaft', 'lift', 'stair'],
  },
};
