"""One-time data update: move old saved timestamps to Indian time.

Before the VASUDHA clock change, timestamps were saved in UTC (15:12 for
21:42 IST). The app now saves Indian time (UTC + 5:30). Run this script once
to add 5:30 to every existing timestamp in MongoDB:

    python migrate_ist.py            # show what would change (no writes)
    python migrate_ist.py --apply    # write the change

The script records itself in the "schema_migrations" collection, so a second
run does nothing. Local JSON files in DATA_FOLDER are not touched.
"""
from __future__ import annotations

import argparse
import sys
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from pymongo import MongoClient, UpdateOne
from pymongo.errors import PyMongoError

from clock import SHIFT

MIGRATION_ID = "ist-clock-v1"
SKIP_COLLECTIONS = {"schema_migrations"}


def shift_value(value: Any) -> Any:
    """Add 5:30 to every datetime inside a document (also inside lists and dicts)."""
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value + SHIFT
    if isinstance(value, dict):
        return {key: shift_value(child) for key, child in value.items()}
    if isinstance(value, list):
        return [shift_value(child) for child in value]
    return value


def shift_fields(document: Dict[str, Any]) -> Dict[str, Any]:
    return {key: shift_value(value) for key, value in document.items() if key != "_id"}


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Move saved timestamps to Indian time.")
    parser.add_argument(
        "--apply",
        action="store_true",
        help="write the changes (default: dry run, nothing is saved)",
    )
    args = parser.parse_args(argv)

    from config import ConfigError, load_settings

    try:
        settings = load_settings()
    except ConfigError as exc:
        print(f"Configuration error: {exc}", file=sys.stderr)
        return 2
    if not settings.mongodb_uri:
        print("MONGODB_URI is not set. Local JSON files keep their own format; nothing to migrate.")
        return 1

    client = MongoClient(
        settings.mongodb_uri,
        tz_aware=True,
        tzinfo=timezone.utc,
        serverSelectionTimeoutMS=8000,
        appname="VASUDHA-migrate",
    )
    try:
        database = client[settings.mongodb_database or "mydb"]
        if database["schema_migrations"].find_one({"_id": MIGRATION_ID}):
            print("Already applied. Nothing to do.")
            return 0
        total = 0
        for name in sorted(database.list_collection_names()):
            if name.startswith("system.") or name in SKIP_COLLECTIONS:
                continue
            updates: List[UpdateOne] = []
            for document in database[name].find({}):
                changed = shift_fields(document)
                if changed:
                    updates.append(UpdateOne({"_id": document["_id"]}, {"$set": changed}))
            print(f"{name}: {len(updates)} document(s)")
            total += len(updates)
            if args.apply and updates:
                database[name].bulk_write(updates, ordered=False)
        if args.apply:
            database["schema_migrations"].insert_one(
                {
                    "_id": MIGRATION_ID,
                    "applied_at": datetime.now(timezone.utc),
                    "documents": total,
                }
            )
            print(f"Done. {total} document(s) now hold Indian time (UTC + 5:30).")
        else:
            print(f"Dry run. {total} document(s) would change. Add --apply to write.")
        return 0
    except PyMongoError as exc:
        print("Could not reach the MongoDB database. Check the connection and try again.", file=sys.stderr)
        print(type(exc).__name__, file=sys.stderr)
        return 1
    finally:
        client.close()


if __name__ == "__main__":
    sys.exit(main())
