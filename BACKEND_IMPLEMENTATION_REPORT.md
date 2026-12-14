# Backend Implementation Report — AI Studio

- **Date**: 2026-12-12
- **Status**: Functional local FastAPI backend; 16/16 smoke tests and 11/11 security regression tests passed (2026-12-12)
- **Architecture**: FastAPI on the user's PC; frontend on Cloudflare/Vite; llama.cpp provides text/vision inference over HTTP

> **Update 2026-12-12**: Qwen2.5-VL-7B + mmproj is now installed. `/generate/tryon/estimate` returns measurements and was verified end-to-end in the browser. See `docs/PROJECT_STATUS.md`.
>
> **Update 2026-12-14**: Phase 2 supersedes the auth/storage statements below.
> Upload and avatar routes now require authentication, accounts/sessions/uploads/
> avatars are stored in SQLite, ordinary uploads are re-encoded to strip
> metadata, and R2 objects are served/deleted through the backend. See
> `docs/PROJECT_STATUS.md` and `docs/DECISIONS.md` (Decision 026).

---

## 1. Structure

```
backend/
├── main.py                  # FastAPI app, CORS, health, static uploads
├── requirements.txt
└── api/
    ├── llama_cpp.py         # Shared llama.cpp OpenAI-compatible client
    └── routes/
        ├── upload.py        # POST /upload/image, DELETE /upload/image/{filename}
        ├── tryon.py         # POST /generate/tryon, POST /generate/tryon/estimate
        └── avatar.py        # /avatar CRUD, asset upload, placeholder mesh
```

## 2. Route map

| Method | Path | Status |
|---|---|---|
| GET | `/` | Backend metadata |
| GET | `/health` | Liveness; independent of llama.cpp |
| GET | `/health/llama-cpp` | Proxies llama.cpp `/v1/models` and `/props`; 503 when unavailable |
| POST | `/upload/image` | Image upload; local disk by default, R2 when configured |
| DELETE | `/upload/image/{filename}` | Delete a local upload |
| GET | `/uploads/{filename:path}` | Serve uploaded files (safe root check) |
| POST | `/generate/tryon/estimate` | Vision-based body estimation (requires VLM) |
| POST | `/generate/tryon` | **501**: try-on image model not installed |
| POST | `/avatar/create` | Create avatar from JSON measurements |
| GET | `/avatar` | List in-memory avatars |
| GET | `/avatar/{avatar_id}` | Avatar details |
| DELETE | `/avatar/{avatar_id}` | Delete avatar + assets |
| PUT | `/avatar/{avatar_id}/upload` | Upload mesh/texture/garment asset (allowlisted; contained path) |
| POST | `/avatar/{avatar_id}/generate-mesh` | Procedural placeholder OBJ scaled by measurements |

Double-prefix paths (`/avatar/avatar/*`, `/upload/uploads/*`) were removed and verified via OpenAPI.

## 3. llama.cpp integration

`backend/api/llama_cpp.py` is the single configuration point:

- `LLAMA_CPP_BASE_URL` (default `http://127.0.0.1:8080`; `/v1` suffix tolerated).
- `LLAMA_CPP_MODEL` (optional; empty = first model from `/v1/models`).
- `LLAMA_CPP_TIMEOUT` (default 120 s).
- Model discovery via `/v1/models`; vision detection via `meta.architecture.input_modalities` and `/props.modalities`.
- Structured requests use `response_format: {"type": "json_schema", ...}`, verified against llama.cpp b13171.
- Multimodal requests use OpenAI content arrays with a base64 `image_url` data URI.

The currently loaded model is **Qwen2.5-VL-7B-Instruct Q4_K_M** with its F16 mmproj (`vision: true`). `/generate/tryon/estimate` returns measurements for a real photo and returns **422** with instructions when a text-only model is loaded. It never returns invented measurements.

## 4. Environment variables

```env
LLAMA_CPP_BASE_URL=http://127.0.0.1:8080
LLAMA_CPP_MODEL=
LLAMA_CPP_TIMEOUT=120

PORT=8000
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173

# Optional Cloudflare R2
USE_R2=false
R2_BUCKET_NAME=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_ENDPOINT=https://ai-studio.r2.cloudflarestorage.com
# R2 also requires boto3 in the active Python environment.
```

## 5. Running and testing

```powershell
cd E:\Projects\ai-studio\backend
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

```powershell
curl http://127.0.0.1:8000/health
curl http://127.0.0.1:8000/health/llama-cpp
```

### Verified results

**At migration time (fresh process, port 8001, text-only model):**

- `/health` → 200
- `/health/llama-cpp` → 200; build `b13171-88405c1af`, model `qwen3.5-9b`, `vision: false`
- No double-prefixed OpenAPI paths
- `/generate/tryon/estimate` → 422 for the text-only model (honest error)
- `/generate/tryon` → 501
- Avatar create/get/generate-mesh → 200; OBJ downloadable and scaled
- Upload → 200; file served byte-identically; delete → 200
- `/avatar/avatar/create` → 404

**Current state (backend on port 8000, Qwen2.5-VL-7B, 2026-12-12): 16/16 passed**

- `/health` and `/health/llama-cpp` → 200; `vision: true`, model `qwen2.5-vl-7b`
- `/generate/tryon/estimate` with a real JPEG → 200 with bounded measurements (2.6 s with prompt cache)
- Invalid image → 400; `/generate/tryon` → 501; double-prefixed route → 404
- Avatar create/get/generate-mesh/download → 200
- Upload/serve (`nosniff`)/delete → 200; HTML disguised as PNG → 400; traversal → 404

After the migration smoke tests, the main backend on port 8000 was restarted with this code. The current VLM tests also ran against it.

**Security regression suite (2026-12-12): 11/11 passed**
`backend/tests/test_security_regressions.py` verifies the unset/empty/custom
`UPLOAD_DIR` cases, normal upload/serve/delete, outside-root serve/delete
attempts, allowlisted mesh/texture/garment uploads, traversal `asset_type`
values, and deletion of assets with unsafe stored filenames. A separate live
HTTP check exercised the same paths through Uvicorn (33/33 checks passed).

## 6. Known limitations

- **Vision requires a VLM**: Qwen2.5-VL-7B + mmproj is installed and verified; a text-only model still returns 422 rather than fabricated values.
- **Try-on generation unavailable**: returns 501; CatVTON selected but not installed.
- **3D reconstruction unavailable**: placeholder box only; TripoSR selected but not installed.
- **In-memory avatar registry**: resets on restart.
- **Upload integration**: `useImageUpload` sends real multipart data and checks the response, but `UploadPanel` is not mounted on a page yet.
- **Python environment**: the backend runs on the repaired `backend/.venv` (Python 3.12.10 with `requests`/Pillow). The venv and bytecode are ignored/untracked; recreate with `pip install -r requirements.txt`.
- **R2**: implemented but not exercised against a live bucket in this session. Phase 2 serves R2 objects through the authenticated backend and no longer uses a public bucket URL.
