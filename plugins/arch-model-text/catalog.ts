// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// 3D Text: font, capital height (size, mm), weight and slant; the material is the element's.
import type { TypeRecord } from '../../src/plugin-api/declared.js';

/** A type of 3D Text: its font, capital height (mm), weight, slant, and a material for texts that have none. */
export interface ModelTextType extends TypeRecord { font?: string; size?: number; bold?: boolean; italic?: boolean; mat?: string }

export const MODEL_TEXT_TYPES: ModelTextType[] = [
  { id: 'mt-arial300', cat: 'modeltext', family: '3D Text', name: 'Arial 300mm', font: 'Arial', size: 300 },
  { id: 'mt-arial600b', cat: 'modeltext', family: '3D Text', name: 'Arial Bold 600mm', font: 'Arial', size: 600, bold: true },
  { id: 'mt-dmsans450b', cat: 'modeltext', family: '3D Text', name: 'DM Sans Bold 450mm', font: 'DM Sans', size: 450, bold: true },
  { id: 'mt-georgia300', cat: 'modeltext', family: '3D Text', name: 'Georgia 300mm', font: 'Georgia', size: 300 },
  { id: 'mt-arial100', cat: 'modeltext', family: '3D Text', name: 'Arial 100mm', font: 'Arial', size: 100 },
];
