"""One clock for VASUDHA: India Standard Time (UTC + 5:30).

MongoDB saves every date in UTC and shows UTC in Atlas / Compass. To keep the
database in Indian time, VASUDHA saves the Indian wall clock: 21:30 IST is
saved as 21:30, not 16:00. Times sent to the browser carry the +05:30 offset
(see ``ist_iso`` and ``auth.iso``), so the app shows the correct Indian time.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30), "IST")
SHIFT = timedelta(hours=5, minutes=30)


def istnow() -> datetime:
    """Current IST time as a UTC datetime that holds the Indian wall clock.

    Every stored and compared timestamp uses this clock, so expiry checks,
    sorting and the report schedule stay consistent.
    """
    return (datetime.now(timezone.utc) + SHIFT).replace(tzinfo=timezone.utc)


def ist_iso(value: datetime) -> str:
    """ISO text with the +05:30 offset for a stored IST wall-clock datetime."""
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).replace(tzinfo=IST).isoformat()


def ist_label(value: datetime) -> str:
    """Readable Indian time text, for example '2026-12-27 21:31 IST'."""
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M IST")
