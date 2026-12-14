"""LANDAS map tiles (T019): basemap extract, pedestrian layer, flood layer and area-pack manifests.

Modules:
  props     reference mapping OSM tags -> pedestrian tile properties (built on graph.attrs, T018)
  profile   generates the Planetiler YAML profile pedestrian.yml and its fixtures pedestrian.spec.yml
  cases     fixture tag sets
  tools     finds Java 25, planetiler.jar and the pmtiles CLI
  mvt       minimal vector-tile rewriting (NFC names) and PMTiles copy/merge helpers
  build     the one-command build: basemap, pedestrian, flood, packs, with sizes, time and peak disk logged
  packs     area-pack manifests with byte sizes and SHA-256
Run from pipeline/: python -m maptiles build   (or npm run pipeline:tiles from the app root)
"""
