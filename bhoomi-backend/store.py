"""Storage for VASUDHA: MongoDB (for example MongoDB Atlas) or plain JSON files.

When MONGODB_URI is set, data is saved in MongoDB (see MongoStore).

Plain-file storage needs no database server. Every collection is one readable
JSON file in the data folder, for example ``data/users.json``. The files are
loaded into memory when the app starts and written back after each change.

    * A file is written beside the old one and then swapped in, so a power cut
      cannot leave half a file behind.
    * The app and ``scheduler.py`` may run together. A lock file lets one of
      them write at a time, and each picks up the other's changes.
    * Dates and record ids are saved as ``{"$date": ...}`` and ``{"$id": ...}``.
"""
from __future__ import annotations

import copy
import json
import os
import re
import secrets
import threading
import time
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Dict, Iterable, Iterator, List, Optional, Tuple

from clock import istnow

if os.name == "nt":
    import msvcrt
else:
    import fcntl

try:
    from pymongo import MongoClient, ReturnDocument
    from pymongo.errors import BulkWriteError, DuplicateKeyError, OperationFailure, PyMongoError
except ImportError:  # pragma: no cover - PyMongo is a normal dependency

    class _MissingMongoError(Exception):
        pass

    MongoClient = None  # type: ignore[assignment]
    ReturnDocument = None  # type: ignore[assignment]
    BulkWriteError = DuplicateKeyError = OperationFailure = PyMongoError = _MissingMongoError  # type: ignore[misc]

ASCENDING = 1
DESCENDING = -1

Document = Dict[str, Any]


class StoreError(RuntimeError):
    """The data folder cannot be read or written."""


class DuplicateValueError(Exception):
    """A document repeats a value that has to be unique."""

    def __init__(self, collection: str, field: str):
        super().__init__(f"{collection}.{field} is already used")
        self.field = field


# ------------------------------------------------------------- record ids
try:
    # MongoDB's id type. Both stores use the same ids, so records move freely.
    from bson import ObjectId
except ImportError:  # pragma: no cover - PyMongo is a normal dependency

    class ObjectId:  # type: ignore[no-redef]
        """A 24-character id. Ids made later sort after ids made earlier."""

        __slots__ = ("_text",)
        _pattern = re.compile(r"[0-9a-f]{24}")
        _lock = threading.Lock()
        _process = secrets.token_hex(5)
        _counter = secrets.randbelow(0x800000)

        def __init__(self, value: Any = None):
            if value is None:
                self._text = self._next()
            elif self.is_valid(value):
                self._text = str(value).lower()
            else:
                raise ValueError("Not a valid record id.")

        @classmethod
        def _next(cls) -> str:
            with cls._lock:
                cls._counter = (cls._counter + 1) % 0x1000000
                return f"{int(time.time()):08x}{cls._process}{cls._counter:06x}"

        @classmethod
        def is_valid(cls, value: Any) -> bool:
            if isinstance(value, ObjectId):
                return True
            return isinstance(value, str) and cls._pattern.fullmatch(value.lower()) is not None

        def __str__(self) -> str:
            return self._text

        def __repr__(self) -> str:
            return f"ObjectId('{self._text}')"

        def __eq__(self, other: Any) -> bool:
            return isinstance(other, ObjectId) and other._text == self._text

        def __lt__(self, other: "ObjectId") -> bool:
            return self._text < other._text

        def __hash__(self) -> int:
            return hash(self._text)

        def __deepcopy__(self, _memo: Any) -> "ObjectId":
            return self


# ------------------------------------------------------- reading and writing
def _pack(value: Any) -> Any:
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return {"$date": value.astimezone(timezone.utc).isoformat()}
    if isinstance(value, ObjectId):
        return {"$id": str(value)}
    if isinstance(value, dict):
        return {str(key): _pack(child) for key, child in value.items()}
    if isinstance(value, (list, tuple)):
        return [_pack(child) for child in value]
    return value


def _unpack(value: Dict[str, Any]) -> Any:
    if len(value) == 1:
        if "$date" in value:
            return datetime.fromisoformat(value["$date"])
        if "$id" in value:
            return ObjectId(value["$id"])
    return value


def _clean(document: Document) -> Document:
    """The document exactly as it will come back from the file."""
    return json.loads(json.dumps(_pack(document)), object_hook=_unpack)


