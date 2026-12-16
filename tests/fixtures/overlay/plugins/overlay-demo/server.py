# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 CDBE Technologies Private Limited

"""A route of a plugin in an overlay (tests/overlay_test.py asks for it)."""


def register(routes):
    routes.get("/api/overlay-demo/hello", lambda: {"hello": "from the overlay"})
