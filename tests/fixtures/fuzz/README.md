# Crafted files

Files `tools/fuzz.mjs` made that found a fault, kept once the fault was fixed. Each folder is a kind of
file the fuzzer reads (`project`, `zip`, `ifc`, `dxf`); a large file is kept gzipped. Each name says
what the file does. `tests/fuzz_corpus.mjs` reads them all each run, with the fuzzer's time and memory
limits, and each must open or be refused with a reason:

```bash
node tools/fuzz.mjs --replay tests/fixtures/fuzz
```
