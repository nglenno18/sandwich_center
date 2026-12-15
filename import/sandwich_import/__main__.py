import argparse
import sys

from .build import CurationError, build_bundle


def main() -> int:
    ap = argparse.ArgumentParser(prog="sandwich_import", description="Build the Sheet import bundle from the sandwich log .docx")
    ap.add_argument("docx")
    ap.add_argument("--curated", default="curated")
    ap.add_argument("--out", default="out/sandwich-import")
    ap.add_argument("--originals", help="folder of original photos exported from Google Photos (for dates)")
    a = ap.parse_args()
    try:
        b = build_bundle(a.docx, a.curated, a.out, a.originals)
    except CurationError as e:
        print(f"Curation problems:\n{e}", file=sys.stderr)
        return 1
    print("\n".join(b.report[:6]))
    print(f"Wrote {a.out}/bundle.json, {a.out}/photos/, {a.out}/report.md")
    return 0


if __name__ == "__main__":
    sys.exit(main())
