# AI Studio — Architectural Decisions

**Last updated**: 2026-12-13

> **Current-state correction (2026-12-13)**: the historical status sections
> below are superseded where they conflict with the verified repository state.
> The Phase 0/1 hardening and static-demo work is committed and pushed
> (2026-12-13) to the public `AI-Studio` repository on `main`; only untracked
> local `test/` content remains; `wrangler.jsonc` is the only Wrangler
> configuration; the project deploys Workers Static Assets, not Pages;
> `BACKEND_URL` is empty; no deployment has been performed; and CI
> (`.github/workflows/ci.yml`) only lints, type-checks, tests, and builds (the
> first GitHub Actions run passed). See `docs/PROJECT_STATUS.md` for the
> authoritative current state and remaining blockers.

## Decision 001 — Local-first development

Use llama.cpp for local AI Studio inference and experimentation; the coding agent may use a separate local model.

**Implementation**: llama.cpp serves Qwen2.5-VL-7B on `127.0.0.1:8080` for AI Studio. The coding agent's Ollama instance (`127.0.0.1:11434`) is separate and unused by the application.

---

## Decision 002 — Separate inference from application hosting

Cloudflare hosts the static application; heavy inference runs separately.

**Implementation**:
- Cloudflare Workers serve static assets and optionally proxy `/api/*` to a FastAPI server
- Backend handles ML operations locally or via a GPU service
- R2 is the optional storage backend for uploaded/generated images; local disk is the default

---

## Decision 003 — Separate 2D and 3D workflows

Photorealistic virtual try-on and physically based 3D garment fitting are separate systems.

**Implementation**:
- 2D: FastAPI route (`/generate/tryon`) for photorealistic AI generation
- 3D: Separate routes (`/avatar/*`) for Three.js avatar viewer
- Garment mapping is a distinct operation from try-on generation

---

## Decision 004 — Preserve user privacy

Do not commit personal photographs, generated private images, credentials or model weights.

**Implementation**:
- Images stored on local disk by default, or in R2 when configured; no lifecycle rules are configured yet
- `.gitignore` excludes sensitive files
- Model weights never committed to version control

---

## Decision 005 — Component-first frontend architecture

Build UI from reusable components before implementing specific features.

**Implementation**:
- `src/components/ui/` - Basic UI elements (Button, ImagePreview)
- `src/components/features/` - Feature modules (UploadPanel, MeasurementPanel, PhotoToMannequin)
- `src/types/` - Shared TypeScript interfaces
- Composition over inheritance for React components

---

## Decision 006 — Dashboard-first user flow

Implement landing page and upload workflow before avatar editor.

**Implementation**:
- Phase 2a: Dashboard with hero, upload zone, image grid (COMPLETED)
- Phase 2b: Avatar editing and measurement input forms (implemented in Phase 4)
- User flows: Upload → Preview → Generate Try-On → View in 3D

---

## Decision 007 — CSS reset strategy

Use global CSS reset + utility classes instead of CSS-in-JS.

**Implementation**:
- `src/index.css` - Global reset (box-sizing, typography, scrollbars)
- Component-specific styles in `src/App.css`
- Minimal inline styles for layout flexibility

---

## Decision 008 — TypeScript-first development

Type all interfaces upfront; use `.d.ts` for shared contracts.

**Implementation**:
- All component props typed explicitly
- Shared types in `src/types/index.d.ts` and `src/types/body.ts`
- No any/any[] except where intentional

---

## Decision 009 — Hash-based tab routing (no router dependency)

Use the URL hash (`#/dashboard`, `#/projects`, `#/analytics`, `#/settings`) as the single source of truth for tab navigation. App owns `activeTab`; Layout → Header/Sidebar all use one `onTabChange` callback. `hashchange` drives direct links, refresh, back/forward. The CustomEvent fallback is retained for standalone/backward-compatible callers.

**Rationale**: Fixes dead header navigation without adding React Router or changing the existing single-page architecture.

---

## Decision 010 — One Layout shell; hand-written utility CSS (no Tailwind)

App renders exactly one `Layout`. Pages return content only and must not wrap themselves in Layout. This project has no Tailwind; shell layout primitives (`app-shell`, `app-header`, `app-body`, `app-main`, `app-sidebar`, drawer/overlay behavior) live in `src/design-system/main.css` with real media queries and transforms.

