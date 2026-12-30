"""The plain-file store: saving, searching, safety and sharing between programs."""
from __future__ import annotations

import json
import subprocess
import sys
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from store import DuplicateValueError, LocalStore, ObjectId, StoreError

NOW = datetime(2026, 12, 24, 10, 30, tzinfo=timezone.utc)


@pytest.fixture
def people(tmp_path):
    return LocalStore(tmp_path).add("people", unique=("email",))


def test_ids_are_valid_unique_and_in_order():
    ids = [ObjectId() for _ in range(500)]
    assert len(set(ids)) == 500
    assert ids == sorted(ids)
    assert ObjectId(str(ids[0])) == ids[0]
    for wrong in ("", "abc", "g" * 24, "a" * 25, 12, None, {"$ne": ""}):
        assert not ObjectId.is_valid(wrong)


def test_everything_comes_back_after_a_restart(tmp_path, people):
    owner = ObjectId()
    saved = {
        "name": "సీత",
        "email": "sita@example.com",
        "owner": owner,
        "when": NOW,
        "soil": {"ph": 6.5, "notes": ["red", "loam"]},
        "nothing": None,
    }
    new_id = people.insert(saved)
    again = LocalStore(tmp_path).add("people")
    assert again.find_one({"_id": new_id}) == {**saved, "_id": new_id}
    assert "సీత" in (tmp_path / "people.json").read_text(encoding="utf-8")


def test_searching(people):
    people.insert_all(
        [
            {"name": "a", "acres": 1, "crops": ["paddy"], "seen": NOW},
            {"name": "b", "acres": 2, "crops": [], "seen": None},
            {"name": "c", "acres": "2", "crops": ["cotton", "paddy"]},
        ]
    )

    def names(query):
        return [item["name"] for item in people.find(query)]

    assert names({"acres": 2}) == ["b"]
    assert names({"acres": {"$gte": 1}}) == ["a", "b"]
    assert names({"crops": "paddy"}) == ["a", "c"]
    assert names({"crops.0": {"$exists": True}}) == ["a", "c"]
    assert names({"seen": None}) == ["b", "c"]
    assert names({"seen": {"$exists": False}}) == ["c"]
    assert names({"seen": {"$lt": NOW + timedelta(days=1)}}) == ["a"]
    assert names({"$or": [{"name": "a"}, {"name": {"$in": ["c"]}}]}) == ["a", "c"]
    assert names({"name": {"$ne": "a"}}) == ["b", "c"]
    with pytest.raises(ValueError):
        names({"name": {"$regex": "a"}})


def test_sorting_and_pages(people):
    people.insert_all([{"n": n, "group": n % 2} for n in range(6)] + [{"group": 1}])
    ordered = people.find().sort([("group", 1), ("n", -1)])
    assert [item.get("n") for item in ordered] == [4, 2, 0, 5, 3, 1, None]
    page = people.find({"n": {"$gte": 0}}).sort("n", -1).skip(2).limit(2)
    assert [item["n"] for item in page] == [3, 2]


def test_changing(people):
    people.insert({"email": "a", "tries": 1, "mails": ["x", "y"]})
    after = people.update({"email": "a"}, {"$inc": {"tries": 1}, "$pull": {"mails": "x"}})
    assert (after["tries"], after["mails"]) == (2, ["y"])
    assert people.update({"email": "zz"}, {"$set": {"tries": 9}}) is None
    made = people.update(
        {"email": "b"}, {"$set": {"tries": 0}, "$setOnInsert": {"first": True}}, upsert=True
    )
    assert made["email"] == "b" and made["first"] is True
    assert people.update_all({}, {"$set": {"seen": True}}) == 2
    assert people.delete({"email": "b"})["email"] == "b"
    assert people.count() == 1


def test_results_are_copies(people):
    people.insert({"email": "a", "soil": {"ph": 7}})
    people.find_one({"email": "a"})["soil"]["ph"] = 1
    assert people.find_one({"email": "a"})["soil"]["ph"] == 7


def test_unique_values(people):
    people.insert({"email": "a"})
    people.insert({"email": None})
    people.insert({"email": None})
    people.insert({"email": "b"})
    with pytest.raises(DuplicateValueError):
        people.insert({"email": "a"})
    with pytest.raises(DuplicateValueError):
        people.update({"email": "b"}, {"$set": {"email": "a"}})
    assert people.count() == 4


def test_saving_together_is_all_or_nothing(tmp_path):
    store = LocalStore(tmp_path)
    users, codes = store.add("users"), store.add("codes", unique=("user",))
    codes.insert({"user": 1})
    with pytest.raises(DuplicateValueError):
        with store.together("users", "codes"):
            users.insert({"name": "half"})
            codes.insert({"user": 1})
    assert users.count() == 0
    assert json.loads((tmp_path / "users.json").read_text()) == []


def test_old_and_extra_entries_are_dropped(tmp_path):
    # VASUDHA's clock holds Indian time (UTC + 5:30); expiry uses the same clock.
    now = datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)
    store = LocalStore(tmp_path)
    codes = store.add("codes", expires=("until", timedelta(hours=1)))
    codes.insert({"n": 1, "until": now - timedelta(hours=2)})
    codes.insert({"n": 2, "until": now - timedelta(minutes=5)})
    assert [item["n"] for item in codes.find()] == [2]
    logs = store.add("logs", keep=3)
    logs.insert_all([{"n": n} for n in range(5)])
    assert [item["n"] for item in logs.find()] == [2, 3, 4]


def test_a_damaged_file_is_reported_and_kept(tmp_path):
    broken = tmp_path / "people.json"
    broken.write_text('[{"email": "a"', encoding="utf-8")
    store = LocalStore(tmp_path)
    store.add("people")
    with pytest.raises(StoreError, match="people.json"):
        store.check()
    assert broken.read_text(encoding="utf-8") == '[{"email": "a"'


def test_many_requests_at_once(people):
    def work(name):
        for number in range(15):
            people.insert({"email": f"{name}-{number}"})
            people.update({"email": "total"}, {"$inc": {"count": 1}}, upsert=True)

    threads = [threading.Thread(target=work, args=(name,)) for name in range(6)]
    [thread.start() for thread in threads]
    [thread.join() for thread in threads]
    assert people.count() == 91
    assert people.find_one({"email": "total"})["count"] == 90


def test_two_programs_share_the_folder(tmp_path, people):
    script = (
        "import sys; sys.path.insert(0, sys.argv[1]); from store import LocalStore\n"
        "people = LocalStore(sys.argv[2]).add('people', unique=('email',))\n"
        "for n in range(40):\n"
        "    people.update({'email': 'total'}, {'$inc': {'count': 1}}, upsert=True)\n"
    )
    backend = str(Path(__file__).resolve().parents[1])
    command = [sys.executable, "-c", script, backend, str(tmp_path)]
    others = [subprocess.Popen(command) for _ in range(3)]
    for _ in range(40):
        people.update({"email": "total"}, {"$inc": {"count": 1}}, upsert=True)
    assert [other.wait(60) for other in others] == [0, 0, 0]
    assert people.find_one({"email": "total"})["count"] == 160
