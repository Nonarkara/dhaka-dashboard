#!/usr/bin/env python3
"""Crosswalk reviewed OSM footprints to the *pinned* v1 archive.

Run from this checkout with Shapely and tippecanoe-decode available.
Arguments are the baked PMTiles and its untiled GeoJSONL input.
"""
import hashlib
import json
import math
from collections import defaultdict
from pathlib import Path
import subprocess
import sys

from shapely import STRtree
from shapely.geometry import shape

ARCHIVE_ETAG = '1f843ad7746473665e9c290e746137ac'
archive, untiled = map(Path, sys.argv[1:])
with archive.open('rb') as stream:
    if hashlib.md5(stream.read()).hexdigest() != ARCHIVE_ETAG:
        raise ValueError('Archive fingerprint changed. Review against a new version.')
reviewed = json.loads(Path('public/data/city-height-buildings.geojson').read_text())['features']
geometry = [shape(feature['geometry']) for feature in reviewed]
if not all(g.is_valid for g in geometry):
    raise ValueError('Reviewed input contains invalid geometry')
tree = STRtree(geometry)
exact = defaultdict(list)
with untiled.open() as stream:
    for line in stream:
        if '"hs": "measured"' not in line:
            continue
        feature = json.loads(line)
        if feature['properties']['hs'] != 'measured':
            continue
        polygon = shape(feature['geometry'])
        if not polygon.is_valid:
            continue
        for i in tree.query(polygon):
            if geometry[i].equals(polygon):
                exact[i].append(feature['properties'])

def tile(x, y, zoom):
    scale = 2 ** zoom
    return ((x + 180) / 360 * scale, (1 - math.asinh(math.tan(math.radians(y))) / math.pi) / 2 * scale)

def tile_matches(zoom):
    tiles = defaultdict(set)
    for i, polygon in enumerate(geometry):
        if len(exact[i]) != 1:
            continue
        west, south, east, north = polygon.bounds
        left, top = tile(west, north, zoom)
        right, bottom = tile(east, south, zoom)
        # Tippecanoe's 5 px tile buffer can copy a fragment over a seam.
        pad = 5 / 256
        for x in range(math.floor(left - pad), math.floor(right + pad) + 1):
            for y in range(math.floor(top - pad), math.floor(bottom + pad) + 1):
                tiles[x, y].add(i)
    candidates = defaultdict(set)
    seen = defaultdict(list)
    for (x, y), indices in sorted(tiles.items()):
        decoded = json.loads(subprocess.check_output(['tippecanoe-decode', str(archive), str(zoom), str(x), str(y)]))
        for layer in decoded['features']:
            if layer['properties']['layer'] != 'buildings':
                continue
            for feature in layer['features']:
                props = feature['properties']
                ident = feature.get('id')
                if not isinstance(ident, int):
                    continue
                fragment = shape(feature['geometry'])
                if props['hs'] == 'measured':
                    for i in indices.intersection(tree.query(fragment)):
                        if props == exact[i][0] and fragment.covers(geometry[i].representative_point()):
                            candidates[i].add(ident)
                seen[ident].append((fragment, props))
    # A fragment may extend by the tile quantization step. Reject a match if
    # any decoded fragment with that ID belongs to a different footprint.
    tolerance = 3 * 360 / (2 ** zoom * 4096)
    return {
        i: ident
        for i, ids in candidates.items() if len(ids) == 1
        for ident in ids
        if all(props == exact[i][0] and geometry[i].buffer(tolerance).covers(fragment)
               for fragment, props in seen[ident])
    }

near = tile_matches(14)
detail = tile_matches(15)
counts = defaultdict(int)
for ident in detail.values():
    counts[ident] += 1
matches = {}
excluded = {}
for i, feature in enumerate(reviewed):
    ident = feature['id']
    if i not in detail or counts[detail[i]] != 1 or (i in near and near[i] != detail[i]):
        excluded[ident] = 'no-unique-consistent-decoded-feature'
    else:
        matches[ident] = detail[i]
result = {
    'archiveEtag': ARCHIVE_ETAG,
    'matchedAt14': sum(i in near and near[i] == detail.get(i) for i in range(len(reviewed))),
    'matches': matches,
    'excluded': excluded,
}
Path('public/data/building-matches-v1.json').write_text(json.dumps(result, indent=2) + '\n')
print(f'{len(matches)} verified at z15, {result["matchedAt14"]} verified at z14, {len(excluded)} excluded')
