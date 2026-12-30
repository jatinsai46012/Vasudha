"""AI model access for soil image scanning, Kisan Bot chat and report analysis.

Groq is the primary provider when GROQ_API_KEY is set (GROQ_MODEL for chat and
reports, GROQ_VISION_MODEL for images). Google AI Studio (Gemini) is the
fallback when GOOGLE_API_KEY is set and GROQ_API_KEY is empty. Keys are read
from the environment (never hardcoded, never logged).

When no key is set, ai_configured() returns False. Callers then turn image
scanning off and Kisan Bot answers from built-in rules only.
"""
from __future__ import annotations

import base64
import json
import logging
import re
from typing import Any, Dict, List, Optional
from urllib.parse import quote

import requests

logger = logging.getLogger("bhoomi.ai")

GEMINI_API_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
DEFAULT_MODEL = "gemini-3.5-flash"
GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"
DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b"
DEFAULT_GROQ_VISION_MODEL = "qwen/qwen3.8-27b"


class AIServiceError(RuntimeError):
    """Raised when the AI model is not configured, unreachable or unreadable."""

    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.status = status


def provider(settings: Any) -> str:
    """Return the active AI provider: "groq", "gemini" or "" when none is set."""
    if str(getattr(settings, "groq_api_key", "") or "").strip():
        return "groq"
    if str(getattr(settings, "google_api_key", "") or "").strip():
        return "gemini"
    return ""


def provider_label(settings: Any) -> str:
    return {"groq": "Groq", "gemini": "Gemini"}.get(provider(settings), "")


def ai_configured(settings: Any) -> bool:
    return bool(provider(settings))


def model_name(settings: Any, kind: str = "chat") -> str:
    if provider(settings) == "groq":
        if kind == "vision":
            return str(getattr(settings, "groq_vision_model", "") or "").strip() or DEFAULT_GROQ_VISION_MODEL
        return str(getattr(settings, "groq_model", "") or "").strip() or DEFAULT_GROQ_MODEL
    return str(getattr(settings, "gemini_model", "") or "").strip() or DEFAULT_MODEL


def _extract_text(payload: Any) -> str:
    """Join the answer text parts. Thinking parts (thought=true) are skipped."""
    if not isinstance(payload, dict):
        return ""
    candidates = payload.get("candidates")
    if not isinstance(candidates, list) or not candidates:
        return ""
    content = candidates[0].get("content") if isinstance(candidates[0], dict) else None
    parts = content.get("parts") if isinstance(content, dict) else None
    if not isinstance(parts, list):
        return ""
    chunks: List[str] = []
    for part in parts:
        if not isinstance(part, dict):
            continue
        if part.get("thought") is True:
            continue
        text = part.get("text")
        if isinstance(text, str) and text.strip():
            chunks.append(text)
    return "\n".join(chunks).strip()


def generate_content(
    settings: Any,
    *,
    contents: List[Dict[str, Any]],
    system_instruction: Optional[str] = None,
    temperature: float = 0.3,
    max_output_tokens: int = 4096,
    timeout: Optional[float] = None,
) -> str:
    """Ask the active AI model (Groq or Gemini) and return the answer text."""
    if provider(settings) == "groq":
        messages = _groq_messages(contents, system_instruction)
        return _groq_chat(
            settings,
            messages,
            model=model_name(settings, "chat"),
            temperature=temperature,
            max_output_tokens=max_output_tokens,
            timeout=timeout,
        )
    body: Dict[str, Any] = {
        "contents": contents,
        "generationConfig": {
            "temperature": temperature,
            "maxOutputTokens": int(max_output_tokens),
        },
    }
    if system_instruction:
        body["system_instruction"] = {"parts": [{"text": system_instruction}]}
    return _generate_raw(settings, body, timeout=timeout)


def parse_json_object(text: str) -> Dict[str, Any]:
    """Parse a JSON object from model text, tolerating code fences or extra words."""
    raw = str(text or "").strip()
    if raw.startswith("```"):
        raw = re.sub(r"^```[a-zA-Z]*\s*", "", raw)
        raw = re.sub(r"\s*```$", "", raw).strip()
    try:
        value = json.loads(raw)
        if isinstance(value, dict):
            return value
    except ValueError:
        pass
    start = raw.find("{")
    end = raw.rfind("}")
    if start != -1 and end > start:
        try:
            value = json.loads(raw[start : end + 1])
            if isinstance(value, dict):
                return value
        except ValueError:
            pass
    raise AIServiceError("The AI model returned an unreadable answer. Try again.", status=502)


