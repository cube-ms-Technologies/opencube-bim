// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// UI panels: panels of the window that dock, tab and float (src/ui/layout/), sections a plugin adds
// under a class's properties (src/ui/props.js), and sections and dialogs of Settings.
import type { Disposer, KeyedPoint } from './core.js';
import type { ClassId, ElementRecord, ModelDocument } from './model.js';

/** A side of the window a panel docks to. */
export type DockSide = 'left' | 'right' | 'top' | 'bottom';

/** A panel that opens docked. */
export interface DockedSpot {
  /** The side it docks to. */
  readonly dock: DockSide;
  /** Docked across the whole side (top and bottom docks). */
  readonly full?: boolean;
  /** Opens as a tab beside the first of these panels that is open. */
  readonly tabWith?: readonly string[];
  /** Opens below the first of these panels that is open. */
  readonly below?: readonly string[];
}

/** A panel that opens floating, where it says or where the window places it. */
export interface FloatingSpot {
  /** Always true. */
  readonly float: true;
  /** Its left edge, in pixels. */
  readonly x?: number;
  /** Its top edge, in pixels. */
  readonly y?: number;
  /** Its width, in pixels. */
  readonly w?: number;
  /** Its height, in pixels. */
  readonly h?: number;
}

/** A panel that opens floating in the bottom-right corner of the views. */
export interface CornerSpot {
  /** Always true. */
  readonly float: true;
  /** The bottom-right corner. */
  readonly corner: 'br';
  /** Its width, in pixels. */
  readonly w: number;
  /** Its height, in pixels. */
  readonly h: number;
}

/** Where a panel opens the first time (after that it opens where the user left it). */
export type PanelSpot = DockedSpot | FloatingSpot | CornerSpot;

/** A panel's content as an object: its element, and what to do each time it is shown. */
export interface PanelObject {
  /** The panel's element. */
  readonly el: HTMLElement;
  /** Called each time the panel is shown (to bring it up to date). The window calls it, so it is required. */
  shown(): void;
}

/** What a panel's `el()` gives: its element, or an object that holds it. */
export type PanelContent = HTMLElement | PanelObject;

/** What `api.panels.register(id, def)` takes: a panel of the window; `app.ui.win.toggle(id)` shows and hides it. */
export interface PanelDefinition {
  /** The panel's title, on its tab. */
  label: string;
  /** Its icon (a name from src/ui/icons.js). */
  icon?: string;
  /** Where it opens the first time (docked left when not given). */
  spot?: PanelSpot;
  /** Makes its content, once, the first time it is shown; null leaves it empty. */
  el(): PanelContent | null;
}

/** `api.panels`: the panels of the window. */
export type PanelRegistry = KeyedPoint<PanelDefinition>;

/** What a section of Properties is given besides the elements. */
export interface PropertiesContext {
  /** The open project. */
  readonly doc: ModelDocument;
  /** The geometry worked out from it (src/geometry/regen.js); its shape is not part of this API yet. */
  readonly regen: unknown;
}

/** A section under a class's properties in Properties. */
export interface PropertySectionDefinition {
  /** Its id. */
  id: string;
  /** Makes the section for the selected elements of the class; null shows nothing. */
  render(elements: readonly ElementRecord[], ctx: PropertiesContext): Node | null;
}

/** `api.properties`: what Properties shows besides each class's own rows. */
export interface PropertiesRegistry {
  /** Adds a section under the properties of a class's elements. */
  addSection(cat: ClassId, def: PropertySectionDefinition): Disposer;
}

/** What a section of the Settings panel makes its rows with. */
export interface SettingsRowHelpers {
  /** A switch row: its label, whether it is on, what to do when it is switched, and a note under it. */
  sw(label: string, on: boolean, set: (on: boolean) => void, note?: string): HTMLElement;
  /** A div with a class and inner HTML (escape any text in it with `esc`). */
  div(cls: string, html?: string): HTMLDivElement;
  /** Text made safe to put in HTML. */
  esc(text: string): string;
  /** Draws the panel again. */
  refresh(): void;
}

/** A section of the Settings panel. */
export interface SettingsSectionDefinition {
  /** Its id, which remembers whether it is folded. */
  key: string;
  /** Its heading. */
  title: string;
  /** Its place among the sections, lowest first (500 when not given). */
  order?: number;
  /** Its rows, made each time the panel is drawn. */
  rows(helpers: SettingsRowHelpers): readonly (Node | string)[];
}

/** A command listed on the Settings tab of the ribbon. */
export interface SettingsDialogEntry {
  /** The command that opens the dialog. */
  command: string;
  /** The panel of the Settings tab it goes in. */
  group?: string;
  /** Its place in that panel. */
  order?: number;
}

/** `api.settings`: the Settings tab of the ribbon and the Settings panel. */
export interface SettingsRegistry {
  /** Lists a dialog's command on the Settings tab. */
  addDialog(def: SettingsDialogEntry): Disposer;
  /** Adds a section to the Settings panel. */
  addSection(def: SettingsSectionDefinition): Disposer;
}
