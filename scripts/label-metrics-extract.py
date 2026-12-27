# Extracts per-character advance widths from every vendored Roman face at the
# meta weight. The diagram label box must hold the widest registered body face,
# because a theme config can select any registered body face. FontTools owns
# the shaping facts; the TypeScript generator owns the module and its hash.

import json
import sys
from hashlib import sha256
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

WEIGHT = 500
# Printable ASCII plus Latin-1: diagram labels are short UI words, never CJK.
CODEPOINTS = list(range(32, 127)) + list(range(160, 256))


def advances(path: Path) -> dict[int, int]:
    font = TTFont(path)
    if "fvar" in font:
        axes = {axis.axisTag: axis for axis in font["fvar"].axes}
        axis = axes.get("wght")
        if axis is not None:
            weight = min(max(WEIGHT, axis.minValue), axis.maxValue)
            font = instantiateVariableFont(font, {"wght": weight}, inplace=False)
    upem = font["head"].unitsPerEm
    cmap = font.getBestCmap()
    hmtx = font["hmtx"]
    out: dict[int, int] = {}
    for code in CODEPOINTS:
        glyph = cmap.get(code)
        if glyph is None:
            continue
        out[code] = round(hmtx[glyph][0] * 1000 / upem)
    return out


def main() -> None:
    root = Path(sys.argv[1])
    paths = sorted(
        path for path in root.glob("*.woff2") if "Italic" not in path.name
    )
    if not paths:
        sys.exit("label-metrics: no Roman woff2 faces found")
    digest = sha256()
    faces = []
    for path in paths:
        digest.update(path.name.encode())
        digest.update(path.read_bytes())
        faces.append({"face": path.stem.replace(" Var Roman", "").replace(" Var", ""), "advances": advances(path)})
    print(json.dumps({"hash": digest.hexdigest(), "faces": faces}, separators=(",", ":")))


if __name__ == "__main__":
    main()
