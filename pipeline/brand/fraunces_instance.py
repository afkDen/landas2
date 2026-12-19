# Fraunces at the title weight, as a static TrueType file, for outlining the Landas wordmark (build-logo.mjs).
#
# Source: the app's own self-hosted Fraunces (public/fonts/fraunces-latin-wght.woff2, @fontsource-variable/fraunces,
# weight axis only), so the logo's letters are exactly the header's. The weight is the header wordmark's
# (src/app/shell.css: 600). Output is a build intermediate (gitignored); build-logo.mjs runs this when it is missing.
#   python pipeline/brand/fraunces_instance.py [out.ttf] [weight]
# Needs fontTools with WOFF2 support (fonttools, brotli). Licence of the font: SIL Open Font License 1.1.
import sys, os
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

out = sys.argv[1] if len(sys.argv) > 1 else "data/build/fonts/fraunces-600.ttf"
weight = float(sys.argv[2]) if len(sys.argv) > 2 else 600.0
font = TTFont("public/fonts/fraunces-latin-wght.woff2")
static = instantiateVariableFont(font, {"wght": weight}, updateFontNames=False)
static.flavor = None
os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
static.save(out)
print("FRAUNCES_OK", out, weight)
