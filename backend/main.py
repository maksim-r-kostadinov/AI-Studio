"""
AI Studio Backend Server

Handles:
- Account registration, login, and session authentication
- User-scoped image uploads and storage (R2 or local fallback)
- Persistent avatar metadata and procedural mesh placeholders
- Body-measurement estimation via a local llama.cpp server
- Health checks and CORS middleware
"""

import logging
import os

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from api.auth import get_current_user
from api.db import get_db, init_db
from api.models import Avatar as AvatarRecord
from api.models import AvatarAsset as AvatarAssetRecord
from api.models import Upload as UploadRecord
from api.models import User
from api.routes.auth import router as auth_router
from api.routes.avatar import _avatar_asset_path
from api.routes.avatar import router as avatar_router
from api.routes.tryon import router as tryon_router
from api.routes.upload import (
    UPLOAD_DIR,
    resolve_upload_path,
    router as upload_router,
)
from api.storage import get_object
from api.llama_cpp import (
    BASE_URL as LLAMA_CPP_BASE_URL,
    MODEL_OVERRIDE as LLAMA_CPP_MODEL_OVERRIDE,
    LlamaCppError,
    get_props,
    list_models,
)

logger = logging.getLogger(__name__)

app = FastAPI(
    title="AI Studio API",
    version="1.2.0",
    description="Backend server for virtual try-on, avatars, and uploads",
)


@app.exception_handler(RequestValidationError)
async def _validation_error_handler(
    _request: Request, exc: RequestValidationError
) -> JSONResponse:
    """Return validation details without echoing submitted passwords."""
    errors = exc.errors()
    for error in errors:
        if error.get("loc", ())[-1:] == ("password",):
            error.pop("input", None)
            error.pop("ctx", None)
    return JSONResponse(
        status_code=422,
        content={"detail": jsonable_encoder(errors)},
    )

# Local development origins. Override with a comma-separated ALLOWED_ORIGINS
# list when the frontend is served from another host.
_allowed_origins = [
    origin.strip()
    for origin in os.getenv(
        "ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_origin_regex=r"^http://(localhost|127\.0\.0\.1):\d+$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

api_router = APIRouter()
api_router.include_router(auth_router, prefix="/auth", tags=["Auth"])
api_router.include_router(upload_router, prefix="/upload", tags=["Upload"])
api_router.include_router(tryon_router, prefix="/generate", tags=["Generation"])
api_router.include_router(avatar_router, prefix="/avatar", tags=["Avatar"])
app.include_router(api_router)

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
init_db()

_PRIVATE_FILE_HEADERS = {
    "Cache-Control": "private, max-age=300",
    "X-Content-Type-Options": "nosniff",
}


def _iter_stored_object(body, chunk_size: int = 64 * 1024):
    """Stream an R2 body and always release its underlying connection."""
    try:
        while True:
            chunk = body.read(chunk_size)
            if not chunk:
                break
            yield chunk
    finally:
        close = getattr(body, "close", None)
        if close is not None:
            close()


@app.get("/")
async def root():
    return {
        "application": "AI Studio Backend",
        "status": "running",
        "version": "1.2.0",
        "endpoints": [
            "/health",
            "/health/llama-cpp",
            "/auth/register",
            "/auth/login",
            "/auth/logout",
            "/auth/me",
            "/upload/image",
            "/generate/tryon",
            "/generate/tryon/estimate",
            "/avatar/create",
            "/avatar",
            "/uploads/{filename}",
        ],
    }


@app.get("/health")
async def health():
    """Basic liveness check; does not depend on llama.cpp."""
    return {"status": "healthy", "service": "ai-studio-backend"}


@app.get("/health/llama-cpp")
async def health_llama_cpp():
    """Report the local llama.cpp server state and loaded models."""
    try:
        models = await run_in_threadpool(list_models)
        props = await run_in_threadpool(get_props)
    except LlamaCppError as exc:
        return JSONResponse(
            status_code=503,
            content={
                "status": "unavailable",
                "service": "llama-cpp",
                "url": LLAMA_CPP_BASE_URL,
                "error": str(exc),
            },
        )

    modalities = props.get("modalities") or {}
    return {
        "status": "healthy",
        "service": "llama-cpp",
        "url": LLAMA_CPP_BASE_URL,
        "build": props.get("build_info"),
        "model_override": LLAMA_CPP_MODEL_OVERRIDE or None,
        "vision": modalities.get("vision") is True,
        "available_models": [
            model.get("id") for model in models if isinstance(model.get("id"), str)
        ],
    }


@app.get("/uploads/{filename:path}")
async def serve_upload(
    filename: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Serve an uploaded image or avatar asset owned by the signed-in user."""
    normalized = filename.replace("\\", "/").strip("/")
    if not normalized:
        raise HTTPException(status_code=404, detail="File not found")

    if normalized.startswith("avatars/"):
        asset_name = normalized[len("avatars/") :]
        if not asset_name or "/" in asset_name:
            raise HTTPException(status_code=404, detail="File not found")
        asset = db.scalar(
            select(AvatarAssetRecord)
            .join(AvatarRecord, AvatarAssetRecord.avatar_id == AvatarRecord.id)
            .where(
                AvatarAssetRecord.filename == asset_name,
                AvatarRecord.user_id == user.id,
            )
        )
        if asset is None:
            raise HTTPException(status_code=404, detail="File not found")
        asset_path = _avatar_asset_path(asset_name)
        if asset_path is None or not asset_path.is_file():
            raise HTTPException(status_code=404, detail="File not found")
        return FileResponse(
            asset_path,
            media_type=asset.mime_type,
            headers=_PRIVATE_FILE_HEADERS,
        )

    if "/" in normalized:
        raise HTTPException(status_code=404, detail="File not found")

    record = db.scalar(
        select(UploadRecord).where(
            UploadRecord.filename == normalized,
            UploadRecord.user_id == user.id,
        )
    )
    if record is None:
        raise HTTPException(status_code=404, detail="File not found")

    if record.storage == "r2":
        body, content_type = await run_in_threadpool(get_object, normalized)
        return StreamingResponse(
            _iter_stored_object(body),
            media_type=record.content_type or content_type,
            headers=_PRIVATE_FILE_HEADERS,
        )

    file_path = resolve_upload_path(normalized)
    if file_path is None or not file_path.is_file():
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(
        file_path,
        media_type=record.content_type,
        headers=_PRIVATE_FILE_HEADERS,
    )


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", 8000))
    uvicorn.run("main:app", host="127.0.0.1", port=port, reload=False)
