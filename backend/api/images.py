"""Image format validation and metadata-stripping re-encoding."""

from __future__ import annotations

import io
from pathlib import Path

from PIL import Image, ImageOps, ImageSequence, UnidentifiedImageError
from fastapi import HTTPException

ALLOWED_IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}

EXPECTED_FORMATS = {
    "image/jpeg": "JPEG",
    "image/png": "PNG",
    "image/webp": "WEBP",
    "image/gif": "GIF",
}

_ANIMATED_FORMATS = {"GIF", "PNG", "WEBP"}


def sanitize_image(path: Path, content_type: str) -> bytes:
    """Validate and re-encode an image, dropping EXIF and other metadata."""
    expected = EXPECTED_FORMATS.get(content_type)
    if expected is None:
        raise HTTPException(
            status_code=400,
            detail="Only JPEG, PNG, WebP, or GIF images are allowed.",
        )

    output = io.BytesIO()
    try:
        with Image.open(path) as image:
            if image.format != expected:
                raise ValueError(f"expected {expected}, got {image.format}")
            image.load()

            if getattr(image, "is_animated", False) and expected in _ANIMATED_FORMATS:
                frames = []
                durations = []
                for frame in ImageSequence.Iterator(image):
                    frame.load()
                    copy = frame.copy()
                    # GIF comments/extensions are metadata; never copy them.
                    copy.info.pop("comment", None)
                    copy.info.pop("extension", None)
                    frames.append(copy)
                    durations.append(
                        frame.info.get("duration", image.info.get("duration", 100))
                    )
                save_options = {
                    "format": expected,
                    "save_all": True,
                    "append_images": frames[1:],
                    "duration": durations,
                    "loop": image.info.get("loop", 0),
                }
                if expected == "GIF":
                    save_options["comment"] = b""
                frames[0].save(output, **save_options)
            else:
                image = ImageOps.exif_transpose(image)
                if expected == "JPEG":
                    image.convert("RGB").save(
                        output,
                        format="JPEG",
                        quality=90,
                        optimize=True,
                        progressive=True,
                    )
                elif expected == "PNG":
                    image.save(output, format="PNG", optimize=True)
                elif expected == "WEBP":
                    image.save(output, format="WEBP", quality=90, method=4)
                elif expected == "GIF":
                    gif_image = image.convert("P")
                    gif_image.info.pop("comment", None)
                    gif_image.info.pop("extension", None)
                    gif_image.save(
                        output, format="GIF", optimize=True, comment=b""
                    )
    except (
        UnidentifiedImageError,
        OSError,
        ValueError,
        Image.DecompressionBombError,
    ) as exc:
        raise HTTPException(
            status_code=400,
            detail="The uploaded file is not a valid image of the declared type.",
        ) from exc

    return output.getvalue()
