import io
import os
import sys

import docx
import pytest
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def _bullet(d, text, struck=False):
    p = d.add_paragraph()
    run = p.add_run(text)
    run.font.strike = struck
    ppr = p._p.get_or_add_pPr()
    num = OxmlElement("w:numPr")
    ilvl = OxmlElement("w:ilvl")
    ilvl.set(qn("w:val"), "0")
    nid = OxmlElement("w:numId")
    nid.set(qn("w:val"), "1")
    num.append(ilvl)
    num.append(nid)
    ppr.append(num)
    return p


def _image(d, color, exif_date=None):
    im = Image.new("RGB", (64, 48), color)
    # Add a gradient so the perceptual hash isn't flat.
    for x in range(64):
        for y in range(48):
            if (x // 8 + y // 8) % 2:
                im.putpixel((x, y), tuple(min(255, c + 60) for c in color))
    buf = io.BytesIO()
    if exif_date:
        exif = Image.Exif()
        exif.get_ifd(0x8769)[36867] = exif_date
        im.save(buf, "JPEG", exif=exif)
    else:
        im.save(buf, "PNG")
    buf.seek(0)
    d.add_picture(buf)
    return buf.getvalue()


@pytest.fixture
def fixture_docx(tmp_path):
    """A trimmed copy of the real doc's layout: TODOs, both photo styles, 2nd visits, checkboxes."""
    d = docx.Document()
    d.add_paragraph("TODOs:")
    _bullet(d, "Red Star Caesar", struck=True)
    _bullet(d, "Graziano", struck=True)
    _bullet(d, "Bari Foods")
    _bullet(d, "Lunch Spot")
    d.add_paragraph("")
    # Early style: an entry's photo sits after the previous entry's notes, just above its own heading.
    # So this photo is Lunch Spot's, not Red Star's.
    d.add_paragraph("Red Star Deli")
    _bullet(d, "Turkey, provolone, mayo")
    _bullet(d, "French bread with a great crust")
    _bullet(d, "2nd time : bread not as crunchy")
    _image(d, (200, 40, 40))
    # Plain "2nd time:" paragraph.
    d.add_paragraph("Lunch Spot - Club")
    _bullet(d, "Good solid sub")
    d.add_paragraph("2nd time:")
    _bullet(d, "An absolute mess")
    # Late style: heading, photo, description paragraph, bullets.
    d.add_paragraph("Panes - Turkey and Bacon")
    _image(d, (40, 200, 40), exif_date="2021:07:07 12:42:03")
    d.add_paragraph("Turkey, crispy bacon, on sweet French bread")
    _bullet(d, "Forgot to switch American with Provolone")
    _bullet(d, "Delicious sandwich")
    # Checkbox bullets.
    d.add_paragraph("My Own Homemade - Caprese")
    _image(d, (40, 40, 200))
    d.add_paragraph("☐  Mayo on both pieces")
    d.add_paragraph("☐  Basil")
    path = tmp_path / "log.docx"
    d.save(path)
    return str(path)


@pytest.fixture
def curated():
    shops = {
        "red-star": {"name": "Red Star", "address": "1 Main St, Chicago, IL", "geography": "Logan Square", "area": "chicago", "chain": "local", "confirmed": False},
        "lunch-spot": {"name": "Lunch Spot", "address": "2 Main St, Chicago, IL", "geography": "Old Town", "area": "chicago", "chain": "local"},
        "panes": {"name": "Panes", "address": "3 Main St, Chicago, IL", "geography": "Lakeview", "area": "chicago", "chain": "local"},
        "graziano": {"name": "J.P. Graziano", "address": "4 Main St", "geography": "West Loop", "area": "chicago", "chain": "local"},
        "bari": {"name": "Bari Foods", "address": "", "geocode_query": "Bari Foods Chicago", "geography": "West Town", "area": "chicago", "chain": "local"},
    }
    entries = {
        "red-star-deli": {"shop": "red-star", "name": "Sandwich", "shape": "Sub / roll", "prep": "Cold", "bread": "French roll/loaf",
                          "meat": "Turkey", "desc": 1, "scores": [[7, 5, 3, None], [6, None, None, None]]},
        "lunch-spot-club": {"shop": "lunch-spot", "name": "Club", "shape": "Sub / roll", "prep": "Cold", "bread": "Baguette", "meat": "Turkey",
                            "compare_to": ["red-star-deli"], "scores": [[7, None, None, None], [4, None, None, None]]},
        "panes-turkey-and-bacon": {"shop": "panes", "name": "Turkey and Bacon", "shape": "Sub / roll", "prep": "Cold", "bread": "French roll/loaf",
                                   "meat": "Turkey", "mods": [1], "price": 9, "scores": [[8, 5, 4, None]]},
        "my-own-homemade-caprese": {"homemade": True, "name": "Caprese", "shape": "Sliced bread", "prep": "Cold", "bread": "Italian loaf",
                                    "meat": "Turkey", "scores": [[None, None, None, None]]},
    }
    todos = {
        "red-star-caesar": {"shop": "red-star"},
        "graziano": {"shop": "graziano"},
        "bari-foods": {"shop": "bari", "note": "Italian sub"},
        "lunch-spot": {"shop": "lunch-spot"},
    }
    return shops, entries, todos
