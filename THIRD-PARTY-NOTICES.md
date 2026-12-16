# Third-party notices

This software carries code, fonts and models made by others. Each is listed below with its version, where it
came from, its licence and the file in this tree that holds the full text of that licence. Every licence here
lets it be used, copied and passed on, on the terms in its text; none of them is changed by the licence of the
rest of this software. vendor/manifest.json records the SHA-256 of each of these files in vendor/ and types/vendor/
(the declarations that type the vendored code) and of each licence text there, as this tree carries them, and
for what was taken from a package on npm, the package and its tarball's integrity. sbom.cdx.json lists the same
components as a CycloneDX software bill of materials.

| Component | Version | Licence | In this tree |
| --- | --- | --- | --- |
| three.js | r187 | MIT | `vendor/three.module.js`, `vendor/three.core.js` |
| three.js add-ons: GLTFLoader, BufferGeometryUtils and SkeletonUtils | r187 | MIT | `vendor/three-addons/` |
| three.js's type declarations (@types/three) | 0.187.0 | MIT | `types/vendor/three/`, `vendor/three-addons/loaders/GLTFLoader.d.ts` |
| DM Sans (a typeface) | 4.004 | OFL-1.1 | `vendor/fonts/dm-sans-latin.woff2`, `vendor/fonts/dm-sans-latin-ext.woff2` |
| Source Sans 3 (a typeface) | 3.052 | OFL-1.1 | `vendor/fonts/SourceSans3VF-Upright.otf.woff2` |
| Javascript Clipper, a translation of Angus Johnson's Clipper | 6.4.2.2 | BSL-1.0 | `vendor/clipper.js` |
| JSBN, Tom Wu's big integer library (inside Javascript Clipper) | as included in Javascript Clipper 6.4.2.2 | MIT-style (JSBN licence, with its condition that redistributions keep the notice intact) | `vendor/clipper.js` |
| web-ifc | 0.0.81 | MPL-2.0 | `vendor/web-ifc/` |
| spdlog (compiled into web-ifc's WebAssembly) | 1.17.0 (commit 79524dd), in web-ifc 0.0.81 | MIT | `vendor/web-ifc/web-ifc.wasm`, `vendor/web-ifc/node/web-ifc-node.wasm` |
| {fmt}, as bundled with spdlog (compiled into web-ifc's WebAssembly) | 12.1.0 (bundled with spdlog 1.17.0), in web-ifc 0.0.81 | MIT (with its exception for compiled code) | `vendor/web-ifc/web-ifc.wasm`, `vendor/web-ifc/node/web-ifc-node.wasm` |
| GLM, OpenGL Mathematics (compiled into web-ifc's WebAssembly) | 1.0.3 (commit 8d1fd52), in web-ifc 0.0.81 | MIT (GLM is offered under the Happy Bunny License or the MIT License) | `vendor/web-ifc/web-ifc.wasm`, `vendor/web-ifc/node/web-ifc-node.wasm` |
| tinynurbs (compiled into web-ifc's WebAssembly) | commit 47115cd of Quim Moya's fork, in web-ifc 0.0.81 | BSD-3-Clause | `vendor/web-ifc/web-ifc.wasm`, `vendor/web-ifc/node/web-ifc-node.wasm` |
| CDT, constrained Delaunay triangulation (compiled into web-ifc's WebAssembly) | 2.1.0 (commit d66c202), in web-ifc 0.0.81 | MPL-2.0 | `vendor/web-ifc/web-ifc.wasm`, `vendor/web-ifc/node/web-ifc-node.wasm` |
| earcut.hpp (compiled into web-ifc's WebAssembly) | commit 92acda9, in web-ifc 0.0.81 | ISC | `vendor/web-ifc/web-ifc.wasm`, `vendor/web-ifc/node/web-ifc-node.wasm` |
| fast_float (compiled into web-ifc's WebAssembly) | 8.3.3 (commit dbeabee), in web-ifc 0.0.81 | MIT (fast_float is offered under Apache-2.0, MIT or BSL-1.0) | `vendor/web-ifc/web-ifc.wasm`, `vendor/web-ifc/node/web-ifc-node.wasm` |
| stduuid (compiled into web-ifc's WebAssembly) | commit 3afe719, in web-ifc 0.0.81 | MIT | `vendor/web-ifc/web-ifc.wasm`, `vendor/web-ifc/node/web-ifc-node.wasm` |
| unordered_dense, Martin Leitner-Ankerl's hash map (compiled into web-ifc's WebAssembly) | 5.3.3 (commit 7c58a8b), in web-ifc 0.0.81 | MIT | `vendor/web-ifc/web-ifc.wasm`, `vendor/web-ifc/node/web-ifc-node.wasm` |
| libc++, the LLVM C++ library (compiled into web-ifc's WebAssembly by Emscripten) | as in Emscripten 4.0.23, which web-ifc 0.0.81 was built with (its .github/workflows/publish.yml) | Apache-2.0 WITH LLVM-exception (code from before the LLVM relicensing: NCSA or MIT, as its licence text says) | `vendor/web-ifc/web-ifc.wasm`, `vendor/web-ifc/node/web-ifc-node.wasm` |
| libc++abi, the LLVM C++ ABI library (compiled into web-ifc's WebAssembly by Emscripten) | as in Emscripten 4.0.23, which web-ifc 0.0.81 was built with (its .github/workflows/publish.yml) | Apache-2.0 WITH LLVM-exception (code from before the LLVM relicensing: NCSA or MIT, as its licence text says) | `vendor/web-ifc/web-ifc.wasm`, `vendor/web-ifc/node/web-ifc-node.wasm` |
| compiler-rt, LLVM's runtime routines (compiled into web-ifc's WebAssembly by Emscripten) | as in Emscripten 4.0.23, which web-ifc 0.0.81 was built with (its .github/workflows/publish.yml) | Apache-2.0 WITH LLVM-exception (code from before the LLVM relicensing: NCSA or MIT, as its licence text says) | `vendor/web-ifc/web-ifc.wasm`, `vendor/web-ifc/node/web-ifc-node.wasm` |
| musl, the C library (compiled into web-ifc's WebAssembly by Emscripten) | as in Emscripten 4.0.23, which web-ifc 0.0.81 was built with (its .github/workflows/publish.yml) | MIT | `vendor/web-ifc/web-ifc.wasm`, `vendor/web-ifc/node/web-ifc-node.wasm` |
| Emscripten's runtime and embind (in web-ifc's WebAssembly and in web-ifc-api.js) | 4.0.23, the release web-ifc 0.0.81 was built with (its .github/workflows/publish.yml) | MIT (Emscripten is offered under the MIT licence or the University of Illinois/NCSA licence) | `vendor/web-ifc/web-ifc.wasm`, `vendor/web-ifc/node/web-ifc-node.wasm`, `vendor/web-ifc/web-ifc-api.js` |
| PDF.js (legacy build) | 6.5.438 | Apache-2.0 | `vendor/pdfjs/pdf.min.mjs`, `vendor/pdfjs/pdf.worker.min.mjs` |
| core-js, Denis Pushkarev's JavaScript standard library polyfills (bundled in PDF.js's legacy build) | 3.51.0, in PDF.js 6.5.438 | MIT | `vendor/pdfjs/pdf.min.mjs`, `vendor/pdfjs/pdf.worker.min.mjs` |
| Adobe character maps (with PDF.js) | as shipped with PDF.js 6.5.438 | BSD-3-Clause | `vendor/pdfjs/cmaps/` |
| Foxit standard fonts from PDFium (with PDF.js) | as shipped with PDF.js 6.5.438 | BSD-3-Clause | `vendor/pdfjs/standard_fonts/Foxit*` |
| Liberation Sans 1.07.4 (with PDF.js) | 1.07.4, as shipped with PDF.js 6.5.438 | GPL-2.0-only with the Liberation font exceptions (Red Hat's Liberation Fonts licence for Liberation 1.x, as the fonts' name tables say; Liberation 2.0 and later are OFL-1.1, these files are not) | `vendor/pdfjs/standard_fonts/Liberation*`, `vendor/sources/fonts-liberation_1.07.4.orig.tar.gz` |
| PDF.js's type declarations (from pdfjs-dist) | 6.5.438 | Apache-2.0 | `types/vendor/pdfjs-dist/`, `vendor/pdfjs/pdf.min.d.mts` |
| OpenJPEG, the JPEG 2000 codec (compiled to WebAssembly, and to JavaScript where that cannot run, for PDF.js) | commit 8314119 (after 2.5.4), with pdf.js.openjpeg's patch for reading from memory | BSD-2-Clause | `vendor/pdfjs/wasm/openjpeg.wasm`, `vendor/pdfjs/wasm/openjpeg_nowasm_fallback.js` |
| PDF.js's OpenJPEG decoder (pdf.js.openjpeg: what hands OpenJPEG a picture and takes its pixels) | as shipped with PDF.js 6.5.438 (commit d5f16ba of pdf.js.openjpeg) | BSD-2-Clause | `vendor/pdfjs/wasm/openjpeg.wasm`, `vendor/pdfjs/wasm/openjpeg_nowasm_fallback.js`, `vendor/pdfjs/pdf.worker.min.mjs` |
| PDFium's JBIG2 decoder (compiled to WebAssembly, and to JavaScript where that cannot run, for PDF.js) | PDFium commit bb1f9f71 (jbig2.wasm); the fallback as rebuilt from it on 2026-10-13 | BSD-3-Clause, with parts under Apache-2.0 (PDFium's licence text has both) | `vendor/pdfjs/wasm/jbig2.wasm`, `vendor/pdfjs/wasm/jbig2_nowasm_fallback.js` |
| PDF.js's JBIG2 decoder (pdf.js.jbig2: what hands PDFium's decoder a picture and takes its pixels) | as shipped with PDF.js 6.5.438 | Apache-2.0 | `vendor/pdfjs/wasm/jbig2.wasm`, `vendor/pdfjs/wasm/jbig2_nowasm_fallback.js`, `vendor/pdfjs/pdf.worker.min.mjs` |
| qcms, Mozilla's colour management library (compiled to WebAssembly for PDF.js) | 0.3.0 (the crate) | MIT | `vendor/pdfjs/wasm/qcms_bg.wasm` |
| PDF.js's qcms bindings (pdf.js.qcms) | as shipped with PDF.js 6.5.438 (commit 2ae4ee7 of pdf.js.qcms) | MIT | `vendor/pdfjs/wasm/qcms_bg.wasm`, `vendor/pdfjs/pdf.worker.min.mjs` |
| Rust's standard library (core, alloc and std, compiled into qcms_bg.wasm) | 1.97.1, the release qcms_bg.wasm was built with (its producers section) | MIT (Rust is offered under the MIT licence or Apache-2.0; this tree takes it under the MIT licence) | `vendor/pdfjs/wasm/qcms_bg.wasm` |
| wasm-bindgen's runtime (in qcms_bg.wasm, and the JavaScript it writes, in PDF.js's worker) | 0.2.126, the release qcms_bg.wasm was built with (its producers section) | MIT (offered under the MIT licence or Apache-2.0; this tree takes it under the MIT licence) | `vendor/pdfjs/wasm/qcms_bg.wasm`, `vendor/pdfjs/pdf.worker.min.mjs` |
| Emscripten's runtime (in PDF.js's OpenJPEG and JBIG2 decoders, and the JavaScript that loads them, in its worker) | the Emscripten release that was the latest when pdf.js.openjpeg and pdf.js.jbig2 built them (their Dockerfiles then named emscripten/emsdk:latest, not a release): 6.0.12 for openjpeg.wasm and both fallbacks (built 2026-10-13), 6.0.9 or 6.0.10 for jbig2.wasm (built 2026-09-18, the day 6.0.10 came out) | MIT (Emscripten is offered under the MIT licence or the University of Illinois/NCSA licence) | `vendor/pdfjs/wasm/openjpeg.wasm`, `vendor/pdfjs/wasm/openjpeg_nowasm_fallback.js`, `vendor/pdfjs/wasm/jbig2.wasm`, `vendor/pdfjs/wasm/jbig2_nowasm_fallback.js`, `vendor/pdfjs/pdf.worker.min.mjs` |
| musl, the C library (compiled into PDF.js's OpenJPEG and JBIG2 decoders by Emscripten) | as in the Emscripten release that was the latest when pdf.js.openjpeg and pdf.js.jbig2 built them (their Dockerfiles then named emscripten/emsdk:latest, not a release): 6.0.12 for openjpeg.wasm and both fallbacks (built 2026-10-13), 6.0.9 or 6.0.10 for jbig2.wasm (built 2026-09-18, the day 6.0.10 came out) | MIT | `vendor/pdfjs/wasm/openjpeg.wasm`, `vendor/pdfjs/wasm/openjpeg_nowasm_fallback.js`, `vendor/pdfjs/wasm/jbig2.wasm`, `vendor/pdfjs/wasm/jbig2_nowasm_fallback.js` |
| compiler-rt, LLVM's runtime routines (compiled into PDF.js's OpenJPEG and JBIG2 decoders by Emscripten) | as in the Emscripten release that was the latest when pdf.js.openjpeg and pdf.js.jbig2 built them (their Dockerfiles then named emscripten/emsdk:latest, not a release): 6.0.12 for openjpeg.wasm and both fallbacks (built 2026-10-13), 6.0.9 or 6.0.10 for jbig2.wasm (built 2026-09-18, the day 6.0.10 came out) | Apache-2.0 WITH LLVM-exception (code from before the LLVM relicensing: NCSA or MIT, as its licence text says) | `vendor/pdfjs/wasm/openjpeg.wasm`, `vendor/pdfjs/wasm/openjpeg_nowasm_fallback.js`, `vendor/pdfjs/wasm/jbig2.wasm`, `vendor/pdfjs/wasm/jbig2_nowasm_fallback.js` |
| libc++, the LLVM C++ library (compiled into PDF.js's JBIG2 decoder by Emscripten) | as in the Emscripten release that was the latest when pdf.js.openjpeg and pdf.js.jbig2 built them (their Dockerfiles then named emscripten/emsdk:latest, not a release): 6.0.12 for openjpeg.wasm and both fallbacks (built 2026-10-13), 6.0.9 or 6.0.10 for jbig2.wasm (built 2026-09-18, the day 6.0.10 came out) | Apache-2.0 WITH LLVM-exception (code from before the LLVM relicensing: NCSA or MIT, as its licence text says) | `vendor/pdfjs/wasm/jbig2.wasm`, `vendor/pdfjs/wasm/jbig2_nowasm_fallback.js` |
| libc++abi, the LLVM C++ runtime (compiled into PDF.js's JBIG2 decoder by Emscripten) | as in the Emscripten release that was the latest when pdf.js.openjpeg and pdf.js.jbig2 built them (their Dockerfiles then named emscripten/emsdk:latest, not a release): 6.0.12 for openjpeg.wasm and both fallbacks (built 2026-10-13), 6.0.9 or 6.0.10 for jbig2.wasm (built 2026-09-18, the day 6.0.10 came out) | Apache-2.0 WITH LLVM-exception (code from before the LLVM relicensing: NCSA or MIT, as its licence text says) | `vendor/pdfjs/wasm/jbig2.wasm`, `vendor/pdfjs/wasm/jbig2_nowasm_fallback.js` |
| CGATS001Compat-v2-micro, a compact CMYK colour profile (with PDF.js) | revision bdd8466 of Compact-ICC-Profiles, as shipped with PDF.js 6.5.438 | CC0-1.0 (dedicated to the public domain) | `vendor/pdfjs/iccs/` |
| csg.js, Evan Wallace's BSP-tree solid booleans (ported) | the 2011 original | MIT | `src/geometry/csg.ts` |

## three.js

- Version: r187
- Source: https://github.com/mrdoob/three.js/tree/r187
- Licence: MIT, full text in `vendor/licences/three.js-MIT.txt` (SPDX: MIT)
- Package: three@0.187.0 on npm (https://registry.npmjs.org/three/-/three-0.187.0.tgz)
- Copyright: Copyright 2010-2026 three.js authors
- Used for: Every 3D view.
- Changes made to it: None.

## three.js add-ons: GLTFLoader, BufferGeometryUtils and SkeletonUtils

- Version: r187
- Source: https://github.com/mrdoob/three.js/tree/r187/examples/jsm
- Licence: MIT, full text in `vendor/licences/three.js-MIT.txt` (SPDX: MIT)
- Package: three@0.187.0 on npm (https://registry.npmjs.org/three/-/three-0.187.0.tgz)
- Copyright: Copyright 2010-2026 three.js authors
- Used for: Loading the people Walk shows in third person.
- Changes made to it: None.

## three.js's type declarations (@types/three)

- Version: 0.187.0
- Source: https://www.npmjs.com/package/@types/three/v/0.187.0 (published from https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/three, written at https://github.com/three-types/three-ts-types)
- Licence: MIT, full text in `types/vendor/three/LICENSE` (SPDX: MIT)
- Package: @types/three@0.187.0 on npm (https://registry.npmjs.org/@types/three/-/three-0.187.0.tgz)
- Copyright: Copyright (c) Microsoft Corporation. (its LICENSE's line; README.md names the declarations' writers)
- Used for: The types of three.js and of its add-ons, as the app uses them (tsconfig.json gives "three" build/three.module.d.ts, as the page's import map gives it vendor/three.module.js). Types only: the build leaves them out.
- Changes made to it: Only the files that the declarations of three.module.js (build/three.module.d.ts) and of the two add-ons (examples/jsm: GLTFLoader, BufferGeometryUtils) reach, each as published, and its LICENSE, README.md and package.json. vendor/three-addons/loaders/GLTFLoader.d.ts is this tree's own: it says these are the types of the add-on beside it.

## DM Sans (a typeface)

- Version: 4.004
- Source: https://fonts.google.com/specimen/DM+Sans (the files Google Fonts serves; the project: https://github.com/googlefonts/dm-fonts)
- Licence: OFL-1.1, full text in `vendor/licences/OFL-DM-Sans.txt` (SPDX: OFL-1.1)
- Copyright: Copyright 2014 The DM Sans Project Authors (https://github.com/googlefonts/dm-fonts)
- Used for: Headings, tabs and the labels of the 3D view (styles/fonts.css).
- Changes made to it: None: its Latin and Latin Extended files as Google Fonts serves them, renamed.

## Source Sans 3 (a typeface)

- Version: 3.052
- Source: https://github.com/adobe-fonts/source-sans (the release, WOFF2/VF)
- Licence: OFL-1.1, full text in `vendor/licences/OFL-Source-Sans-3.txt` (SPDX: OFL-1.1)
- Copyright: Copyright 2010-2024 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'
- Used for: The text of the interface (styles/fonts.css).
- Changes made to it: None.

## Javascript Clipper, a translation of Angus Johnson's Clipper

- Version: 6.4.2.2
- Source: https://sourceforge.net/projects/jsclipper/ (Clipper 6.4.2: http://www.angusj.com)
- Licence: BSL-1.0, full text in `vendor/licences/BSL-1.0.txt` (SPDX: BSL-1.0)
- Copyright: Copyright Angus Johnson 2010-2017; JavaScript translation by Timo
- Used for: Polygon clipping and offsetting.
- Changes made to it: None.
- Maintained: Here: Javascript Clipper has had no release since 2017, so this repository keeps it, tests it (tests/clipper.mjs) and fixes what is wrong in it; a fault in it is reported to this project (SECURITY.md).

## JSBN, Tom Wu's big integer library (inside Javascript Clipper)

- Version: as included in Javascript Clipper 6.4.2.2
- Source: http://www-cs-students.stanford.edu/~tjw/jsbn/
- Licence: MIT-style (JSBN licence, with its condition that redistributions keep the notice intact), full text in `vendor/licences/jsbn.txt` (SPDX: LicenseRef-JSBN)
- Copyright: Copyright (c) 2003-2005 Tom Wu
- Used for: Clipper's 128-bit integers.
- Changes made to it: None.

## web-ifc

- Version: 0.0.81
- Source: https://github.com/ThatOpen/engine_web-ifc/tree/0.81 (tag 0.81, commit 43189a7d65cd6e471d3fb674939dd1844ee46ac6, from which npm's web-ifc 0.0.81 was published)
- Licence: MPL-2.0, full text in `vendor/web-ifc/LICENSE.md` (SPDX: MPL-2.0)
- Package: web-ifc@0.0.81 on npm (https://registry.npmjs.org/web-ifc/-/web-ifc-0.0.81.tgz)
- Copyright: The web-ifc authors (That Open Company)
- Used for: Reading IFC files (Import IFC and linked IFC models). Its own declarations (web-ifc-api.d.ts and the files it imports, beside it) are the types of what the app uses of it: the build leaves them out.
- Changes made to it: None: the files of npm's web-ifc 0.0.81. Its source code is at the address above, as the MPL-2.0 asks.

## spdlog (compiled into web-ifc's WebAssembly)

- Version: 1.17.0 (commit 79524dd), in web-ifc 0.0.81
- Source: https://github.com/gabime/spdlog/tree/79524ddd08a4ec981b7fea76afd08ee05f83755d (fetched by web-ifc 0.0.81's src/cpp/CMakeLists.txt)
- Licence: MIT, full text in `vendor/licences/spdlog-MIT.txt` (SPDX: MIT)
- Copyright: Copyright (c) 2016 - present, Gabi Melman and spdlog contributors.
- Used for: web-ifc's messages about what it could not read.
- Changes made to it: None: web-ifc compiles it, as fetched, into its WebAssembly.

## {fmt}, as bundled with spdlog (compiled into web-ifc's WebAssembly)

- Version: 12.1.0 (bundled with spdlog 1.17.0), in web-ifc 0.0.81
- Source: https://github.com/gabime/spdlog/tree/79524ddd08a4ec981b7fea76afd08ee05f83755d/include/spdlog/fmt/bundled (the project: https://github.com/fmtlib/fmt)
- Licence: MIT (with its exception for compiled code), full text in `vendor/licences/fmt-MIT.txt` (SPDX: MIT)
- Copyright: Copyright (c) 2012 - present, Victor Zverovich and {fmt} contributors
- Used for: Formatting spdlog's messages.
- Changes made to it: None: web-ifc compiles it, as fetched, into its WebAssembly.

## GLM, OpenGL Mathematics (compiled into web-ifc's WebAssembly)

- Version: 1.0.3 (commit 8d1fd52), in web-ifc 0.0.81
- Source: https://github.com/g-truc/glm/tree/8d1fd52e5ab5590e2c81768ace50c72bae28f2ed (fetched by web-ifc 0.0.81's src/cpp/CMakeLists.txt)
- Licence: MIT (GLM is offered under the Happy Bunny License or the MIT License), full text in `vendor/licences/glm-MIT.txt` (SPDX: MIT)
- Copyright: Copyright (c) 2005 - G-Truc Creation
- Used for: web-ifc's vector and matrix maths.
- Changes made to it: None: web-ifc compiles it, as fetched, into its WebAssembly.

## tinynurbs (compiled into web-ifc's WebAssembly)

- Version: commit 47115cd of Quim Moya's fork, in web-ifc 0.0.81
- Source: https://github.com/QuimMoya/tinynurbs/tree/47115cd9b6e922b27bbc4ab01fdeac2e9ea597a4 (fetched by web-ifc 0.0.81's src/cpp/CMakeLists.txt; the original: https://github.com/pradeep-pyro/tinynurbs)
- Licence: BSD-3-Clause, full text in `vendor/licences/tinynurbs-BSD-3-Clause.txt` (SPDX: BSD-3-Clause)
- Copyright: Copyright (c) 2017, Pradeep Kumar Jayaraman
- Used for: NURBS curves and surfaces (B-spline geometry in IFC files).
- Changes made to it: None: web-ifc compiles it, as fetched, into its WebAssembly.

## CDT, constrained Delaunay triangulation (compiled into web-ifc's WebAssembly)

- Version: 2.1.0 (commit d66c202), in web-ifc 0.0.81
- Source: https://github.com/artem-ogre/CDT/tree/d66c2024ea3d7f06dca22bcbea93a8d5211ef5fb (fetched by web-ifc 0.0.81's src/cpp/CMakeLists.txt)
- Licence: MPL-2.0, full text in `vendor/licences/CDT-MPL-2.0.txt` (SPDX: MPL-2.0)
- Copyright: The CDT authors (https://github.com/artem-ogre/CDT): its files carry the MPL-2.0 notice and no copyright line
- Used for: Triangulating faces in web-ifc's geometry.
- Changes made to it: None: web-ifc compiles it, as fetched, into its WebAssembly.

## earcut.hpp (compiled into web-ifc's WebAssembly)

- Version: commit 92acda9, in web-ifc 0.0.81
- Source: https://github.com/mapbox/earcut.hpp/tree/92acda9e2ed96ff1f910cda35de444727e9da7b0 (fetched by web-ifc 0.0.81's src/cpp/CMakeLists.txt)
- Licence: ISC, full text in `vendor/licences/earcut.hpp-ISC.txt` (SPDX: ISC)
- Copyright: Copyright (c) 2015, Mapbox
- Used for: Triangulating polygons in web-ifc's geometry.
- Changes made to it: None: web-ifc compiles it, as fetched, into its WebAssembly.

## fast_float (compiled into web-ifc's WebAssembly)

- Version: 8.3.3 (commit dbeabee), in web-ifc 0.0.81
- Source: https://github.com/fastfloat/fast_float/tree/dbeabeeb3e6791cb96994c2a7a084c36e62ccfb2 (fetched by web-ifc 0.0.81's src/cpp/CMakeLists.txt)
- Licence: MIT (fast_float is offered under Apache-2.0, MIT or BSL-1.0), full text in `vendor/licences/fast_float-MIT.txt` (SPDX: MIT)
- Copyright: Copyright (c) 2021 The fast_float authors
- Used for: Reading the numbers in an IFC file.
- Changes made to it: None: web-ifc compiles it, as fetched, into its WebAssembly.

## stduuid (compiled into web-ifc's WebAssembly)

- Version: commit 3afe719, in web-ifc 0.0.81
- Source: https://github.com/mariusbancila/stduuid/tree/3afe7193facd5d674de709fccc44d5055e144d7a (fetched by web-ifc 0.0.81's src/cpp/CMakeLists.txt)
- Licence: MIT, full text in `vendor/licences/stduuid-MIT.txt` (SPDX: MIT)
- Copyright: Copyright (c) 2017 (its licence names no holder; the project is Marius Bancila's)
- Used for: Making new GUIDs in web-ifc.
- Changes made to it: None: web-ifc compiles it, as fetched, into its WebAssembly.

## unordered_dense, Martin Leitner-Ankerl's hash map (compiled into web-ifc's WebAssembly)

- Version: 5.3.3 (commit 7c58a8b), in web-ifc 0.0.81
- Source: https://github.com/martinus/unordered_dense/tree/7c58a8b7a48e790fe72f6508eb3b46317cbba9d5 (fetched by web-ifc 0.0.81's src/cpp/CMakeLists.txt)
- Licence: MIT, full text in `vendor/licences/unordered_dense-MIT.txt` (SPDX: MIT)
- Copyright: Copyright (c) 2022 Martin Leitner-Ankerl
- Used for: The tables web-ifc keeps a file's lines and its geometry cache in.
- Changes made to it: None: web-ifc compiles it, as fetched, into its WebAssembly.

## libc++, the LLVM C++ library (compiled into web-ifc's WebAssembly by Emscripten)

- Version: as in Emscripten 4.0.23, which web-ifc 0.0.81 was built with (its .github/workflows/publish.yml)
- Source: https://github.com/emscripten-core/emscripten/tree/4.0.23/system/lib/libcxx (from https://github.com/llvm/llvm-project)
- Licence: Apache-2.0 WITH LLVM-exception (code from before the LLVM relicensing: NCSA or MIT, as its licence text says), full text in `vendor/licences/libcxx-Apache-2.0-with-LLVM-exception.txt` (SPDX: Apache-2.0 WITH LLVM-exception AND (NCSA OR MIT))
- Copyright: The LLVM Project contributors; Copyright (c) 2009-2019 by the contributors listed in CREDITS.TXT (NCSA) and Copyright (c) 2009-2014 by the contributors listed in CREDITS.TXT (MIT)
- Used for: The C++ standard library of web-ifc's code.
- Changes made to it: None: Emscripten links it into every C++ program it compiles. (Its LLVM exception lets portions embedded in compiled code go without this notice; it is listed so that what the .wasm files hold is all said.)

## libc++abi, the LLVM C++ ABI library (compiled into web-ifc's WebAssembly by Emscripten)

- Version: as in Emscripten 4.0.23, which web-ifc 0.0.81 was built with (its .github/workflows/publish.yml)
- Source: https://github.com/emscripten-core/emscripten/tree/4.0.23/system/lib/libcxxabi (from https://github.com/llvm/llvm-project)
- Licence: Apache-2.0 WITH LLVM-exception (code from before the LLVM relicensing: NCSA or MIT, as its licence text says), full text in `vendor/licences/libcxxabi-Apache-2.0-with-LLVM-exception.txt` (SPDX: Apache-2.0 WITH LLVM-exception AND (NCSA OR MIT))
- Copyright: The LLVM Project contributors; Copyright (c) 2009-2019 by the contributors listed in CREDITS.TXT (NCSA) and Copyright (c) 2009-2014 by the contributors listed in CREDITS.TXT (MIT)
- Used for: The C++ exceptions and run-time type information under web-ifc's C++ standard library.
- Changes made to it: None: Emscripten links it into every C++ program it compiles. (Its LLVM exception lets portions embedded in compiled code go without this notice; it is listed so that what the .wasm files hold is all said.)

## compiler-rt, LLVM's runtime routines (compiled into web-ifc's WebAssembly by Emscripten)

- Version: as in Emscripten 4.0.23, which web-ifc 0.0.81 was built with (its .github/workflows/publish.yml)
- Source: https://github.com/emscripten-core/emscripten/tree/4.0.23/system/lib/compiler-rt (from https://github.com/llvm/llvm-project)
- Licence: Apache-2.0 WITH LLVM-exception (code from before the LLVM relicensing: NCSA or MIT, as its licence text says), full text in `vendor/licences/compiler-rt-Apache-2.0-with-LLVM-exception.txt` (SPDX: Apache-2.0 WITH LLVM-exception AND (NCSA OR MIT))
- Copyright: The LLVM Project contributors; Copyright (c) 2009-2019 by the contributors listed in CREDITS.TXT (NCSA) and Copyright (c) 2009-2015 by the contributors listed in CREDITS.TXT (MIT)
- Used for: Arithmetic the WebAssembly instructions do not do themselves.
- Changes made to it: None: Emscripten links it into every program it compiles. (Its LLVM exception lets portions embedded in compiled code go without this notice; it is listed so that what the .wasm files hold is all said.)

## musl, the C library (compiled into web-ifc's WebAssembly by Emscripten)

- Version: as in Emscripten 4.0.23, which web-ifc 0.0.81 was built with (its .github/workflows/publish.yml)
- Source: https://github.com/emscripten-core/emscripten/tree/4.0.23/system/lib/libc/musl (from https://musl.libc.org/)
- Licence: MIT, full text in `vendor/licences/musl-MIT.txt` (SPDX: MIT)
- Copyright: Copyright © 2005-2020 Rich Felker, et al.
- Used for: The C standard library of web-ifc's code (memory, text, numbers).
- Changes made to it: None by this project: Emscripten carries it with changes of its own for WebAssembly and links it into every program it compiles.

## Emscripten's runtime and embind (in web-ifc's WebAssembly and in web-ifc-api.js)

- Version: 4.0.23, the release web-ifc 0.0.81 was built with (its .github/workflows/publish.yml)
- Source: https://github.com/emscripten-core/emscripten/tree/4.0.23
- Licence: MIT (Emscripten is offered under the MIT licence or the University of Illinois/NCSA licence), full text in `vendor/licences/emscripten-MIT.txt` (SPDX: MIT)
- Copyright: Copyright (c) 2010-2014 Emscripten authors, see AUTHORS file.
- Used for: Loading web-ifc's WebAssembly and passing values between it and JavaScript.
- Changes made to it: None: Emscripten writes this code into what it compiles.

## PDF.js (legacy build)

- Version: 6.5.438
- Source: https://github.com/mozilla/pdf.js/tree/v6.5.438 (the files as npm's pdfjs-dist 6.5.438 has them in legacy/build)
- Licence: Apache-2.0, full text in `vendor/pdfjs/LICENSE` (SPDX: Apache-2.0)
- Package: pdfjs-dist@6.5.438 on npm (https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz)
- Copyright: Copyright 2024 Mozilla Foundation
- Used for: Reading PDF files (Import PDF).
- Changes made to it: None.

## core-js, Denis Pushkarev's JavaScript standard library polyfills (bundled in PDF.js's legacy build)

- Version: 3.51.0, in PDF.js 6.5.438
- Source: https://github.com/zloirock/core-js/tree/v3.51.0
- Licence: MIT, full text in `vendor/licences/core-js-MIT.txt` (SPDX: MIT)
- Copyright: Copyright (c) 2013–2025 Denis Pushkarev (zloirock.ru); Copyright (c) 2025–2026 CoreJS Company (core-js.io)
- Used for: The newer JavaScript features PDF.js uses, where a browser lacks them.
- Changes made to it: None: PDF.js's build bundles the parts its legacy build needs into these two files.

## Adobe character maps (with PDF.js)

- Version: as shipped with PDF.js 6.5.438
- Source: https://github.com/mozilla/pdf.js/tree/v6.5.438/external/bcmaps (from Adobe's cmap-resources)
- Licence: BSD-3-Clause, full text in `vendor/pdfjs/cmaps/LICENSE` (SPDX: BSD-3-Clause)
- Package: pdfjs-dist@6.5.438 on npm (https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz)
- Copyright: Copyright 1990-2009 Adobe Systems Incorporated
- Used for: Reading text in PDF files that use CJK and other multi-byte encodings.
- Changes made to it: None.

## Foxit standard fonts from PDFium (with PDF.js)

- Version: as shipped with PDF.js 6.5.438
- Source: https://github.com/mozilla/pdf.js/tree/v6.5.438/external/standard_fonts (from PDFium)
- Licence: BSD-3-Clause, full text in `vendor/pdfjs/standard_fonts/LICENSE_FOXIT` (SPDX: BSD-3-Clause)
- Package: pdfjs-dist@6.5.438 on npm (https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz)
- Copyright: Copyright 2014 PDFium Authors
- Used for: Drawing PDF text set in the standard PDF fonts.
- Changes made to it: None.

## Liberation Sans 1.07.4 (with PDF.js)

- Version: 1.07.4, as shipped with PDF.js 6.5.438
- Source: https://github.com/mozilla/pdf.js/tree/v6.5.438/external/standard_fonts (the unmodified Liberation 1.07.4 release). Its source, as the GPL-2.0 asks, is in this tree: vendor/sources/fonts-liberation_1.07.4.orig.tar.gz (the fonts' FontForge sources, src/LiberationSans-*.sfd, and the scripts that build them), byte for byte as Ubuntu publishes it at http://archive.ubuntu.com/ubuntu/pool/main/f/fonts-liberation/ (SHA-256 ad98b7498dc2992f7f0868f79b65ce4a720a3acdb63ab3f1f1cb6881117a5406)
- Licence: GPL-2.0-only with the Liberation font exceptions (Red Hat's Liberation Fonts licence for Liberation 1.x, as the fonts' name tables say; Liberation 2.0 and later are OFL-1.1, these files are not), full text in `vendor/pdfjs/standard_fonts/LICENSE_LIBERATION` (SPDX: LicenseRef-Liberation-1.x)
- Package: pdfjs-dist@6.5.438 on npm (https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz)
- Copyright: Copyright (c) 2007 Red Hat, Inc. All rights reserved. LIBERATION is a trademark of Red Hat, Inc. (the fonts' own notice; designed by Steve Matteson, Ascender Corporation)
- Used for: Drawing PDF text set in Helvetica or Arial when the file does not carry the font.
- Changes made to it: None. (LICENSE_LIBERATION is the text PDF.js ships from 6.3.289 on: Red Hat's licence and the GPL-2.0, for these 1.07.4 files; 4.10.38 shipped the OFL-1.1 text with them by mistake.)

## PDF.js's type declarations (from pdfjs-dist)

- Version: 6.5.438
- Source: https://www.npmjs.com/package/pdfjs-dist/v/6.5.438 (its types folder; the project: https://github.com/mozilla/pdf.js/tree/v6.5.438)
- Licence: Apache-2.0, full text in `vendor/pdfjs/LICENSE` (SPDX: Apache-2.0)
- Package: pdfjs-dist@6.5.438 on npm (https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz)
- Copyright: Copyright 2024 Mozilla Foundation
- Used for: The types of PDF.js, as Import PDF uses it. Types only: the build leaves them out.
- Changes made to it: Only the files that types/src/pdf.d.ts reaches, each as published, and the package's package.json. vendor/pdfjs/pdf.min.d.mts is this tree's own: it says these are the types of the legacy build beside it, as the package's legacy/build/pdf.d.mts does.

## OpenJPEG, the JPEG 2000 codec (compiled to WebAssembly, and to JavaScript where that cannot run, for PDF.js)

- Version: commit 8314119 (after 2.5.4), with pdf.js.openjpeg's patch for reading from memory
- Source: https://github.com/uclouvain/openjpeg/tree/8314119b067c0fc77834731168daaebd379fdb12, built by Mozilla's pdf.js.openjpeg (https://github.com/mozilla/pdf.js.openjpeg, as of commit d5f16ba of 2026-10-13), which PDF.js took in its commit 0d5441e6; the files as npm's pdfjs-dist 6.5.438 has them in wasm/
- Licence: BSD-2-Clause, full text in `vendor/pdfjs/wasm/LICENSE_OPENJPEG` (SPDX: BSD-2-Clause)
- Package: pdfjs-dist@6.5.438 on npm (https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz)
- Copyright: Copyright (c) 2002-2014, Universite catholique de Louvain (UCL), Belgium; Copyright (c) 2002-2014, Professor Benoit Macq; and the others its licence text names
- Used for: Drawing JPEG 2000 pictures in PDF files (Import PDF), such as scanned drawings.
- Changes made to it: None by this project: pdf.js.openjpeg adds a patch of its own (reading a picture from memory) before compiling it.

## PDF.js's OpenJPEG decoder (pdf.js.openjpeg: what hands OpenJPEG a picture and takes its pixels)

- Version: as shipped with PDF.js 6.5.438 (commit d5f16ba of pdf.js.openjpeg)
- Source: https://github.com/mozilla/pdf.js.openjpeg/tree/d5f16ba; the files as npm's pdfjs-dist 6.5.438 has them (its loader is in legacy/build/pdf.worker.min.mjs)
- Licence: BSD-2-Clause, full text in `vendor/pdfjs/wasm/LICENSE_PDFJS_OPENJPEG` (SPDX: BSD-2-Clause)
- Package: pdfjs-dist@6.5.438 on npm (https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz)
- Copyright: Copyright (c) 2024, Mozilla Foundation
- Used for: Running OpenJPEG for PDF.js.
- Changes made to it: None.

## PDFium's JBIG2 decoder (compiled to WebAssembly, and to JavaScript where that cannot run, for PDF.js)

- Version: PDFium commit bb1f9f71 (jbig2.wasm); the fallback as rebuilt from it on 2026-10-13
- Source: https://pdfium.googlesource.com/pdfium/+/bb1f9f71e7b15afdd5937adf8cfe5807522b882f (its core/fxcodec/jbig2), built by Mozilla's pdf.js.jbig2 (https://github.com/mozilla/pdf.js.jbig2: jbig2.wasm as of commit 15f6f93 of 2026-09-18, which PDF.js took in its commit c3a27987; the fallback as of commit d11108f of 2026-10-13, taken in 0d5441e6); the files as npm's pdfjs-dist 6.5.438 has them in wasm/
- Licence: BSD-3-Clause, with parts under Apache-2.0 (PDFium's licence text has both), full text in `vendor/pdfjs/wasm/LICENSE_JBIG2` (SPDX: BSD-3-Clause AND Apache-2.0)
- Package: pdfjs-dist@6.5.438 on npm (https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz)
- Copyright: Copyright 2014 The PDFium Authors
- Used for: Drawing JBIG2 pictures in PDF files (Import PDF): black and white scans.
- Changes made to it: None.

## PDF.js's JBIG2 decoder (pdf.js.jbig2: what hands PDFium's decoder a picture and takes its pixels)

- Version: as shipped with PDF.js 6.5.438
- Source: https://github.com/mozilla/pdf.js.jbig2; the files as npm's pdfjs-dist 6.5.438 has them (its loader is in legacy/build/pdf.worker.min.mjs)
- Licence: Apache-2.0, full text in `vendor/pdfjs/wasm/LICENSE_PDFJS_JBIG2` (SPDX: Apache-2.0)
- Package: pdfjs-dist@6.5.438 on npm (https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz)
- Copyright: Copyright 2026 Mozilla Foundation
- Used for: Running PDFium's JBIG2 decoder for PDF.js.
- Changes made to it: None.

## qcms, Mozilla's colour management library (compiled to WebAssembly for PDF.js)

- Version: 0.3.0 (the crate)
- Source: https://crates.io/crates/qcms/0.3.0, built by Mozilla's pdf.js.qcms (https://github.com/mozilla/pdf.js.qcms, as of commit 2ae4ee7) with rustc 1.97.1 and wasm-bindgen 0.2.126, as the file's own producers section says; the file as npm's pdfjs-dist 6.5.438 has it in wasm/
- Licence: MIT, full text in `vendor/pdfjs/wasm/LICENSE_QCMS` (SPDX: MIT)
- Package: pdfjs-dist@6.5.438 on npm (https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz)
- Copyright: Copyright (C) 2009-2024 Mozilla Corporation; Copyright (C) 1998-2007 Marti Maria
- Used for: Showing the colours of PDF files that carry colour profiles (Import PDF).
- Changes made to it: None.

## PDF.js's qcms bindings (pdf.js.qcms)

- Version: as shipped with PDF.js 6.5.438 (commit 2ae4ee7 of pdf.js.qcms)
- Source: https://github.com/mozilla/pdf.js.qcms/tree/2ae4ee7; the files as npm's pdfjs-dist 6.5.438 has them (its loader is in legacy/build/pdf.worker.min.mjs)
- Licence: MIT, full text in `vendor/pdfjs/wasm/LICENSE_PDFJS_QCMS` (SPDX: MIT)
- Package: pdfjs-dist@6.5.438 on npm (https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz)
- Copyright: The Mozilla Foundation (its licence text names no year)
- Used for: Running qcms for PDF.js.
- Changes made to it: None.

## Rust's standard library (core, alloc and std, compiled into qcms_bg.wasm)

- Version: 1.97.1, the release qcms_bg.wasm was built with (its producers section)
- Source: https://github.com/rust-lang/rust/tree/1.97.1/library
- Licence: MIT (Rust is offered under the MIT licence or Apache-2.0; this tree takes it under the MIT licence), full text in `vendor/licences/rust-MIT.txt` (SPDX: MIT)
- Copyright: Copyright (c) The Rust Project Contributors
- Used for: The standard library of qcms's code (memory, numbers).
- Changes made to it: None: the Rust compiler links the parts a program uses into what it compiles.

## wasm-bindgen's runtime (in qcms_bg.wasm, and the JavaScript it writes, in PDF.js's worker)

- Version: 0.2.126, the release qcms_bg.wasm was built with (its producers section)
- Source: https://crates.io/crates/wasm-bindgen/0.2.126 (https://github.com/wasm-bindgen/wasm-bindgen)
- Licence: MIT (offered under the MIT licence or Apache-2.0; this tree takes it under the MIT licence), full text in `vendor/licences/wasm-bindgen-MIT.txt` (SPDX: MIT)
- Copyright: Copyright (c) 2014 Alex Crichton
- Used for: Passing values between qcms's WebAssembly and JavaScript.
- Changes made to it: None: wasm-bindgen writes this code into what it builds.

## Emscripten's runtime (in PDF.js's OpenJPEG and JBIG2 decoders, and the JavaScript that loads them, in its worker)

- Version: the Emscripten release that was the latest when pdf.js.openjpeg and pdf.js.jbig2 built them (their Dockerfiles then named emscripten/emsdk:latest, not a release): 6.0.12 for openjpeg.wasm and both fallbacks (built 2026-10-13), 6.0.9 or 6.0.10 for jbig2.wasm (built 2026-09-18, the day 6.0.10 came out)
- Source: https://github.com/emscripten-core/emscripten/tree/6.0.12
- Licence: MIT (Emscripten is offered under the MIT licence or the University of Illinois/NCSA licence), full text in `vendor/licences/emscripten-MIT.txt` (SPDX: MIT)
- Copyright: Copyright (c) 2010-2014 Emscripten authors, see AUTHORS file.
- Used for: Loading the decoders' WebAssembly and passing values between it and JavaScript.
- Changes made to it: None: Emscripten writes this code into what it compiles.

## musl, the C library (compiled into PDF.js's OpenJPEG and JBIG2 decoders by Emscripten)

- Version: as in the Emscripten release that was the latest when pdf.js.openjpeg and pdf.js.jbig2 built them (their Dockerfiles then named emscripten/emsdk:latest, not a release): 6.0.12 for openjpeg.wasm and both fallbacks (built 2026-10-13), 6.0.9 or 6.0.10 for jbig2.wasm (built 2026-09-18, the day 6.0.10 came out)
- Source: https://github.com/emscripten-core/emscripten/tree/6.0.12/system/lib/libc/musl (from https://musl.libc.org/)
- Licence: MIT, full text in `vendor/licences/musl-MIT-emscripten-6.txt` (SPDX: MIT)
- Copyright: Copyright © 2005-2020 Rich Felker, et al.
- Used for: The C standard library of the decoders' code (memory, numbers).
- Changes made to it: None by this project: Emscripten carries it with changes of its own for WebAssembly and links it into every program it compiles.

## compiler-rt, LLVM's runtime routines (compiled into PDF.js's OpenJPEG and JBIG2 decoders by Emscripten)

- Version: as in the Emscripten release that was the latest when pdf.js.openjpeg and pdf.js.jbig2 built them (their Dockerfiles then named emscripten/emsdk:latest, not a release): 6.0.12 for openjpeg.wasm and both fallbacks (built 2026-10-13), 6.0.9 or 6.0.10 for jbig2.wasm (built 2026-09-18, the day 6.0.10 came out)
- Source: https://github.com/emscripten-core/emscripten/tree/6.0.12/system/lib/compiler-rt (from https://github.com/llvm/llvm-project)
- Licence: Apache-2.0 WITH LLVM-exception (code from before the LLVM relicensing: NCSA or MIT, as its licence text says), full text in `vendor/licences/compiler-rt-Apache-2.0-with-LLVM-exception.txt` (SPDX: Apache-2.0 WITH LLVM-exception AND (NCSA OR MIT))
- Copyright: The LLVM Project contributors; Copyright (c) 2009-2019 by the contributors listed in CREDITS.TXT (NCSA) and Copyright (c) 2009-2015 by the contributors listed in CREDITS.TXT (MIT)
- Used for: Arithmetic the WebAssembly instructions do not do themselves.
- Changes made to it: None: Emscripten links it into every program it compiles. (Its LLVM exception lets portions embedded in compiled code go without this notice; it is listed so that what the .wasm files hold is all said.)

## libc++, the LLVM C++ library (compiled into PDF.js's JBIG2 decoder by Emscripten)

- Version: as in the Emscripten release that was the latest when pdf.js.openjpeg and pdf.js.jbig2 built them (their Dockerfiles then named emscripten/emsdk:latest, not a release): 6.0.12 for openjpeg.wasm and both fallbacks (built 2026-10-13), 6.0.9 or 6.0.10 for jbig2.wasm (built 2026-09-18, the day 6.0.10 came out)
- Source: https://github.com/emscripten-core/emscripten/tree/6.0.12/system/lib/libcxx (from https://github.com/llvm/llvm-project)
- Licence: Apache-2.0 WITH LLVM-exception (code from before the LLVM relicensing: NCSA or MIT, as its licence text says), full text in `vendor/licences/libcxx-Apache-2.0-with-LLVM-exception.txt` (SPDX: Apache-2.0 WITH LLVM-exception AND (NCSA OR MIT))
- Copyright: The LLVM Project contributors; Copyright (c) 2009-2019 by the contributors listed in CREDITS.TXT (NCSA) and Copyright (c) 2009-2014 by the contributors listed in CREDITS.TXT (MIT)
- Used for: The C++ standard library of PDFium's JBIG2 decoder (OpenJPEG is C).
- Changes made to it: None: Emscripten links it into every C++ program it compiles. (Its LLVM exception lets portions embedded in compiled code go without this notice; it is listed so that what the .wasm files hold is all said.)

## libc++abi, the LLVM C++ runtime (compiled into PDF.js's JBIG2 decoder by Emscripten)

- Version: as in the Emscripten release that was the latest when pdf.js.openjpeg and pdf.js.jbig2 built them (their Dockerfiles then named emscripten/emsdk:latest, not a release): 6.0.12 for openjpeg.wasm and both fallbacks (built 2026-10-13), 6.0.9 or 6.0.10 for jbig2.wasm (built 2026-09-18, the day 6.0.10 came out)
- Source: https://github.com/emscripten-core/emscripten/tree/6.0.12/system/lib/libcxxabi (from https://github.com/llvm/llvm-project)
- Licence: Apache-2.0 WITH LLVM-exception (code from before the LLVM relicensing: NCSA or MIT, as its licence text says), full text in `vendor/licences/libcxxabi-Apache-2.0-with-LLVM-exception.txt` (SPDX: Apache-2.0 WITH LLVM-exception AND (NCSA OR MIT))
- Copyright: The LLVM Project contributors; Copyright (c) 2009-2019 by the contributors listed in CREDITS.TXT (NCSA) and Copyright (c) 2009-2014 by the contributors listed in CREDITS.TXT (MIT)
- Used for: Memory for the C++ objects of PDFium's JBIG2 decoder.
- Changes made to it: None: Emscripten links it into every C++ program it compiles. (Its LLVM exception lets portions embedded in compiled code go without this notice; it is listed so that what the .wasm files hold is all said.)

## CGATS001Compat-v2-micro, a compact CMYK colour profile (with PDF.js)

- Version: revision bdd8466 of Compact-ICC-Profiles, as shipped with PDF.js 6.5.438
- Source: https://github.com/saucecontrol/Compact-ICC-Profiles/tree/bdd84663061bc4ae95ca70decff54f581e27f702 (its profiles folder), as PDF.js's external/iccs/README.md says; the files as npm's pdfjs-dist 6.5.438 has them in iccs/
- Licence: CC0-1.0 (dedicated to the public domain), full text in `vendor/pdfjs/iccs/LICENSE` (SPDX: CC0-1.0)
- Package: pdfjs-dist@6.5.438 on npm (https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz)
- Copyright: None claimed: Clinton Ingram dedicated it to the public domain (CC0-1.0)
- Used for: Showing PDF pictures in print colours (CMYK) on screen.
- Changes made to it: None.

## csg.js, Evan Wallace's BSP-tree solid booleans (ported)

- Version: the 2011 original
- Source: https://github.com/evanw/csg.js
- Licence: MIT, full text in `vendor/licences/csg.js-MIT.txt` (SPDX: MIT)
- Copyright: Copyright (c) 2011 Evan Wallace (http://madebyevan.com/)
- Used for: Void forms that cut an object's solids.
- Changes made to it: Ported to flat triangle lists in millimetres, with a winding fix-up for closed meshes (orientSoup) and a volume (meshVolume); only subtraction is kept.

## Licence texts

Each licence above is in this tree, in full:

- `vendor/licences/three.js-MIT.txt`
- `types/vendor/three/LICENSE`
- `vendor/licences/OFL-DM-Sans.txt`
- `vendor/licences/OFL-Source-Sans-3.txt`
- `vendor/licences/BSL-1.0.txt`
- `vendor/licences/jsbn.txt`
- `vendor/web-ifc/LICENSE.md`
- `vendor/licences/spdlog-MIT.txt`
- `vendor/licences/fmt-MIT.txt`
- `vendor/licences/glm-MIT.txt`
- `vendor/licences/tinynurbs-BSD-3-Clause.txt`
- `vendor/licences/CDT-MPL-2.0.txt`
- `vendor/licences/earcut.hpp-ISC.txt`
- `vendor/licences/fast_float-MIT.txt`
- `vendor/licences/stduuid-MIT.txt`
- `vendor/licences/unordered_dense-MIT.txt`
- `vendor/licences/libcxx-Apache-2.0-with-LLVM-exception.txt`
- `vendor/licences/libcxxabi-Apache-2.0-with-LLVM-exception.txt`
- `vendor/licences/compiler-rt-Apache-2.0-with-LLVM-exception.txt`
- `vendor/licences/musl-MIT.txt`
- `vendor/licences/emscripten-MIT.txt`
- `vendor/pdfjs/LICENSE`
- `vendor/licences/core-js-MIT.txt`
- `vendor/pdfjs/cmaps/LICENSE`
- `vendor/pdfjs/standard_fonts/LICENSE_FOXIT`
- `vendor/pdfjs/standard_fonts/LICENSE_LIBERATION`
- `vendor/pdfjs/wasm/LICENSE_OPENJPEG`
- `vendor/pdfjs/wasm/LICENSE_PDFJS_OPENJPEG`
- `vendor/pdfjs/wasm/LICENSE_JBIG2`
- `vendor/pdfjs/wasm/LICENSE_PDFJS_JBIG2`
- `vendor/pdfjs/wasm/LICENSE_QCMS`
- `vendor/pdfjs/wasm/LICENSE_PDFJS_QCMS`
- `vendor/licences/rust-MIT.txt`
- `vendor/licences/wasm-bindgen-MIT.txt`
- `vendor/licences/musl-MIT-emscripten-6.txt`
- `vendor/pdfjs/iccs/LICENSE`
- `vendor/licences/csg.js-MIT.txt`
