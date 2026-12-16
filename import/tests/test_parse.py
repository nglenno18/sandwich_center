from sandwich_import.parse import parse_docx, slugify


def test_todos_and_strikethrough(fixture_docx):
    doc = parse_docx(fixture_docx)
    assert [(t.text, t.struck) for t in doc.todos] == [
        ("Red Star Caesar", True), ("Graziano", True), ("Bari Foods", False), ("Lunch Spot", False)]


def test_entries_headings_and_order(fixture_docx):
    doc = parse_docx(fixture_docx)
    assert [e.heading for e in doc.entries] == ["Red Star Deli", "Lunch Spot - Club", "Panes - Turkey and Bacon", "My Own Homemade - Caprese"]
    assert [e.order for e in doc.entries] == [1, 2, 3, 4]


def test_second_visits(fixture_docx):
    rs, lunch, *_ = parse_docx(fixture_docx).entries
    assert [v.notes for v in rs.visits] == [["Turkey, provolone, mayo", "French bread with a great crust"], ["bread not as crunchy"]]
    assert [v.notes for v in lunch.visits] == [["Good solid sub"], ["An absolute mess"]]


def test_photos_go_to_the_right_entry_in_both_styles(fixture_docx):
    e = parse_docx(fixture_docx).entries
    # Early style: the photo after Red Star's notes sits above Lunch Spot's heading, so it is Lunch Spot's.
    # Late style: the photo right under a heading is that entry's.
    assert [len(x.images) for x in e] == [0, 1, 1, 1]


def test_description_paragraph_after_photo(fixture_docx):
    panes = parse_docx(fixture_docx).entries[2]
    assert panes.description == "Turkey, crispy bacon, on sweet French bread"
    assert panes.visits[0].notes == ["Forgot to switch American with Provolone", "Delicious sandwich"]


def test_checkbox_paragraphs_are_bullets(fixture_docx):
    home = parse_docx(fixture_docx).entries[3]
    assert home.visits[0].notes == ["Mayo on both pieces", "Basil"]


def test_slugify_is_stable():
    assert slugify("Padrino’s (Darien) - Ham & Cheese") == "padrinos-darien-ham-and-cheese"
    assert slugify("L&M Fine Foods") == "l-and-m-fine-foods"
