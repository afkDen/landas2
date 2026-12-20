"""CLI (run from pipeline/):
  python -m maptiles build [options]      basemap, pedestrian, flood, packs, manifest (see build.py)
  python -m maptiles profile              regenerate pedestrian.yml, buildings.yml and their .spec.yml fixtures
  python -m maptiles verify               run `planetiler verify` on both profiles' fixtures
  python -m maptiles areas <coverage.json>  refresh areas.json from graph's coverage.json
"""
import sys
from pathlib import Path


def main(argv=None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    cmd = argv.pop(0) if argv else "build"
    if cmd == "build":
        from .build import build
        build(argv)
        return 0
    if cmd == "profile":
        from . import profile
        print(profile.write_profile())
        print(profile.write_spec())
        print(*profile.write_buildings(), sep="\n")
        return 0
    if cmd == "verify":
        from .verify import verify
        ok, text = verify()
        print(text)
        return 0 if ok else 1
    if cmd == "areas":
        from . import areas
        print(areas.write(Path(argv[0])))
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main())