def _patiently(action: Callable[[], Any], what: str) -> Any:
    """Retry for a moment: antivirus and backup tools hold files open on Windows."""
    for attempt in range(40):
        try:
            return action()
        except PermissionError as exc:
            if attempt == 39:
                raise StoreError(f"{what}: the file is in use or read-only.") from exc
            time.sleep(0.05)
        except OSError as exc:
            raise StoreError(f"{what}: {exc.strerror or exc}.") from exc


# --------------------------------------------------------------- matching
_MISSING = object()


def _look_up(document: Any, path: str) -> Any:
    """Follow ``a.b`` and ``list.0`` through a document."""
    value = document
    for part in path.split("."):
        if isinstance(value, dict) and part in value:
            value = value[part]
        elif isinstance(value, list) and part.isdigit() and int(part) < len(value):
            value = value[int(part)]
        else:
            return _MISSING
    return value


def _rank(value: Any) -> int:
    if value is None or value is _MISSING:
        return 0
    if isinstance(value, bool):
        return 5
    if isinstance(value, (int, float)):
        return 1
    if isinstance(value, str):
        return 2
    if isinstance(value, ObjectId):
        return 4
    if isinstance(value, datetime):
        return 6
    return 3


def _equal(value: Any, wanted: Any) -> bool:
    if value is _MISSING:
        return wanted is None
    if isinstance(value, list) and not isinstance(wanted, list):
        return any(_rank(item) == _rank(wanted) and item == wanted for item in value)
    return _rank(value) == _rank(wanted) and value == wanted


def _ordered(test: Callable[[Any, Any], bool]) -> Callable[[Any, Any], bool]:
    def check(value: Any, wanted: Any) -> bool:
        if value is None or value is _MISSING or _rank(value) != _rank(wanted):
            return False
        return test(value, wanted)

    return check


def _is_type(value: Any, name: str) -> bool:
    if name == "string":
        return isinstance(value, str)
    if name == "number":
        return isinstance(value, (int, float)) and not isinstance(value, bool)
    raise ValueError(f"Unsupported type test: {name}")


_TESTS: Dict[str, Callable[[Any, Any], bool]] = {
    "$gt": _ordered(lambda value, wanted: value > wanted),
    "$gte": _ordered(lambda value, wanted: value >= wanted),
    "$lt": _ordered(lambda value, wanted: value < wanted),
    "$lte": _ordered(lambda value, wanted: value <= wanted),
    "$ne": lambda value, wanted: not _equal(value, wanted),
    "$in": lambda value, wanted: any(_equal(value, item) for item in wanted),
    "$exists": lambda value, wanted: (value is not _MISSING) == bool(wanted),
    "$type": _is_type,
}


def _is_test(condition: Any) -> bool:
    return isinstance(condition, dict) and any(str(key).startswith("$") for key in condition)


def matches(document: Document, query: Document) -> bool:
    for path, condition in query.items():
        if path == "$or":
            if not any(matches(document, option) for option in condition):
                return False
            continue
        if path.startswith("$"):
            raise ValueError(f"Unsupported search: {path}")
        value = _look_up(document, path)
        if not _is_test(condition):
            if not _equal(value, condition):
                return False
            continue
        for name, wanted in condition.items():
            if name not in _TESTS:
                raise ValueError(f"Unsupported search: {name}")
            if not _TESTS[name](value, wanted):
                return False
    return True


def _pick(document: Document, projection: Optional[Dict[str, int]]) -> Document:
    """Return a copy, keeping or leaving out the fields named in projection."""
    if not projection:
        return copy.deepcopy(document)
    if any(projection.values()):
        wanted = {key for key, keep in projection.items() if keep} | {"_id"}
        return {key: copy.deepcopy(value) for key, value in document.items() if key in wanted}
    return {key: copy.deepcopy(value) for key, value in document.items() if key not in projection}


def _changed(document: Document, update: Document, *, creating: bool = False) -> Document:
    """Return a copy of document with the update applied."""
    result = copy.deepcopy(document)
    for name, fields in update.items():
        if name == "$setOnInsert":
            if creating:
                result.update(copy.deepcopy(fields))
        elif name == "$set":
            if any("." in key for key in fields):
                raise ValueError("Set the whole field instead of a part of it.")
            result.update(copy.deepcopy(fields))
        elif name == "$inc":
            for key, amount in fields.items():
                result[key] = (result.get(key) or 0) + amount
        elif name == "$pull":
            for key, unwanted in fields.items():
                if isinstance(result.get(key), list):
                    result[key] = [item for item in result[key] if item != unwanted]
        else:
            raise ValueError(f"Unsupported change: {name}")
    return result