**Rationale**: Duplicate Layouts caused duplicate fixed headers/sidebars and content overlap; missing Tailwind classes made `md:static`/`translate-x-0`/`text-white` no-ops.

**Rule for future work**: Define any new utility class in `main.css` (or use existing design tokens) rather than assuming Tailwind provides it.

---

## Decision 011 — Extend hand-written utility CSS; do not introduce Tailwind

Phase 2 found 82 utility classes used in JSX but not defined in `main.css` (grids, colors, spacing, hover/focus, sizing). We implement them in the existing design system rather than installing Tailwind.

**Rationale**: The shell, tokens and responsive behavior are already hand-written and browser-verified; adding Tailwind would introduce a second styling system, risk overriding the established scale/tokens, and require a build/config migration with no functional benefit.

**Rules**:
- Implement missing utilities in `src/design-system/main.css`, grouped and commented, using existing `--color-*`/`--space-*` tokens.
- Keep one spacing scale (4px grid). Do not add ad-hoc pixel values.
- Escape slash-variant selectors (`.bg-white\/50`, `.hover\:bg-purple-light\/50`).
- Prefer semantic component classes (`.card`, `.page-grid`, `.growth-preview`) for page-level layout over long arbitrary utility lists.

---

## Decision 012 — Semantic `.page-grid` for content + rail layouts

All four pages use `.page-grid` (single column below 1280px; `minmax(0,1fr) minmax(0,22rem)` at ≥1280px with `align-items:start`) instead of the previous `lg:grid-cols-[repeat(2,…),_minmax(0,32rem)]` arbitrary classes.

**Rationale**: With the 280px in-flow sidebar, a 32rem rail does not fit at 1024px; the old classes were also undefined in the CSS. The 22rem rail fits at 1280px+, and tablet/mobile get full-width cards. Grid children get `min-width:0` to prevent overflow.

**Rule**: Page-level two-column layouts use `.page-grid`; card grids use `grid-cols-1 lg:grid-cols-3` (not `md:`) so cards are not compressed next to the sidebar at tablet widths.

---

## Decision 013 — Dashboard becomes the AI Studio workspace; no Figma asset reuse

The Dashboard route renders the Figma AI Studio workspace (toolbar, three synchronized Three.js mannequin views, wardrobe, measurements dialog, page-scoped footer). Header, sidebar and the other three pages stay unchanged; `Layout` gained a `showFooter` prop so only Dashboard suppresses the global shell footer.

**Rationale**: The user asked for the full Figma page interface while keeping settings, analytics and the sidebar as they are. Keeping the existing shell avoids two competing layouts and preserves the already-verified navigation.

**3D approach**: `MannequinViewer` builds one procedural mannequin scene from Three.js primitives and renders it through three cameras (back/profile/front), re-rendering on state changes and resize. One WebGL renderer per panel; no textures, models or image assets. Garments are procedural meshes with an exclusive top slot.

**Asset rule**: Figma node `1:1233` is a read-only visual reference. No image or asset URLs from Figma were fetched. Garment thumbnails are original inline SVG; the footer logo reuses the project's existing B mark path; the human photographs are replaced by procedural geometry.

**State rule**: Measurements, worn items, removed items and filters are React session state only. Dialogs explicitly state that uploads/persistence are not connected; no credits are consumed and no success is simulated.

---

## Decision 014 — llama.cpp local development constraints (Phase 4)

Use llama.cpp strictly for local development and experimentation. Never expose llama.cpp or any local LLM inference in production. The AI abstraction layer (`src/lib/ai/`) separates vision models from the application, allowing future migration to Cloud-hosted inference without changing the frontend.

