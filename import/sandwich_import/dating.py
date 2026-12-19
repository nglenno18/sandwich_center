"""Date old visits by finding each doc photo's original in a Google Photos export.

The doc's photos are cropped (Google Docs bakes the crop into the exported image), so a whole-image
hash can't match them. Instead each doc photo is matched with ORB keypoints and checked with a
RANSAC homography, which finds a crop inside a full photo at any scale.

Originals can be folders or Google Takeout .zip files. A capture date comes from the photo's EXIF,
or else from Takeout's JSON sidecar (photoTakenTime, converted to Chicago time).
"""
from __future__ import annotations

import io
import json
import os
import re
import zipfile
from dataclasses import dataclass
from datetime import date, datetime, timezone
from typing import Iterator
from zoneinfo import ZoneInfo

import cv2
import numpy as np
from PIL import Image, ImageOps

from .photos import capture_date

try:  # iPhone photos in a Takeout are HEIC.
    import pillow_heif

    pillow_heif.register_heif_opener()
except ImportError:  # pragma: no cover
    pass

LOCAL_TZ = ZoneInfo("America/Chicago")
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".heic", ".heif", ".webp"}
WORK_SIDE = 800  # both sides are resized to at most this before finding keypoints
N_FEATURES = 600
RATIO = 0.75  # Lowe's ratio test
MIN_INLIERS = 25  # a real match has hundreds; unrelated sandwiches on white paper stay under ~15
CLEAR_WIN = 2.0  # if two originals with different dates match, the best must beat the next by this factor


@dataclass
class Original:
    name: str  # path, or "takeout.zip:Takeout/Google Photos/.../IMG_1.jpg"
    date: str | None
    kp: np.ndarray  # (n, 2) float32 keypoint coordinates
    des: np.ndarray | None  # (n, 32) uint8 ORB descriptors


@dataclass
class Match:
    image: str  # doc image path inside the docx
    date: str | None
    original: str | None
    inliers: int
    status: str  # matched · ambiguous · no_match · no_date
    note: str = ""


_orb = None


def _features(data: bytes) -> tuple[np.ndarray, np.ndarray | None]:
    global _orb
    if _orb is None:
        _orb = cv2.ORB_create(nfeatures=N_FEATURES)
    im = Image.open(io.BytesIO(data))
    im.draft("L", (WORK_SIDE * 2, WORK_SIDE * 2))  # fast JPEG downscale on load
    im = ImageOps.exif_transpose(im).convert("L")
    im.thumbnail((WORK_SIDE, WORK_SIDE))
    kps, des = _orb.detectAndCompute(np.asarray(im), None)
    pts = np.array([k.pt for k in kps], dtype=np.float32).reshape(-1, 2)
    return pts, des


def _inliers(a: tuple[np.ndarray, np.ndarray | None], b: tuple[np.ndarray, np.ndarray | None],
             matcher: cv2.BFMatcher) -> int:
    (pa, da), (pb, db) = a, b
    if da is None or db is None or len(da) < 2 or len(db) < 2:
        return 0
    good = []
    for pair in matcher.knnMatch(da, db, k=2):
        if len(pair) == 2 and pair[0].distance < RATIO * pair[1].distance:
            good.append(pair[0])
    if len(good) < MIN_INLIERS // 2:
        return len(good) // 4  # too few to be a match; skip the costly geometry check
    src = pa[[m.queryIdx for m in good]]
    dst = pb[[m.trainIdx for m in good]]
    # A crop of the same photo maps by scale + shift (+ rotation if the phone rotated it).
    _, mask = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=6.0)
    return int(mask.sum()) if mask is not None else 0


# ---- reading originals -------------------------------------------------------------------------

def _sidecar_date(meta: dict) -> str | None:
    ts = (meta.get("photoTakenTime") or {}).get("timestamp")
    try:
        return datetime.fromtimestamp(int(ts), timezone.utc).astimezone(LOCAL_TZ).date().isoformat()
    except (TypeError, ValueError, OverflowError):
        return None


