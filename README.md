# AI Studio - Virtual Fashion Try-On

Local-first virtual try-on workspace: a React + TypeScript frontend, a Three.js
mannequin, a FastAPI backend, and local vision-language inference through
[llama.cpp](https://github.com/ggml-org/llama.cpp).

The workspace and the photo-to-measurement flow work today. AI garment try-on
and real image-to-3D reconstruction are **not implemented** yet.

## Status

| Area | Status |
|---|---|
| Dashboard, measurements, procedural 3D mannequin | Implemented |
| Photo -> body measurements (Qwen2.5-VL-7B via llama.cpp) | Implemented and browser-verified |
| Image upload API (local disk, optional Cloudflare R2) | Implemented and tested |
| AI try-on (`POST /generate/tryon`) | **Not implemented** - returns HTTP 501 |
| Real image-to-3D (TripoSR) | **Not implemented** - procedural placeholder mesh |
| Cloudflare Workers deployment | Configured and dry-run validated; **not deployed** |

CatVTON (try-on) and TripoSR (3D) are selected but their weights are **not
installed**. See [docs/MODEL_RECOMMENDATIONS.md](docs/MODEL_RECOMMENDATIONS.md)
and [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md).

## Architecture

```text
Local development
  Browser (Vite, http://localhost:5173)
    |-- /api/*, /uploads/* --> Cloudflare Vite plugin Worker --> BACKEND_URL
    `-- photo analysis      --> llama.cpp OpenAI API (default 127.0.0.1:8080)

Deployed on Cloudflare Workers
  Workers Static Assets (dist/client)
    `-- /api/*, /uploads/* --> Worker --> BACKEND_URL (optional)
```

- The Worker is a same-origin proxy, not an AI runtime. It returns a JSON 503
  when `BACKEND_URL` is empty.
- Photo analysis runs directly in the browser against the configured llama.cpp
  endpoint. It never goes through the backend or the Worker.
- The deployed site cannot reach a visitor's `localhost`. Deployed users need
  their own llama.cpp instance (or a remote one) that allows the site's origin.

## Requirements

- Node.js 22+ and npm
- Python 3.12+ (backend verified on 3.12.10)
- `llama-server` with a vision-language model and `mmproj` for photo analysis
- Verified locally on Windows with an Intel Arc A750 (8 GB VRAM, SYCL),
  16 GB system RAM, and llama.cpp build `b13171-88405c1af`

The language model itself is not required for the rest of the UI; without a
vision model the analysis panel reports that estimate is disabled.

## Quick start

### 1. Frontend

```powershell
npm install
npm run dev
```

Open <http://localhost:5173>. The dev server runs the Worker through the
Cloudflare Vite plugin, so `/api/*` and `/uploads/*` are proxied when
`BACKEND_URL` is configured (see [Configuration](#configuration)).

### 2. Backend (optional for photo analysis)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env   # edit if needed
uvicorn main:app --host 127.0.0.1 --port 8000 --env-file .env
```

`--env-file` requires `python-dotenv`, which `uvicorn[standard]` installs.
Without it, set the variables in the shell instead. The backend serves the API
and uploaded images; photo analysis still talks to llama.cpp directly.

### 3. llama.cpp with the vision model

The installed model is `ggml-org/Qwen2.5-VL-7B-Instruct-GGUF`:
`Qwen2.5-VL-7B-Instruct-Q4_K_M.gguf` plus
`mmproj-Qwen2.5-VL-7B-Instruct-f16.gguf`.

Tested configuration on the 8 GB Arc A750:

```powershell
llama-server.exe `
  --model "E:\AI Models\llama.cpp\models\Qwen2.5-VL-7B-Instruct-GGUF\Qwen2.5-VL-7B-Instruct-Q4_K_M.gguf" `
  --mmproj "E:\AI Models\llama.cpp\models\Qwen2.5-VL-7B-Instruct-GGUF\mmproj-Qwen2.5-VL-7B-Instruct-f16.gguf" `
  --device SYCL0 `
  --n-gpu-layers 24 `
  --ctx-size 8192 `
  --image-max-tokens 1280 `
  --no-mmproj-offload `
  --parallel 1 `
  --flash-attn off `
  --jinja `
  --no-warmup `
  --alias qwen2.5-vl-7b `
  --host 127.0.0.1 `
  --port 8080
```

Why these flags: a 16,384-token configuration with the projector on the GPU
crashed the Intel Level Zero driver (`DEVICE_LOST`) after repeated vision
requests. The reduced configuration above stayed healthy through repeated
vision calls. First uncached photo analysis takes roughly 45-75 s on this
hardware; later identical prompts can reuse llama.cpp's prompt cache and
finish in seconds while still generating new tokens.

With no API key, llama.cpp allows all origins and binds only to `127.0.0.1`
here. Do not expose `llama-server` publicly without an API key and network
controls. For deployed users, see [Deployment](#deployment-cloudflare-workers).

### 4. Use the photo workflow

On the Dashboard, open **"Снимка към манекен"**, check the provider, select the
vision model, upload a photo, and press **"Анализирай"**. Apply the returned
measurements to the mannequin. The UI labels the values as approximate.

## Configuration

### Frontend (Vite)

Copy `.env.example` to `.env` (optional):

| Variable | Default | Purpose |
|---|---|---|
| `VITE_LLAMA_CPP_BASE_URL` | `http://127.0.0.1:8080` | Default llama.cpp endpoint. The UI also stores the last endpoint and model in `localStorage`. |

### Backend

Copy `backend/.env.example` to `backend/.env`.

| Variable | Default | Purpose |
|---|---|---|
| `LLAMA_CPP_BASE_URL` | `http://127.0.0.1:8080` | llama.cpp server used by `/generate/tryon/estimate` and health checks |
| `LLAMA_CPP_MODEL` | first model in `/v1/models` | Force a specific model id |
| `LLAMA_CPP_TIMEOUT` | `120` | Seconds per llama.cpp request |
| `ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated browser origins. Localhost/127.0.0.1 origins are also allowed by regex. |
| `UPLOAD_DIR` | `backend/uploads` | Local upload storage |
| `USE_R2` | `false` | Store uploads in Cloudflare R2 instead of disk |
| `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | empty | R2 credentials (boto3 is optional) |
| `R2_ENDPOINT` | `https://ai-studio.r2.cloudflarestorage.com` | R2 S3 endpoint; use `https://<account-id>.r2.cloudflarestorage.com` |
| `R2_PUBLIC_BASE_URL` | empty | Public bucket/custom domain used in returned URLs |
| `PORT` | `8000` | Port used by `python main.py` |

### Local Worker proxy

Copy `.dev.vars.example` to `.dev.vars` to let `npm run dev` proxy upload and
avatar calls to the local backend:

```dotenv
BACKEND_URL=http://127.0.0.1:8000
```

`.dev.vars` is gitignored. In production, set `vars.BACKEND_URL` in
`wrangler.jsonc` instead.

## API summary

| Method | Path | Behavior |
|---|---|---|
| `GET` | `/health` | Backend liveness |
| `GET` | `/health/llama-cpp` | llama.cpp build, models, `vision` flag; 503 when unavailable |
| `POST` | `/upload/image` | Multipart `file`; JPEG/PNG/WebP/GIF, max 10 MB, validated content |
| `GET` | `/uploads/{filename}` | Serves local uploads with `X-Content-Type-Options: nosniff`; path traversal returns 404 |
| `DELETE` | `/upload/image/{filename}` | Deletes a local upload |
| `POST` | `/generate/tryon/estimate` | Multipart `image`; returns schema-v1 measurements |
| `POST` | `/generate/tryon` | Returns **501** until CatVTON is installed |
| `POST`/`GET` | `/avatar/*` | In-memory avatar registry; mesh is a labelled procedural placeholder |

Estimate error semantics: `400` undecodable image, `422` loaded model has no
vision support, `503` llama.cpp unreachable, `502` invalid model output.

## Deployment (Cloudflare Workers)

`npm run build` produces `dist/client` (assets) and `dist/ai_studio_worker`
(Worker). Wrangler deploys them via the Cloudflare Vite plugin configuration
generated into `dist`.

```powershell
npm run build
npx wrangler deploy --dry-run   # validates config and asset upload
npx wrangler login              # once
npm run deploy                  # build + wrangler deploy
```

Before deploying, set `vars.BACKEND_URL` in `wrangler.jsonc` to a public HTTPS
backend origin if uploads/avatars should work, or leave it empty to deploy only
the static UI. A `localhost` URL in `wrangler.jsonc` is unreachable from
Cloudflare's network.

GitHub Actions (`.github/workflows/deploy.yml`) runs lint, `tsc -b --force`, and
the production build on pushes and pull requests, then uploads `dist/` as an
artifact. Deployment is deliberately manual and no deployment has been
performed yet.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Vite dev server with the Cloudflare Worker plugin |
| `npm run build` | Type-check, build the SPA and Worker |
| `npm run lint` | oxlint |
| `npm run preview` | Build and preview |
| `npm run deploy` | Build and deploy with Wrangler |
| `npm run cf-typegen` | Generate Worker binding types |

## Verification snapshot (2026-12-12)

- `npx tsc -b --force`, `npm run lint`, and `npm run build`: pass.
- `npx wrangler deploy --dry-run`: pass (7 asset files, 2.51 KiB Worker).
- Headless Chrome 158: provider health check, model list, real JPEG upload,
  and photo analysis succeeded in 46.2 s with zero console errors.
- Backend: upload/serve/delete pass; spoofed HTML-as-image is rejected with
  `400`; SVG/text are rejected; path traversal returns `404`; bad image returns
  `400`; real estimate returns `200`.
- llama.cpp: `/props` reports `vision: true`; four consecutive real vision
  requests returned HTTP 200 and the server stayed healthy.
- Not verified: actual Cloudflare deployment, CatVTON try-on, TripoSR 3D.

## Known limitations

- Measurements are VLM estimates, not measurements from a calibrated scan. The
  model can misdescribe a photo; treat values as a starting point.
- CatVTON and TripoSR are selected but not installed. Try-on returns `501` and
  the avatar mesh remains a procedural placeholder.
- The avatar registry is in memory and resets when the backend restarts.
- The `UploadPanel`/`useImageUpload` hook is implemented but not mounted on a
  page yet.
- Deployed AI photo analysis requires a reachable, CORS-enabled llama.cpp
  endpoint owned by the user; the Worker proxies only the FastAPI backend.
- `backend/.venv` and Python bytecode are local-only, ignored, and no longer
  tracked. Recreate the environment with
  `pip install -r backend/requirements.txt`.

## Project documentation

- [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md) - current state, tests,
  blockers
- [docs/DECISIONS.md](docs/DECISIONS.md) - architecture decisions
- [docs/MODEL_RECOMMENDATIONS.md](docs/MODEL_RECOMMENDATIONS.md) - model and
  hardware fit
- [AGENTS.md](AGENTS.md) - working rules for contributors/agents
