"""LANDAS pedestrian routing-graph pipeline (T018).

Modules:
  text      Unicode NFC normalisation and accent-free search keys for OSM text.
  attrs     OSM tags -> walkable edge class and three-state attribute records.
  tiles     z12 tile math.
  fmt       Graph tile binary format (encode/decode), specified in docs/graph-format.md.
  build     pyosmium passes, contraction to decision vertices, tile writing.
  coverage  Per-city / per-barangay coverage stats (coverage.json).
Run: python -m graph build <pbf> <outdir>   (from pipeline/)
"""
