# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 CDBE Technologies Private Limited

"""Validate an IFC exported by the app with ifcopenshell.

Usage:  <python with ifcopenshell 0.9> tests/validate_ifc.py [tests/out/sample.ifc]

Checks: schema + EXPRESS rules, spatial containment, body representations, and that
ifcopenshell can build geometry (with openings applied) for every product.
Exits non-zero when anything fails.
"""
import collections
import sys

import ifcopenshell
import ifcopenshell.geom
import ifcopenshell.validate

path = sys.argv[1] if len(sys.argv) > 1 else "tests/out/sample.ifc"
f = ifcopenshell.open(path)
print(f"File: {path}  schema={f.schema}  entities={len(list(f))}")

failures = 0

# ---------------------------------------------------------------- schema / rules
logger = ifcopenshell.validate.json_logger()
try:
    ifcopenshell.validate.validate(f, logger, express_rules=True)
    mode = "schema + EXPRESS rules"
except Exception as exc:  # rules module unavailable -> schema only
    print(f"EXPRESS rules unavailable ({exc!r}); schema only")
    logger = ifcopenshell.validate.json_logger()
    ifcopenshell.validate.validate(f, logger)
    mode = "schema"
issues = [s for s in logger.statements if str(s.get("level", "")).lower() in ("error", "warning")]
print(f"Validation ({mode}): {len(issues)} issue(s)")
for s in issues[:40]:
    inst = s.get("instance")
    print(f"  [{s.get('level')}] {s.get('message')}  {str(inst)[:160] if inst is not None else ''}")
failures += len([s for s in issues if str(s.get("level", "")).lower() == "error"])

# ---------------------------------------------------------------- counts
counts = collections.Counter(e.is_a() for e in f.by_type("IfcRoot"))
print("Counts:", ", ".join(f"{k}={v}" for k, v in sorted(counts.items()) if not k.startswith("IfcRel") and not k.startswith("IfcProperty") and k != "IfcElementQuantity"))
print("Relationships:", ", ".join(f"{k}={v}" for k, v in sorted(counts.items()) if k.startswith("IfcRel")))

# ---------------------------------------------------------------- containment & bodies
def container(el, depth=0):
    if depth > 5:
        return None
    for rel in getattr(el, "ContainedInStructure", None) or []:
        return rel.RelatingStructure
    for rel in getattr(el, "Decomposes", None) or []:
        parent = rel.RelatingObject
        if parent.is_a("IfcSpatialStructureElement"):
            return parent
        return container(parent, depth + 1)
    for rel in getattr(el, "VoidsElements", None) or []:
        return container(rel.RelatingBuildingElement, depth + 1)
    return None

# Ports (MEP connection points) are nested in their element and have no container or body of their own.
products = [p for p in f.by_type("IfcProduct") if (not p.is_a("IfcSpatialStructureElement") or p.is_a("IfcSpace")) and not p.is_a("IfcPort")]
no_container, no_body = [], []
for p in products:
    if p.is_a("IfcSpace"):
        ok = any(r.RelatingObject.is_a("IfcBuildingStorey") for r in p.Decomposes or [])
        if not ok:
            no_container.append(p)
    elif container(p) is None:
        no_container.append(p)
    if p.is_a("IfcGrid"):
        continue
    # roofs, stairs, ramps, glazed facades and steel connection assemblies carry their geometry in their parts
    if (p.is_a("IfcRoof") or p.is_a("IfcStair") or p.is_a("IfcRamp") or p.is_a("IfcCurtainWall") or p.is_a("IfcElementAssembly")) and p.IsDecomposedBy:
        continue
    reps = p.Representation.Representations if p.Representation else []
    if not any(r.RepresentationIdentifier == "Body" for r in reps):
        no_body.append(p)
print(f"Products: {len(products)}  without container: {len(no_container)}  without body: {len(no_body)}")
for p in (no_container + no_body)[:20]:
    print("  ", p)
failures += len(no_container) + len(no_body)

# ---------------------------------------------------------------- geometry
settings = ifcopenshell.geom.settings()
try:
    settings.set("use-world-coords", True)
except Exception:
    settings.set(settings.USE_WORLD_COORDS, True)

geom_fail, geom_ok, verts = [], 0, 0
for p in products:
    if p.is_a("IfcGrid") or not p.Representation:
        continue
    try:
        shape = ifcopenshell.geom.create_shape(settings, p)
        n = len(shape.geometry.verts) // 3
        if n == 0:
            geom_fail.append((p, "no vertices"))
        else:
            geom_ok += 1
            verts += n
    except Exception as exc:
        geom_fail.append((p, repr(exc)))
print(f"Geometry: {geom_ok} ok, {len(geom_fail)} failed, {verts} vertices")
for p, why in geom_fail[:20]:
    print(f"   {p.is_a()} {p.GlobalId} {p.Name}: {why}")
failures += len(geom_fail)

# GUID uniqueness
guids = collections.Counter(e.GlobalId for e in f.by_type("IfcRoot"))
dups = [g for g, c in guids.items() if c > 1]
print(f"GlobalIds: {len(guids)} unique, {len(dups)} duplicated")
failures += len(dups)

print("RESULT:", "PASS" if failures == 0 else f"FAIL ({failures})")
sys.exit(1 if failures else 0)