# ------------------------------------------------------------ search results
class Results:
    """Found documents. Sort, skip and limit can be chained, then iterate."""

    def __init__(self, documents: List[Document], projection: Optional[Dict[str, int]]):
        self._documents = documents
        self._projection = projection

    def sort(self, key: Any, direction: int = ASCENDING) -> "Results":
        keys = [(key, direction)] if isinstance(key, str) else list(key)
        for name, way in reversed(keys):

            def order(document: Document, name: str = name) -> Tuple[Any, ...]:
                value = _look_up(document, name)
                rank = _rank(value)
                return (rank,) if rank in (0, 3) else (rank, value)

            self._documents = sorted(self._documents, key=order, reverse=way == DESCENDING)
        return self

    def skip(self, count: int) -> "Results":
        self._documents = self._documents[count:]
        return self

    def limit(self, count: int) -> "Results":
        if count:
            self._documents = self._documents[:count]
        return self

    def __iter__(self) -> Iterator[Document]:
        return (_pick(document, self._projection) for document in self._documents)


# --------------------------------------------------------------- collection
class Collection:
    """One JSON file. ``unique`` fields may not repeat, empty values excepted.

    ``expires`` names a date field and how long after that date a document is
    thrown away. ``keep`` caps a log at its newest entries.
    """

    def __init__(
        self,
        store: "LocalStore",
        name: str,
        unique: Iterable[str] = (),
        expires: Optional[Tuple[str, timedelta]] = None,
        keep: Optional[int] = None,
        indexes: Iterable[Any] = (),
    ):
        self.name = name
        self.path = store.folder / f"{name}.json"
        self.unique = tuple(unique)
        self.expires = expires
        self.keep = keep
        self.indexes = tuple(indexes)  # used by MongoDB only
        self._store = store
        self._documents: List[Document] = []
        self._seen: Any = _MISSING

    # -- file
    def _stamp(self) -> Any:
        try:
            info = self.path.stat()
        except FileNotFoundError:
            return None
        return (info.st_mtime_ns, info.st_size)

    def refresh(self) -> None:
        """Read the file again if another program changed it."""
        stamp = _patiently(self._stamp, f"Could not read {self.path.name}")
        if stamp == self._seen:
            return
        if stamp is None:
            self._documents = []
        else:
            text = _patiently(
                lambda: self.path.read_text(encoding="utf-8"), f"Could not read {self.path.name}"
            )
            try:
                documents = json.loads(text, object_hook=_unpack)
            except ValueError as exc:
                raise StoreError(
                    f"{self.path} is damaged. Restore it from a backup, or delete it to start empty."
                ) from exc
            if not isinstance(documents, list):
                raise StoreError(f"{self.path} is not a VASUDHA data file.")
            self._documents = documents
        self._seen = stamp

    def _save(self, documents: List[Document]) -> None:
        documents = self._tidy(documents)
        text = json.dumps(_pack(documents), ensure_ascii=False, indent=1)
        draft = self.path.with_suffix(".tmp")

        def write() -> None:
            with draft.open("w", encoding="utf-8", newline="\n") as handle:
                handle.write(text)
                handle.flush()
                os.fsync(handle.fileno())

        _patiently(write, f"Could not save {self.path.name}")
        _patiently(lambda: os.replace(draft, self.path), f"Could not save {self.path.name}")
        self._documents = documents
        self._seen = self._stamp()

    def _tidy(self, documents: List[Document]) -> List[Document]:
        if self.expires:
            field, grace = self.expires
            limit = istnow() - grace
            documents = [
                document
                for document in documents
                if not (isinstance(document.get(field), datetime) and document[field] < limit)
            ]
        if self.keep and len(documents) > self.keep:
            documents = documents[-self.keep :]
        return documents

    def _check_unique(self, candidate: Document, others: Iterable[Document]) -> None:
        others = list(others)
        for field in (*self.unique, "_id"):
            value = candidate.get(field)
            if value is not None and any(other.get(field) == value for other in others):
                raise DuplicateValueError(self.name, field)

    # -- reading
    def find(
        self, query: Optional[Document] = None, projection: Optional[Dict[str, int]] = None
    ) -> Results:
        with self._store.reading(self):
            return Results([d for d in self._documents if matches(d, query or {})], projection)

    def find_one(
        self, query: Optional[Document] = None, projection: Optional[Dict[str, int]] = None
    ) -> Optional[Document]:
        return next(iter(self.find(query, projection).limit(1)), None)

    def count(self, query: Optional[Document] = None) -> int:
        with self._store.reading(self):
            return sum(1 for d in self._documents if matches(d, query or {}))

    # -- writing
    def insert(self, document: Document) -> ObjectId:
        return self.insert_all([document])[0]

    def insert_all(self, documents: List[Document]) -> List[ObjectId]:
        with self._store.writing(self):
            everything = list(self._documents)
            for document in documents:
                fresh = _clean({"_id": ObjectId(), **document})
                self._check_unique(fresh, everything)
                everything.append(fresh)
                document.setdefault("_id", fresh["_id"])
            self._save(everything)
        return [document["_id"] for document in documents]

    def update(self, query: Document, update: Document, *, upsert: bool = False) -> Optional[Document]:
        """Change the first match and return it as it is afterwards."""
        with self._store.writing(self):
            everything = list(self._documents)
            for index, document in enumerate(everything):
                if matches(document, query):
                    fresh = _clean(_changed(document, update))
                    if fresh != document:
                        self._check_unique(fresh, everything[:index] + everything[index + 1 :])
                        everything[index] = fresh
                        self._save(everything)
                    return copy.deepcopy(fresh)
            if not upsert:
                return None
            start = {
                key: value
                for key, value in query.items()
                if not key.startswith("$") and not _is_test(value)
            }
            fresh = _clean(_changed({"_id": ObjectId(), **start}, update, creating=True))
            self._check_unique(fresh, everything)
            self._save(everything + [fresh])
            return copy.deepcopy(fresh)

    def update_all(self, query: Document, update: Document) -> int:
        """Change every match and return how many there were."""
        with self._store.writing(self):
            everything = list(self._documents)
            places = [i for i, document in enumerate(everything) if matches(document, query)]
            for index in places:
                fresh = _clean(_changed(everything[index], update))
                self._check_unique(fresh, everything[:index] + everything[index + 1 :])
                everything[index] = fresh
            if places:
                self._save(everything)
            return len(places)

    def delete(self, query: Document) -> Optional[Document]:
        """Delete the first match and return it."""
        with self._store.writing(self):
            for index, document in enumerate(self._documents):
                if matches(document, query):
                    self._save(self._documents[:index] + self._documents[index + 1 :])
                    return document
            return None

    def delete_all(self, query: Document) -> int:
        with self._store.writing(self):
            left = [document for document in self._documents if not matches(document, query)]
            gone = len(self._documents) - len(left)
            if gone:
                self._save(left)
            return gone


