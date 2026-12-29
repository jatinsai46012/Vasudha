"""Open-Meteo weather integration.

Provides current weather, forecasts, historical data, seasonal outlook and
agricultural weather alerts. Responses are validated and cached. No weather
values are ever fabricated: if Open-Meteo fails, the API returns an error.
"""
from __future__ import annotations

import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple

import requests
from flask import Blueprint, current_app, request

from config import Settings
from extensions import api_error, api_ok, limiter
from models import utcnow
from validators import parse_iso_date, validate_coordinates

logger = logging.getLogger("bhoomi.weather")

weather_bp = Blueprint("weather", __name__, url_prefix="/api/weather")

FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
SEASONAL_URL = "https://seasonal-api.open-meteo.com/v1/seasonal"
GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search"

STORM_CODES = (95, 96, 99)

# 28 Andhra Pradesh district centres (same list/order as the frontend map).
DISTRICTS: List[Tuple[str, float, float]] = [
    ("Alluri Sitharama Raju", 18.15, 82.25),
    ("Anakapalli", 17.69, 83.00),
    ("Ananthapuramu", 14.68, 77.60),
    ("Annamayya", 13.83, 78.72),
    ("Bapatla", 15.90, 80.47),
    ("Chittoor", 13.22, 79.10),
    ("Dr. B. R. Ambedkar Konaseema", 16.55, 82.13),
    ("East Godavari", 17.00, 81.78),
    ("Eluru", 16.71, 81.10),
    ("Guntur", 16.31, 80.44),
    ("Kakinada", 16.99, 82.24),
    ("Krishna", 16.18, 81.13),
    ("Kurnool", 15.83, 78.05),
    ("Markapuram", 15.73, 79.27),
    ("Nandyal", 15.48, 78.48),
    ("NTR", 16.51, 80.65),
    ("Palnadu", 16.35, 79.98),
    ("Parvathipuram Manyam", 18.78, 83.43),
    ("Polavaram", 17.25, 81.65),
    ("Prakasam", 15.51, 79.98),
    ("SPSR Nellore", 14.44, 79.99),
    ("Sri Sathya Sai", 14.16, 77.79),
    ("Srikakulam", 18.30, 83.90),
    ("Tirupati", 13.63, 79.42),
    ("Visakhapatnam", 17.69, 83.22),
    ("Vizianagaram", 18.12, 83.42),
    ("West Godavari", 16.72, 81.40),
    ("YSR Kadapa", 14.47, 78.82),
]

# Risk text used by both the API and alert emails (matches the frontend wording).
RISK_TEXT = {
    "storm_now": {
        "title": "Thunderstorm risk now",
        "title_te": "ఇప్పుడు ఉరుములతో కూడిన వర్షం",
        "message": "Move indoors and avoid trees, poles, open fields and water.",
        "message_te": "లోపలికి వెళ్లండి. చెట్లు, స్తంభాలు, బహిరంగ మైదానం, నీటికి దూరంగా ఉండండి.",
    },
    "storm": {
        "title": "Storm signal",
        "title_te": "తుఫాను హెచ్చరిక",
        "message": "Plan field work around the storm. Keep people and livestock sheltered.",
        "message_te": "తుఫాను చుట్టూ పొల పనులు ప్రణాళిక చేయండి. ప్రజలను, పశువులను రక్షణలో ఉంచండి.",
    },
    "rain": {
        "title": "Heavy rain",
        "title_te": "అధిక వర్షం",
        "message": "Clear drainage, avoid floodwater and postpone spraying or fertiliser.",
        "message_te": "కాలువలు శుభ్రం చేయండి. వరద నీటిని నివారించి, పిచికారీ లేదా ఎరువును వాయిదా వేయండి.",
    },
    "wind": {
        "title": "Strong wind",
        "title_te": "బలమైన గాలి",
        "message": "Secure loose sheets, pumps and nursery supports; avoid exposed work.",
        "message_te": "షీట్లు, పంపులు, నర్సరీ నిర్మాణాలు గట్టి చేయండి; బహిరంగ పని నివారించండి.",
    },
    "heat": {
        "title": "Heat stress",
        "title_te": "వేడి ఒత్తిడి",
        "message": "Irrigate early, provide shade and protect outdoor workers from midday heat.",
        "message_te": "త్వరగా నీరుపెట్టండి, నీడ ఏర్పాటు చేయండి; మధ్యాహ్న వేడి నుంచి కూలీలను రక్షించండి.",
    },
}


