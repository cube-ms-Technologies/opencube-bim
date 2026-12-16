// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The door and window types a new project starts with, and the type a new door or window starts with.
export const DOOR_DEFAULT = 'dt-sf900', WINDOW_DEFAULT = 'wn-cs1200';
export const DOOR_TYPES = [
  { id: 'dt-sf750', cat: 'door', typeMark: 'D1', family: 'Single Flush', kind: 'single', name: '750 x 2100mm', w: 750, h: 2100, frameW: 50, frameD: 100, leafThk: 35, leafMat: 'm-wood', frameMat: 'm-wood' },
  { id: 'dt-sf900', cat: 'door', typeMark: 'D2', family: 'Single Flush', kind: 'single', name: '900 x 2100mm', w: 900, h: 2100, frameW: 50, frameD: 100, leafThk: 35, leafMat: 'm-wood', frameMat: 'm-wood' },
  { id: 'dt-sf1000', cat: 'door', typeMark: 'D3', family: 'Single Flush', kind: 'single', name: '1000 x 2100mm', w: 1000, h: 2100, frameW: 60, frameD: 120, leafThk: 40, leafMat: 'm-wood', frameMat: 'm-wood' },
  { id: 'dt-df1200', cat: 'door', typeMark: 'D4', family: 'Double Flush', kind: 'double', name: '1200 x 2100mm', w: 1200, h: 2100, frameW: 60, frameD: 120, leafThk: 40, leafMat: 'm-wood', frameMat: 'm-wood' },
  { id: 'dt-df1500', cat: 'door', typeMark: 'D5', family: 'Double Flush', kind: 'double', name: '1500 x 2400mm', w: 1500, h: 2400, frameW: 60, frameD: 120, leafThk: 40, leafMat: 'm-wood', frameMat: 'm-wood' },
  { id: 'dt-sl1800', cat: 'door', typeMark: 'D6', family: 'Sliding 2 Panel', kind: 'sliding', name: '1800 x 2100mm', w: 1800, h: 2100, frameW: 50, frameD: 100, leafThk: 30, leafMat: 'm-glass', frameMat: 'm-alum' },
  { id: 'dt-sl2400', cat: 'door', typeMark: 'D7', family: 'Sliding 2 Panel', kind: 'sliding', name: '2400 x 2400mm', w: 2400, h: 2400, frameW: 60, frameD: 120, leafThk: 30, leafMat: 'm-glass', frameMat: 'm-alum' },
  { id: 'dt-op900', cat: 'door', typeMark: 'D8', family: 'Framed Opening', kind: 'opening', name: '900 x 2100mm', w: 900, h: 2100, frameW: 20, frameD: 0, leafThk: 0, leafMat: 'm-wood', frameMat: 'm-wood' },
];
export const WINDOW_TYPES = [
  { id: 'wn-fx600', cat: 'window', typeMark: 'W1', family: 'Fixed', kind: 'fixed', name: '600 x 600mm', w: 600, h: 600, sill: 1500, frameW: 50, frameD: 70, frameMat: 'm-alum', glassMat: 'm-glass' },
  { id: 'wn-fx900', cat: 'window', typeMark: 'W2', family: 'Fixed', kind: 'fixed', name: '900 x 1200mm', w: 900, h: 1200, sill: 900, frameW: 50, frameD: 70, frameMat: 'm-alum', glassMat: 'm-glass' },
  { id: 'wn-cs1200', cat: 'window', typeMark: 'W3', family: 'Casement 2 Panel', kind: 'casement', name: '1200 x 1200mm', w: 1200, h: 1200, sill: 900, frameW: 50, frameD: 70, frameMat: 'm-alum', glassMat: 'm-glass' },
  { id: 'wn-cs1500', cat: 'window', typeMark: 'W4', family: 'Casement 2 Panel', kind: 'casement', name: '1500 x 1500mm', w: 1500, h: 1500, sill: 750, frameW: 50, frameD: 70, frameMat: 'm-alum', glassMat: 'm-glass' },
  { id: 'wn-sl1200', cat: 'window', typeMark: 'W5', family: 'Sliding 2 Track', kind: 'sliding', name: '1200 x 1200mm', w: 1200, h: 1200, sill: 900, frameW: 50, frameD: 80, frameMat: 'm-alum', glassMat: 'm-glass' },
  { id: 'wn-sl1800', cat: 'window', typeMark: 'W6', family: 'Sliding 2 Track', kind: 'sliding', name: '1800 x 1500mm', w: 1800, h: 1500, sill: 750, frameW: 50, frameD: 80, frameMat: 'm-alum', glassMat: 'm-glass' },
  { id: 'wn-vent', cat: 'window', typeMark: 'V1', family: 'Ventilator', kind: 'fixed', name: '600 x 450mm', w: 600, h: 450, sill: 1800, frameW: 40, frameD: 60, frameMat: 'm-alum', glassMat: 'm-glass' },
];
