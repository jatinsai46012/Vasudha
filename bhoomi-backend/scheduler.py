"""Standalone weather-alert scheduler for Bhoomi.

The Flask app no longer starts a background scheduler thread, so this script
runs as its own process next to Gunicorn / Waitress / ``python server.py``.

Loop mode (default):
    python scheduler.py
    python scheduler.py --interval-minutes 90

Single cycle (for cron, systemd timers or Windows Task Scheduler):
    python scheduler.py --once

The alert cycle itself uses a saved lease, so running more than one copy of
this script is safe: only one worker sends alerts during a cycle.
"""
from __future__ import annotations

import argparse
import logging
import sys
import threading
import time
from typing import Any, Dict, List, Optional

from config import ConfigError, load_settings
from notifications import run_alert_cycle
from reports import run_report_cycle
from server import create_app
from store import StoreError

logger = logging.getLogger("bhoomi.scheduler")


def _format_result(result: Dict[str, Any]) -> str:
    if result.get("skipped"):
        return "skipped (another worker already holds the alert-cycle lease)"
    return (
        f"checked={result.get('checked', 0)} "
        f"sent={result.get('sent', 0)} "
        f"failed={result.get('failed', 0)}"
    )


def _format_report_result(result: Dict[str, Any]) -> str:
    if result.get("skipped"):
        return "skipped (another worker already holds the report-cycle lease)"
    return f"sent={result.get('sent', 0)} failed={result.get('failed', 0)}"


def _parse_args(argv: Optional[List[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run the Bhoomi weather alert cycle.")
    parser.add_argument(
        "--once",
        action="store_true",
        help="Run one alert cycle and exit (use this from cron or Task Scheduler).",
    )
    parser.add_argument(
        "--interval-minutes",
        type=float,
        default=None,
        help="Minutes between cycles in loop mode (default: ALERT_EVERY_HOURS, min 1).",
    )
    return parser.parse_args(argv)


def main(argv: Optional[List[str]] = None) -> int:
    args = _parse_args(argv)
    try:
        settings = load_settings()
        # This process runs the cycles itself, so keep the in-app thread off.
        app = create_app({"alert_scheduler_in_app": False})
    except ConfigError as exc:
        print(f"Configuration error: {exc}", file=sys.stderr)
        return 2
    except StoreError as exc:
        print(f"Data folder error: {exc}", file=sys.stderr)
        return 2

    if args.once:
        try:
            result = run_alert_cycle(app)
            report_result = run_report_cycle(app)
        except Exception:
            logger.exception("Alert cycle failed")
            print("Alert cycle failed.", file=sys.stderr)
            return 1
        print(f"Alert cycle done: {_format_result(result)}")
        print(f"Report cycle done: {_format_report_result(report_result)}")
        return 0

    if args.interval_minutes is not None:
        interval_seconds = max(60.0, float(args.interval_minutes) * 60.0)
    else:
        interval_seconds = max(60.0, float(settings.alert_every_hours) * 3600.0)
    print(
        f"Bhoomi alert scheduler started: every {interval_seconds / 60:.0f} minute(s). "
        "Press Ctrl+C to stop."
    )
    stop = threading.Event()

    def _request_stop(signum: Any = None, frame: Any = None) -> None:
        stop.set()

    try:
        import signal

        signal.signal(signal.SIGINT, _request_stop)
        if hasattr(signal, "SIGTERM"):
            signal.signal(signal.SIGTERM, _request_stop)
    except (ValueError, OSError):  # not in the main thread or unsupported platform
        pass

    try:
        while not stop.is_set():
            started = time.monotonic()
            try:
                result = run_alert_cycle(app)
                report_result = run_report_cycle(app)
                print(f"Alert cycle done: {_format_result(result)}", flush=True)
                print(f"Report cycle done: {_format_report_result(report_result)}", flush=True)
            except Exception:
                logger.exception("Alert cycle failed")
                print("Alert cycle failed; will retry.", file=sys.stderr, flush=True)
            elapsed = time.monotonic() - started
            stop.wait(max(0.0, interval_seconds - elapsed))
    except KeyboardInterrupt:
        pass
    print("Bhoomi alert scheduler stopped.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