def _base_title(filename: str) -> str:
    """IMG_1-edited.jpg / IMG_1(1).jpg -> img_1.jpg, to find the Takeout sidecar (its 'title')."""
    stem, ext = os.path.splitext(os.path.basename(filename))
    stem = re.sub(r"(-edited|-bearbeitet|-modifié)$", "", stem, flags=re.I)
    stem = re.sub(r"\(\d+\)$", "", stem)
    return (stem + ext).lower()


def _iter_files(paths: list[str]) -> Iterator[tuple[str, str, callable]]:
    """Yield (display name, directory key, reader) for every file in the folders and zips given."""
    for p in paths:
        if os.path.isdir(p):
            for root, _, files in os.walk(p):
                for fn in sorted(files):
                    full = os.path.join(root, fn)
                    yield full, root, (lambda f=full: open(f, "rb").read())
        elif zipfile.is_zipfile(p):
            z = zipfile.ZipFile(p)
            for n in sorted(z.namelist()):
                if not n.endswith("/"):
                    yield f"{os.path.basename(p)}:{n}", f"{p}:{os.path.dirname(n)}", (lambda n=n, z=z: z.read(n))
        elif os.path.isfile(p):
            yield p, os.path.dirname(p), (lambda f=p: open(f, "rb").read())


def scan_originals(paths: list[str], since: date | None = None, until: date | None = None,
                   progress=None) -> list[Original]:
    files = list(_iter_files(paths))
    sidecars: dict[tuple[str, str], str] = {}
    for name, d, read in files:
        if name.lower().endswith(".json"):
            try:
                meta = json.loads(read())
            except (ValueError, UnicodeDecodeError):
                continue
            if isinstance(meta, dict) and meta.get("title") and (sd := _sidecar_date(meta)):
                sidecars[(d, _base_title(meta["title"]))] = sd
    images = [f for f in files if os.path.splitext(f[0])[1].lower() in IMAGE_EXT]
    out = []
    for i, (name, d, read) in enumerate(images, start=1):
        if progress:
            progress(i, len(images))
        data = read()
        cd = capture_date(data)
        when = cd.isoformat() if cd else sidecars.get((d, _base_title(name)))
        if when and ((since and when < since.isoformat()) or (until and when > until.isoformat())):
            continue
        try:
            kp, des = _features(data)
        except Exception:  # unreadable or unsupported file: skip it
            continue
        out.append(Original(name, when, kp, des))
    return out


# ---- matching -----------------------------------------------------------------------------------

def match_photos(doc_photos: dict[str, bytes], originals: list[Original], progress=None) -> list[Match]:
    matcher = cv2.BFMatcher(cv2.NORM_HAMMING)
    results = []
    for i, (img, data) in enumerate(sorted(doc_photos.items()), start=1):
        if progress:
            progress(i, len(doc_photos), "Comparing sandwich photos")
        feats = _features(data)
        scored = sorted(((_inliers(feats, (o.kp, o.des), matcher), o) for o in originals),
                        key=lambda s: -s[0])
        hits = [(n, o) for n, o in scored if n >= MIN_INLIERS]
        if not hits:
            best = scored[0][0] if scored else 0
            results.append(Match(img, None, None, best, "no_match"))
            continue
        n, best = hits[0]
        dated = [(k, o) for k, o in hits if o.date]
        if not dated:
            results.append(Match(img, None, best.name, n, "no_date", "original has no capture date"))
            continue
        n, best = dated[0]
        rival = next(((k, o) for k, o in dated[1:] if o.date != best.date), None)
        if rival and n < CLEAR_WIN * rival[0]:
            results.append(Match(img, None, best.name, n, "ambiguous",
                                 f"also matches {rival[1].name} ({rival[1].date}, {rival[0]} points)"))
            continue
        results.append(Match(img, best.date, best.name, n, "matched"))
    return results
