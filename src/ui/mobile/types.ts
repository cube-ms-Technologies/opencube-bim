// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the parts of the viewer on phones and tablets (src/ui/mobile/viewer.js) agree on.

/** A tool of the viewer: an entry of its bar, of its round button or of its column (src/ui/mobile/stage.js). */
export interface MobileTool {
  id: string;
  label: string;
  /** Its picture, so many CSS pixels wide. */
  icon(size: number): string;
  /** Whether it is of use in a view of this kind ('3d', 'plan', 'section'...). */
  fits(kind: string): boolean;
  /**
   * It is turned on. What it shows goes into `panel`, a card between the view and the tools (not shown while it is
   * empty); a tool that opens a sheet instead (src/ui/mobile/sheet.js) turns itself off as the sheet closes. Returns what ends it.
   */
  start(panel: HTMLElement): () => void;
  /** A tap in the view while it is on, in CSS pixels from the view's corner: true where it is the tool's, so that nothing is selected. */
  tap?(x: number, y: number): boolean;
  /** One finger drawn across the view while it is on: true where it is the tool's (Walk looks round with it), so that the view does not turn. */
  drag?(dx: number, dy: number): boolean;
  /** The view came to rest, after it was turned, moved or zoomed while the tool is on. */
  settled?(): void;
}
