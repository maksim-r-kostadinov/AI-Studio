from fastapi import FastAPI, APIRouter, UploadFile, HTTPException
import shutil
import os
import asyncio

# Import routes
from api.routes.upload import router as upload_router
from api.routes.tryon import router as tryon_router
from api.routes.avatar import router as avatar_router

app = FastAPI(title="AI Studio API", version="1.0.0")

api_router = APIRouter()
api_router.include_router(upload_router, prefix="/api/upload", tags=["Upload"])
api_router.include_router(tryon_router, prefix="/api/generate", tags=["Generation"])
api_router.include_router(avatar_router, prefix="/api/avatar", tags=["Avatar"])


@app.get("/")
async def root():
    return {
        "application": "AI Studio",
        "status": "running",
        "version": "1.0.0"
    }


@app.get("/health")
async def health():
    """Health check endpoint"""
    return {"status": "healthy", "service": "ai-studio"}


# Include API router with base path
app.include_router(api_router, prefix="/api")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
