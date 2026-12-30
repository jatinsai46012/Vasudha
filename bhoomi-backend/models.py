"""Document structures, collection names and Pydantic schemas.

Field names follow the VASUDHA database design. Models reject unknown fields
(extra="forbid") to prevent mass assignment.
"""
from __future__ import annotations

import math
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from clock import istnow
from validators import (
    assert_plain_keys,
    clean_string_list,
    normalize_email,
    normalize_phone,
    sanitize_text,
    validate_coordinates,
    validate_full_name,
    validate_iso_date,
    validate_object_id,
    validate_optional_coordinates,
    validate_password_strength,
    validate_place,
    validate_username,
)

# ------------------------------------------------------------- collections
COLLECTIONS = {
    "users": "users",
    "login_logs": "login_logs",
    "activity_logs": "user_activity_logs",
    "email_tokens": "email_verification_tokens",
    "email_codes": "email_verification_codes",
    "reset_tokens": "password_reset_tokens",
    "sessions": "sessions",
    "agricultural_records": "agricultural_records",
    "alert_subscriptions": "alert_subscriptions",
    "notification_logs": "notification_logs",
    "reports": "reports",
    "search_logs": "search_logs",
    "planner_tasks": "planner_tasks",
    "scheduler_locks": "scheduler_locks",
    "soil_scans": "soil_scans",
    "kisan_chats": "kisan_chats",
    "kisan_conversations": "kisan_conversations",
    "report_schedules": "report_schedules",
}

LANGUAGES = ("en", "te", "both")
ALERT_LEVELS = ("severe", "warning", "watch")
ALERT_TYPES = ("weather", "other")
MAX_ALERT_EMAILS = 3
CROP_SEASONS = ("kharif", "rabi", "summer", "zaid", "perennial", "other")
IRRIGATION_SOURCES = ("canal", "borewell", "tank", "rain", "other")
FERTILIZER_OPTIONS = ("none", "organic", "chemical", "both", "other")
REPORT_TYPES = ("field_summary", "soil_weather", "account_overview")
REPORT_FREQUENCIES = ("daily", "weekly")
TASK_STATUSES = ("planned", "done", "cancelled")
ACCOUNT_STATUSES = ("active", "suspended", "disabled")

# Allowed soil measurements: (minimum, maximum).
SOIL_KEYS = {
    "ph": (0.0, 14.0),
    "nitrogen": (0.0, 1500.0),
    "phosphorus": (0.0, 1000.0),
    "potassium": (0.0, 1000.0),
    "organic_carbon": (0.0, 30.0),
    "moisture": (0.0, 100.0),
    "ec": (0.0, 50.0),
    "temperature": (-10.0, 70.0),
    "zinc": (0.0, 200.0),
    "iron": (0.0, 2000.0),
}

SOIL_UNITS = {
    "ph": "pH",
    "nitrogen": "kg/ha",
    "phosphorus": "kg/ha",
    "potassium": "kg/ha",
    "organic_carbon": "%",
    "moisture": "%",
    "ec": "dS/m",
    "temperature": "°C",
    "zinc": "ppm",
    "iron": "ppm",
}

SOIL_TYPES = (
    "Deltaic Alluvial",
    "Coastal Sandy Saline",
    "Black Cotton (Regur)",
    "Red Sandy Loam",
    "Red Loamy",
    "Lateritic Red",
    "Mixed Red & Black (Dubba)",
)

KISAN_ROLES = ("user", "model")

CROP_INFO_TEXT_KEYS = {
    "crop_name": 80,
    "season": 20,
    "irrigation_source": 20,
    "previous_crop": 80,
    "fertilizer_use": 20,
    "variety": 80,
    "notes": 300,
}


def utcnow() -> datetime:
    """Current time on the VASUDHA clock: India Standard Time (UTC + 5:30).

    The name is kept so existing imports work. The value holds the Indian wall
    clock (see clock.py), so timestamps saved in MongoDB show Indian time.
    """
    return istnow()


