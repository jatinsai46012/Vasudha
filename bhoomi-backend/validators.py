"""Input validation and sanitisation helpers.

Every value that is saved must pass through one of these helpers. Raw user
dictionaries are never handed to the data store.
"""
from __future__ import annotations

import math
import re
from datetime import date
from typing import Any, Dict, Iterable, List, Optional, Tuple

import phonenumbers
from email_validator import EmailNotValidError, validate_email as _validate_email
from pydantic import ValidationError

from store import ObjectId

CONTROL_CHARS = re.compile(r"[\x00-\x1f\x7f]")
NAME_CHARS = re.compile(r"^[\w\u0C00-\u0C7F .'\-]+$", re.UNICODE)
USERNAME_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{2,29}$")
EMAIL_MAX = 254
TEXT_MAX = 500

COMMON_PASSWORDS = {
    "12345678",
    "123456789",
    "1234567890",
    "password",
    "password1",
    "password123",
    "qwerty123",
    "qwertyuiop",
    "iloveyou",
    "admin123",
    "welcome123",
    "abcd1234",
    "11111111",
    "00000000",
    "bhoomi12",
    "letmein1",
}

ALLOWED_IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "webp"}
IMAGE_SIGNATURES = {
    "jpeg": (b"\xff\xd8\xff",),
    "png": (b"\x89PNG\r\n\x1a\n",),
    "webp": None,  # checked separately (RIFF....WEBP)
}


# --------------------------------------------------------------------- text
def sanitize_text(value: Any, max_len: int = 120, allow_newlines: bool = False) -> str:
    """Remove control characters, collapse whitespace, strip and truncate."""
    if value is None:
        return ""
    if not isinstance(value, str):
        value = str(value)
    if allow_newlines:
        value = value.replace("\r\n", "\n").replace("\r", "\n")
        value = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]+", " ", value)
        value = re.sub(r"[ \t]+", " ", value)
    else:
        value = CONTROL_CHARS.sub(" ", value)
        value = re.sub(r"\s+", " ", value)
    return value.strip()[:max_len]


def validate_full_name(value: Any) -> str:
    if not isinstance(value, str):
        raise ValueError("Full name is required.")
    name = sanitize_text(value, 80)
    if len(name) < 2:
        raise ValueError("Full name must be at least 2 characters.")
    if len(value) > 120:
        raise ValueError("Full name is too long.")
    if "<" in name or ">" in name:
        raise ValueError("Full name contains invalid characters.")
    if not NAME_CHARS.fullmatch(name):
        raise ValueError("Full name contains invalid characters.")
    if sum(1 for ch in name if ch.isalpha()) < 2:
        raise ValueError("Full name must contain at least 2 letters.")
    return name


def validate_place(value: Any, field_name: str = "Place") -> str:
    if not isinstance(value, str):
        raise ValueError(f"{field_name} is required.")
    place = sanitize_text(value, 80)
    if len(place) < 2:
        raise ValueError(f"{field_name} must be at least 2 characters.")
    if len(value) > 120:
        raise ValueError(f"{field_name} is too long.")
    if "<" in place or ">" in place:
        raise ValueError(f"{field_name} contains invalid characters.")
    if not NAME_CHARS.fullmatch(place):
        raise ValueError(f"{field_name} contains invalid characters.")
    return place


# -------------------------------------------------------------------- email
def normalize_email(value: Any) -> str:
    if not isinstance(value, str):
        raise ValueError("Please enter a valid email address.")
    text = value.strip()
    if not text or len(text) > EMAIL_MAX:
        raise ValueError("Please enter a valid email address.")
    if CONTROL_CHARS.search(text):
        raise ValueError("Please enter a valid email address.")
    try:
        result = _validate_email(text, check_deliverability=False, allow_smtputf8=False)
    except EmailNotValidError as exc:
        raise ValueError("Please enter a valid email address.") from exc
    # email-validator <2.2 exposes `normalized`; 2.2+ exposes `normalized_email`.
    # NOTE: on 2.1, accessing a missing attribute via getattr(result, "normalized_email")
    # raises AttributeError from ValidatedEmail.__getattr__ instead of returning the
    # default in some builds — so probe __dict__/as_dict() first, never bare getattr
    # for the new name. This was the AttributeError crash seen in bhoomi.log.
    normalized = None
    try:
        data = result.as_dict() if hasattr(result, "as_dict") else {}
    except Exception:
        data = {}
    if isinstance(data, dict):
        normalized = data.get("normalized_email") or data.get("normalized") or data.get("email")
    if not normalized:
        normalized = getattr(result, "normalized", None) or getattr(result, "email", text)
    normalized = str(normalized).lower().strip()
    if len(normalized) > EMAIL_MAX:
        raise ValueError("Please enter a valid email address.")
    return normalized


