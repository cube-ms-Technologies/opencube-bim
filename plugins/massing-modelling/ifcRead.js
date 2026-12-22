// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Where the project is, read from an IFC file: the site's latitude, longitude and elevation, and true north
// from the model's context, as the export writes them from project.location (plugins/io-ifc-export). A pass of
// the import (ifc.import.register in src/kernel/api.js): a project takes them where it has none of its own (its
// site not set, its north not set), into its Massing Settings. `imp` is the importer (plugins/io-ifc-import).
                                                              
                                                           

const round = (v        , places        ) => Math.round(v * 10 ** places) / 10 ** places;

export function readLocation(imp          ) {
  const W = imp.W, doc = imp.doc;
  const own                        = doc.settings?.massing || {};
  const found                                                                     = {};
  if (own.lat == null && own.lon == null) {
    // (an angle as degrees, minutes, seconds and millionths of a second, all of one sign; web-ifc gives the list as its value)
    const angle = (x         ) => {
      const v = (x                              )?.value, p = imp.list(Array.isArray(v) ? v : x).map((n) => imp.N(n));
      const [d, m, s] = p;
      return p.length >= 3 && p.every((q) => q != null) && d != null && m != null && s != null ? round(d + m / 60 + s / 3600 + (p[3] || 0) / 3.6e9, 9) : null;
    };
    for (const id of imp.ids(W.IFCSITE)) {
      const site = imp.L(id), lat = angle(site?.RefLatitude), lon = angle(site?.RefLongitude);
      if (lat == null || lon == null) continue;
      const z = imp.N(site?.RefElevation);
      Object.assign(found, { lat, lon }, z != null ? { elevation: round((z * imp.mm) / 1000, 3) } : {});
      break;
    }
  }
  if (own.north == null) {
    // (the model's context, where the file has one; its true north as degrees clockwise from the plan's up)
    const contexts = imp.list(imp.L(imp.ids(W.IFCPROJECT)[0])?.RepresentationContexts).map((x) => imp.LR(x)).filter((c) => imp.is(c, W.IFCGEOMETRICREPRESENTATIONCONTEXT));
    const ctx = contexts.find((c) => imp.S(c?.ContextType) === 'Model') || contexts[0];
    const [x, y] = imp.list(imp.LR(ctx?.TrueNorth)?.DirectionRatios).map((v) => imp.N(v));
    const north = x != null && y != null && (x || y) ? round((Math.atan2(x, y) * 180) / Math.PI, 3) : 0;
    if (north) found.north = north;
  }
  if (Object.keys(found).length) doc.patch('meta', 'settings', { massing: { ...structuredClone(own), ...found } });
}