# -------------------------------------------------------------------- store
class LocalStore:
    """The data folder and the collections in it."""

    def __init__(self, folder: Path):
        self.folder = Path(folder)
        self._lock = threading.RLock()
        self._depth = 0
        self._handle: Optional[int] = None
        self._collections: Dict[str, Collection] = {}
        _patiently(
            lambda: self.folder.mkdir(parents=True, exist_ok=True),
            f"Could not create the data folder {self.folder}",
        )

    def add(self, name: str, **rules: Any) -> Collection:
        self._collections[name] = Collection(self, name, **rules)
        return self._collections[name]

    def __getitem__(self, name: str) -> Collection:
        return self._collections[name]

    def __iter__(self) -> Iterator[Collection]:
        return iter(self._collections.values())

    def check(self) -> None:
        """Read every file and make sure the folder can be written to."""
        for item in self:
            with self.writing(item):
                pass

    @contextmanager
    def reading(self, item: Collection) -> Iterator[None]:
        with self._lock:
            item.refresh()
            yield

    @contextmanager
    def writing(self, *items: Collection) -> Iterator[None]:
        with self._lock:
            if self._depth == 0:
                self._take_file_lock()
            self._depth += 1
            try:
                for item in items:
                    item.refresh()
                yield
            finally:
                self._depth -= 1
                if self._depth == 0:
                    self._release_file_lock()

    @contextmanager
    def together(self, *names: str) -> Iterator[None]:
        """Save changes to several collections, or none of them if one fails."""
        items = [self[name] for name in names]
        with self.writing(*items):
            before = {item.name: item._documents for item in items}
            try:
                yield
            except BaseException:
                for item in items:
                    if item._documents is not before[item.name]:
                        item._save(before[item.name])
                raise

    # -- one writer at a time, also between the app and scheduler.py
    def _take_file_lock(self) -> None:
        problem = f"Could not use the data folder {self.folder}"
        handle = _patiently(
            lambda: os.open(self.folder / "store.lock", os.O_RDWR | os.O_CREAT), problem
        )
        give_up = time.monotonic() + 20
        while True:
            try:
                if os.name == "nt":
                    msvcrt.locking(handle, msvcrt.LK_NBLCK, 1)
                else:
                    fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except OSError as exc:
                if time.monotonic() > give_up:
                    os.close(handle)
                    raise StoreError(f"{problem}: another program is holding it.") from exc
                time.sleep(0.01)
            else:
                self._handle = handle
                return

    def _release_file_lock(self) -> None:
        handle, self._handle = self._handle, None
        if handle is None:
            return
        try:
            if os.name == "nt":
                msvcrt.locking(handle, msvcrt.LK_UNLCK, 1)
        finally:
            os.close(handle)


