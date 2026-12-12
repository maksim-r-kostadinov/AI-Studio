# AI Studio — llama.cpp Migration (Corrected and Verified)

- **Date**: 2026-12-12
- **Status**: ✅ Client and server now use llama.cpp's OpenAI-compatible API
- **Vision**: ✅ Qwen2.5-VL-7B + mmproj installed and verified on 2026-12-12 (see `PROJECT_STATUS.md`)
- **Try-on image generation**: ⚠️ Not implemented (returns HTTP 501)

---

## 1. What the first migration actually did

The earlier migration was **cosmetic**: it renamed `ollama.ts` → `llama-cpp.ts` and the provider class, but the code still used the Ollama HTTP protocol:

- `/api/version`, `/api/tags`, `/api/show` — these endpoints return **404** on llama.cpp.
- `/api/chat` with Ollama-specific `images`, `format`, `keep_alive` and `options` fields.
- Default endpoint `http://127.0.0.1:11434` (Ollama's port) and `VITE_OLLAMA_BASE_URL`.
- Backend `/generate/tryon` never sent image bytes to the model.
- Backend returned fabricated fallback measurements as `"status": "success"`.
- `/avatar/*` and `/upload/*` routes had duplicate path segments.

The migration is now corrected.

---

## 2. Changes made

### Frontend

| File | Change |
|---|---|
| `src/lib/ai/llama-cpp.ts` | Rewritten for llama.cpp's OpenAI-compatible API: `GET /health`, `GET /props`, `GET /v1/models`, `POST /v1/chat/completions`; `response_format: json_schema`; vision detection from `meta.architecture.input_modalities` / `/props.modalities`; accepts a base URL with or without `/v1` |
| `src/components/features/PhotoToMannequin.tsx` | Default endpoint changed to `http://127.0.0.1:8080`; env var is now `VITE_LLAMA_CPP_BASE_URL`; legacy `:11434` values in localStorage are ignored; placeholder and diagnostics text updated |

The multimodal request uses the OpenAI content-array shape (`text` + `image_url` data URI). The UI detects vision capability; with Qwen2.5-VL-7B installed photo analysis is enabled, and with a text-only model it is disabled and explained.

### Backend

| File | Change |
|---|---|
| `backend/api/llama_cpp.py` | New shared client: model discovery, vision detection, model resolution, structured chat completion, measurement validation, image message builder. Single source for `LLAMA_CPP_BASE_URL` and optional `LLAMA_CPP_MODEL`. |
| `backend/api/routes/tryon.py` | `/generate/tryon/estimate` now sends the image, requires a vision model, returns **422** for text-only models and **503** when llama.cpp is unreachable. `/generate/tryon` returns **501** instead of a fake "processing" response. |
| `backend/api/routes/avatar.py` | Fixed `/avatar/avatar/*` double prefix; JSON create body; Pydantic v2 `model_dump`; assets stored as JSON; fixed broken `generate_procedural_mesh(...)` call; corrected OBJ faces; mesh scaled by measurements |
| `backend/api/routes/upload.py` | Fixed `/upload/uploads/*` prefix; correct filename/extension; reads bytes once; correct size checks (413); returns the real `/uploads/{filename}` URL; removed duplicate file-serving route |
| `backend/main.py` | Health check uses `/v1/models` + `/props`; single llama.cpp config; safer CORS defaults; path-traversal-safe uploads; accurate endpoint list; version 1.1.0 |

### No model was installed as part of that migration. The Qwen2.5-VL-7B VLM was installed separately on 2026-12-12 (see the verification note below).

---

## 3. Verification

> **Note**: these checks were run on 2026-12-12 before the VLM was installed, so they show the text-only Qwen3.5-9B state. The current Qwen2.5-VL-7B verification (`vision: true`, browser photo analysis) is documented in `docs/PROJECT_STATUS.md`.

### Frontend checks

| Check | Result |
|---|---|
| `npx tsc -b --force` | ✅ 0 errors |
| `npm run build` | ✅ Vite build succeeds (client 836.49 kB / CSS 46.00 kB; gzip 224.96 / 9.36 kB) |
| Browser (headless Chrome 158 via CDP, `localhost:5173/#/dashboard`) | ✅ Section renders; endpoint defaults to `http://127.0.0.1:8080` |
| Health check in UI | ✅ 7 ms; `llama.cpp b13171-88405c1af · 1 модела · 0 с vision`; `qwen3.5-9b · без vision · 5.2 GB` |
| Vision gating | ✅ "Анализирай снимката" disabled with explanatory Bulgarian status |
| Structured JSON test in UI | ✅ `Валиден JSON по схема v1 за 5682 мс`, valid JSON returned |
| Browser console errors | ✅ 0 |

### Backend smoke tests (fresh process, port 8001)

**13/13 passed**:

1. `GET /health` → 200
2. `GET /health/llama-cpp` → 200, build `b13171-88405c1af`, model `qwen3.5-9b`, `vision: false`
3. OpenAPI has no `/avatar/avatar` or `/upload/upload` paths
4. `POST /generate/tryon/estimate` with a text-only model → 422 with a clear VLM message (no fake values)
5. `POST /generate/tryon` → 501 (not implemented, honest)
6. `POST /avatar/create` (JSON) → 200, `avatarId`
7. `GET /avatar/{id}` → 200
8. `POST /avatar/{id}/generate-mesh` → 200, OBJ filename
9. Mesh download → 200, valid OBJ scaled to measurements
10. `POST /upload/image` → 200, real URL
11. Uploaded file served → 200, byte-identical
12. `DELETE /upload/image/{filename}` → 200
13. `/avatar/avatar/create` → 404 (double prefix gone)

The backend on port 8000 was restarted with this code after testing.

### llama.cpp environment (at migration time)

- `llama-server` b13171, Qwen3.5-9B Q4_K_M, `--device SYCL0 --n-gpu-layers 24 --ctx-size 49152`.
- `/health` → 200; `/props` → `modalities.vision: false`; `/v1/models` → 1 model.
- JSON-schema structured output is supported by this build (verified directly and through the UI).

---

## 4. Remaining limitations

1. **Vision model**: Qwen2.5-VL-7B + mmproj is now installed and verified (2026-12-12), so photo → measurement estimation is available. The backend/UI still return 422 rather than fabricate results when a text-only model is loaded.
2. **No try-on image model is installed.** `/generate/tryon` returns 501. CatVTON is selected in `docs/MODEL_RECOMMENDATIONS.md`; installation requires approval.
3. **No real 3D reconstruction.** `/avatar/{id}/generate-mesh` remains a procedural placeholder box. TripoSR is the selected model; not installed.
4. **Avatar registry is in-memory** and resets when the backend restarts.
5. **Backend environment**: `backend/.venv` was repaired (Python 3.12.10 with `requests`/Pillow) and the backend runs from it. The venv is now ignored and untracked; recreate it with `pip install -r requirements.txt`.
6. **Frontend upload/backend integration**: `useImageUpload` now sends real multipart data and checks the response, but `UploadPanel` is not mounted on a page yet.
7. **CORS**: the backend allows localhost dev origins by default; configure `ALLOWED_ORIGINS` for any other frontend host.

---

## 5. Configuration

```env
# llama.cpp (OpenAI-compatible server)
LLAMA_CPP_BASE_URL=http://127.0.0.1:8080
# Optional: force a specific loaded model id. Empty = first model from /v1/models.
LLAMA_CPP_MODEL=
LLAMA_CPP_TIMEOUT=120

# FastAPI
PORT=8000
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173

# Frontend (.env)
VITE_LLAMA_CPP_BASE_URL=http://127.0.0.1:8080
```

---

## 6. Files changed in this correction

- `src/lib/ai/llama-cpp.ts`
- `src/components/features/PhotoToMannequin.tsx`
- `backend/api/llama_cpp.py` (new)
- `backend/api/routes/tryon.py`
- `backend/api/routes/avatar.py`
- `backend/api/routes/upload.py`
- `backend/main.py`
- `docs/MODEL_RECOMMENDATIONS.md`
- `docs/MIGRATION_COMPLETE.md`
- `docs/PROJECT_STATUS.md`
- `docs/DECISIONS.md`
- `BACKEND_IMPLEMENTATION_REPORT.md`

> `CONVERSATION_CHECKPOINT.md` and `.opencode-backup-summary.md` are local agent artifacts and are excluded from Git; see `.gitignore`.
