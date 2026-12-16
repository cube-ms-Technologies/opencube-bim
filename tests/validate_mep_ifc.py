# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 CDBE Technologies Private Limited

"""Validate an IFC with MEP content exported by the app, with ifcopenshell 0.9.

Usage:  <python with ifcopenshell 0.9> tests/validate_mep_ifc.py tests/out/mep.ifc

The same checks as validate_ifc.py (schema + EXPRESS rules, spatial containment, body
representations, geometry for every product, unique GlobalIds), except that distribution ports
are checked as ports rather than as building elements: a port has no body and no spatial
container of its own; it must be nested (IfcRelNests) in exactly one element and placed relative
to that element. On top of that:
  - every port connection (IfcRelConnectsPorts) joins ports of two different elements, and
    connected ports sit at the same point,
  - every distribution system groups members and serves a building,
  - flow segments, fittings and terminals are listed by class and predefined type.
Exits non-zero when anything fails.
"""
import collections
import sys

import ifcopenshell
import ifcopenshell.geom
import ifcopenshell.util.placement
import ifcopenshell.validate

path = sys.argv[1] if len(sys.argv) > 1 else "tests/out/mep.ifc"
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
mep = collections.Counter()
for cls in ("IfcFlowSegment", "IfcFlowFitting", "IfcFlowTerminal", "IfcEnergyConversionDevice", "IfcFlowController"):
    for e in f.by_type(cls):
        mep[f"{e.is_a()}.{getattr(e, 'PredefinedType', None) or '-'}"] += 1
print("MEP:", ", ".join(f"{k}={v}" for k, v in sorted(mep.items())))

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

all_products = [p for p in f.by_type("IfcProduct") if not p.is_a("IfcSpatialStructureElement") or p.is_a("IfcSpace")]
ports = [p for p in all_products if p.is_a("IfcPort")]
products = [p for p in all_products if not p.is_a("IfcPort")]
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
    if (p.is_a("IfcRoof") or p.is_a("IfcStair")) and p.IsDecomposedBy:
        continue
    reps = p.Representation.Representations if p.Representation else []
    if not any(r.RepresentationIdentifier == "Body" for r in reps):
        no_body.append(p)
print(f"Products: {len(products)}  without container: {len(no_container)}  without body: {len(no_body)}")
for p in (no_container + no_body)[:20]:
    print("  ", p)
failures += len(no_container) + len(no_body)

# ---------------------------------------------------------------- ports
def world(placement):
    m = ifcopenshell.util.placement.get_local_placement(placement)
    return [m[0][3], m[1][3], m[2][3]]

bad_ports = []
host_of = {}
for p in ports:
    nests = [r for r in (p.Nests or [])]
    if len(nests) != 1:
        bad_ports.append((p, f"nested in {len(nests)} elements"))
        continue
    host = nests[0].RelatingObject
    host_of[p.id()] = host
    if not p.ObjectPlacement or p.ObjectPlacement.PlacementRelTo != host.ObjectPlacement:
        bad_ports.append((p, "not placed relative to its element"))
    if container(p) is not None or (p.Representation is not None):
        bad_ports.append((p, "a port should have no container or body of its own"))
links = f.by_type("IfcRelConnectsPorts")
bad_links = []
for r in links:
    a, b = r.RelatingPort, r.RelatedPort
    ha, hb = host_of.get(a.id()), host_of.get(b.id())
    if ha is None or hb is None or ha == hb:
        bad_links.append((r, "ports of the same or no element"))
        continue
    pa, pb = world(a.ObjectPlacement), world(b.ObjectPlacement)
    gap = sum((pa[i] - pb[i]) ** 2 for i in range(3)) ** 0.5
    if gap > 1.0:  # mm
        bad_links.append((r, f"ports {gap:.1f} mm apart"))
connected = {r.RelatingPort.id() for r in links} | {r.RelatedPort.id() for r in links}
flows = collections.Counter(p.FlowDirection for p in ports)
print(f"Ports: {len(ports)} nested in {len(set(h.id() for h in host_of.values()))} elements, {len(links)} connections, "
      f"{len(connected)} connected, {len(ports) - len(connected)} open; flow {dict(flows)}; problems: {len(bad_ports) + len(bad_links)}")
for p, why in (bad_ports + bad_links)[:20]:
    print(f"   {p}: {why}")
failures += len(bad_ports) + len(bad_links)

# ---------------------------------------------------------------- systems
bad_sys = []
for s in f.by_type("IfcSystem"):
    members = [m for r in (s.IsGroupedBy or []) for m in r.RelatedObjects]
    serves = [b for r in (getattr(s, "ServicesBuildings", None) or []) for b in r.RelatedBuildings]
    kind = getattr(s, "PredefinedType", None)
    print(f"  System {s.Name!r} {s.ObjectType or ''} {kind or ''}: {len(members)} members, serves {len(serves)} building(s)")
    if not members:
        bad_sys.append((s, "no members"))
    if not serves:
        bad_sys.append((s, "serves no building"))
print(f"Systems: {len(f.by_type('IfcSystem'))}  problems: {len(bad_sys)}")
for s, why in bad_sys:
    print(f"   {s}: {why}")
failures += len(bad_sys)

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