# ------------------------------------------------- MongoDB (Atlas) storage
class MongoResults:
    """Found documents from MongoDB. Sort, skip and limit can be chained."""

    def __init__(self, cursor: Any):
        self._cursor = cursor

    def sort(self, key: Any, direction: int = ASCENDING) -> "MongoResults":
        keys = [(key, direction)] if isinstance(key, str) else list(key)
        self._cursor = self._cursor.sort(keys)
        return self

    def skip(self, count: int) -> "MongoResults":
        self._cursor = self._cursor.skip(count)
        return self

    def limit(self, count: int) -> "MongoResults":
        if count:
            self._cursor = self._cursor.limit(count)
        return self

    def __iter__(self) -> Iterator[Document]:
        return iter(self._cursor)


class MongoCollection:
    """One MongoDB collection with the same methods as the file collection.

    ``unique`` fields become unique indexes. ``expires`` becomes a time-to-live
    index. ``keep`` caps a log collection at its newest entries.
    """

    def __init__(
        self,
        store: "MongoStore",
        name: str,
        unique: Iterable[str] = (),
        expires: Optional[Tuple[str, timedelta]] = None,
        keep: Optional[int] = None,
        indexes: Iterable[Any] = (),
    ):
        self.name = name
        self.unique = tuple(unique)
        self.expires = expires
        self.keep = keep
        self.indexes = tuple(indexes)
        self._store = store

    @property
    def _col(self) -> Any:
        return self._store.database[self.name]

    def _run(self, action: Callable[[], Any]) -> Any:
        try:
            return action()
        except (DuplicateKeyError, BulkWriteError) as exc:
            raise DuplicateValueError(self.name, self._duplicate_field(exc)) from exc
        except PyMongoError as exc:
            raise StoreError(self._store.problem) from exc

    @staticmethod
    def _duplicate_field(exc: Any) -> str:
        details = getattr(exc, "details", None)
        details = details if isinstance(details, dict) else {}
        pattern = details.get("keyPattern")
        message = str(exc)
        errors = details.get("writeErrors")
        if not pattern and isinstance(errors, list) and errors and isinstance(errors[0], dict):
            pattern = errors[0].get("keyPattern")
            message = str(errors[0].get("errmsg", message))
        if isinstance(pattern, dict) and pattern:
            return str(next(iter(pattern)))
        match = re.search(r"index:\s+([A-Za-z0-9_]+?)_1\b", message)
        return match.group(1) if match else "_id"

    def ensure_indexes(self) -> None:
        """Create the unique and time-to-live indexes this collection needs."""
        for field in self.unique:
            # Only real values count. A missing or null value never repeats.
            kind = "objectId" if field.endswith("_id") else "string"
            self._col.create_index(
                field,
                unique=True,
                name=f"uniq_{field}",
                partialFilterExpression={field: {"$type": kind}},
            )
        if self.expires:
            field, grace = self.expires
            seconds = max(0, int(grace.total_seconds()))
            self._col.create_index(field, name=f"ttl_{field}", expireAfterSeconds=seconds)
        # Query indexes: one field name, or a tuple of fields for a compound index.
        for spec in self.indexes:
            fields = [spec] if isinstance(spec, str) else list(spec)
            if not fields:
                continue
            self._col.create_index(
                [(str(item), ASCENDING) for item in fields],
                name="idx_" + "_".join(str(item) for item in fields),
            )

    # -- reading
    def find(
        self, query: Optional[Document] = None, projection: Optional[Dict[str, int]] = None
    ) -> MongoResults:
        return MongoResults(self._run(lambda: self._col.find(query or {}, projection)))

    def find_one(
        self, query: Optional[Document] = None, projection: Optional[Dict[str, int]] = None
    ) -> Optional[Document]:
        return self._run(lambda: self._col.find_one(query or {}, projection))

    def count(self, query: Optional[Document] = None) -> int:
        return int(self._run(lambda: self._col.count_documents(query or {})))

    # -- writing
    def insert(self, document: Document) -> ObjectId:
        return self.insert_all([document])[0]

    def insert_all(self, documents: List[Document]) -> List[ObjectId]:
        if not documents:
            return []
        fresh_list: List[Document] = []
        for document in documents:
            fresh = dict(document)
            fresh.setdefault("_id", ObjectId())
            fresh_list.append(fresh)
        self._run(lambda: self._col.insert_many(fresh_list))
        for document, fresh in zip(documents, fresh_list):
            document.setdefault("_id", fresh["_id"])
        self._trim()
        return [document["_id"] for document in documents]

    def update(self, query: Document, update: Document, *, upsert: bool = False) -> Optional[Document]:
        """Change the first match and return it as it is afterwards."""
        return self._run(
            lambda: self._col.find_one_and_update(
                query, update, upsert=upsert, return_document=ReturnDocument.AFTER
            )
        )

    def update_all(self, query: Document, update: Document) -> int:
        """Change every match and return how many there were."""
        result = self._run(lambda: self._col.update_many(query, update))
        return int(result.modified_count)

    def delete(self, query: Document) -> Optional[Document]:
        """Delete the first match and return it."""
        return self._run(lambda: self._col.find_one_and_delete(query))

    def delete_all(self, query: Document) -> int:
        result = self._run(lambda: self._col.delete_many(query))
        return int(result.deleted_count)

    def _trim(self) -> None:
        if not self.keep:
            return

        def trim() -> None:
            excess = self._col.count_documents({}) - int(self.keep)
            if excess <= 0:
                return
            field = self.expires[0] if self.expires else "_id"
            old = list(self._col.find({}, {"_id": 1}).sort(field, ASCENDING).limit(excess))
            if old:
                self._col.delete_many({"_id": {"$in": [item["_id"] for item in old]}})

        self._run(trim)


