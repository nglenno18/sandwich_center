"""Combine the parsed doc, curated data and photos into an import bundle for the Apps Script importer."""
from __future__ import annotations

import json
import os
import zipfile
from dataclasses import dataclass, field

import yaml

from .parse import ParsedDoc, parse_docx, slugify
from .photos import capture_date, dhash, hamming, photo_name, to_jpeg

SHAPES = {"Sub / roll", "Sliced bread", "Focaccia / flatbread square", "Wrap / other", ""}
PREPS = {"Cold", "Toasted", "Pressed (panini)", "Hot / melted", ""}
MATCH_MAX_DISTANCE = 10  # dhash bits; 64-bit hash


class CurationError(ValueError):
    pass


@dataclass
class Bundle:
    shops: list[dict] = field(default_factory=list)
    sandwiches: list[dict] = field(default_factory=list)
    visits: list[dict] = field(default_factory=list)
    photos: list[dict] = field(default_factory=list)  # {file, visit_id}
    geocode: dict[str, str] = field(default_factory=dict)  # shop_id -> query, for shops without lat/lng
    lists: dict[str, list[str]] = field(default_factory=dict)
    report: list[str] = field(default_factory=list)

    def to_json(self) -> dict:
        return {
            "version": 1,
            "shops": self.shops,
            "sandwiches": self.sandwiches,
            "visits": self.visits,
            "photos": self.photos,
            "geocode": self.geocode,
            "lists": self.lists,
        }


