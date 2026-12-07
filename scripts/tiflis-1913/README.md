# Тифлис 1913 → 3D (dimazvali.com/lab/tiflis-1913)

Python 3 + pillow, numpy, scipy. All scripts take one work dir `W` as first arg.

1. `W/dl_map/tbilisi1913.jpg` — https://upload.wikimedia.org/wikipedia/commons/4/4b/Map_of_Tbilisi_1913.jpg
2. `W/osm/osm.json` — Overpass `out geom` with `waterway=river` + `railway=rail` for bbox 41.64,44.72,41.78,44.90
3. `W/trace.json` — Kura centreline hand-digitised in map pixels (copy from here)
4. `python match2.py W` — chamfer-fits OSM Mtkvari to the trace → `W/xf2.json` (similarity: ~1.27 m/px, ~1° rotation, RMS ~40 px)
5. `python dem.py W` — Terrarium z14 tiles (AWS open data) → `W/dem/mosaic.npy`
6. `python build.py W public/lab/tiflis-1913` — `height.bin` (513² uint16, decimetres, rows north→south over the map image) + `height.delta.gz` (the same as gzipped row deltas, what the page loads), `map-2k/4k.webp`, `meta.json`
7. `python lights_streets.py W public/lab/tiflis-1913` (needs opencv-python too) → `lights-streets.webp` (lossless): street lamps along the plan's own streets (the paper gaps between blocks), streets glowing around them