class WeatherError(Exception):
    """Raised when Open-Meteo cannot be reached or returns bad data."""


# ------------------------------------------------------------------ cache
_cache: Dict[str, Tuple[float, Any]] = {}
_cache_lock = threading.Lock()


def clear_cache() -> None:
    with _cache_lock:
        _cache.clear()


def _cache_get(key: str) -> Optional[Any]:
    with _cache_lock:
        item = _cache.get(key)
        if not item:
            return None
        expires_at, value = item
        if expires_at <= time.monotonic():
            _cache.pop(key, None)
            return None
        return value


def _cache_set(key: str, value: Any, ttl: Optional[int] = None) -> None:
    settings: Settings = current_app.config["SETTINGS"]
    seconds = settings.weather_cache_seconds if ttl is None else ttl
    if seconds <= 0:
        return
    with _cache_lock:
        if len(_cache) > 500:
            now = time.monotonic()
            for stale in [k for k, (exp, _) in _cache.items() if exp <= now]:
                _cache.pop(stale, None)
        _cache[key] = (time.monotonic() + seconds, value)


# ---------------------------------------------------------------- fetching
def _fetch_json(url: str, params: Dict[str, Any], timeout: Optional[float] = None) -> Dict[str, Any]:
    settings: Settings = current_app.config["SETTINGS"]
    try:
        response = requests.get(
            url,
            params=params,
            timeout=timeout or settings.weather_timeout_seconds,
            headers={"Accept": "application/json", "User-Agent": "VASUDHA/2.0"},
        )
    except requests.Timeout as exc:
        raise WeatherError("Weather service timed out. Try again later.") from exc
    except requests.RequestException as exc:
        raise WeatherError("Weather service is unavailable. Try again later.") from exc
    if response.status_code != 200:
        raise WeatherError("Weather service returned an error. Try again later.")
    try:
        data = response.json()
    except ValueError as exc:
        raise WeatherError("Weather service returned invalid data.") from exc
    if not isinstance(data, dict) or data.get("error"):
        raise WeatherError("Weather service returned invalid data.")
    return data


def _coord_from_args(name_a: str, name_b: str) -> Tuple[float, float]:
    raw_lat = request.args.get(name_a, request.args.get(name_b))
    raw_lon = request.args.get("longitude", request.args.get("lon"))
    if raw_lat is None or raw_lon is None:
        raise ValueError("latitude and longitude are required.")
    try:
        lat_value = float(raw_lat)
        lon_value = float(raw_lon)
    except (TypeError, ValueError) as exc:
        raise ValueError("latitude and longitude must be numbers.") from exc
    return validate_coordinates(lat_value, lon_value)


def fetch_forecast(lat: float, lon: float, days: int = 3, use_cache: bool = True) -> Dict[str, Any]:
    lat, lon = validate_coordinates(lat, lon)
    days = max(1, min(16, int(days)))
    key = f"forecast:{lat:.3f}:{lon:.3f}:{days}"
    if use_cache:
        cached = _cache_get(key)
        if cached is not None:
            return cached
    params = {
        "latitude": lat,
        "longitude": lon,
        "current": (
            "temperature_2m,relative_humidity_2m,apparent_temperature,"
            "precipitation,weather_code,wind_speed_10m,wind_gusts_10m"
        ),
        "daily": (
            "weather_code,temperature_2m_max,temperature_2m_min,"
            "precipitation_sum,precipitation_probability_max,"
            "wind_gusts_10m_max,et0_fao_evapotranspiration"
        ),
        "timezone": "auto",
        "forecast_days": days,
    }
    data = _fetch_json(FORECAST_URL, params)
    _cache_set(key, data)
    return data