**Implementation** (corrected 2026-12-12):
- `src/lib/ai/llama-cpp.ts` — Client for llama.cpp's OpenAI-compatible API: `GET /health`, `GET /props`, `GET /v1/models`, `POST /v1/chat/completions` with `response_format: json_schema` and OpenAI multimodal content arrays.
- `src/lib/ai/bodyParameters.ts` — Type-safe builders and client-side validation for AI payloads.
- Default endpoint `http://127.0.0.1:8080`; configurable with `VITE_LLAMA_CPP_BASE_URL`.
- The first "migration" was a rename-only change that still used Ollama endpoints (`/api/tags`, `/api/show`, `/api/chat`) and port 11434. Those calls return 404 on llama.cpp and have been removed.
- The backend uses `backend/api/llama_cpp.py` as the single source for the server URL, optional model override, vision detection and structured requests.
- Production builds must not depend on local llama.cpp; the UI disables analysis when no vision model is present.

---

## Decision 015 — Component directory structure (Phase 4)

Organize features from UI primitives up:

**Directory hierarchy**:
```
src/
├── components/
│   ├── ui/          # Basic UI elements (Button, ImagePreview)
│   └── features/    # Feature modules (UploadPanel, MeasurementPanel, PhotoToMannequin)
├── hooks/           # Custom React hooks (useImageUpload)
├── lib/
│   └── ai/          # AI service abstractions (llama-cpp.ts, bodyParameters.ts)
└── types/           # TypeScript interfaces (body.ts, index.d.ts)
```

**Rationale**: Follows Phase 4 commit `d16d16c` which introduced this structure for maintainability. Components in `ui/` are reused across features; features encapsulate related functionality and their own UI when needed.

---

## Decision 016 — Backend API route stubs (Phase 4)

Create placeholder routes for future backend integration without implementing full logic yet.

**Routes created**:
- `/api/avatar/*` - Avatar creation, measurement handling, mannequin rendering
- `/api/tryon/*` - Try-on image generation endpoints
- `/api/upload/*` - Photo upload and file processing

**Implementation**: FastAPI routes stubbed in `backend/api/routes/`. Each route file defines the expected request/response schemas and basic validation, but actual implementation deferred until backend architecture is finalized.

**Correction (2026-12-12)**: the `/api` prefix was never implemented. The actual mounted paths are `/avatar`, `/upload`, and `/generate`; the double-prefixed variants were removed and verified via OpenAPI.

---

## Decision 017 — Deployment preparation workflow (Phase 4)

Two-stage deployment review: static config first, then CI/CD automation.

**Stage 1 - Static Config Review**:
- `wrangler.static.jsonc` prepared for user review
- Configuration reviewed manually by user before any deploy action
- No automated deployment occurs without explicit approval

**Stage 2 - CI/CD Automation**:
- `.github/workflows/deploy.yml` draft workflow created
- Workflow includes lint, TypeScript check, and build steps
- Preview deployment on PRs; production deployment on main/master push (manual trigger only)

**Rationale**: Separating config review from automation prevents accidental deploys. User must approve both the static config structure and the CI workflow before enabling automated builds.

**Correction (2026-12-12)**: `wrangler.static.jsonc` was invalid and has been removed; `wrangler.jsonc` is the single configuration. CI (`.github/workflows/ci.yml`) lints, type-checks, runs Worker and backend tests, and builds; it does not deploy. Deployment is manual and documented in Decision 023.

---

## Decision 018 — Selected generative models for the Arc A750 (8 GB VRAM)

- **Try-on**: CatVTON (ICLR 2025), 899.06M parameters, SD 1.5 inpainting bases, documented < 8 GB VRAM at 1024×768 bf16.
- **3D**: TripoSR, image-to-3D, ~6 GB VRAM with a CPU fallback.
- **Body estimation**: a vision-language model + mmproj loaded into llama.cpp (e.g. Qwen2.5-VL-7B/3B Q4).
- **General images (optional)**: SDXL 1.0 GGUF via stable-diffusion.cpp; FLUX only with CPU offload and not as a primary choice.

**Rationale**: The machine has 8 GB VRAM, not 16 GB, and 16 GB system RAM. The LLM and a diffusion model cannot share the GPU simultaneously. CatVTON is purpose-built for garment transfer and fits the VRAM budget; generic SDXL/FLUX models are not try-on models without additional conditioning.

**Rule**: No model weights are downloaded or installed without explicit approval. Model weights are never committed.

---

## Decision 019 — Honest failure semantics for AI endpoints

AI endpoints must not fabricate successful results:

