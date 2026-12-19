"""Find dates for the imported visits from a Google Photos export, without re-running the import.

    python -m sandwich_import.dates "Official Chicagoland Sandwich Log.docx" takeout-001.zip takeout-002.zip

Writes out/sandwich-dates/dates.json (for applyDatesFromDrive in the Sheet) and report.md.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import zipfile
from datetime import date

from .build import CurationError, build_records, load_yaml
from .dating import match_photos, scan_originals
from .parse import parse_docx
from .photos import capture_date


def find_dates(docx_path: str, curated_dir: str, originals: list[str],
               since: date | None = None, until: date | None = None, progress=None) -> tuple[dict, list[str]]:
    doc = parse_docx(docx_path)
    b = build_records(doc, *(load_yaml(os.path.join(curated_dir, f)) for f in ("shops.yaml", "entries.yaml", "todos.yaml")))
    with zipfile.ZipFile(docx_path) as z:
        media = {p["image"]: z.read(p["image"]) for p in b.photos}
    visit_of = {p["image"]: p["visit_id"] for p in b.photos}

    # A date from the user's own original wins. A date embedded in the doc's copy is only a fallback:
    # that copy has been through Google Docs and its date can be wrong.
    found = scan_originals(originals, since, until, progress)
    matches = match_photos(media, found, progress) if found else []
    matched = {m.image for m in matches if m.status == "matched"}
    own = {img: d.isoformat() for img, data in media.items() if img not in matched and (d := capture_date(data))}
    matches = [m for m in matches if m.image not in own]

    dates = [{"visit_id": visit_of[img], "date": d, "source": "date inside the doc's photo (check this one)"} for img, d in own.items()]
    dates += [{"visit_id": visit_of[m.image], "date": m.date, "source": m.original, "points": m.inliers}
              for m in matches if m.status == "matched"]
    dates.sort(key=lambda x: x["visit_id"])

    no_photo = sorted(v["visit_id"] for v in b.visits if v["visit_id"] not in set(visit_of.values()))
    lines = [
        "# Dates from Google Photos",
        "",
        f"- Originals scanned: {len(found)}",
        f"- Visits dated: {len(dates)} of {len(b.visits)}",
        f"- Visits with no photo in the doc (stay undated): {len(no_photo)}",
        "",
        "## Dated",
        "",
        "| Visit | Date | From | Match points |",
        "|---|---|---|---|",
    ]
    lines += [f"| {d['visit_id']} | {d['date']} | {d['source']} | {d.get('points', '')} |" for d in dates]
    for status, title in (("ambiguous", "Matched more than one photo with different dates (left undated)"),
                          ("no_date", "Matched a photo that has no capture date (left undated)"),
                          ("no_match", "No original found (left undated)")):
        rows = [m for m in matches if m.status == status]
        if rows:
            lines += ["", f"## {title}", ""]
            lines += [f"- {visit_of[m.image]} ({m.image}){': ' + m.note if m.note else ''}" for m in rows]
    lines += ["", "## No photo in the doc", ""] + [f"- {v}" for v in no_photo]
    payload = {"version": 1, "dates": [{"visit_id": d["visit_id"], "date": d["date"]} for d in dates]}
    return payload, lines


def main() -> int:
    ap = argparse.ArgumentParser(prog="sandwich_import.dates", description=__doc__.split("\n")[1])
    ap.add_argument("docx")
    ap.add_argument("originals", nargs="+", help="Google Takeout .zip files or folders of original photos")
    ap.add_argument("--curated", default=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "curated"))
    ap.add_argument("--out", default="out/sandwich-dates")
    ap.add_argument("--since", type=date.fromisoformat, help="skip originals taken before this date (YYYY-MM-DD)")
    ap.add_argument("--until", type=date.fromisoformat, help="skip originals taken after this date")
    a = ap.parse_args()

    def progress(i: int, n: int, label: str = "Reading photos") -> None:
        if i == n or i % 50 == 0:
            print(f"\r{label}: {i}/{n}", end="\n" if i == n else "", file=sys.stderr, flush=True)

    try:
        payload, lines = find_dates(a.docx, a.curated, a.originals, a.since, a.until, progress)
    except CurationError as e:
        print(f"Curation problems:\n{e}", file=sys.stderr)
        return 1
    os.makedirs(a.out, exist_ok=True)
    with open(os.path.join(a.out, "dates.json"), "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=1, sort_keys=True)
    with open(os.path.join(a.out, "report.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print("\n".join(lines[2:5]))
    print(f"Wrote {a.out}/dates.json and {a.out}/report.md")
    return 0


if __name__ == "__main__":
    sys.exit(main())
