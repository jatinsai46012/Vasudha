"""Builds a page from its section files.

A page in ``frontend/`` is a short outline. Each line such as

    <!-- @include sections/app/footer.html -->

is replaced by that file, and a section may include other sections.
Run ``python pages.py out_folder`` to write the finished pages to a folder.

Every ``assets/...`` link in a built page gets a ``?v=<stamp>`` query text.
The stamp changes when the file changes, so the server can cache assets for a
long time and a new version is fetched at once after an edit.
"""

import re
import sys
from pathlib import Path

INCLUDE = re.compile(r"[ \t]*<!-- @include ([\w./-]+) -->")
ASSET_REF = re.compile(r'((?:src|href)=")(assets/[^"#?]+)(")')
PAGES = ("landing.html", "login.html", "signup.html", "bhoomi.html", "kisan-bot.html", "notifications.html")
MAX_DEPTH = 5
_STAMPS = {}


def asset_stamp(frontend_dir: Path, rel_path: str) -> str:
    """A short text that changes when the asset file changes (empty if missing)."""
    key = (str(frontend_dir), rel_path)
    try:
        info = (frontend_dir / rel_path).stat()
        stamp = f"{info.st_mtime_ns:x}-{info.st_size:x}"
    except OSError:
        return ""
    _STAMPS[key] = stamp
    return stamp


def version_assets(frontend_dir: Path, text: str) -> str:
    """Add ``?v=<stamp>`` to every local assets link so browsers can cache it."""

    def _add(match: re.Match) -> str:
        stamp = asset_stamp(frontend_dir, match.group(2))
        if not stamp:
            return match.group(0)
        return f"{match.group(1)}{match.group(2)}?v={stamp}{match.group(3)}"

    return ASSET_REF.sub(_add, text)


def build_page(frontend_dir: Path, name: str, depth: int = 0) -> str:
    root = Path(frontend_dir).resolve()
    path = (root / name).resolve()
    if root not in path.parents or depth > MAX_DEPTH:
        raise ValueError(f"Cannot include {name}")
    text = path.read_text(encoding="utf-8")
    page = INCLUDE.sub(lambda match: build_page(root, match.group(1), depth + 1).rstrip("\n"), text)
    if depth == 0:
        page = version_assets(root, page)
    return page


if __name__ == "__main__":
    target = Path(sys.argv[1] if len(sys.argv) > 1 else "dist")
    target.mkdir(parents=True, exist_ok=True)
    source = Path(__file__).resolve().parent.parent / "frontend"
    for page in PAGES:
        (target / page).write_text(build_page(source, page), encoding="utf-8")
        print("wrote", target / page)