def fetch_historical(lat: float, lon: float, start_date: str, end_date: str) -> Dict[str, Any]:
    lat, lon = validate_coordinates(lat, lon)
    key = f"archive:{lat:.3f}:{lon:.3f}:{start_date}:{end_date}"
    cached = _cache_get(key)
    if cached is not None:
        return cached
    params = {
        "latitude": lat,
        "longitude": lon,
        "start_date": start_date,
        "end_date": end_date,
        "daily": (
            "temperature_2m_max,temperature_2m_min,precipitation_sum,"
            "et0_fao_evapotranspiration"
        ),
        "timezone": "auto",
    }
    data = _fetch_json(ARCHIVE_URL, params, timeout=max(15.0, current_app.config["SETTINGS"].weather_timeout_seconds))
    _cache_set(key, data, ttl=max(3600, current_app.config["SETTINGS"].weather_cache_seconds))
    return data


def fetch_seasonal(lat: float, lon: float) -> Dict[str, Any]:
    lat, lon = validate_coordinates(lat, lon)
    key = f"seasonal:{lat:.3f}:{lon:.3f}"
    cached = _cache_get(key)
    if cached is not None:
        return cached
    base_params = {
        "latitude": lat,
        "longitude": lon,
        "monthly": (
            "temperature_2m_mean,temperature_2m_anomaly,"
            "precipitation_mean,precipitation_anomaly"
        ),
        "timezone": "auto",
    }
    try:
        data = _fetch_json(SEASONAL_URL, {**base_params, "models": "ecmwf_seas5_ensemble_mean"})
    except WeatherError:
        # The seasonal service can reject a model for some coordinates; retry without it.
        data = _fetch_json(SEASONAL_URL, base_params)
    _cache_set(key, data, ttl=max(3600, current_app.config["SETTINGS"].weather_cache_seconds))
    return data


def fetch_village_geocode(query: str, count: int = 8) -> List[Dict[str, Any]]:
    """Open-Meteo geocoding search (used for backend-side village lookups)."""
    text = str(query or "").strip()
    if len(text) < 2 or len(text) > 80:
        raise ValueError("Search text must be between 2 and 80 characters.")
    count = max(1, min(20, int(count)))
    key = f"geocode:{text.lower()}:{count}"
    cached = _cache_get(key)
    if cached is not None:
        return cached
    data = _fetch_json(
        GEOCODE_URL,
        {"name": text, "count": count, "language": "en", "format": "json"},
    )
    results = data.get("results") or []
    if not isinstance(results, list):
        results = []
    _cache_set(key, results, ttl=3600)
    return results


