from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
import os

router = APIRouter()


class AvatarMeasurements(BaseModel):
    bust: float
    waist: float
    hips: float
    height: float
    shoulderWidth: float
    chestDepth: float


@router.post("/avatar/create")
async def create_avatar(measurements: AvatarMeasurements):
    """Create a 3D avatar from body measurements"""
    
    return {
        "status": "created",
        "avatarId": f"avatar_{os.urandom(8).hex()}",
        "measurements": measurements.dict(),
        "requiresUpload": True
    }


@router.put("/avatar/{avatar_id}/upload")
async def upload_avatar_assets(avatar_id: str, file_path: str = "/uploads/avatar_mesh.obj"):
    """Upload 3D assets to avatar"""
    
    return {
        "avatarId": avatar_id,
        "file": os.path.basename(file_path),
        "status": "uploaded"
    }
