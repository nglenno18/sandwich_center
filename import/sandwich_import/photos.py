"""Photo helpers: stable names, JPEG conversion, EXIF capture dates, perceptual hashes."""
from __future__ import annotations

import hashlib
import io
from datetime import date

from PIL import Image, ImageOps

MAX_SIDE = 1600
EXIF_DATETIME_ORIGINAL = 36867
EXIF_DATETIME = 306
EXIF_IFD = 0x8769
EXIF_SOFTWARE = 305


def photo_name(data: bytes) -> str:
    """Content-addressed file name, so re-running never uploads the same photo twice."""
    return hashlib.sha256(data).hexdigest()[:16] + ".jpg"


def to_jpeg(data: bytes) -> bytes:
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(data)))
    im = im.convert("RGB")
    im.thumbnail((MAX_SIDE, MAX_SIDE))
    out = io.BytesIO()
    im.save(out, "JPEG", quality=85, optimize=True)
    return out.getvalue()


def capture_date(data: bytes) -> date | None:
    try:
        exif = Image.open(io.BytesIO(data)).getexif()
    except Exception:
        return None
    # Photos saved from Google Maps / Google search carry "Picasa" and the date someone else took them.
    if str(exif.get(EXIF_SOFTWARE, "")).strip().lower() == "picasa":
        return None
    raw = exif.get_ifd(EXIF_IFD).get(EXIF_DATETIME_ORIGINAL) or exif.get(EXIF_DATETIME)
    if not raw:
        return None
    try:
        y, m, d = (int(x) for x in str(raw)[:10].split(":"))
        return date(y, m, d)
    except ValueError:
        return None


def dhash(data: bytes, size: int = 8) -> int:
    """Difference hash: robust to resizing and recompression, used to match originals to doc photos."""
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("L").resize((size + 1, size))
    px = list(im.tobytes())
    bits = 0
    for row in range(size):
        for col in range(size):
            left = px[row * (size + 1) + col]
            right = px[row * (size + 1) + col + 1]
            bits = (bits << 1) | (left > right)
    return bits


def hamming(a: int, b: int) -> int:
    return bin(a ^ b).count("1")
