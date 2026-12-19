import json
import os

import pytest

from sandwich_import.build import CurationError, build_bundle, build_records, match_originals
from sandwich_import.parse import parse_docx
from sandwich_import.photos import capture_date, dhash, hamming, to_jpeg


def _records(fixture_docx, curated, dates=None):
    shops, entries, todos = curated
    return build_records(parse_docx(fixture_docx), shops, entries, todos, dates)


def test_one_visit_per_doc_visit_linked_to_shop(fixture_docx, curated):
    b = _records(fixture_docx, curated)
    assert [s["sandwich_id"] for s in b.sandwiches] == ["red-star-deli", "lunch-spot-club", "panes-turkey-and-bacon", "my-own-homemade-caprese"]
    assert [v["visit_id"] for v in b.visits] == ["red-star-deli-1", "red-star-deli-2", "lunch-spot-club-1", "lunch-spot-club-2",
                                                 "panes-turkey-and-bacon-1", "my-own-homemade-caprese-1"]
    assert b.sandwiches[0]["shop_id"] == "red-star"


def test_notes_kept_verbatim_with_desc_and_mods_moved(fixture_docx, curated):
    b = _records(fixture_docx, curated)
    rs = b.visits[0]
    assert b.sandwiches[0]["description"] == "Turkey, provolone, mayo"
    assert rs["notes"] == "French bread with a great crust"
    panes = next(v for v in b.visits if v["visit_id"] == "panes-turkey-and-bacon-1")
    assert panes["mods"] == "Forgot to switch American with Provolone"
    assert panes["notes"] == "Delicious sandwich"
    assert panes["price"] == 9


def test_draft_scores(fixture_docx, curated):
    b = _records(fixture_docx, curated)
    assert all(v["score_status"] == "draft" for v in b.visits)
    assert (b.visits[0]["overall"], b.visits[0]["bread_score"], b.visits[0]["value_score"]) == (7, 5, "")


def test_homemade_has_no_shop(fixture_docx, curated):
    home = _records(fixture_docx, curated).sandwiches[-1]
    assert home["homemade"] is True and home["shop_id"] == ""


def test_todo_status_rules(fixture_docx, curated):
    """R27: struck = visited; open with a log entry = visited; open without = wishlist with note."""
    shops = {s["shop_id"]: s for s in _records(fixture_docx, curated).shops}
    assert shops["red-star"]["status"] == "visited"
    assert shops["graziano"]["status"] == "visited"
    assert shops["lunch-spot"]["status"] == "visited"
    assert shops["bari"]["status"] == "wishlist"
    assert shops["bari"]["wishlist_note"] == "Italian sub"


def test_locations_and_geocode_queries(fixture_docx, curated):
    b = _records(fixture_docx, curated)
    shops = {s["shop_id"]: s for s in b.shops}
    assert shops["red-star"]["location_confirmed"] is False
    assert shops["panes"]["location_confirmed"] is True
    assert b.geocode["bari"] == "Bari Foods Chicago"
    assert b.geocode["panes"] == "3 Main St, Chicago, IL"
    assert all(s["geography"] for s in b.shops)


def test_dates_only_from_photos_otherwise_undated(fixture_docx, curated):
    doc = parse_docx(fixture_docx)
    panes_img = doc.entries[2].images[0]
    b = _records(fixture_docx, curated, {panes_img: "2021-07-07"})
    by = {v["visit_id"]: v for v in b.visits}
    assert by["panes-turkey-and-bacon-1"]["date"] == "2021-07-07"
    assert by["panes-turkey-and-bacon-1"]["date_quality"] == "exact"
    assert by["red-star-deli-1"]["date"] == "" and by["red-star-deli-1"]["date_quality"] == "unknown"


def test_compare_links(fixture_docx, curated):
    b = _records(fixture_docx, curated)
    assert b.sandwiches[1]["compare_to"] == "red-star-deli"


def test_curation_errors_are_reported(fixture_docx, curated):
    shops, entries, todos = curated
    bad = dict(entries)
    del bad["panes-turkey-and-bacon"]
    bad["lunch-spot-club"] = {**entries["lunch-spot-club"], "compare_to": ["nope"], "shape": "Taco"}
    with pytest.raises(CurationError) as e:
        build_records(parse_docx(fixture_docx), shops, bad, todos)
    msg = str(e.value)
    assert "panes-turkey-and-bacon" in msg and "nope" in msg and "Taco" in msg


