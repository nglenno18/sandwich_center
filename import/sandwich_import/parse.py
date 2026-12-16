"""Parse the sandwich log .docx into raw entries and TODO items.

Doc layout (as found):
- "TODOs:" then a list of items; struck-through items were visited.
- Then entries. An entry starts with a plain (non-list) paragraph: the heading.
  Bullets (list paragraphs, or paragraphs starting with a ☐ checkbox) are notes.
  Older entries put the photo after their notes, just above the next entry's heading: there it belongs to
  that next entry. Newer entries put it right under their own heading, before any notes or description.
  So a photo goes to the current entry only while that entry has no notes or description yet.
  A plain paragraph right after an entry's photo, before any bullet, is the menu description.
  "2nd time:" as a plain paragraph, or a bullet starting "2nd time :" / "2nd order :", starts a second visit.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

import docx
from docx.oxml.ns import qn

CHECKBOX = "☐"
SECOND_VISIT_LINE = re.compile(r"^\s*2nd\s+(time|visit|order)\s*:?\s*$", re.I)
SECOND_VISIT_BULLET = re.compile(r"^\s*2nd\s+(time|visit|order)\s*:\s*(.*)$", re.I)


@dataclass
class TodoItem:
    text: str
    struck: bool


@dataclass
class RawVisit:
    notes: list[str] = field(default_factory=list)


@dataclass
class RawEntry:
    heading: str
    order: int  # 1-based position in the doc
    description: str = ""
    images: list[str] = field(default_factory=list)  # zip paths, e.g. word/media/image24.png
    visits: list[RawVisit] = field(default_factory=lambda: [RawVisit()])

    @property
    def key(self) -> str:
        return slugify(self.heading)


@dataclass
class ParsedDoc:
    todos: list[TodoItem]
    entries: list[RawEntry]


def slugify(s: str) -> str:
    s = s.lower().replace("’", "'").replace("&", " and ")
    s = re.sub(r"'", "", s)
    s = re.sub(r"[^a-z0-9]+", "-", s)
    return s.strip("-")


def _clean(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace(CHECKBOX, "")).strip()


def _is_list(p) -> bool:
    ppr = p._p.pPr
    return ppr is not None and ppr.numPr is not None


def _images(p, rels) -> list[str]:
    out = []
    for blip in p._p.iter(qn("a:blip")):
        rid = blip.get(qn("r:embed"))
        if rid and rid in rels:
            out.append("word/" + rels[rid].target_ref)
    return out


def _struck(p) -> bool:
    runs = [r for r in p.runs if r.text.strip()]
    return bool(runs) and all(bool(r.font.strike) for r in runs)


def parse_docx(path: str) -> ParsedDoc:
    d = docx.Document(path)
    rels = d.part.rels
    todos: list[TodoItem] = []
    entries: list[RawEntry] = []
    in_todos = False
    cur: RawEntry | None = None
    pending: list[str] = []  # photos waiting for the next entry's heading

    for p in d.paragraphs:
        text = p.text
        imgs = _images(p, rels)
        is_bullet = _is_list(p) or text.lstrip().startswith(CHECKBOX)
        clean = _clean(text)

        if clean.lower().rstrip(":") == "todos":
            in_todos = True
            continue
        if in_todos:
            if is_bullet and clean:
                todos.append(TodoItem(clean, _struck(p)))
                continue
            if not clean:
                continue
            in_todos = False

        if imgs:
            if cur is not None and not cur.description and not any(v.notes for v in cur.visits):
                cur.images.extend(imgs)
            else:
                pending.extend(imgs)
        if not clean:
            continue

        if is_bullet:
            if cur is None:
                continue
            m = SECOND_VISIT_BULLET.match(clean)
            if m:
                cur.visits.append(RawVisit([m.group(2).strip()] if m.group(2).strip() else []))
            else:
                cur.visits[-1].notes.append(clean)
            continue

        # Plain paragraph.
        if cur is not None and SECOND_VISIT_LINE.match(clean):
            cur.visits.append(RawVisit())
            continue
        if cur is not None and cur.images and not cur.description and not any(v.notes for v in cur.visits):
            cur.description = clean
            continue
        cur = RawEntry(heading=clean, order=len(entries) + 1, images=pending)
        pending = []
        entries.append(cur)

    return ParsedDoc(todos=todos, entries=entries)