- `/generate/tryon/estimate` → **422** when the loaded model lacks vision; **503** when llama.cpp is unreachable; **502** for invalid model output.
- `/generate/tryon` → **501** until a real try-on pipeline is installed.
- `/avatar/{id}/generate-mesh` → explicitly labels its output as a procedural placeholder.

**Rationale**: The previous fallback returned fixed measurements (92/70/96/168/38/22) as `"status": "success"` and a fake "processing" try-on response, violating the project's verification and honesty rules.

---

## Decision 020 — Single llama.cpp configuration module

`backend/api/llama_cpp.py` owns the base URL, optional model override, model discovery, vision detection and structured chat calls. Routes and health checks import from it.

**Rationale**: `main.py` and `tryon.py` previously defaulted to different models (`qwen2.5-vision:3b` vs `qwen3.5-9b`), and both duplicated HTTP logic. One module prevents drift.

---

## Status: ✅ llama.cpp MIGRATION CORRECTED (2026-12-12)

- Frontend client and backend now use llama.cpp's OpenAI-compatible API.
- Browser verification passed against llama.cpp 8080 with zero console errors.
- Backend smoke tests at migration time: 13/13 passed; current VLM smoke suite: 16/16 passed (2026-12-12).
- Vision estimation requires a VLM + mmproj (Qwen2.5-VL-7B was installed later on 2026-12-12; see the status section below); try-on and 3D generation remain unimplemented.
- Selected models (CatVTON, TripoSR) are documented but not installed.
- Migration changes are uncommitted at the time of this update.

---

## Historical status: Phase 4 complete — CI workflow enhanced for deployment review

- All Phase 4 work committed in commit `d16d16c`
- TypeScript and linting pass with 0 errors
- New component structure, types, hooks, and AI abstractions created
- Backend API route stubs prepared
- Deployment configuration (static config + CI workflow) enhanced with manual deployment commands
- Browser verification passed - visual state confirmed

### Phase 4 Enhancements Summary

**CI Workflow Finalization**:
- Enhanced `.github/workflows/deploy.yml` with actual deployment logic and manual approval gates
- Added production deployment checklist report generation
- Implemented artifact cleanup for older builds (>30 days)
- Configured read-only mode by default (safety feature)
- Preview deployment requires explicit secrets configuration

**Static Configuration**:
- `wrangler.static.jsonc` prepared with R2 bucket integration
- Environment variables for development/production separation
- CSP headers configured for production domain

**Documentation Updates**:
- DECISIONS.md: Added Phase 4 CI workflow decisions
- PROJECT_STATUS.md: Updated with deployment automation status
- AGENTS.md: Refreshed with new implementation guidelines

**No Design Changes**: All existing component styling, layout, and behavior preserved from browser-verified build.

> **Correction (2026-12-12)**: this historical summary is superseded. `wrangler.static.jsonc` was invalid and has been removed; CI now lints, type-checks, runs Worker and backend tests, and builds, but does not deploy. Deployment is manual (Decision 023).

---

## Status: VLM enabled and deployment readiness verified (2026-12-12)

### Decision 021 - Qwen2.5-VL-7B is the body-estimation VLM

`Qwen2.5-VL-7B-Instruct-GGUF` (Q4_K_M 4.68 GB + F16 mmproj 1.35 GB) is installed
under `E:\AI Models\llama.cpp\models\Qwen2.5-VL-7B-Instruct-GGUF` and served by
llama.cpp as `qwen2.5-vl-7b`. Verified with real image inference: structured
JSON, ~73 s uncached, ~15 tok/s generation (the direct test used 1,768 prompt
tokens).

**Stable flags**: `--device SYCL0 --n-gpu-layers 24 --ctx-size 8192
--image-max-tokens 1280 --no-mmproj-offload --parallel 1 --flash-attn off
--jinja --alias qwen2.5-vl-7b`.

**Rationale**: the initial 16,384-token configuration with the mmproj on the GPU
crashed the Intel Level Zero driver (`UR_RESULT_ERROR_DEVICE_LOST`) after four
consecutive vision requests on the 8 GB A750. Keeping the projector on the CPU,
capping image tokens, and halving the context stayed healthy through repeated
vision calls. Quality caveat: the model can misdescribe photo framing, so
measurements remain approximate and are labelled as such.