class MongoStore:
    """A MongoDB database (for example MongoDB Atlas) for VASUDHA."""

    problem = (
        "Could not reach the MongoDB database. Check MONGODB_URI, the password "
        "and the internet connection."
    )

    def __init__(self, uri: str, database: str, max_pool_size: int = 50):
        if MongoClient is None:
            raise StoreError("PyMongo is not installed. Run: pip install -r requirements.txt")
        self._client = MongoClient(
            uri,
            serverSelectionTimeoutMS=8000,
            connectTimeoutMS=8000,
            socketTimeoutMS=20000,
            maxPoolSize=max(1, int(max_pool_size or 50)),
            tz_aware=True,
            tzinfo=timezone.utc,
            retryWrites=True,
            appname="VASUDHA",
        )
        self.database = self._client[database]
        self._collections: Dict[str, MongoCollection] = {}
        self._indexes_ready = False

    def add(self, name: str, **rules: Any) -> MongoCollection:
        item = MongoCollection(self, name, **rules)
        self._collections[name] = item
        return item

    def __getitem__(self, name: str) -> MongoCollection:
        return self._collections[name]

    def __iter__(self) -> Iterator[MongoCollection]:
        return iter(self._collections.values())

    def close(self) -> None:
        self._client.close()

    def check(self) -> None:
        """Ping the server and make sure every index exists."""
        try:
            self._client.admin.command("ping")
            if not self._indexes_ready:
                for item in self:
                    item.ensure_indexes()
                self._indexes_ready = True
        except OperationFailure as exc:
            raise StoreError(f"MongoDB could not prepare indexes: {exc}") from exc
        except PyMongoError as exc:
            raise StoreError(self.problem) from exc