def test_bundle_is_deterministic_and_photos_deduplicated(fixture_docx, curated, tmp_path, monkeypatch):
    """R36: re-running produces identical output, so the Sheet upsert adds nothing."""
    import sandwich_import.build as build
    shops, entries, todos = curated
    monkeypatch.setattr(build, "load_yaml", lambda p: {"shops.yaml": shops, "entries.yaml": entries, "todos.yaml": todos}[os.path.basename(p)])
    out = tmp_path / "out"
    b1 = build_bundle(fixture_docx, "curated", str(out))
    first = (out / "bundle.json").read_text()
    build_bundle(fixture_docx, "curated", str(out))
    assert (out / "bundle.json").read_text() == first
    data = json.loads(first)
    assert len(os.listdir(out / "photos")) == len(b1.photos) == 3
    assert {p["file"] for p in data["photos"]} == set(os.listdir(out / "photos"))
    # The JPG's EXIF date flows through to its visit.
    panes = next(v for v in data["visits"] if v["visit_id"] == "panes-turkey-and-bacon-1")
    assert panes["date"] == "2021-07-07"


def test_photo_helpers(fixture_docx):
    import zipfile
    with zipfile.ZipFile(fixture_docx) as z:
        media = {n: z.read(n) for n in z.namelist() if n.startswith("word/media/")}
    jpg = next(v for k, v in media.items() if k.endswith((".jpg", ".jpeg")))
    assert capture_date(jpg).isoformat() == "2021-07-07"
    png = next(v for k, v in media.items() if k.endswith(".png"))
    assert capture_date(png) is None
    # A recompressed copy still matches by perceptual hash.
    assert hamming(dhash(png), dhash(to_jpeg(png))) <= 4


def _photo(seed, size=(1600, 1200)):
    """A textured stand-in for a phone photo (ORB needs corners to find)."""
    import numpy as np
    from PIL import Image, ImageFilter
    rng = np.random.default_rng(seed)
    small = rng.integers(0, 256, (size[1] // 40, size[0] // 40, 3), dtype=np.uint8)
    return Image.fromarray(small).resize(size, Image.NEAREST).filter(ImageFilter.GaussianBlur(2))


def _save(im, fmt="JPEG", exif_date=None):
    import io
    from PIL import Image
    buf = io.BytesIO()
    if exif_date:
        exif = Image.Exif()
        exif.get_ifd(0x8769)[36867] = exif_date
        im.save(buf, fmt, exif=exif)
    else:
        im.save(buf, fmt)
    return buf.getvalue()


def test_match_originals_finds_cropped_doc_photo(tmp_path):
    # The doc holds a crop of the original, resized and re-encoded as PNG.
    orig = _photo(1)
    crop = orig.crop((300, 200, 1300, 900)).resize((1368, 958))
    (tmp_path / "IMG_1.jpg").write_bytes(_save(orig, exif_date="2023:05:01 10:00:00"))
    (tmp_path / "IMG_2.jpg").write_bytes(_save(_photo(2), exif_date="2023:06:01 10:00:00"))
    dates = match_originals({"word/media/image1.png": _save(crop, "PNG"),
                             "word/media/image2.png": _save(_photo(3), "PNG")}, [str(tmp_path)])
    assert dates == {"word/media/image1.png": "2023-05-01"}


def test_takeout_zip_sidecar_dates_and_ambiguity(tmp_path):
    import json
    import zipfile
    from sandwich_import.dating import match_photos, scan_originals
    orig = _photo(4)
    folder = "Takeout/Google Photos/Photos from 2022/"
    with zipfile.ZipFile(tmp_path / "takeout-001.zip", "w") as z:
        # No EXIF: the date comes from the sidecar, in Chicago time (01:15 UTC is the evening before).
        z.writestr(folder + "PXL_1.jpg", _save(orig))
        z.writestr(folder + "PXL_1.jpg.supplemental-metadata.json",
                   json.dumps({"title": "PXL_1.jpg", "photoTakenTime": {"timestamp": "1646183700"}}))
    found = scan_originals([str(tmp_path / "takeout-001.zip")])
    assert [o.date for o in found] == ["2022-03-01"]
    doc = {"img.png": _save(orig.crop((100, 100, 1100, 800)), "PNG")}
    assert match_photos(doc, found)[0].date == "2022-03-01"

    # The same shot saved twice with different dates: don't guess.
    (tmp_path / "copy").mkdir()
    (tmp_path / "copy" / "a.jpg").write_bytes(_save(orig, exif_date="2022:03:01 10:00:00"))
    (tmp_path / "copy" / "b.jpg").write_bytes(_save(orig, exif_date="2024:01:01 10:00:00"))
    m = match_photos(doc, scan_originals([str(tmp_path / "copy")]))[0]
    assert m.status == "ambiguous" and m.date is None


def test_photos_saved_from_google_give_no_date():
    import io
    from PIL import Image
    exif = Image.Exif()
    exif[305] = "Picasa"
    exif.get_ifd(0x8769)[36867] = "2021:07:07 12:42:03"
    buf = io.BytesIO()
    Image.new("RGB", (8, 8)).save(buf, "JPEG", exif=exif)
    assert capture_date(buf.getvalue()) is None
