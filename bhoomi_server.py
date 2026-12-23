#!/usr/bin/env python3
"""Compatibility launcher for the Bhoomi Flask backend.

The real backend lives in ``bhoomi-backend/`` and uses Flask + MongoDB.
Run this file (or ``python bhoomi-backend/server.py``) to start the app:

    python bhoomi_server.py

    python server.py create-admin <email> <password>
"""
from __future__ import annotations

import runpy
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent / "bhoomi-backend"

if __name__ == "__main__":
    if str(BACKEND_DIR) not in sys.path:
        sys.path.insert(0, str(BACKEND_DIR))
    runpy.run_path(str(BACKEND_DIR / "server.py"), run_name="__main__")