def _to_float(value: Any, label: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{label} must be a number.")
    number = float(value)
    if not math.isfinite(number):
        raise ValueError(f"{label} must be finite.")
    return number


def _clean_soil_type(value: Any) -> str:
    """Soil types can contain brackets and '&' (e.g. 'Black Cotton (Regur)')."""
    if not isinstance(value, str):
        raise ValueError("Soil type is required.")
    if len(value) > 120:
        raise ValueError("Soil type is too long.")
    text = sanitize_text(value, 80)
    if len(text) < 2:
        raise ValueError("Soil type must be at least 2 characters.")
    if "<" in text or ">" in text:
        raise ValueError("Soil type contains invalid characters.")
    return text


def clean_soil_data(raw: Any) -> Dict[str, float]:
    if raw is None:
        return {}
    if not isinstance(raw, dict):
        raise ValueError("soil_data must be an object.")
    assert_plain_keys(raw)
    if len(raw) > 30:
        raise ValueError("soil_data has too many fields.")
    out: Dict[str, float] = {}
    for key, value in raw.items():
        clean_key = str(key).strip().lower()
        if clean_key not in SOIL_KEYS:
            raise ValueError(f"Unknown soil measurement: {sanitize_text(clean_key, 30)}.")
        number = _to_float(value, f"Soil measurement '{clean_key}'")
        low, high = SOIL_KEYS[clean_key]
        if not low <= number <= high:
            raise ValueError(
                f"Soil measurement '{clean_key}' must be between {low:g} and {high:g}."
            )
        out[clean_key] = round(number, 4)
    return out


def clean_crop_information(raw: Any) -> Dict[str, Any]:
    if raw is None:
        return {}
    if not isinstance(raw, dict):
        raise ValueError("crop_information must be an object.")
    assert_plain_keys(raw)
    if len(raw) > 20:
        raise ValueError("crop_information has too many fields.")
    out: Dict[str, Any] = {}
    for key, value in raw.items():
        clean_key = str(key).strip().lower()
        if clean_key == "sowing_date":
            if value in (None, ""):
                continue
            out["sowing_date"] = validate_iso_date(value, "Sowing date")
            continue
        if clean_key not in CROP_INFO_TEXT_KEYS:
            raise ValueError(f"Unknown crop field: {sanitize_text(clean_key, 30)}.")
        if not isinstance(value, str):
            raise ValueError(f"Crop field '{clean_key}' must be text.")
        limit = CROP_INFO_TEXT_KEYS[clean_key]
        if len(value) > max(limit, 120):
            raise ValueError(f"Crop field '{clean_key}' is too long.")
        text = sanitize_text(value, limit)
        if clean_key == "season" and text:
            text = text.lower()
            if text not in CROP_SEASONS:
                raise ValueError(f"Season must be one of: {', '.join(CROP_SEASONS)}.")
        if clean_key == "irrigation_source" and text:
            text = text.lower()
            if text not in IRRIGATION_SOURCES:
                raise ValueError(
                    f"irrigation_source must be one of: {', '.join(IRRIGATION_SOURCES)}."
                )
        if clean_key == "fertilizer_use" and text:
            text = text.lower()
            if text not in FERTILIZER_OPTIONS:
                raise ValueError(
                    f"fertilizer_use must be one of: {', '.join(FERTILIZER_OPTIONS)}."
                )
        if text:
            out[clean_key] = text
    return out


# ------------------------------------------------------------ base classes
class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class LegacyModel(BaseModel):
    """Ignores extra keys sent by the existing static frontend."""

    model_config = ConfigDict(extra="ignore")


# ------------------------------------------------------------------- auth
class RegisterPayload(StrictModel):
    full_name: str
    village: str
    district: Optional[str] = None
    email: str
    phone_number: str
    password: str
    confirm_password: str

    @field_validator("full_name")
    @classmethod
    def _full_name(cls, value: str) -> str:
        return validate_full_name(value)

    @field_validator("village")
    @classmethod
    def _village(cls, value: str) -> str:
        return validate_place(value, "Village")

    @field_validator("district")
    @classmethod
    def _district(cls, value: Optional[str]) -> Optional[str]:
        if value is None or str(value).strip() == "":
            return None
        return validate_place(value, "District")

    @field_validator("email")
    @classmethod
    def _email(cls, value: str) -> str:
        return normalize_email(value)

    @field_validator("phone_number")
    @classmethod
    def _phone(cls, value: str) -> str:
        return normalize_phone(value)

    @field_validator("password", "confirm_password")
    @classmethod
    def _password(cls, value: str) -> str:
        if not isinstance(value, str):
            raise ValueError("Password must be text.")
        if len(value) > 256:
            raise ValueError("Password is too long.")
        return value


class ProfileUpdatePayload(StrictModel):
    full_name: Optional[str] = None
    username: Optional[str] = None
    phone_number: Optional[str] = None
    village: Optional[str] = None
    district: Optional[str] = None
    preferred_language: Optional[str] = None

    @field_validator("full_name")
    @classmethod
    def _full_name(cls, value: Optional[str]) -> Optional[str]:
        return validate_full_name(value) if value is not None else None

    @field_validator("username")
    @classmethod
    def _username(cls, value: Optional[str]) -> Optional[str]:
        return validate_username(value) if value is not None else None

    @field_validator("phone_number")
    @classmethod
    def _phone(cls, value: Optional[str]) -> Optional[str]:
        return normalize_phone(value) if value is not None else None

    @field_validator("village")
    @classmethod
    def _village(cls, value: Optional[str]) -> Optional[str]:
        return validate_place(value, "Village") if value is not None else None

    @field_validator("district")
    @classmethod
    def _district(cls, value: Optional[str]) -> Optional[str]:
        return validate_place(value, "District") if value is not None else None

    @field_validator("preferred_language")
    @classmethod
    def _language(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        clean = str(value).strip().lower()
        if clean not in LANGUAGES:
            raise ValueError(f"Preferred language must be one of: {', '.join(LANGUAGES)}.")
        return clean

    @model_validator(mode="after")
    def _at_least_one(self) -> "ProfileUpdatePayload":
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        return self


class ChangePasswordPayload(StrictModel):
    current_password: str
    new_password: str
    confirm_password: str

    @field_validator("current_password", "new_password", "confirm_password")
    @classmethod
    def _limits(cls, value: str) -> str:
        if len(value) > 256:
            raise ValueError("Password is too long.")
        return value


class VerifyEmailPayload(StrictModel):
    token: str

    @field_validator("token")
    @classmethod
    def _token(cls, value: str) -> str:
        text = value.strip()
        if not (10 <= len(text) <= 512):
            raise ValueError("Invalid verification token.")
        return text


class VerifyEmailCodePayload(StrictModel):
    email: str
    code: str

    @field_validator("email")
    @classmethod
    def _email(cls, value: str) -> str:
        return normalize_email(value)

    @field_validator("code")
    @classmethod
    def _code(cls, value: str) -> str:
        text = str(value).strip()
        if len(text) != 6 or not text.isdigit():
            raise ValueError("Enter the 6-digit verification code.")
        return text


class ResendVerificationPayload(StrictModel):
    email: str

    @field_validator("email")
    @classmethod
    def _email(cls, value: str) -> str:
        return normalize_email(value)


class ForgotPasswordPayload(StrictModel):
    email: str

    @field_validator("email")
    @classmethod
    def _email(cls, value: str) -> str:
        return normalize_email(value)


class ResetPasswordPayload(StrictModel):
    email: str
    code: str
    new_password: str
    confirm_password: str

    @field_validator("email")
    @classmethod
    def _email(cls, value: str) -> str:
        return normalize_email(value)

    @field_validator("code")
    @classmethod
    def _code(cls, value: str) -> str:
        text = str(value).strip()
        if len(text) != 6 or not text.isdigit():
            raise ValueError("Enter the 6-digit reset code.")
        return text

    @field_validator("new_password", "confirm_password")
    @classmethod
    def _limits(cls, value: str) -> str:
        if len(value) > 256:
            raise ValueError("Password is too long.")
        return value


# ------------------------------------------------------------ agriculture
class AgriculturalRecordCreate(StrictModel):
    field_name: str
    record_name: Optional[str] = None
    soil_type: str
    village: str
    district: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    soil_data: Optional[Dict[str, Any]] = None
    crop_information: Optional[Dict[str, Any]] = None

    @field_validator("field_name")
    @classmethod
    def _field_name(cls, value: str) -> str:
        return validate_place(value, "Field name")

    @field_validator("record_name")
    @classmethod
    def _record_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None or value.strip() == "":
            return None
        return validate_place(value, "Record name")

    @field_validator("soil_type")
    @classmethod
    def _soil_type(cls, value: str) -> str:
        return _clean_soil_type(value)

    @field_validator("village")
    @classmethod
    def _village(cls, value: str) -> str:
        return validate_place(value, "Village")

    @field_validator("district")
    @classmethod
    def _district(cls, value: str) -> str:
        return validate_place(value, "District")

    @field_validator("latitude", "longitude", mode="before")
    @classmethod
    def _no_bool_coords(cls, value: Any) -> Any:
        if isinstance(value, bool):
            raise ValueError("Coordinates must be numbers.")
        return value

    @field_validator("soil_data")
    @classmethod
    def _soil(cls, value: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        return clean_soil_data(value) if value is not None else None

    @field_validator("crop_information")
    @classmethod
    def _crop(cls, value: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        return clean_crop_information(value) if value is not None else None

    @model_validator(mode="after")
    def _coords(self) -> "AgriculturalRecordCreate":
        lat, lon = validate_optional_coordinates(self.latitude, self.longitude)
        self.latitude, self.longitude = lat, lon
        return self


class AgriculturalRecordUpdate(StrictModel):
    field_name: Optional[str] = None
    record_name: Optional[str] = None
    soil_type: Optional[str] = None
    village: Optional[str] = None
    district: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    soil_data: Optional[Dict[str, Any]] = None
    crop_information: Optional[Dict[str, Any]] = None

    @field_validator("field_name")
    @classmethod
    def _field_name(cls, value: Optional[str]) -> Optional[str]:
        return validate_place(value, "Field name") if value is not None else None

    @field_validator("record_name")
    @classmethod
    def _record_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None or value.strip() == "":
            return None
        return validate_place(value, "Record name")

    @field_validator("soil_type")
    @classmethod
    def _soil_type(cls, value: Optional[str]) -> Optional[str]:
        return _clean_soil_type(value) if value is not None else None

    @field_validator("village")
    @classmethod
    def _village(cls, value: Optional[str]) -> Optional[str]:
        return validate_place(value, "Village") if value is not None else None

    @field_validator("district")
    @classmethod
    def _district(cls, value: Optional[str]) -> Optional[str]:
        return validate_place(value, "District") if value is not None else None

    @field_validator("latitude", "longitude", mode="before")
    @classmethod
    def _no_bool_coords(cls, value: Any) -> Any:
        if isinstance(value, bool):
            raise ValueError("Coordinates must be numbers.")
        return value

    @field_validator("soil_data")
    @classmethod
    def _soil(cls, value: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        return clean_soil_data(value) if value is not None else None

    @field_validator("crop_information")
    @classmethod
    def _crop(cls, value: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        return clean_crop_information(value) if value is not None else None

    @model_validator(mode="after")
    def _check(self) -> "AgriculturalRecordUpdate":
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        if "latitude" in self.model_fields_set or "longitude" in self.model_fields_set:
            lat, lon = validate_optional_coordinates(self.latitude, self.longitude)
            self.latitude, self.longitude = lat, lon
        return self


class PlannerTaskCreate(StrictModel):
    title: str
    crop_name: Optional[str] = None
    task_date: str
    notes: Optional[str] = None
    status: str = "planned"

    @field_validator("title")
    @classmethod
    def _title(cls, value: str) -> str:
        text = sanitize_text(value, 120)
        if len(text) < 2:
            raise ValueError("Title must be at least 2 characters.")
        if len(value) > 200:
            raise ValueError("Title is too long.")
        return text

    @field_validator("crop_name")
    @classmethod
    def _crop_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None or value.strip() == "":
            return None
        return sanitize_text(value, 80)

    @field_validator("task_date")
    @classmethod
    def _date(cls, value: str) -> str:
        return validate_iso_date(value, "Task date")

    @field_validator("notes")
    @classmethod
    def _notes(cls, value: Optional[str]) -> Optional[str]:
        if value is None or value.strip() == "":
            return None
        text = sanitize_text(value, 1000, allow_newlines=True)
        if len(text) > 1000:
            raise ValueError("Notes are too long.")
        return text

    @field_validator("status")
    @classmethod
    def _status(cls, value: str) -> str:
        clean = value.strip().lower()
        if clean not in TASK_STATUSES:
            raise ValueError(f"Status must be one of: {', '.join(TASK_STATUSES)}.")
        return clean


class PlannerTaskUpdate(StrictModel):
    title: Optional[str] = None
    crop_name: Optional[str] = None
    task_date: Optional[str] = None
    notes: Optional[str] = None
    status: Optional[str] = None

    @field_validator("title")
    @classmethod
    def _title(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        text = sanitize_text(value, 120)
        if len(text) < 2:
            raise ValueError("Title must be at least 2 characters.")
        return text

    @field_validator("crop_name")
    @classmethod
    def _crop_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None or value.strip() == "":
            return None
        return sanitize_text(value, 80)

    @field_validator("task_date")
    @classmethod
    def _date(cls, value: Optional[str]) -> Optional[str]:
        return validate_iso_date(value, "Task date") if value is not None else None

    @field_validator("notes")
    @classmethod
    def _notes(cls, value: Optional[str]) -> Optional[str]:
        if value is None or value.strip() == "":
            return None
        return sanitize_text(value, 1000, allow_newlines=True)

    @field_validator("status")
    @classmethod
    def _status(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        clean = value.strip().lower()
        if clean not in TASK_STATUSES:
            raise ValueError(f"Status must be one of: {', '.join(TASK_STATUSES)}.")
        return clean

    @model_validator(mode="after")
    def _at_least_one(self) -> "PlannerTaskUpdate":
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        return self


# --------------------------------------------------------------- alerts
def clean_alert_emails(value: Any) -> List[str]:
    if not isinstance(value, list):
        raise ValueError("emails must be a list.")
    cleaned: List[str] = []
    for item in value:
        if item is None:
            continue
        if not isinstance(item, str):
            raise ValueError("Please enter a valid email address.")
        if not item.strip():
            continue
        email = normalize_email(item)
        if email not in cleaned:
            cleaned.append(email)
    if not cleaned:
        raise ValueError("Add at least one email address.")
    if len(cleaned) > MAX_ALERT_EMAILS:
        raise ValueError(f"You can add up to {MAX_ALERT_EMAILS} email addresses.")
    return cleaned


class AlertSubscribePayload(LegacyModel):
    emails: List[str]
    village: str
    district: str
    alert_levels: List[str] = Field(default_factory=lambda: ["warning"])
    language: str = "te"
    lat: Optional[float] = None
    lon: Optional[float] = None

    @field_validator("emails")
    @classmethod
    def _emails(cls, value: List[str]) -> List[str]:
        return clean_alert_emails(value)

    @field_validator("village")
    @classmethod
    def _village(cls, value: str) -> str:
        return validate_place(value, "Village")

    @field_validator("district")
    @classmethod
    def _district(cls, value: str) -> str:
        return validate_place(value, "District")

    @field_validator("alert_levels")
    @classmethod
    def _levels(cls, value: List[str]) -> List[str]:
        if not isinstance(value, list):
            raise ValueError("alert_levels must be a list.")
        cleaned = clean_string_list(value, ALERT_LEVELS)
        if not cleaned:
            raise ValueError("Choose at least one alert level.")
        return cleaned

    @field_validator("language")
    @classmethod
    def _language(cls, value: str) -> str:
        clean = str(value).strip().lower()
        if clean not in LANGUAGES:
            raise ValueError(f"Language must be one of: {', '.join(LANGUAGES)}.")
        return clean

    @field_validator("lat", "lon", mode="before")
    @classmethod
    def _no_bool(cls, value: Any) -> Any:
        if isinstance(value, bool):
            raise ValueError("Coordinates must be numbers.")
        return value

    @model_validator(mode="after")
    def _coords(self) -> "AlertSubscribePayload":
        lat, lon = validate_optional_coordinates(self.lat, self.lon)
        self.lat, self.lon = lat, lon
        return self


class SendAlertPayload(StrictModel):
    """User-composed alert email sent from TeamVasudha via SMTP to up to 3 emails."""

    emails: List[str]
    alert_type: str = "weather"
    subject: Optional[str] = None
    message: str
    village: Optional[str] = None

    @field_validator("emails")
    @classmethod
    def _emails(cls, value: List[str]) -> List[str]:
        return clean_alert_emails(value)

    @field_validator("alert_type")
    @classmethod
    def _alert_type(cls, value: str) -> str:
        clean = str(value).strip().lower()
        if clean not in ALERT_TYPES:
            raise ValueError(f"alert_type must be one of: {', '.join(ALERT_TYPES)}.")
        return clean

    @field_validator("subject")
    @classmethod
    def _subject(cls, value: Optional[str]) -> Optional[str]:
        if value is None or str(value).strip() == "":
            return None
        if len(value) > 160:
            raise ValueError("Subject is too long.")
        text = sanitize_text(value, 120)
        if len(text) < 3:
            raise ValueError("Subject is too short.")
        return text

    @field_validator("message")
    @classmethod
    def _message(cls, value: str) -> str:
        if not isinstance(value, str):
            raise ValueError("Message must be text.")
        if len(value) > 2000:
            raise ValueError("Message is too long.")
        text = sanitize_text(value, 1500, allow_newlines=True)
        if len(text) < 5:
            raise ValueError("Message must be at least 5 characters.")
        return text

    @field_validator("village")
    @classmethod
    def _village(cls, value: Optional[str]) -> Optional[str]:
        if value is None or str(value).strip() == "":
            return None
        return validate_place(value, "Village")


class NotificationPreferencesPayload(StrictModel):
    emails: Optional[List[str]] = None
    village: Optional[str] = None
    district: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    alert_levels: Optional[List[str]] = None
    preferred_language: Optional[str] = None
    enabled: Optional[bool] = None

    @field_validator("emails")
    @classmethod
    def _emails(cls, value: Optional[List[str]]) -> Optional[List[str]]:
        if value is None:
            return None
        return clean_alert_emails(value)

    @field_validator("village")
    @classmethod
    def _village(cls, value: Optional[str]) -> Optional[str]:
        return validate_place(value, "Village") if value is not None else None

    @field_validator("district")
    @classmethod
    def _district(cls, value: Optional[str]) -> Optional[str]:
        return validate_place(value, "District") if value is not None else None

    @field_validator("latitude", "longitude", mode="before")
    @classmethod
    def _no_bool(cls, value: Any) -> Any:
        if isinstance(value, bool):
            raise ValueError("Coordinates must be numbers.")
        return value

    @field_validator("alert_levels")
    @classmethod
    def _levels(cls, value: Optional[List[str]]) -> Optional[List[str]]:
        if value is None:
            return None
        if not isinstance(value, list):
            raise ValueError("alert_levels must be a list.")
        cleaned = clean_string_list(value, ALERT_LEVELS)
        if not cleaned:
            raise ValueError("Choose at least one alert level.")
        return cleaned

    @field_validator("preferred_language")
    @classmethod
    def _language(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        clean = str(value).strip().lower()
        if clean not in LANGUAGES:
            raise ValueError(f"Language must be one of: {', '.join(LANGUAGES)}.")
        return clean

    @model_validator(mode="after")
    def _check(self) -> "NotificationPreferencesPayload":
        if not self.model_fields_set:
            raise ValueError("Provide at least one preference to update.")
        if "latitude" in self.model_fields_set or "longitude" in self.model_fields_set:
            lat, lon = validate_optional_coordinates(self.latitude, self.longitude)
            self.latitude, self.longitude = lat, lon
        return self


# --------------------------------------------------------------- reports
class ReportGeneratePayload(StrictModel):
    report_type: str
    record_id: Optional[str] = None

    @field_validator("report_type")
    @classmethod
    def _type(cls, value: str) -> str:
        clean = str(value).strip().lower()
        if clean not in REPORT_TYPES:
            raise ValueError(f"report_type must be one of: {', '.join(REPORT_TYPES)}.")
        return clean

    @field_validator("record_id")
    @classmethod
    def _record(cls, value: Optional[str]) -> Optional[str]:
        if value is None or str(value).strip() == "":
            return None
        return str(validate_object_id(value, "record_id"))

    @model_validator(mode="after")
    def _needs_record(self) -> "ReportGeneratePayload":
        if self.report_type in ("field_summary", "soil_weather") and not self.record_id:
            raise ValueError("record_id is required for this report type.")
        return self


class ReportEmailPayload(StrictModel):
    """User-written report message about the web app, emailed to TeamVasudha."""

    subject: Optional[str] = None
    message: str

    @field_validator("subject")
    @classmethod
    def _subject(cls, value: Optional[str]) -> Optional[str]:
        if value is None or str(value).strip() == "":
            return None
        if len(value) > 160:
            raise ValueError("Subject is too long.")
        text = sanitize_text(value, 120)
        if len(text) < 3:
            raise ValueError("Subject is too short.")
        return text

    @field_validator("message")
    @classmethod
    def _message(cls, value: str) -> str:
        if not isinstance(value, str):
            raise ValueError("Message must be text.")
        if len(value) > 2000:
            raise ValueError("Message is too long.")
        text = sanitize_text(value, 1500, allow_newlines=True)
        if len(text) < 5:
            raise ValueError("Message must be at least 5 characters.")
        return text


class ReportSchedulePayload(StrictModel):
    """When VASUDHA should email the account report by itself."""

    frequency: str
    day_of_week: Optional[int] = None

    @field_validator("frequency")
    @classmethod
    def _frequency(cls, value: str) -> str:
        clean = str(value).strip().lower()
        if clean not in REPORT_FREQUENCIES:
            raise ValueError(f"frequency must be one of: {', '.join(REPORT_FREQUENCIES)}.")
        return clean

    @field_validator("day_of_week", mode="before")
    @classmethod
    def _day(cls, value: Any) -> Optional[int]:
        if value is None or value == "":
            return None
        if isinstance(value, bool) or not isinstance(value, int):
            raise ValueError("day_of_week must be a number from 0 (Monday) to 6 (Sunday).")
        if value < 0 or value > 6:
            raise ValueError("day_of_week must be a number from 0 (Monday) to 6 (Sunday).")
        return value

    @model_validator(mode="after")
    def _default_day(self) -> "ReportSchedulePayload":
        if self.frequency == "weekly" and self.day_of_week is None:
            self.day_of_week = 0
        return self


# ------------------------------------------------- soil scan and Kisan Bot
class SoilScanUpdatePayload(StrictModel):
    readings: Optional[Dict[str, Any]] = None
    soil_type: Optional[str] = None

    @field_validator("readings")
    @classmethod
    def _readings(cls, value: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        if value is None:
            return None
        return clean_soil_data(value)

    @field_validator("soil_type")
    @classmethod
    def _soil_type(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return _clean_soil_type(value)

    @model_validator(mode="after")
    def _at_least_one(self) -> "SoilScanUpdatePayload":
        if not self.model_fields_set:
            raise ValueError("Provide readings or a soil type to update.")
        return self


class KisanChatPayload(StrictModel):
    message: Optional[str] = None
    conversation_id: Optional[str] = None
    regenerate: Optional[bool] = None

    @field_validator("message")
    @classmethod
    def _message(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("Message must be text.")
        if len(value) > 1200:
            raise ValueError("Message is too long. Keep it under 1000 characters.")
        text = sanitize_text(value, 1000, allow_newlines=True)
        return text

    @field_validator("conversation_id")
    @classmethod
    def _conversation_id(cls, value: Optional[str]) -> Optional[str]:
        if value is None or str(value).strip() == "":
            return None
        return str(validate_object_id(value, "conversation id"))

    @model_validator(mode="after")
    def _message_or_regenerate(self) -> "KisanChatPayload":
        if not self.regenerate and not self.message:
            raise ValueError("Type a message for Kisan Bot.")
        if self.regenerate and not self.conversation_id:
            raise ValueError("Open a chat before you ask for a new answer.")
        return self


class KisanConversationPayload(StrictModel):
    title: str

    @field_validator("title")
    @classmethod
    def _title(cls, value: str) -> str:
        if not isinstance(value, str):
            raise ValueError("Title must be text.")
        text = sanitize_text(value, 80)
        if len(text) < 1:
            raise ValueError("Type a name for this chat.")
        return text


# ----------------------------------------------------------------- admin
class AdminLoginPayload(StrictModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def _email(cls, value: str) -> str:
        return normalize_email(value)

    @field_validator("password")
    @classmethod
    def _password(cls, value: str) -> str:
        if len(value) > 256:
            raise ValueError("Password is too long.")
        return value


class AdminUserStatusPayload(StrictModel):
    account_status: str
    is_active: Optional[bool] = None

    @field_validator("account_status")
    @classmethod
    def _status(cls, value: str) -> str:
        clean = str(value).strip().lower()
        if clean not in ACCOUNT_STATUSES:
            raise ValueError(f"account_status must be one of: {', '.join(ACCOUNT_STATUSES)}.")
        return clean


# ------------------------------------------------------ document builders
def user_document(
    *,
    full_name: str,
    username: str,
    email: str,
    phone_number: Optional[str],
    village: str,
    district: Optional[str],
    password_hash: str,
    role: str = "user",
    preferred_language: str = "en",
    is_email_verified: bool = False,
    is_phone_verified: bool = False,
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    now = now or utcnow()
    return {
        "full_name": full_name,
        "username": username,
        "email": email,
        "normalized_email": email,
        "phone_number": phone_number,
        "village": village,
        "district": district,
        "password_hash": password_hash,
        "role": role,
        "preferred_language": preferred_language,
        "is_email_verified": bool(is_email_verified),
        "is_phone_verified": bool(is_phone_verified),
        "is_active": True,
        "account_status": "active",
        "created_at": now,
        "updated_at": now,
        "last_login_at": None,
        "email_verified_at": now if is_email_verified else None,
        "phone_verified_at": None,
        "failed_login_attempts": 0,
        "locked_until": None,
        "avatar_path": None,
    }


def login_log_document(
    *,
    user_id: Any = None,
    login_status: str,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None,
    device_information: Optional[Dict[str, Any]] = None,
    session_id: Any = None,
    failure_reason: Optional[str] = None,
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    return {
        "user_id": user_id,
        "login_time": now or utcnow(),
        "logout_time": None,
        "login_status": login_status,
        "ip_address": ip_address,
        "user_agent": user_agent,
        "device_information": device_information or {},
        "session_id": session_id,
        "failure_reason": failure_reason,
    }


def activity_document(
    *,
    user_id: Any,
    activity_type: str,
    activity_description: str,
    ip_address: Optional[str] = None,
    metadata: Optional[Dict[str, Any]] = None,
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    return {
        "user_id": user_id,
        "activity_type": activity_type,
        "activity_description": activity_description,
        "timestamp": now or utcnow(),
        "ip_address": ip_address,
        "metadata": metadata or {},
    }


def agricultural_record_document(
    *,
    user_id: Any,
    field_name: str,
    record_name: Optional[str],
    soil_type: str,
    village: str,
    district: str,
    latitude: Optional[float],
    longitude: Optional[float],
    soil_data: Optional[Dict[str, float]],
    crop_information: Optional[Dict[str, Any]],
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    now = now or utcnow()
    return {
        "user_id": user_id,
        "record_name": record_name or field_name,
        "field_name": field_name,
        "soil_type": soil_type,
        "village": village,
        "district": district,
        "latitude": latitude,
        "longitude": longitude,
        "soil_data": soil_data or {},
        "crop_information": crop_information or {},
        "submitted_at": now,
        "updated_at": now,
    }


def planner_task_document(
    *,
    user_id: Any,
    title: str,
    crop_name: Optional[str],
    task_date: str,
    notes: Optional[str],
    status: str = "planned",
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    now = now or utcnow()
    return {
        "user_id": user_id,
        "title": title,
        "crop_name": crop_name,
        "task_date": task_date,
        "notes": notes,
        "status": status,
        "created_at": now,
        "updated_at": now,
    }


def soil_scan_document(
    *,
    user_id: Any,
    kind: str,
    image_path: str,
    mime_type: str,
    readings: Optional[Dict[str, float]],
    soil_type: str,
    summary: str,
    details: Optional[Dict[str, Any]],
    confidence: str,
    model: str,
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    now = now or utcnow()
    return {
        "user_id": user_id,
        "kind": kind,
        "image_path": image_path,
        "mime_type": mime_type,
        "readings": readings or {},
        "soil_type": soil_type or "",
        "summary": summary or "",
        "details": details or {},
        "confidence": confidence or "medium",
        "model": model or "",
        "record_id": None,
        "created_at": now,
        "updated_at": now,
    }


def kisan_message_document(
    *,
    user_id: Any,
    role: str,
    text: str,
    conversation_id: Any = None,
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    if role not in KISAN_ROLES:
        raise ValueError("Unknown chat role.")
    return {
        "user_id": user_id,
        "conversation_id": conversation_id,
        "role": role,
        "text": text,
        "created_at": now or utcnow(),
    }


def kisan_conversation_document(
    *, user_id: Any, title: str, now: Optional[datetime] = None
) -> Dict[str, Any]:
    now = now or utcnow()
    return {
        "user_id": user_id,
        "title": title,
        "last_message": "",
        "message_count": 0,
        "created_at": now,
        "updated_at": now,
    }


def otp_document(
    *, phone_number: str, purpose: str, otp_hash: str, expires_at: datetime, now: Optional[datetime] = None
) -> Dict[str, Any]:
    now = now or utcnow()
    return {
        "phone_number": phone_number,
        "purpose": purpose,
        "otp_hash": otp_hash,
        "created_at": now,
        "expires_at": expires_at,
        "attempts": 0,
    }
