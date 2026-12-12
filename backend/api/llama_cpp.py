"""Small llama.cpp OpenAI-compatible API client shared by the FastAPI routes.

The backend never loads model weights itself; it talks to a local
``llama-server`` instance over HTTP. Keeping this in one module avoids the
divergent endpoint/model defaults that existed in ``main.py`` and
``api/routes/tryon.py``.
"""

from __future__ import annotations

import os
from typing import Any, Optional

import requests

DEFAULT_BASE_URL = "http://127.0.0.1:8080"


def _normalise_base_url(value: str) -> str:
    base = value.strip().rstrip("/")
    if base.endswith("/v1"):
        base = base[:-3]
    return base


BASE_URL = _normalise_base_url(os.getenv("LLAMA_CPP_BASE_URL", DEFAULT_BASE_URL))
MODEL_OVERRIDE = os.getenv("LLAMA_CPP_MODEL", "").strip()
DEFAULT_TIMEOUT = float(os.getenv("LLAMA_CPP_TIMEOUT", "120"))

# Bounds keep a malformed model response from reaching the avatar/UI layer.
MEASUREMENT_BOUNDS = {
    "bust": (50.0, 180.0),
    "waist": (40.0, 180.0),
    "hips": (50.0, 190.0),
    "height": (120.0, 230.0),
    "shoulderWidth": (25.0, 70.0),
    "chestDepth": (10.0, 50.0),
}

BODY_MEASUREMENTS_SCHEMA = {
    "type": "object",
    "properties": {
        "bust": {"type": "number", "minimum": 50, "maximum": 180},
        "waist": {"type": "number", "minimum": 40, "maximum": 180},
        "hips": {"type": "number", "minimum": 50, "maximum": 190},
        "height": {"type": "number", "minimum": 120, "maximum": 230},
        "shoulderWidth": {"type": "number", "minimum": 25, "maximum": 70},
        "chestDepth": {"type": "number", "minimum": 10, "maximum": 50},
    },
    "required": ["bust", "waist", "hips", "height", "shoulderWidth", "chestDepth"],
    "additionalProperties": False,
}


class LlamaCppError(RuntimeError):
    """Raised when llama.cpp is unreachable or returns an invalid response."""

    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


def _url(path: str) -> str:
    return f"{BASE_URL}{path}"


def _get_json(path: str, timeout: float = 5.0) -> dict:
    try:
        response = requests.get(_url(path), timeout=timeout)
    except requests.RequestException as exc:
        raise LlamaCppError(
            f"Cannot reach llama.cpp at {BASE_URL}: {exc}", status_code=503
        ) from exc
    if response.status_code != 200:
        raise LlamaCppError(
            f"llama.cpp returned HTTP {response.status_code} for {path}.",
            status_code=502,
        )
    try:
        payload = response.json()
    except ValueError as exc:
        raise LlamaCppError(
            f"llama.cpp returned non-JSON for {path}.", status_code=502
        ) from exc
    if not isinstance(payload, dict):
        raise LlamaCppError(
            f"llama.cpp returned an unexpected payload for {path}.", status_code=502
        )
    return payload


def list_models(timeout: float = 5.0) -> list[dict]:
    payload = _get_json("/v1/models", timeout=timeout)
    models = payload.get("data", [])
    return [model for model in models if isinstance(model, dict)] if isinstance(models, list) else []


def get_props(timeout: float = 5.0) -> dict:
    return _get_json("/props", timeout=timeout)


def resolve_model(preferred: Optional[str] = None) -> str:
    """Return a model id that the running server actually exposes."""
    chosen = (preferred or MODEL_OVERRIDE).strip()
    models = list_models()
    ids = [model.get("id") for model in models if isinstance(model.get("id"), str)]

    if chosen:
        if chosen in ids:
            return chosen
        available = ", ".join(ids) if ids else "none"
        raise LlamaCppError(
            f"Model '{chosen}' is not loaded in llama.cpp. Available: {available}.",
            status_code=400,
        )
    if not ids:
        raise LlamaCppError(
            "llama.cpp is running but no model is loaded.", status_code=503
        )
    return ids[0]