# ------------------------------------------------------------------- phone
def normalize_phone(value: Any, default_region: str = "IN") -> str:
    """Return an E.164 phone number or raise ValueError."""
    if not isinstance(value, str):
        raise ValueError("Enter a valid mobile number.")
    raw = value.strip()
    if not raw or len(raw) > 32:
        raise ValueError("Enter a valid mobile number.")
    compact = re.sub(r"[\s\-().]", "", raw)
    if re.fullmatch(r"[6-9]\d{9}", compact):
        compact = "+91" + compact
    elif re.fullmatch(r"91[6-9]\d{9}", compact):
        compact = "+" + compact
    elif re.fullmatch(r"0[6-9]\d{9}", compact):
        compact = "+91" + compact[1:]
    try:
        parsed = phonenumbers.parse(compact, default_region)
    except phonenumbers.NumberParseException as exc:
        raise ValueError("Enter a valid mobile number.") from exc
    if not phonenumbers.is_valid_number(parsed):
        raise ValueError("Enter a valid mobile number.")
    number_type = phonenumbers.number_type(parsed)
    allowed_types = (
        phonenumbers.PhoneNumberType.MOBILE,
        phonenumbers.PhoneNumberType.FIXED_LINE_OR_MOBILE,
    )
    if number_type not in allowed_types:
        raise ValueError("Enter a valid mobile number.")
    if parsed.country_code == 91 and number_type != phonenumbers.PhoneNumberType.MOBILE:
        # Indian landlines/mobile share FIXED_LINE_OR_MOBILE in some ranges; keep both.
        pass
    return phonenumbers.format_number(parsed, phonenumbers.PhoneNumberFormat.E164)


def mask_phone(phone: str) -> str:
    if not phone or len(phone) < 4:
        return "****"
    return "*" * max(0, len(phone) - 4) + phone[-4:]


# ---------------------------------------------------------------- passwords
def validate_password_strength(
    password: Any, email: Optional[str] = None, full_name: Optional[str] = None
) -> List[str]:
    """Return a list of password problems (empty list means the password is strong)."""
    errors: List[str] = []
    if not isinstance(password, str) or not password:
        return ["Password is required."]
    if len(password) < 8:
        errors.append("Password must be at least 8 characters.")
    if len(password) > 128:
        errors.append("Password must not be longer than 128 characters.")
    if not re.search(r"[A-Za-z]", password):
        errors.append("Password must contain at least one letter.")
    if not (re.search(r"[0-9]", password) or re.search(r"[^A-Za-z0-9\s]", password)):
        errors.append("Password must contain a number or a symbol.")
    if re.search(r"\s", password):
        errors.append("Password must not contain spaces.")
    lowered = password.lower()
    if lowered in COMMON_PASSWORDS:
        errors.append("Password is too common. Choose a stronger password.")
    if email:
        local = email.split("@")[0].lower()
        if len(local) >= 4 and local in lowered:
            errors.append("Password must not contain your email name.")
    if full_name:
        parts = [p.lower() for p in full_name.split() if len(p) >= 4]
        if any(part in lowered for part in parts):
            errors.append("Password must not contain your name.")
    return errors


# --------------------------------------------------------------- username
def validate_username(value: Any) -> str:
    if not isinstance(value, str):
        raise ValueError("Username is required.")
    username = value.strip().lower()
    if not USERNAME_RE.fullmatch(username):
        raise ValueError(
            "Username must be 3-30 characters and use letters, numbers, dots, dashes or underscores."
        )
    return username


def username_candidate(full_name: str, email: str) -> str:
    base = re.sub(r"[^a-z0-9._-]", "", (email.split("@")[0] or "").lower())
    if len(base) < 3:
        base = re.sub(r"[^a-z0-9]", "", full_name.lower()) or "farmer"
    base = base[:24].strip("._-") or "farmer"
    if len(base) < 3:
        base = (base + "farmer")[:24]
    return base


# ------------------------------------------------------------- coordinates
def validate_coordinates(latitude: Any, longitude: Any) -> Tuple[float, float]:
    def _num(value: Any, label: str) -> float:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError(f"{label} must be a number.")
        number = float(value)
        if not math.isfinite(number):
            raise ValueError(f"{label} must be a finite number.")
        return number

    lat = _num(latitude, "Latitude")
    lon = _num(longitude, "Longitude")
    if not -90.0 <= lat <= 90.0:
        raise ValueError("Latitude must be between -90 and 90.")
    if not -180.0 <= lon <= 180.0:
        raise ValueError("Longitude must be between -180 and 180.")
    return round(lat, 6), round(lon, 6)


