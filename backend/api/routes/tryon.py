"""
Virtual try-on routes.

The body-estimation endpoint talks to a local llama.cpp ``llama-server`` using
its OpenAI-compatible /v1 API. It requires a vision-capable model (a VLM with
its mmproj loaded). Photorealistic try-on image generation is not implemented
yet and is reported as such instead of returning a fake "processing" result.
"""

from __future__ import annotations

import io
from typing import Optional

from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from PIL import Image, ImageOps
from starlette.concurrency import run_in_threadpool

from api.llama_cpp import (
    BODY_MEASUREMENTS_SCHEMA,
    LlamaCppError,
    build_image_message,
    chat_completion,
    model_supports_vision,
    parse_measurements,
    resolve_model,
)

router = APIRouter()

MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_BYTES_CHUNK = 1024 * 1024  # Read in 1 MiB chunks for streaming validation
MAX_IMAGE_SIDE = 1024
JPEG_QUALITY = 86

MEASUREMENT_PROMPT = """You are the body-measurement estimation component of a virtual try-on application.
Analyse the provided image only to estimate approximate adult body measurements.
The image may show a person or a neutral mannequin. Estimate bust, waist and hip circumference,
height, shoulder width and chest depth in centimetres.
Use anatomically plausible values. Do not identify the person, do not infer health, and do not
give medical advice. Return JSON only, matching the provided schema."""


async def _read_image(file: UploadFile, field_name: str) -> bytes:
    if not file.filename:
        raise HTTPException(status_code=400, detail=f"{field_name} is required.")
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(
            status_code=400, detail=f"{field_name} must be an image file."
        )
    # Stream the file body to validate size without buffering entire file
    data = b""
    chunk_num = 0
    try:
        async for chunk in file.iter_bytes(chunk_size=MAX_IMAGE_BYTES_CHUNK):
            data += chunk
            chunk_num += 1
            # Check size after each chunk to reject oversized files early
            if len(data) > MAX_IMAGE_BYTES:
                # Partial read already consumed, but we have enough to reject
                break
    except Exception:
        # If streaming fails, fall back to reading all and letting content validation handle it
        data = await file.read()

    if not data:
        raise HTTPException(status_code=400, detail=f"{field_name} is empty.")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=413, detail=f"{field_name} exceeds the 10 MB limit."
        )
    return data


def _prepare_image(data: bytes) -> bytes:
    """Downscale/re-encode the photo so the VLM receives a bounded payload.

    The frontend already caps the long side at 1024 px. This mirrors that
    behaviour for direct API clients and avoids spending minutes on a
    multi-megapixel image while keeping enough resolution for body shape.
    """
    try:
        with Image.open(io.BytesIO(data)) as image:
            image = ImageOps.exif_transpose(image)
            image = image.convert("RGB")
            image.thumbnail((MAX_IMAGE_SIDE, MAX_IMAGE_SIDE), Image.Resampling.LANCZOS)
            output = io.BytesIO()
            image.save(output, format="JPEG", quality=JPEG_QUALITY, optimize=True)
    except (OSError, ValueError, Image.DecompressionBombError) as exc:
        raise HTTPException(
            status_code=400, detail="The uploaded image could not be decoded."
        ) from exc
    return output.getvalue()


@router.post("/tryon")
async def generate_virtual_tryon(
    clothing_image: UploadFile = File(...),
    person_image: UploadFile = File(...),
    request: Request = None,
):
    """
    Generate a virtual try-on image.

    Photorealistic try-on generation needs a dedicated diffusion pipeline
    (for example CatVTON). None is installed on this machine yet, so the
    endpoint returns 501 rather than pretending the job is processing.
    """
    await _read_image(clothing_image, "clothing_image")
    await _read_image(person_image, "person_image")

    raise HTTPException(
        status_code=501,
        detail=(
            "Photorealistic try-on generation is not implemented yet. "
            "No try-on image model is installed. See docs/MODEL_RECOMMENDATIONS.md. "
            "Body measurement estimation is available at /generate/tryon/estimate."
        ),
    )


@router.post("/tryon/estimate")
async def estimate_body_measurements(
    image: UploadFile = File(...),
    model: Optional[str] = None,
    request: Request = None,
):
    """
    Estimate body measurements from a single person photo.

    Returns 422 when the loaded llama.cpp model has no vision support, and
    503 when llama.cpp is unreachable. It never invents fallback measurements.
    """
    image_data = await _read_image(image, "image")
    image_data = await run_in_threadpool(_prepare_image, image_data)

    try:
        resolved_model = await run_in_threadpool(resolve_model, model)
        supports_vision = await run_in_threadpool(
            model_supports_vision, resolved_model
        )
        if not supports_vision:
            raise HTTPException(
                status_code=422,
                detail=(
                    f"The loaded llama.cpp model '{resolved_model}' is text-only. "
                    "Load a vision-language model with its mmproj file "
                    "(for example Qwen2.5-VL-7B-Instruct GGUF + mmproj) to enable "
                    "photo-based body estimation."
                ),
            )

        messages = build_image_message(
            image_data, "image/jpeg", MEASUREMENT_PROMPT
        )
        content = await run_in_threadpool(
            chat_completion,
            model=resolved_model,
            messages=messages,
            max_tokens=400,
            temperature=0.1,
            schema=BODY_MEASUREMENTS_SCHEMA,
        )
        measurements = parse_measurements(content)
    except LlamaCppError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    return {
        "status": "success",
        "measurements": measurements,
        "image": image.filename,
        "model": resolved_model,
    }