def model_supports_vision(model_id: str) -> bool:
    """Detect vision support from /v1/models metadata, then /props modalities."""
    try:
        for model in list_models():
            if model.get("id") != model_id:
                continue
            meta = model.get("meta") or {}
            architecture = meta.get("architecture") or {}
            modalities = architecture.get("input_modalities") or []
            if any(modality in ("image", "vision") for modality in modalities):
                return True
    except LlamaCppError:
        return False

    try:
        props = get_props()
    except LlamaCppError:
        return False
    modalities = props.get("modalities") or {}
    return bool(
        modalities.get("vision") is True
        and props.get("model_alias") in (None, "", model_id)
    )


def chat_completion(
    *,
    model: str,
    messages: list[dict[str, Any]],
    max_tokens: int,
    temperature: float = 0.1,
    schema: Optional[dict] = None,
    timeout: float = DEFAULT_TIMEOUT,
) -> str:
    """Call /v1/chat/completions and return the assistant text content."""
    payload: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": temperature,
        "stream": False,
    }
    if schema is not None:
        payload["response_format"] = {
            "type": "json_schema",
            "json_schema": {"name": "body_measurements", "schema": schema},
        }

    try:
        response = requests.post(
            _url("/v1/chat/completions"), json=payload, timeout=timeout
        )
    except requests.RequestException as exc:
        raise LlamaCppError(
            f"Cannot reach llama.cpp at {BASE_URL}: {exc}", status_code=503
        ) from exc

    if response.status_code != 200:
        detail = response.text[:500]
        raise LlamaCppError(
            f"llama.cpp returned HTTP {response.status_code}: {detail}",
            status_code=502,
        )

    try:
        data = response.json()
    except ValueError as exc:
        raise LlamaCppError("llama.cpp returned non-JSON.", status_code=502) from exc

    error = data.get("error")
    if error:
        message = error if isinstance(error, str) else error.get("message", str(error))
        raise LlamaCppError(f"llama.cpp: {message}", status_code=502)

    try:
        content = data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise LlamaCppError("llama.cpp returned no message content.", status_code=502) from exc

    if not isinstance(content, str) or not content.strip():
        raise LlamaCppError("llama.cpp returned an empty response.", status_code=502)
    return content


def parse_measurements(content: str) -> dict[str, float]:
    """Validate the model's JSON against the measurement bounds."""
    import json

    text = content.strip()
    if text.startswith("```"):
        text = text.strip("`")
        if text.lower().startswith("json"):
            text = text[4:]
    try:
        payload = json.loads(text)
    except ValueError as exc:
        raise LlamaCppError(
            f"Model response is not valid JSON: {content[:300]}", status_code=502
        ) from exc
    if not isinstance(payload, dict):
        raise LlamaCppError("Model response is not a JSON object.", status_code=502)

    result: dict[str, float] = {}
    for key, (lower, upper) in MEASUREMENT_BOUNDS.items():
        value = payload.get(key)
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise LlamaCppError(
                f"Model response is missing a numeric '{key}' value.", status_code=502
            )
        if not lower <= float(value) <= upper:
            raise LlamaCppError(
                f"Model response '{key}'={value} is outside {lower}–{upper}.",
                status_code=502,
            )
        result[key] = round(float(value), 1)
    return result


def build_image_message(image_bytes: bytes, mime_type: str, prompt: str) -> list[dict]:
    """Build an OpenAI-compatible multimodal message with a base64 data URI."""
    import base64

    encoded = base64.b64encode(image_bytes).decode("ascii")
    return [
        {"role": "system", "content": prompt},
        {
            "role": "user",
            "content": [
                {
                    "type": "text",
                    "text": "Estimate the body measurements from this image and return only JSON.",
                },
                {
                    "type": "image_url",
                    "image_url": {"url": f"data:{mime_type};base64,{encoded}"},
                },
            ],
        },
    ]
