"""
AI Studio Backend Server

Handles:
- Image upload and storage (R2 or local fallback)
- Body-measurement estimation via a local llama.cpp server
- Avatar metadata / procedural mesh placeholders
- Health checks and CORS middleware
"""

import os

from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from starlette.concurrency import run_in_threadpool

from api.routes.upload import (
    UPLOAD_DIR,
    resolve_upload_path,
    router as upload_router,
)
from api.routes.tryon import router as tryon_router
from api.routes.avatar import router as avatar_router
from api.llama_cpp import (
    BASE_URL as LLAMA_CPP_BASE_URL,
    MODEL_OVERRIDE as LLAMA_CPP_MODEL_OVERRIDE,
    LlamaCppError,
    get_props,
    list_models,
)

app = FastAPI(
    title="AI Studio API",
    version="1.1.0",
    description="Backend server for virtual try-on and avatar management",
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
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

api_router = APIRouter()
api_router.include_router(upload_router, prefix="/upload", tags=["Upload"])
api_router.include_router(tryon_router, prefix="/generate", tags=["Generation"])
api_router.include_router(avatar_router, prefix="/avatar", tags=["Avatar"])
app.include_router(api_router)

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


@app.get("/")
async def root():
    return {
        "application": "AI Studio Backend",
        "status": "running",
        "version": "1.1.0",
        "endpoints": [
            "/health",
            "/health/llama-cpp",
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
async def serve_upload(filename: str):
    """Serve an uploaded file from the local upload directory."""
    candidate = resolve_upload_path(filename)
    if candidate is None or not candidate.is_file():
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(candidate, headers={"X-Content-Type-Options": "nosniff"})


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", 8000))
    uvicorn.run("main:app", host="127.0.0.1", port=port, reload=False)