def generate_json(
    settings: Any,
    *,
    prompt: str,
    system_instruction: Optional[str] = None,
    image_bytes: Optional[bytes] = None,
    mime_type: Optional[str] = None,
    temperature: float = 0.1,
    max_output_tokens: int = 4096,
) -> Dict[str, Any]:
    """Ask the active AI model for a JSON object, optionally with one image."""
    if provider(settings) == "groq":
        content: Any = prompt
        model = model_name(settings, "chat")
        if image_bytes:
            data_url = "data:{};base64,{}".format(
                mime_type or "image/jpeg", base64.b64encode(image_bytes).decode("ascii")
            )
            content = [
                {"type": "text", "text": prompt},
                {"type": "image_url", "image_url": {"url": data_url}},
            ]
            model = model_name(settings, "vision")
        messages: List[Dict[str, Any]] = []
        if system_instruction:
            messages.append({"role": "system", "content": system_instruction})
        messages.append({"role": "user", "content": content})
        text = _groq_chat(
            settings,
            messages,
            model=model,
            temperature=temperature,
            max_output_tokens=max_output_tokens,
        )
        return parse_json_object(text)
    parts: List[Dict[str, Any]] = [{"text": prompt}]
    if image_bytes:
        parts.append(
            {
                "inline_data": {
                    "mime_type": mime_type or "image/jpeg",
                    "data": base64.b64encode(image_bytes).decode("ascii"),
                }
            }
        )
    contents = [{"role": "user", "parts": parts}]
    body: Dict[str, Any] = {
        "contents": contents,
        "generationConfig": {
            "temperature": temperature,
            "maxOutputTokens": int(max_output_tokens),
            "responseMimeType": "application/json",
        },
    }
    if system_instruction:
        body["system_instruction"] = {"parts": [{"text": system_instruction}]}

    text = _generate_raw(settings, body)
    return parse_json_object(text)


def _generate_raw(settings: Any, body: Dict[str, Any], timeout: Optional[float] = None) -> str:
    """Send a prepared request body and return the text answer."""
    if not ai_configured(settings):
        raise AIServiceError(
            "AI model is not configured. Add GOOGLE_API_KEY to bhoomi-backend/.env and restart the server.",
            status=503,
        )
    key = str(settings.google_api_key).strip()
    model = model_name(settings)
    url = GEMINI_API_URL.format(model=quote(model, safe=".-_"))
    wait = float(timeout if timeout is not None else getattr(settings, "ai_timeout_seconds", 45.0) or 45.0)
    headers = {"x-goog-api-key": key, "Content-Type": "application/json", "Accept": "application/json"}
    try:
        response = requests.post(url, headers=headers, json=body, timeout=wait)
    except requests.RequestException as exc:
        logger.warning("Gemini request failed: %s", type(exc).__name__)
        raise AIServiceError(
            "The AI model is not reachable right now. Check the internet connection and try again.",
            status=503,
        ) from exc

    if response.status_code == 429:
        raise AIServiceError("The AI model is busy right now. Wait a minute and try again.", status=503)
    if response.status_code in (400, 401, 403, 404):
        # Never log the key or the full upstream body.
        logger.warning("Gemini rejected the request with HTTP %s.", response.status_code)
        raise AIServiceError(
            "The AI model rejected the request. Check GOOGLE_API_KEY and GEMINI_MODEL in bhoomi-backend/.env.",
            status=502,
        )
    if response.status_code >= 500:
        logger.warning("Gemini is unavailable with HTTP %s.", response.status_code)
        raise AIServiceError("The AI model is not available right now. Try again.", status=503)
    if not response.ok:
        logger.warning("Gemini returned HTTP %s.", response.status_code)
        raise AIServiceError("The AI model could not answer right now. Try again.", status=502)

    try:
        data = response.json()
    except ValueError as exc:
        raise AIServiceError("The AI model returned an unreadable answer. Try again.", status=502) from exc
    text = _extract_text(data)
    if not text:
        raise AIServiceError("The AI model returned an empty answer. Try again.", status=502)
    return text