### Decision 022 - Bound and validate image payloads

`POST /generate/tryon/estimate` downscales the uploaded image to at most 1024 px
(JPEG q86) before base64-encoding, so direct API clients cannot force
multi-minute prompts or oversized payloads. Uploads are restricted to
JPEG/PNG/WebP/GIF, validated with Pillow (declared format plus full decode),
stored under a generated extension, and served with
`X-Content-Type-Options: nosniff`. SVG and arbitrary bytes with an image content
type are rejected.

**Rationale**: prompt processing dominates latency on the Arc A750, so a fixed
bound keeps one photo near 1,280 image tokens. Validating actual bytes prevents
using the upload origin to store HTML or other active content under an image
MIME type.

### Decision 023 - Workers Static Assets with an optional same-origin backend proxy

`worker/index.ts` forwards `/api/*` and `/uploads/*` to `env.BACKEND_URL`,
stripping hop-by-hop and Cloudflare headers and returning JSON 503 when the
variable is empty. `BACKEND_URL` stays empty in `wrangler.jsonc`; the deployed
UI works without a backend, and the proxy is enabled by setting a public HTTPS
origin. Deployment is manual (`npm run deploy`); GitHub Actions lints,
type-checks, runs Worker and backend tests, and builds, but does not deploy.

**Request-size behavior (corrected 2026-12-13)**: requests declaring a
`Content-Length` over 10 MiB are rejected with HTTP 413 before forwarding;
malformed lengths return HTTP 400. Bodies without a usable `Content-Length`
(including chunked/streamed uploads) flow through a `TransformStream` byte
counter while being forwarded, so the Worker never drains and then forwards a
consumed stream. Exceeding the limit errors the stream and returns HTTP 413.
The previous implementation read the stream to count it and then forwarded the
already-consumed body, and skipped validation whenever `Transfer-Encoding` was
present. Regression coverage lives in `worker/__tests__/proxy.test.ts`.

**Rationale**: same-origin proxying avoids CORS and mixed-content issues while
keeping the static deployment usable without paid infrastructure. A `localhost`
backend cannot be reached from a deployed Worker, and llama.cpp is not proxied,
so deployed photo analysis requires a user-provided CORS-enabled endpoint.

### Decision 024 - Allowlist avatar asset types and contain every asset path

`asset_type` on `PUT /avatar/{avatar_id}/upload` accepts only `mesh`,
`texture`, or `garment`; any other value returns 400 before a file is read.
Filenames are built from fixed server-side prefixes, a sanitized avatar id, a
sanitized stem, and a random suffix. Upload, procedural-mesh, and delete paths
are resolved and checked against `AVATAR_DIR` with `Path.is_relative_to`, so a
stored filename can never read or delete outside `backend/uploads/avatars`.
`UPLOAD_DIR` now treats both unset and empty values as `backend/uploads`, and
`backend/.env.example` no longer contains an active empty assignment.

**Rationale**: `asset_type` was previously interpolated into the filename, so a
value such as `../../evil` could write or delete outside the avatar directory.
An allowlist removes the injection point entirely; containment checks protect
against future callers or corrupted registry entries. Regression coverage lives
in `backend/tests/test_security_regressions.py`; the original 11 stdlib tests
were expanded to authenticated pytest coverage in Decision 026.

### Decision 025 - Static demo disclosure and asset-layer security headers

The routed workspace is explicitly presented as a static demo. `Layout` renders
a site-wide banner; the viewer states that the mannequin is procedural and that
“After” shows sample 3D garments rather than virtual try-on; demo wardrobe
stores carry a “Демо” badge; the toolbar says “5 демо кредита”; the photo section
is labelled “Локален workflow · демо” and explains that the image goes only to
the configured provider; session-only behavior and unimplemented navigation are
identified in the relevant dialogs, notes, and notices. `index.html` declares
Bulgarian, adds an accurate description, and sets `noindex, nofollow`.