# ------------------------------------------------------------- risk analysis
def risks_from_forecast(data: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Apply the same alert thresholds as the VASUDHA frontend."""
    current = data.get("current") or {}
    daily = data.get("daily") or {}
    found: Dict[str, str] = {}

    try:
        if current.get("weather_code") in STORM_CODES:
            found["storm_now"] = "severe"
        if float(current.get("temperature_2m") or 0) >= 40:
            found["heat"] = "warning"
    except (TypeError, ValueError):
        pass

    times = daily.get("time") or []

    def _val(column: str, index: int) -> Optional[float]:
        values = daily.get(column) or []
        if index >= len(values) or values[index] is None:
            return None
        try:
            return float(values[index])
        except (TypeError, ValueError):
            return None

    for index in range(min(len(times), 16)):
        code = (daily.get("weather_code") or [None] * (index + 1))[index] if index < len(daily.get("weather_code") or []) else None
        if code in STORM_CODES:
            found["storm"] = "severe"
        if (_val("precipitation_sum", index) or 0) >= 50:
            found["rain"] = "warning"
        if (_val("wind_gusts_10m_max", index) or 0) >= 50:
            found["wind"] = "warning"
        if (_val("temperature_2m_max", index) or 0) >= 40:
            found["heat"] = "warning"

    ordered = []
    for key in ("storm_now", "storm", "rain", "wind", "heat"):
        if key not in found:
            continue
        text = RISK_TEXT[key]
        ordered.append(
            {
                "key": key,
                "level": found[key],
                "title": text["title"],
                "title_te": text["title_te"],
                "message": text["message"],
                "message_te": text["message_te"],
            }
        )
    return ordered


def heat_level_for(data: Dict[str, Any]) -> Dict[str, Any]:
    """Summary level for the district heat map (matches the frontend logic)."""
    current = data.get("current") or {}
    daily = data.get("daily") or {}
    level = "calm"
    title = "Calm"

    code = current.get("weather_code")
    if code in STORM_CODES:
        return {"level": "severe", "title": "Thunderstorm now"}
    try:
        temp = current.get("temperature_2m")
        if temp is not None and float(temp) >= 40:
            level, title = "severe", f"Heatwave {round(float(temp))}°"
    except (TypeError, ValueError):
        pass

    times = daily.get("time") or []
    for i in range(min(3, len(times))):
        codes = daily.get("weather_code") or []
        if i < len(codes) and codes[i] in STORM_CODES:
            return {"level": "severe", "title": "Storm ahead"}
        try:
            precipitation = float((daily.get("precipitation_sum") or [])[i] or 0)
            if precipitation >= 50:
                if level != "severe":
                    level, title = "warning", "Heavy rain"
            elif precipitation >= 20 and level == "calm":
                level, title = "warning", "Rain likely"
        except (TypeError, ValueError, IndexError):
            pass
        try:
            gusts = daily.get("wind_gusts_10m_max") or []
            if i < len(gusts) and gusts[i] is not None and float(gusts[i]) >= 50 and level != "severe":
                level, title = "warning", "Strong wind"
        except (TypeError, ValueError):
            pass
        try:
            max_temps = daily.get("temperature_2m_max") or []
            if i < len(max_temps) and max_temps[i] is not None and float(max_temps[i]) >= 40 and level != "severe":
                level, title = "warning", "Heat stress"
        except (TypeError, ValueError):
            pass
    return {"level": level, "title": title}


def compose_alert_message(village: str, risks: List[Dict[str, Any]], lang: str) -> str:
    """Build the Telugu / English alert email body (same layout as the old server)."""
    def block(key: str, head: str, te: bool) -> str:
        lines = [head]
        for risk in risks[:2]:
            text = RISK_TEXT.get(risk["key"])
            if not text:
                continue
            lines.append(
                f"- {text['title_te' if te else 'title']}: {text['message_te' if te else 'message']}"
            )
        return "\n".join(lines)

    parts: List[str] = []
    if lang in ("te", "both"):
        parts.append(block("te", f"వసుధ హెచ్చరిక - {village}:", True))
    if lang in ("en", "both"):
        parts.append(block("en", f"VASUDHA alert for {village}:", False))
    return "\n".join(parts)[:480]


# ----------------------------------------------------------------- endpoints
@weather_bp.get("/current")
@limiter.limit("120 per minute")
def current_weather():
    try:
        lat, lon = _coord_from_args("latitude", "lat")
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False)
    try:
        data = fetch_forecast(lat, lon, days=1)
    except WeatherError as exc:
        return api_error(str(exc), status=503, ok=False)
    return api_ok(
        {
            "latitude": data.get("latitude", lat),
            "longitude": data.get("longitude", lon),
            "timezone": data.get("timezone"),
            "current": data.get("current") or {},
            "current_units": data.get("current_units") or {},
            "source": "Open-Meteo",
        },
        message="Current weather retrieved.",
        ok=True,
    )


@weather_bp.get("/forecast")
@limiter.limit("120 per minute")
def forecast():
    try:
        lat, lon = _coord_from_args("latitude", "lat")
        raw_days = request.args.get("days", "3")
        try:
            days = int(raw_days)
        except ValueError as exc:
            raise ValueError("days must be an integer between 1 and 16.") from exc
        if not 1 <= days <= 16:
            raise ValueError("days must be between 1 and 16.")
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False)
    try:
        data = fetch_forecast(lat, lon, days=days)
    except WeatherError as exc:
        return api_error(str(exc), status=503, ok=False)
    return api_ok(
        {
            "latitude": data.get("latitude", lat),
            "longitude": data.get("longitude", lon),
            "timezone": data.get("timezone"),
            "current": data.get("current") or {},
            "daily": data.get("daily") or {},
            "daily_units": data.get("daily_units") or {},
            "source": "Open-Meteo",
        },
        message="Weather forecast retrieved.",
        ok=True,
    )


@weather_bp.get("/historical")
@limiter.limit("60 per minute")
def historical_weather():
    try:
        lat, lon = _coord_from_args("latitude", "lat")
        start_raw = request.args.get("start_date")
        end_raw = request.args.get("end_date")
        if not start_raw or not end_raw:
            raise ValueError("start_date and end_date are required (YYYY-MM-DD).")
        start = parse_iso_date(start_raw, "start_date")
        end = parse_iso_date(end_raw, "end_date")
        if end < start:
            raise ValueError("end_date must not be before start_date.")
        if end > date.today():
            raise ValueError("end_date must not be in the future.")
        if (end - start) > timedelta(days=366 * 5):
            raise ValueError("Date range must not be longer than 5 years.")
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False)
    try:
        data = fetch_historical(lat, lon, start.isoformat(), end.isoformat())
    except WeatherError as exc:
        return api_error(str(exc), status=503, ok=False)
    return api_ok(
        {
            "latitude": data.get("latitude", lat),
            "longitude": data.get("longitude", lon),
            "timezone": data.get("timezone"),
            "daily": data.get("daily") or {},
            "daily_units": data.get("daily_units") or {},
            "source": "Open-Meteo Archive API",
        },
        message="Historical weather retrieved.",
        ok=True,
    )


@weather_bp.get("/seasonal")
@limiter.limit("60 per minute")
def seasonal_outlook():
    try:
        lat, lon = _coord_from_args("latitude", "lat")
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False)
    try:
        data = fetch_seasonal(lat, lon)
    except WeatherError as exc:
        return api_error(str(exc), status=503, ok=False)
    return api_ok(
        {
            "latitude": data.get("latitude", lat),
            "longitude": data.get("longitude", lon),
            "timezone": data.get("timezone"),
            "monthly": data.get("monthly") or {},
            "monthly_units": data.get("monthly_units") or {},
            "source": "Open-Meteo Seasonal API",
        },
        message="Seasonal outlook retrieved.",
        ok=True,
    )


@weather_bp.get("/alerts")
@limiter.limit("120 per minute")
def weather_alerts():
    try:
        lat, lon = _coord_from_args("latitude", "lat")
    except ValueError as exc:
        return api_error(str(exc), status=422, ok=False)
    try:
        data = fetch_forecast(lat, lon, days=3)
    except WeatherError as exc:
        return api_error(str(exc), status=503, ok=False)
    risks = risks_from_forecast(data)
    return api_ok(
        {
            "latitude": lat,
            "longitude": lon,
            "risks": risks,
            "has_alerts": bool(risks),
            "source": "Open-Meteo",
        },
        message="Weather alerts checked.",
        ok=True,
    )


@weather_bp.get("/districts")
@limiter.limit("30 per minute")
def district_heat_map():
    cached = _cache_get("districts")
    if cached is not None:
        return api_ok({"districts": cached, "source": "Open-Meteo"}, message="District weather retrieved.", ok=True)

    def _one(index: int) -> Dict[str, Any]:
        name, lat, lon = DISTRICTS[index]
        try:
            data = fetch_forecast(lat, lon, days=3)
            summary = heat_level_for(data)
            current = data.get("current") or {}
            return {
                "index": index,
                "name": name,
                "level": summary["level"],
                "title": summary["title"],
                "temperature": current.get("temperature_2m"),
            }
        except Exception:
            return {"index": index, "name": name, "level": "none", "title": "No data", "temperature": None}

    try:
        with ThreadPoolExecutor(max_workers=8) as pool:
            items = list(pool.map(_one, range(len(DISTRICTS))))
    except Exception as exc:  # pragma: no cover - defensive
        logger.warning("District heat map failed: %s", type(exc).__name__)
        return api_error("Weather service is unavailable. Try again later.", status=503, ok=False)

    _cache_set("districts", items, ttl=600)
    return api_ok({"districts": items, "source": "Open-Meteo"}, message="District weather retrieved.", ok=True)
