# AI Studio - Virtual Fashion Try-On

Local-first virtual try-on workspace: a React + TypeScript frontend, a Three.js
mannequin, a FastAPI backend, and local vision-language inference through
[llama.cpp](https://github.com/ggml-org/llama.cpp).

The workspace and the local photo-to-measurement flow work today. AI garment
try-on and real image-to-3D reconstruction are **not implemented**. The project
is **not production ready**: there is no authentication, persistence, deployed
backend, or production inference path. The static UI can be deployed as a
clearly labelled demo.

## Status

| Area | Status |
|---|---|
| Dashboard, measurements, procedural 3D mannequin | Implemented as a local demo; session state only |
| Static demo disclosure and asset security headers | Implemented and browser-verified 2026-12-13; **not deployed** |
| Photo -> body measurements (Qwen2.5-VL-7B via llama.cpp) | Local-only; browser-verified 2026-12-12; not a production path |
| Upload API (local disk, optional Cloudflare R2) | Implemented and backend-tested; the routed UI does not call it |
| AI try-on (`POST /generate/tryon`) | **Not implemented** - returns HTTP 501 |
| Real image-to-3D (TripoSR) | **Not implemented** - procedural placeholder mesh |
| Authentication / user isolation / database | **Not implemented** |
| Cloudflare Workers deployment | Configured and dry-run validated 2026-12-13; **not deployed** |
| Cloudflare Pages | Not configured; the project uses Workers Static Assets |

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
    `-- /api/*, /uploads/* --> Worker --> BACKEND_URL (empty by default)
```

- The Worker is a same-origin proxy, not an AI runtime. It returns a JSON 503
  when `BACKEND_URL` is empty.
- Photo analysis runs directly in the browser against the configured llama.cpp
  endpoint. It never goes through the backend or the Worker.
- The deployed site cannot reach a visitor's `localhost`. Deployed users need
  their own llama.cpp instance (or a remote one) that allows the site's origin.
- Only the Dashboard is routed. Projects, Analytics, and Settings components
  exist but are not mounted; the backend upload/avatar APIs are used only by
  unrendered components.
- `public/_headers` is copied to `dist/client/_headers` and applied by
  Workers Static Assets to every static response. It supplies CSP, HSTS,
  `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`,
  `Permissions-Policy`, COOP, and CORP. The Worker keeps separate headers for
  proxied API responses.

## Requirements

- Node.js 22+ and npm (CI uses Node 22; the local audit used Node 26)
- Python 3.12+ (backend virtualenv verified on 3.12.10; CI uses 3.12)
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

For backend tests, install the test-only dependencies into the same virtualenv:

```powershell
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
backend\.venv\Scripts\python.exe -m pytest backend\tests -q
```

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
`wrangler.jsonc` instead. A `localhost` URL there is unreachable from deployed
Workers.

## API summary

| Method | Path | Behavior |
|---|---|---|
| `GET` | `/health` | Backend liveness |
| `GET` | `/health/llama-cpp` | llama.cpp build, models, `vision` flag; 503 when unavailable |
| `POST` | `/upload/image` | Multipart field **`file`**; JPEG/PNG/WebP/GIF, max 10 MiB, validated content |
| `GET` | `/uploads/{filename}` | Serves local uploads with `X-Content-Type-Options: nosniff`; path traversal returns 404 |
| `DELETE` | `/upload/image/{filename}` | Deletes a **local** upload; R2 deletion is not implemented |
| `POST` | `/generate/tryon/estimate` | Multipart `image`; returns schema-v1 measurements |
| `POST` | `/generate/tryon` | Returns **501** until CatVTON is installed |
| `POST`/`GET` | `/avatar/*` | In-memory avatar registry; mesh is a labelled procedural placeholder |

Estimate error semantics: `400` undecodable image, `422` loaded model has no
vision support, `503` llama.cpp unreachable, `502` invalid model output.

## Worker request-body behavior

The Worker enforces a 10 MiB limit at `/api/*` and `/uploads/*`:

- `Content-Length` over 10 MiB is rejected with HTTP 413 before forwarding.
- A malformed `Content-Length` is rejected with HTTP 400.
- Streamed/chunked bodies are counted while they are forwarded through a
  `TransformStream`; the Worker does not drain a body and forward the consumed
  stream. Exceeding the limit returns HTTP 413.
- GET/HEAD without bodies and POST with a null body work normally.

For chunked bodies, the 413 is produced during streaming. If an upstream stops
reading early, the Worker does not read the unread remainder. Requests that
declare an oversized `Content-Length` never reach the upstream.

## Deployment (Cloudflare Workers)

The project deploys **Workers Static Assets**, not Cloudflare Pages.
`wrangler.jsonc` is the single Wrangler configuration; the Vite plugin
generates the final asset directory and a redirected config under `dist/`.

`npm run build` produces `dist/client` (assets) and `dist/ai_studio_worker`
(Worker). Wrangler deploys them via the Cloudflare Vite plugin configuration.
The build also runs `node scripts/verify-static-demo.mjs`, which fails if the
output lacks the static security headers, Bulgarian demo metadata, or the
production entry point.

Static headers live in `public/_headers`. Wrangler parses this file from the
asset directory and applies it to asset responses (Vite's dev and preview
servers do not apply it). The CSP allows same-origin scripts, inline styles plus
Google Fonts, `data:`/`blob:` images, and `http:`/`https:` connections so users
can point the photo workflow at their own llama.cpp endpoint. It sets
`frame-ancestors 'none'`, `X-Frame-Options: DENY`, HSTS for one year,
no-referrer, a restrictive permissions policy, and COOP/CORP. There are no
inline scripts in the built HTML.

```powershell
npm run build
npm run verify:static          # also runs as part of build
npx wrangler deploy --dry-run   # validates config and asset upload
npx wrangler login              # once
npm run deploy                  # build + wrangler deploy
```

`vars.BACKEND_URL` is empty in `wrangler.jsonc`. The deployed proxy therefore
returns JSON HTTP 503 for `/api/*` and `/uploads/*`; the static UI still loads.
Set it to a public HTTPS backend origin only after a backend exists. A
`localhost` URL is unreachable from Cloudflare's network.

GitHub Actions (`.github/workflows/ci.yml`) runs frontend lint, `tsc -b --force`,
Worker tests, the production build, and backend pytest on pushes and pull
requests. It uploads `dist/` as an artifact and does **not** deploy. No Git
remote is configured in this checkout, so the workflow has not run remotely.
Deployment is deliberately manual and no deployment has been performed.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Vite dev server with the Cloudflare Worker plugin |
| `npm run build` | Type-check, build the SPA and Worker, verify static output |
| `npm run verify:static` | Check built asset headers and demo metadata |
| `npm run typecheck` | `tsc -b --force` |
| `npm run lint` | oxlint |
| `npm run test:worker` | Vitest Worker proxy tests |
| `npm run preview` | Build and preview |
| `npm run deploy` | Build and deploy with Wrangler |
| `npm run cf-typegen` | Generate Worker binding types |
| `backend\.venv\Scripts\python.exe -m pytest backend\tests -q` | Automated backend tests |
| `backend\.venv\Scripts\python.exe test\run_tests.py` | Manual 8-case live upload suite (requires a backend) |

## Verification snapshot (2026-12-13)

- Phase 1 checks: `npx tsc -b --force`, `npm run lint`, `npm run test:worker`
  (11 tests), and `npm run build` pass. The build now also runs
  `npm run verify:static`, which checks the built `_headers`, demo metadata, and
  production entry point. Vite still reports a client chunk larger than 500 kB.
- `npx wrangler deploy --dry-run`: pass (8 asset files, 4.98 KiB Worker).
  `wrangler dev` on the generated config parsed 1 valid header rule, and HEAD
  requests for `/` and the JS bundle returned the full CSP, HSTS, frame,
  referrer, permissions, COOP, and CORP headers.
- Headless Chrome loaded the production build with those exact headers applied
  and exercised the demo banner, "След" toggle, a navigation notice, and the
  add-garment dialog at 1440×1000 and 390×844. No console errors, CSP
  violations, or horizontal overflow were reported.
- Backend pytest: 20 passed (11 security regressions + 9 upload API tests).
- Manual live upload suite against a fresh backend on port 9013: 8/8 passed,
  including exactly 10 MiB accepted and 10 MiB + 1 byte rejected.
- Opt-in live pytest suite: 6 passed.
- Not verified: actual Cloudflare deployment, real llama.cpp inference in
  Phase 1, CatVTON try-on, TripoSR 3D.

## Known limitations

- Measurements are VLM estimates, not measurements from a calibrated scan. The
  model can misdescribe a photo; treat values as a starting point.
- CatVTON and TripoSR are selected but not installed. Try-on returns `501` and
  the avatar mesh remains a procedural placeholder box.
- The mannequin is procedural geometry deformed by clamped measurement ratios;
  it is not reconstructed from the user’s photo and has no cloth simulation or
  fit validation.
- The avatar registry is in memory and resets when the backend restarts.
- There is no authentication, authorization, user isolation, rate limiting, or
  database. The Worker strips `authorization` and `set-cookie`, so session auth
  through the current proxy is not possible without changes.
- The `UploadPanel`/`useImageUpload` hook is implemented but not mounted on a
  routed page; the Dashboard uses browser object URLs for wardrobe items.
- Backend uploads are buffered in memory after size checks, EXIF is preserved,
  and the unbounded fallback read remains.
- R2 upload exists, but serving and deletion still target local disk; R2 error
  responses can expose endpoint/bucket details.
- Deployed AI photo analysis requires a reachable, CORS-enabled llama.cpp
  endpoint owned by the user; the Worker proxies only the FastAPI backend.
- Static assets now have CSP/HSTS and related headers from `public/_headers`.
  The CSP allows `http:`/`https:` connections because the llama.cpp endpoint is
  user-configurable; deployed HTTPS pages can still be blocked by mixed-content
  or private-network rules when the endpoint is plain HTTP on a LAN.
- The `_headers` file covers static assets only. The Worker sets a narrower CSP
  on proxied API responses, and Vite's dev server does not apply `_headers`.
- `backend/.venv` and Python bytecode are local-only, ignored, and no longer
  tracked. Recreate the environment with
  `pip install -r backend/requirements.txt` and
  `pip install -r backend/requirements-dev.txt`.

## Project documentation

- [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md) - current state, tests,
  blockers
- [docs/DECISIONS.md](docs/DECISIONS.md) - architecture decisions
- [docs/MODEL_RECOMMENDATIONS.md](docs/MODEL_RECOMMENDATIONS.md) - model and
  hardware fit
- [AGENTS.md](AGENTS.md) - working rules for contributors/agents
