"""Las imágenes que sirve el frontend no deben llevar metadatos (GPS, cámara, fecha)."""

from pathlib import Path

import pytest
from PIL import Image

FRONTEND = Path(__file__).resolve().parents[3] / "frontend"
IMAGES = sorted(
    path
    for folder in (FRONTEND / "public", FRONTEND / "src" / "assets")
    for path in folder.rglob("*")
    if path.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}
)


def test_images_are_found() -> None:
    assert IMAGES


@pytest.mark.parametrize("path", IMAGES, ids=lambda path: path.name)
def test_image_has_no_exif_or_xmp(path: Path) -> None:
    with Image.open(path) as image:
        assert not image.getexif(), f"{path.name} tiene EXIF"
        assert "xmp" not in image.info, f"{path.name} tiene XMP"
