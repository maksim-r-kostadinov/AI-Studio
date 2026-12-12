# Project Status - AI Studio

## Current state: VLM installed and verified; audit blockers fixed; deployment preparation complete (2026-12-12)

### Status summary

| Area | Status |
|---|---|
| Frontend build | `tsc -b --force` 0 errors; `npm run lint` 0 errors; `npm run build` succeeds |
| Dashboard in browser | Headless Chrome 158 at `localhost:5173/#/dashboard`; 0 console errors |
| Photo workflow (UI) | Real JPEG upload -> analysis -> measurements in 46.2 s; model `qwen2.5-vl-7b`, schema v1 |
| llama.cpp | Qwen2.5-VL-7B Q4_K_M + F16 mmproj; `/props` reports `vision: true`; repeated requests healthy |
| Backend | Running on repaired `backend/.venv` (Python 3.12.10, requests/Pillow present); port 8000 |
| Upload API | Local storage verified (upload/serve/delete); content validation and `nosniff` verified |
| Workers dry run | `npx wrangler deploy --dry-run` passes (7 assets, 2.51 KiB Worker) |
| Actual deployment | Not performed - no public backend, no deploy approval |
| Try-on image generation | Not implemented: `/generate/tryon` returns HTTP 501 |
| Real 3D reconstruction | Not implemented: `/avatar/{id}/generate-mesh` returns a procedural placeholder |

### VLM installation and verification

Downloaded with user approval into
`E:\AI Models\llama.cpp\models\Qwen2.5-VL-7B-Instruct-GGUF`:

| File | Bytes |
|---|---|
| `Qwen2.5-VL-7B-Instruct-Q4_K_M.gguf` | 4,683,072,032 |
| `mmproj-Qwen2.5-VL-7B-Instruct-f16.gguf` | 1,354,162,912 |

Working server configuration (`llama-server` `b13171-88405c1af`):

```text
--device SYCL0 --n-gpu-layers 24 --ctx-size 8192 --image-max-tokens 1280
--no-mmproj-offload --parallel 1 --flash-attn off --jinja --no-warmup
--alias qwen2.5-vl-7b --host 127.0.0.1 --port 8080
```

Verification evidence:

- Direct llama.cpp request: HTTP 200, 71.8 s, 1,768 prompt tokens, 51 output tokens, 14.6 tok/s generation.
- Four consecutive vision requests (color, scene, JSON measurements, orientation): all HTTP 200, ~73-77 s each; `/health` and `/props` still healthy afterwards.
- Backend estimate: HTTP 200 in 72.9 s (first run) and 45.4 s (restarted backend), returning plausible measurements.
- Browser end-to-end: 46.2 s, `qwen2.5-vl-7b`, zero console errors. Later repeated runs were faster (2.7-5.2 s) because llama.cpp reused the prompt cache; generated values still varied.

**Stability caveat**: the first configuration (16,384 context with the mmproj
offloaded to the GPU) crashed the Intel Level Zero driver with
`UR_RESULT_ERROR_DEVICE_LOST` after four consecutive vision requests. The
reduced configuration above (smaller context, projector on CPU, capped image
tokens) has remained stable. Windows logged a display-driver reset at the time
of the crash.

**Accuracy caveat**: the 7B model returned valid JSON and plausible values but
described the full-body test photo as "from the waist up". Measurements are
approximate estimates and are labelled as such in the UI.

### Fixes completed in this round

- **Frontend upload flow** (`useImageUpload`, `UploadPanel`): sends real
  multipart `File` data, checks `response.ok`, returns success correctly.
- **Backend uploads**: anchored storage to `backend/uploads`, shared
  `UPLOAD_DIR`, R2 public URL support, generated safe filenames, JPEG/PNG/
  WebP/GIF allowlist, Pillow format/decode validation, `nosniff` on served
  files, path-traversal checks on upload, serving, and deletion. An empty
  `UPLOAD_DIR` now falls back to `backend/uploads` instead of the process
  working directory.
- **Avatar asset security**: `asset_type` is restricted to `mesh`, `texture`,
  or `garment`; stored filenames use fixed prefixes; upload, generated-mesh,
  and delete paths are resolved and verified to stay inside
  `backend/uploads/avatars`. Unknown types return 400.
- **Backend estimation**: server-side image downscale/re-encode (max 1024 px,
  JPEG q86) before VLM input; honest `422`/`503`/`502` errors; `400` for
  undecodable images; CORS `allow_credentials=False`.
- **Environment**: repaired `backend/.venv` (Python 3.12.10) and installed
  `requirements.txt` including `requests` and Pillow; backend now runs from the
  venv.
- **Deployment**: rewrote `worker/index.ts` as a same-origin `/api/*` and
  `/uploads/*` proxy gated by `BACKEND_URL`; fixed `wrangler.jsonc`; removed
  the invalid `wrangler.static.jsonc`; rewrote `.github/workflows/deploy.yml`
  with lint/type-check/build at the repository root. Deployment stays manual.
