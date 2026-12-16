# An overlay, for the tests of tools/overlay.mjs

`tests/overlay.mjs` and `tests/overlay_test.py` copy this folder outside the repository and run with
`OPENCUBE_OVERLAY` naming the copy. It adds a plugin (`plugins/overlay-demo/`, with a server route, a data
file and a test of its own) and an edition (`editions/overlay-demo.json`). This README is the overlay's own:
it is never part of the joined tree.
