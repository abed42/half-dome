#!/usr/bin/env python3
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "apps/browser/macos/Ardia-macOS/AppIcon.icon/Assets/front-tinted.png"
ASSETS = ROOT / "apps/browser/assets"
POINTS = 16
SUPERSAMPLE = 8
SEAM_POINTS = 0.2
MARGIN_POINTS = 0


CLOSING = 45


def silhouette_and_seams(source: Image.Image) -> tuple[Image.Image, Image.Image]:
    rgba = source.convert("RGBA")
    visible = rgba.getchannel("A").point(lambda a: 255 if a > 127 else 0)
    shaded = rgba.convert("L").point(lambda v: 255 if v < 236 else 0)
    opaque = ImageChops.multiply(visible, shaded)
    solid = opaque.filter(ImageFilter.MaxFilter(CLOSING)).filter(ImageFilter.MinFilter(CLOSING))
    return solid, ImageChops.subtract(solid, opaque)


def main() -> None:
    silhouette, seams = silhouette_and_seams(Image.open(SOURCE))
    box = silhouette.getbbox()
    silhouette = silhouette.crop(box)
    seams = seams.crop(box)
    work = POINTS * SUPERSAMPLE
    inner = work - 2 * MARGIN_POINTS * SUPERSAMPLE
    scale = inner / max(silhouette.size)
    size = (round(silhouette.width * scale), round(silhouette.height * scale))
    silhouette = silhouette.resize(size, Image.LANCZOS).point(lambda v: 255 if v > 127 else 0)
    seams = seams.resize(size, Image.BOX).point(lambda v: 255 if v > 24 else 0)
    seam_width = max(3, round(SEAM_POINTS * SUPERSAMPLE) | 1)
    seams = seams.filter(ImageFilter.MaxFilter(seam_width))
    mark = ImageChops.subtract(silhouette, seams)
    canvas = Image.new("L", (work, work), 0)
    canvas.paste(mark, ((work - size[0]) // 2, (work - size[1]) // 2))
    for factor, suffix in ((1, ""), (2, "@2x")):
        pixels = POINTS * factor
        alpha = canvas.resize((pixels, pixels), Image.LANCZOS)
        out = Image.merge("LA", (Image.new("L", (pixels, pixels), 0), alpha))
        out.save(ASSETS / f"new-tab-halfdome-mark{suffix}.png")


main()