- **Docs**: rewrote `README.md`; added `.env.example`, `.dev.vars.example`,
  and `backend/.env.example`; updated this file, `MODEL_RECOMMENDATIONS.md`,
  and `DECISIONS.md`.
- **Git hygiene**: `.gitignore` now covers Python venvs/caches/uploads and
  local agent notes. 2,301 `backend/.venv` entries, tracked bytecode, and the
  local agent note were removed from the index while preserving the local
  environment. No credentials or tokens were found in tracked files.

### Current local runtime

| Service | Address | Notes |
|---|---|---|
| Frontend (Vite dev) | `http://localhost:5173` | Running with the Cloudflare Vite plugin |
| Backend (FastAPI) | `http://127.0.0.1:8000` | Running on `backend/.venv` (Python 3.12.10) |
| llama.cpp | `http://127.0.0.1:8080` | Qwen2.5-VL-7B Q4_K_M, SYCL0, 24 layers, 8192 ctx |
| Ollama | `http://127.0.0.1:11434` | Still installed for the coding agent; unused by the app |

### Verification snapshot

| Check | Result |
|---|---|
| `npx tsc -b --force` | Exit 0 |
| `npm run lint` | Exit 0 |
| `npm run build` | Exit 0 (836.49 kB chunk budget warning only) |
| `npx wrangler deploy --dry-run` | Exit 0; `BACKEND_URL` binding present and empty |
| Browser photo analysis | 200-equivalent success, 46.2 s, 0 console errors |
| Valid PNG/JPEG upload | 200; serve 200 with `nosniff`; delete 200 |
| HTML bytes as `image/png` | 400 |
| SVG and text uploads | 400 |
| Path traversal on `/uploads/` | 404 |
| Avatar `asset_type` traversal / unknown types | 400; no file created outside `uploads/avatars` |
| Avatar asset delete with unsafe stored filename | unsafe entries skipped; outside file untouched |
| Empty and unset `UPLOAD_DIR` | Both resolve to `backend/uploads` |
| Security regression suite | 11/11 passed (`backend/tests/test_security_regressions.py`) |
| Invalid image to estimate | 400 |
| Real image to estimate | 200, valid measurements |
| Repeated VLM requests | HTTP 200; server healthy afterwards |
| Current backend smoke suite | 16/16 passed; real photo estimate 200 in 2.6 s with prompt cache |
| Repository cleanup | 2,301 venv entries and tracked bytecode untracked; local venv preserved; no secrets found |

### Known limitations

- CatVTON (try-on) and TripoSR (3D) are selected but not installed; their
  downloads still require approval. Try-on returns 501 and the mesh is a
  procedural placeholder.
- The avatar registry is in memory and resets when the backend restarts.
- `UploadPanel`/`useImageUpload` exists and was fixed, but is not mounted on a
  page yet; the upload API was verified with direct HTTP tests.
- Deployed AI features cannot reach a visitor's local llama.cpp. Photo analysis
  needs a user-provided CORS-enabled endpoint; the Worker proxies only the
  optional FastAPI backend.
- `BACKEND_URL` is empty in `wrangler.jsonc`; no public backend is configured.
- No deployment was performed.
- `backend/.venv` and Python bytecode were removed from Git tracking on
  2026-12-12; the local venv remains on disk and is ignored. Recreate it with
  `pip install -r backend/requirements.txt` if needed.
- All migration, VLM, cleanup, and deployment changes are uncommitted (`HEAD`
  is still `d16d16c`); commit is pending explicit approval.

### Next steps

1. Approve downloading CatVTON + SD 1.5 inpainting weights and TripoSR weights;
   create a separate PyTorch environment.
2. Validate PyTorch XPU on the installed Arc driver; fall back to CPU if needed.
3. Implement CatVTON for `POST /generate/tryon` and TripoSR for
   `/avatar/{id}/generate-mesh`, replacing placeholder/honest-501 behavior.
4. Wire the frontend upload flow to `POST /upload/image` on a real page.
5. Decide how deployed visitors get a llama.cpp endpoint (user-configured,
   remote CORS-enabled, or a proxied GPU service); the current deployment is
   static UI only.
6. Review the cleanup diff, commit after approval, then configure `BACKEND_URL`
   and deploy after separate approval.

---

## Historical milestones

- **Phase 3** (`8ebe9a4`): Figma-derived AI Studio workspace on the Dashboard route; procedural Three.js mannequin; client-side state only.
- **Phase 4** (`d16d16c`): measurement/upload/photo components, AI abstraction layer, backend route stubs, CI and static deployment drafts.
- **2026-12-12**: corrected the incomplete llama.cpp migration, repaired backend routes, added honest failure semantics, selected CatVTON/TripoSR, and verified frontend + backend behavior.
- **2026-12-12**: installed and verified Qwen2.5-VL-7B, stabilized the llama.cpp configuration after an Intel Level Zero crash, validated uploads, and prepared (but did not perform) Workers deployment.