Security headers for static assets live in `public/_headers`, copied by Vite to
`dist/client/_headers` and parsed by Workers Static Assets. The file sets CSP,
HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`,
`Permissions-Policy`, COOP, and CORP. The CSP allows same-origin scripts, inline
styles and Google Fonts, `data:`/`blob:` images, and `http:`/`https:` connections
so users can enter their own llama.cpp endpoint. `npm run build` runs
`scripts/verify-static-demo.mjs` to fail on missing headers or demo metadata.

**Rationale**: the assets layer serves static responses without invoking the
Worker, so `_headers` is the smallest mechanism that covers every asset. It also
avoids wrapping all traffic in the Worker just to add headers. The tradeoffs are
that Vite's dev and preview servers do not apply `_headers`, that the CSP must
allow broad
connect targets for user-configured inference, and that inline styles remain
allowed for the existing React/Three.js UI. These headers were verified on the
built output through `wrangler dev` and headless Chrome; no deployment has been
performed.

### Decision 026 - Local authentication and user-scoped persistence

Phase 2 starts with a local auth/persistence foundation instead of cloud
hosting. The backend uses SQLAlchemy with SQLite by default; `DATABASE_URL`
overrides it, and tables are created at startup (no migrations yet). Accounts
use Argon2id password hashes. Registration and login create an opaque random
session token; only its SHA-256 hash is stored. Authentication accepts the
HttpOnly `ai_studio_session` cookie (`SameSite=Lax`, `Secure` when the request
is HTTPS or carries `X-Forwarded-Proto: https`) or
`Authorization: Bearer <session>`. Session lifetime defaults to seven days and
is clamped by `SESSION_TTL_DAYS`.

Upload, avatar, and `/uploads` routes require authentication and query records
owned by the current user; cross-user access returns 404. Ordinary uploads
store metadata in the database and bytes on local disk or R2; avatar metadata
lives in the database while avatar asset files remain local. Image uploads
stream to a temporary file under a 10 MiB cap and are re-encoded to remove
metadata; avatar texture/garment images use the same validation, have their
client-supplied MIME type ignored in favour of the extension-derived type, and
are re-encoded as well. R2 reads/deletes go through the authenticated backend,
and storage errors are logged and returned as generic 502s. The Worker forwards
`cookie` and `authorization` headers and preserves `set-cookie`, so the
same-origin proxy can carry sessions.

**Rationale**: user isolation and durable metadata are prerequisites for
personal photos and avatars, and SQLite plus local files keep the milestone
testable without paid services or deployment. Cookie and bearer support covers
both browser and API clients. The tradeoffs are that there is no frontend auth
UI, database migrations, CSRF token, rate limiting, email verification, or
password reset yet; avatar assets do not use R2; and the Worker's 10 MiB request
cap is lower than the backend's 25 MiB avatar-asset cap.

### Decision 027 - Host-agnostic backend container

The FastAPI backend is packaged in `backend/Dockerfile` instead of being tied to
a specific host. The image uses Python 3.12 slim, installs runtime requirements,
runs as UID/GID 10001, stores mutable state under `/data`, and has a `/health`
healthcheck. CI builds the image and smoke-tests `/health` plus registration.
The image does not include TLS, a reverse proxy, database migrations, or
inference.

**Rationale**: Docker works with the candidate hosts without committing to one
before credentials and cost approval exist. A persistent `/data` volume matches
the current SQLite/local-upload design; a future PostgreSQL/R2 deployment can
override `DATABASE_URL` and `USE_R2`. The tradeoffs are that SQLite on a single
volume is not a multi-instance production database, `init_db()` is not a
migration framework, and no host, registry, or deployment has been selected or
performed.

### Decision 028 - Cloudflare Containers as the selected backend target

Cloudflare is the selected hosting target. The frontend and proxy remain on
Workers Static Assets. The FastAPI backend will run in Cloudflare Containers,
reached through a Durable Object gateway. Cloudflare Containers require the
Workers Paid plan ($5 USD/month plus included usage and overage); the current
account is on Workers Free, and the Wrangler OAuth token has no billing
permission, so the plan cannot be enabled from this session.

Container disk is ephemeral. SQLite and avatar files therefore need a durable
mechanism before this can be called persistent production storage. The viable
options are Container snapshots with the `durable_object` scheduling policy, or
moving metadata to a managed database and all uploads to R2. Snapshots are in
public beta, have a 30-day time-to-live that refreshes on restore, and capture
the filesystem rather than running processes. No deployment, container, or paid
plan has been created.
