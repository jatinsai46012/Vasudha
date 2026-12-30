"""The pages are built from section files (see pages.py)."""

import re

import pytest

from config import BACKEND_DIR
from pages import PAGES, build_page

FRONTEND = BACKEND_DIR.parent / "frontend"


@pytest.mark.parametrize("name", PAGES)
def test_every_section_is_joined_and_every_asset_exists(name):
    page = build_page(FRONTEND, name)
    assert "@include" not in page
    assert page.rstrip().endswith("</html>")
    assets = re.findall(r'(?:src|href)="(assets/[^"#?]+)(?:\?[^"#]*)?"', page)
    assert assets
    missing = [path for path in assets if not (FRONTEND / path).is_file()]
    assert missing == []


def test_sections_cannot_leave_the_frontend_folder(tmp_path):
    (tmp_path / "site").mkdir()
    (tmp_path / "secret.txt").write_text("secret", encoding="utf-8")
    (tmp_path / "site" / "page.html").write_text("<!-- @include ../secret.txt -->", encoding="utf-8")
    with pytest.raises(ValueError):
        build_page(tmp_path / "site", "page.html")


def test_section_files_are_not_served_on_their_own(client):
    assert client.get("/sections/app/home.html").status_code == 404


def test_notifications_page_needs_sign_in(new_client):
    answer = new_client().get("/notifications.html")
    assert answer.status_code == 302
    assert answer.headers["Location"].endswith("/login.html?next=notifications")


def test_notifications_page_opens_after_sign_in(client, make_user):
    make_user()
    page = client.get("/notifications.html")
    assert page.status_code == 200
    assert 'data-testid="notifications-list"' in page.get_data(as_text=True)


@pytest.mark.parametrize("name", PAGES)
def test_text_on_every_page_is_locked(name):
    page = build_page(FRONTEND, name)
    assert "assets/css/shared/no-copy.css" in page
    assert "assets/js/shared/no-copy.js" in page


def test_built_pages_version_assets_defer_scripts_and_register_the_worker():
    page = build_page(FRONTEND, "bhoomi.html")
    assert 'assets/css/app/base.css?v=' in page
    assert '<script defer src="assets/js/shared/pwa.js?v=' in page
    assert 'rel="manifest"' in page
    # The 1 MB village list loads on demand from boot.js, not with the page.
    assert 'src="assets/js/data/villages.js' not in page
    assert "assets/js/data/villages.js" in (FRONTEND / "assets/js/app/boot.js").read_text(encoding="utf-8")
    assert 'preload="none"' in build_page(FRONTEND, "login.html")


def test_assets_are_cached_by_version_and_compressed(client):
    versioned = client.get("/assets/css/app/base.css?v=test", headers={"Accept-Encoding": "gzip"})
    assert versioned.status_code == 200
    assert versioned.headers["Cache-Control"] == "public, max-age=31536000, immutable"
    assert versioned.headers.get("Content-Encoding") == "gzip"
    plain = client.get("/assets/css/app/base.css")
    assert plain.headers["Cache-Control"] == "no-cache, must-revalidate"


def test_service_worker_offline_page_and_manifest(client):
    worker = client.get("/sw.js")
    assert worker.status_code == 200
    assert worker.headers["Service-Worker-Allowed"] == "/"
    assert "javascript" in worker.headers["Content-Type"]
    offline = client.get("/offline.html")
    assert offline.status_code == 200
    assert "offline" in offline.get_data(as_text=True).lower()
    manifest = client.get("/assets/manifest.webmanifest")
    assert manifest.status_code == 200
    assert "VASUDHA" in manifest.get_data(as_text=True)