def load_yaml(path: str) -> dict:
    with open(path, encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


def _pick(notes: list[str], idx: list[int], key: str) -> list[str]:
    out = []
    for i in idx:
        if not 1 <= i <= len(notes):
            raise CurationError(f"{key}: bullet {i} out of range (has {len(notes)})")
        out.append(notes[i - 1])
    return out


def build_records(doc: ParsedDoc, shops_cfg: dict, entries_cfg: dict, todos_cfg: dict,
                  photo_dates: dict[str, str] | None = None) -> Bundle:
    """Pure transformation (no file I/O). photo_dates maps zip image path -> YYYY-MM-DD."""
    photo_dates = photo_dates or {}
    b = Bundle()
    errors: list[str] = []

    keys = [e.key for e in doc.entries]
    dupes = {k for k in keys if keys.count(k) > 1}
    if dupes:
        errors.append(f"duplicate entry headings: {sorted(dupes)}")
    missing = [k for k in keys if k not in entries_cfg]
    if missing:
        errors.append(f"entries missing from curated/entries.yaml: {missing}")
    unused = [k for k in entries_cfg if k not in keys]
    if unused:
        errors.append(f"curated entries not found in doc: {unused}")

    used_shops: set[str] = set()
    breads: list[str] = []
    meats: list[str] = []

    for e in doc.entries:
        cfg = entries_cfg.get(e.key)
        if cfg is None:
            continue
        homemade = bool(cfg.get("homemade"))
        shop_id = "" if homemade else cfg.get("shop", "")
        if not homemade and shop_id not in shops_cfg:
            errors.append(f"{e.key}: unknown shop {shop_id!r}")
        used_shops.add(shop_id)
        for k, allowed in (("shape", SHAPES), ("prep", PREPS)):
            if cfg.get(k, "") not in allowed:
                errors.append(f"{e.key}: bad {k} {cfg.get(k)!r}")
        for ref in cfg.get("compare_to", []):
            if ref not in entries_cfg:
                errors.append(f"{e.key}: compare_to unknown sandwich {ref!r}")

        first = e.visits[0].notes
        try:
            desc_lines = _pick(first, [cfg["desc"]], f"{e.key}.desc") if cfg.get("desc") else []
            mod_lines = _pick(first, cfg.get("mods", []), f"{e.key}.mods")
        except CurationError as err:
            errors.append(str(err))
            continue
        if desc_lines and e.description:
            errors.append(f"{e.key}: has a description paragraph and desc bullet")
        taken = set(desc_lines) | set(mod_lines)

        bread, meat = cfg.get("bread", ""), cfg.get("meat", "")
        if bread and bread not in breads:
            breads.append(bread)
        if meat and meat not in meats:
            meats.append(meat)

        b.sandwiches.append({
            "sandwich_id": e.key,
            "shop_id": shop_id,
            "name": cfg.get("name", e.heading),
            "homemade": homemade,
            "description": e.description or (desc_lines[0] if desc_lines else ""),
            "shape": cfg.get("shape", ""),
            "prep": cfg.get("prep", ""),
            "bread": bread,
            "meat": meat,
            "compare_to": ",".join(cfg.get("compare_to", [])),
            "compare_text": cfg.get("compare_text", ""),
        })

        scores = cfg.get("scores", [])
        if len(scores) != len(e.visits):
            errors.append(f"{e.key}: {len(e.visits)} visits but {len(scores)} score rows")
        for n, visit in enumerate(e.visits, start=1):
            row = (scores[n - 1] if n - 1 < len(scores) else [None] * 4) + [None] * 4
            overall, bs, fs, vs = row[:4]
            notes = [x for x in visit.notes if not (n == 1 and x in taken)]
            vid = f"{e.key}-{n}"
            date = photo_dates.get(e.images[0]) if (n == 1 and e.images) else None
            b.visits.append({
                "visit_id": vid,
                "sandwich_id": e.key,
                "date": date or "",
                "date_quality": "exact" if date else "unknown",
                "overall": overall if overall is not None else "",
                "bread_score": bs if bs is not None else "",
                "fillings_score": fs if fs is not None else "",
                "value_score": vs if vs is not None else "",
                "score_status": "draft",
                "mods": "\n".join(mod_lines) if n == 1 else "",
                "notes": "\n".join(notes),
                "price": cfg.get("price", "") if n == 1 else "",
                "photo_id": "",
                "source_order": e.order * 10 + n,
            })
            if n == 1:
                for img in e.images[:1]:
                    b.photos.append({"image": img, "visit_id": vid})

    # TODO list → shop status (R27).
    todo_notes: dict[str, str] = {}
    todo_shops: set[str] = set()
    struck_shops: set[str] = set()
    for t in doc.todos:
        slug = slugify(t.text)
        match = next((k for k in sorted(todos_cfg, key=len, reverse=True) if slug.startswith(k)), None)
        if match is None:
            errors.append(f"TODO item not mapped in curated/todos.yaml: {t.text!r}")
            continue
        cfg = todos_cfg[match]
        sid = cfg["shop"]
        todo_shops.add(sid)
        if t.struck:
            struck_shops.add(sid)
        if cfg.get("note") and not t.struck:
            todo_notes[sid] = cfg["note"]

    for sid, cfg in shops_cfg.items():
        if sid not in used_shops and sid not in todo_shops:
            errors.append(f"shop {sid!r} is not used by any entry or TODO")
            continue
        visited = sid in used_shops or sid in struck_shops
        b.shops.append({
            "shop_id": sid,
            "name": cfg["name"],
            "status": "visited" if visited else "wishlist",
            "address": cfg.get("address", ""),
            "geography": cfg.get("geography", ""),
            "area_type": cfg.get("area", ""),
            "chain": cfg.get("chain", "local"),
            "chain_override": False,
            "location_confirmed": bool(cfg.get("confirmed", True)),
            "wishlist_note": todo_notes.get(sid, ""),
        })
        query = cfg.get("geocode_query") or cfg.get("address")
        if query:
            b.geocode[sid] = query

    if errors:
        raise CurationError("\n".join(errors))

    b.lists = {"bread": breads, "meat": meats}
    b.report = _report(b)
    return b


def _report(b: Bundle) -> list[str]:
    lines = ["# Import report", ""]
    lines.append(f"- Shops: {len(b.shops)} ({sum(s['status'] == 'visited' for s in b.shops)} visited, "
                 f"{sum(s['status'] == 'wishlist' for s in b.shops)} wishlist)")
    lines.append(f"- Sandwiches: {len(b.sandwiches)} ({sum(s['homemade'] for s in b.sandwiches)} homemade)")
    lines.append(f"- Visits: {len(b.visits)}; photos: {len(b.photos)}; "
                 f"dated from photos: {sum(v['date_quality'] == 'exact' for v in b.visits)}")
    lines += ["", "## Locations to confirm", ""]
    lines += [f"- {s['name']}: {s['address'] or '(no street address found)'}" for s in b.shops if not s["location_confirmed"]]
    lines += ["", "## Wishlist", ""]
    lines += [f"- {s['name']}" + (f" ({s['wishlist_note']})" if s["wishlist_note"] else "") for s in b.shops if s["status"] == "wishlist"]
    lines += ["", "## Missing tags", ""]
    for s in b.sandwiches:
        gaps = [k for k in ("shape", "prep", "bread", "meat") if not s[k]]
        if gaps:
            lines.append(f"- {s['name']} ({s['shop_id'] or 'homemade'}): {', '.join(gaps)}")
    lines += ["", "## Unscored (not enough in the notes)", ""]
    lines += [f"- {v['visit_id']}" for v in b.visits if v["overall"] == ""]
    return lines


def match_originals(doc_photos: dict[str, bytes], originals: dict[str, bytes]) -> dict[str, str]:
    """Match Google Photos originals (with EXIF dates) to doc photos by dhash. Returns image -> date."""
    orig = []
    for name, data in originals.items():
        d = capture_date(data)
        if d:
            orig.append((dhash(data), d.isoformat()))
    out = {}
    for img, data in doc_photos.items():
        h = dhash(data)
        best = min(orig, key=lambda o: hamming(h, o[0]), default=None)
        if best and hamming(h, best[0]) <= MATCH_MAX_DISTANCE:
            out[img] = best[1]
    return out


def build_bundle(docx_path: str, curated_dir: str, out_dir: str, originals_dir: str | None = None) -> Bundle:
    doc = parse_docx(docx_path)
    with zipfile.ZipFile(docx_path) as z:
        media = {name: z.read(name) for name in z.namelist() if name.startswith("word/media/")}

    dates = {img: d.isoformat() for img, data in media.items() if (d := capture_date(data))}
    if originals_dir:
        originals = {}
        for fn in sorted(os.listdir(originals_dir)):
            with open(os.path.join(originals_dir, fn), "rb") as f:
                originals[fn] = f.read()
        dates = {**match_originals(media, originals), **dates}

    b = build_records(
        doc,
        load_yaml(os.path.join(curated_dir, "shops.yaml")),
        load_yaml(os.path.join(curated_dir, "entries.yaml")),
        load_yaml(os.path.join(curated_dir, "todos.yaml")),
        dates,
    )

    os.makedirs(os.path.join(out_dir, "photos"), exist_ok=True)
    for p in b.photos:
        data = media[p.pop("image")]
        name = photo_name(data)
        p["file"] = name
        path = os.path.join(out_dir, "photos", name)
        if not os.path.exists(path):
            with open(path, "wb") as f:
                f.write(to_jpeg(data))
    with open(os.path.join(out_dir, "bundle.json"), "w", encoding="utf-8") as f:
        json.dump(b.to_json(), f, indent=1, ensure_ascii=False, sort_keys=True)
    with open(os.path.join(out_dir, "report.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(b.report) + "\n")
    return b
