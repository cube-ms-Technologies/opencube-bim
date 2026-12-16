// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the page has beyond TypeScript's own declarations, for the type check of the app (tsconfig.json):
// the browser APIs that only some browsers have, which the app uses where it finds them and does without
// elsewhere. (The module the page's import map names, "three": vendor/three.module.js, is typed by its
// declarations, types/vendor/three, through tsconfig.json's "paths".) Declarations only: nothing here runs.

interface Performance {
  /** Chromium only: this tab's JavaScript heap, in bytes. */
  readonly memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number };
}

interface Navigator {
  /** Chromium only: the device's memory in gigabytes, rounded. */
  readonly deviceMemory?: number;
}

interface Window {
  /** The File System Access API (Chromium): asks for files to open, with handles to save them back. */
  showOpenFilePicker?(options?: { multiple?: boolean; excludeAcceptAllOption?: boolean; types?: { description?: string; accept: Record<string, string[]> }[] }): Promise<FileSystemFileHandle[]>;
}