# ----------------------------------------------------------------------- Groq
def _groq_messages(contents: List[Dict[str, Any]], system_instruction: Optional[str] = None) -> List[Dict[str, Any]]:
    """Convert Gemini-style contents into OpenAI/Groq chat messages."""
    messages: List[Dict[str, Any]] = []
    if system_instruction:
        messages.append({"role": "system", "content": system_instruction})
    for item in contents or []:
        if not isinstance(item, dict):
            continue
        role = "assistant" if item.get("role") in ("model", "assistant") else "user"
        parts = item.get("parts") or []
        texts: List[str] = []
        for piece in parts:
            if isinstance(piece, dict) and isinstance(piece.get("text"), str) and piece["text"]:
                texts.append(piece["text"])
        text = "\n".join(texts)
        if text:
            messages.append({"role": role, "content": text})
    if not messages or all(m["role"] == "system" for m in messages):
        messages.append({"role": "user", "content": ""})
    return messages


def _groq_chat(
    settings: Any,
    messages: List[Dict[str, Any]],
    *,
    model: str,
    temperature: float = 0.3,
    max_output_tokens: int = 4096,
    timeout: Optional[float] = None,
) -> str:
    """Call Groq's OpenAI-compatible chat completions endpoint and return text."""
    key = str(getattr(settings, "groq_api_key", "") or "").strip()
    if not key:
        raise AIServiceError(
            "AI model is not configured. Add GROQ_API_KEY to bhoomi-backend/.env and restart the server.",
            status=503,
        )
    wait = float(timeout if timeout is not None else getattr(settings, "ai_timeout_seconds", 45.0) or 45.0)
    headers = {
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    body = {
        "model": model or DEFAULT_GROQ_MODEL,
        "messages": messages,
        "temperature": float(temperature),
        "max_tokens": int(max_output_tokens),
    }
    try:
        response = requests.post(GROQ_API_URL, headers=headers, json=body, timeout=wait)
    except requests.RequestException as exc:
        logger.warning("Groq request failed: %s", type(exc).__name__)
        raise AIServiceError(
            "The AI model is not reachable right now. Check the internet connection and try again.",
            status=503,
        ) from exc
    if response.status_code == 429:
        raise AIServiceError("The AI model is busy right now. Wait a minute and try again.", status=503)
    if response.status_code in (400, 401, 403, 404):
        # Never log the key or the full upstream body.
        logger.warning("Groq rejected the request with HTTP %s.", response.status_code)
        raise AIServiceError(
            "The AI model rejected the request. Check GROQ_API_KEY, GROQ_MODEL and GROQ_VISION_MODEL in bhoomi-backend/.env.",
            status=502,
        )
    if response.status_code >= 500:
        logger.warning("Groq is unavailable with HTTP %s.", response.status_code)
        raise AIServiceError("The AI model is not available right now. Try again.", status=503)
    if not response.ok:
        logger.warning("Groq returned HTTP %s.", response.status_code)
        raise AIServiceError("The AI model could not answer right now. Try again.", status=502)
    try:
        data = response.json()
    except ValueError as exc:
        raise AIServiceError("The AI model returned an unreadable answer. Try again.", status=502) from exc
    choices = data.get("choices") if isinstance(data, dict) else None
    message = choices[0].get("message") if isinstance(choices, list) and choices and isinstance(choices[0], dict) else None
    text = str((message or {}).get("content") or "").strip()
    if not text:
        raise AIServiceError("The AI model returned an empty answer. Try again.", status=502)
    return text


# --------------------------------------------------------------------- prompts
SOIL_REPORT_PROMPT = """You are reading an image sent by a farmer in Andhra Pradesh, India. It should be a Soil Health Card or a soil test report.

Task 1: Decide if the image is a soil report or soil health card. Set is_soil_report to true only then. If it is a photo of soil, a plant, a receipt or any other image, set is_soil_report to false and set every reading to null.

Task 2: Read the values printed in the image. Extract only what is clearly readable. Never guess, average or invent a value. If a value is not readable, use null.

Return only one JSON object with this exact shape:
{
  "is_soil_report": true,
  "soil_type": "one of: Deltaic Alluvial, Coastal Sandy Saline, Black Cotton (Regur), Red Sandy Loam, Red Loamy, Lateritic Red, Mixed Red & Black (Dubba); or empty string if not printed",
  "readings": {
    "ph": number or null,
    "ec": number or null,
    "organic_carbon": number or null,
    "nitrogen": number or null,
    "phosphorus": number or null,
    "potassium": number or null,
    "zinc": number or null,
    "iron": number or null,
    "moisture": number or null,
    "temperature": number or null
  },
  "summary": "one or two simple sentences about what the report shows",
  "confidence": "high, medium or low"
}

Units to use:
- ph: pH value as printed.
- ec: dS/m. If the report prints microSiemens per cm (uS/cm), divide by 1000.
- organic_carbon: percent. If printed in g/kg, divide by 10.
- nitrogen, phosphorus, potassium: available N, P and K as printed (kg/ha or ppm; do not convert).
- zinc and iron: as printed (ppm or kg/ha; do not convert).
- moisture: percent if printed.
- temperature: degrees Celsius if printed.

Use a plain number without units or text. Do not copy the farmer's name, address or other personal details into the summary."""

SOIL_PHOTO_PROMPT = """You are looking at a photo of soil sent by a farmer in Andhra Pradesh, India.

If the image does not show soil (for example it is a document, soil report, plant or person), set is_soil_photo to false and leave the other fields empty or "unsure".

A photo can only show visible appearance. It cannot measure pH, nitrogen, phosphorus, potassium or other lab values. Never give lab numbers and never pretend to have test results.

Return only one JSON object with this exact shape:
{
  "is_soil_photo": true,
  "soil_type": "best match from: Deltaic Alluvial, Coastal Sandy Saline, Black Cotton (Regur), Red Sandy Loam, Red Loamy, Lateritic Red, Mixed Red & Black (Dubba); or empty string if unsure",
  "colour": "short description of soil colour",
  "texture": "short description of visible texture (sandy, crumbly, clayey, stony...)",
  "moisture_appearance": "dry, slightly moist, wet, or unsure",
  "organic_matter_appearance": "what dark colour or crop residue suggests, or unsure",
  "observations": ["2 to 5 short simple observations"],
  "summary": "2 or 3 simple sentences on what this soil looks like and what it means for the farmer, with simple steps to improve it",
  "confidence": "high, medium or low"
}"""

SOIL_READER_SYSTEM = (
    "You read soil reports and soil photos for farmers in Andhra Pradesh, India. "
    "Report only what is clearly visible in the image. Never invent numbers."
)


def read_soil_report(settings: Any, image_bytes: bytes, mime_type: str) -> Dict[str, Any]:
    """Read a soil report / health card image and return the raw JSON object."""
    return generate_json(
        settings,
        prompt=SOIL_REPORT_PROMPT,
        system_instruction=SOIL_READER_SYSTEM,
        image_bytes=image_bytes,
        mime_type=mime_type,
        temperature=0.0,
        max_output_tokens=4096,
    )


def analyze_soil_photo(settings: Any, image_bytes: bytes, mime_type: str) -> Dict[str, Any]:
    """Look at a soil photo and return qualitative observations (no lab values)."""
    return generate_json(
        settings,
        prompt=SOIL_PHOTO_PROMPT,
        system_instruction=SOIL_READER_SYSTEM,
        image_bytes=image_bytes,
        mime_type=mime_type,
        temperature=0.1,
        max_output_tokens=2048,
    )


# ------------------------------------------------------------ report analysis
REPORT_SYSTEM = (
    "You write short, clear field report notes for farmers in Andhra Pradesh, India. "
    "Use only the data given. Never invent soil test values, prices, yields or lab results. "
    "If a value is missing, do not guess. Keep the language simple and practical."
)


def analyze_report(settings: Any, report_type: str, data: Dict[str, Any]) -> Dict[str, Any]:
    """Ask the active AI model for a short analysis of a generated report."""
    payload = json.dumps(data or {}, ensure_ascii=False, default=str)
    if len(payload) > 14000:
        payload = payload[:14000] + " ..."
    kind = str(report_type or "field").replace("_", " ")
    prompt = (
        f"Write the analysis for this VASUDHA {kind} report.\n\n"
        "Use only the report data below. Give 2 to 4 simple sentences that explain what the data shows. "
        "Add 2 to 4 short action steps for the farmer. Add 0 to 3 short points to watch.\n\n"
        "Return only one JSON object with this exact shape:\n"
        '{"summary": "2 to 4 simple sentences", "actions": ["short action step"], "watch": ["short risk point"]}\n\n'
        "Report data (JSON):\n" + payload
    )
    result = generate_json(
        settings,
        prompt=prompt,
        system_instruction=REPORT_SYSTEM,
        temperature=0.2,
        max_output_tokens=1024,
    )
    summary = str(result.get("summary") or "").strip()
    if not summary:
        raise AIServiceError("The AI model returned an empty analysis. Try again.", status=502)
    actions = [str(item).strip()[:300] for item in (result.get("actions") or []) if str(item).strip()]
    watch = [str(item).strip()[:300] for item in (result.get("watch") or []) if str(item).strip()]
    return {
        "provider": provider(settings),
        "model": model_name(settings, "chat"),
        "summary": summary[:1200],
        "actions": actions[:5],
        "watch": watch[:5],
    }