def validate_optional_coordinates(
    latitude: Any, longitude: Any
) -> Tuple[Optional[float], Optional[float]]:
    if latitude is None and longitude is None:
        return None, None
    if latitude is None or longitude is None:
        raise ValueError("Latitude and longitude must be given together.")
    return validate_coordinates(latitude, longitude)


# --------------------------------------------------------------- ObjectId
def validate_object_id(value: Any, label: str = "identifier") -> ObjectId:
    if isinstance(value, ObjectId):
        return value
    if not isinstance(value, str) or not ObjectId.is_valid(value):
        raise ValueError(f"Invalid {label}.")
    try:
        return ObjectId(value)
    except (ValueError, TypeError) as exc:
        raise ValueError(f"Invalid {label}.") from exc


def parse_object_id(value: Any) -> Optional[ObjectId]:
    if isinstance(value, ObjectId):
        return value
    if isinstance(value, str) and ObjectId.is_valid(value):
        return ObjectId(value)
    return None


# ------------------------------------------------------- unsafe keys
def assert_plain_keys(value: Any, depth: int = 0) -> None:
    """Reject ``$`` keys and dotted keys anywhere: the data store gives them a meaning."""
    if depth > 6:
        raise ValueError("Input is nested too deeply.")
    if isinstance(value, dict):
        if len(value) > 100:
            raise ValueError("Input has too many fields.")
        for key, child in value.items():
            if not isinstance(key, str):
                raise ValueError("Invalid input key.")
            if key.startswith("$") or "." in key or "\x00" in key:
                raise ValueError("Invalid input.")
            assert_plain_keys(child, depth + 1)
    elif isinstance(value, (list, tuple)):
        if len(value) > 200:
            raise ValueError("Input list is too long.")
        for child in value:
            assert_plain_keys(child, depth + 1)
    elif isinstance(value, str):
        if "\x00" in value:
            raise ValueError("Invalid input.")


# ------------------------------------------------------------------ dates
def validate_iso_date(value: Any, label: str = "Date") -> str:
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value.strip()):
        raise ValueError(f"{label} must use YYYY-MM-DD format.")
    text = value.strip()
    try:
        parsed = date.fromisoformat(text)
    except ValueError as exc:
        raise ValueError(f"{label} is not a valid date.") from exc
    return parsed.isoformat()


def parse_iso_date(value: Any, label: str = "Date") -> date:
    return date.fromisoformat(validate_iso_date(value, label))


# ------------------------------------------------------------------ files
def validate_image_upload(file_storage: Any, max_bytes: int = 2 * 1024 * 1024) -> str:
    """Validate an uploaded image by extension, size and magic bytes.

    Returns the safe extension to use when saving.
    """
    if file_storage is None or not getattr(file_storage, "filename", ""):
        raise ValueError("No file was uploaded.")
    filename = str(file_storage.filename)
    if "\x00" in filename or "/" in filename or "\\" in filename or ".." in filename:
        raise ValueError("Invalid file name.")
    if "." not in filename:
        raise ValueError("File must have an image extension.")
    extension = filename.rsplit(".", 1)[1].lower()
    if extension not in ALLOWED_IMAGE_EXTENSIONS:
        raise ValueError("Only PNG, JPEG and WEBP images are allowed.")
    if extension == "jpeg":
        extension = "jpg"

    stream = file_storage.stream
    stream.seek(0, 2)
    size = stream.tell()
    stream.seek(0)
    if size <= 0:
        raise ValueError("The uploaded file is empty.")
    if size > max_bytes:
        raise ValueError("Image is too large. Maximum size is 2 MB.")
    header = stream.read(16)
    stream.seek(0)
    if extension in ("jpg", "png"):
        signatures = IMAGE_SIGNATURES["jpeg" if extension == "jpg" else "png"]
        if not any(header.startswith(sig) for sig in signatures or ()):
            raise ValueError("File content does not match its image type.")
    elif extension == "webp":
        if not (len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP"):
            raise ValueError("File content does not match its image type.")
    file_storage.stream.seek(0)
    return extension


# ------------------------------------------------------------ error helpers
def pydantic_error_dict(exc: ValidationError) -> Dict[str, str]:
    """Turn a Pydantic ValidationError into {field: message} without echoing input."""
    out: Dict[str, str] = {}
    for error in exc.errors():
        location = ".".join(str(part) for part in error.get("loc", ())) or "_schema"
        message = str(error.get("msg", "Invalid value."))
        message = message.replace("Value error, ", "")
        out.setdefault(location, message)
    return out


def clean_string_list(
    values: Iterable[Any], allowed: Iterable[str], max_items: int = 10
) -> List[str]:
    allowed_set = set(allowed)
    out: List[str] = []
    for item in list(values)[:max_items]:
        if isinstance(item, str) and item.strip().lower() in allowed_set:
            clean = item.strip().lower()
            if clean not in out:
                out.append(clean)
    return out
