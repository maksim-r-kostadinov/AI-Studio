# AI Studio - Project Status

**Last updated:** 2026-12-14
**Status:** local/demo workspace; **not production ready**.

## Git baseline and working tree

- Branch: `main`. Phase 2 milestone commits `a0fd21e`, `5688898`, and
  `5cc9bc3` are pushed to `origin/main`; `dd83766` corrected deployment-status
  notes and `864506d` added the backend container and deployment checklist.
- Baseline history includes `f5b0be9` (Phase 0/1 hardening), `8191aa3`, and the
  Phase 2 commits.
- Remote: `origin` → https://github.com/maksim-r-kostadinov/AI-Studio.
- Phase 0/1 were committed and pushed after explicit approval. GitHub Actions
  runs `49123179025` and `49123303002` passed.
- Phase 2 (local auth/persistence foundation) was implemented and locally
  verified on 2026-12-14. CI run `49227827159` for `a0fd21e` failed two
  Windows-style path tests on Linux; `5688898` makes backslash rejection
  consistent, and CI runs `49228014492` and `49228159039` passed.
- CI is green for the Phase 2 commits. CI run `49231303647` for `864506d`
  passed all three jobs, including the backend-container build and smoke test.
- Untracked local `test/` content is preserved and excluded from commits.
  `backend/data/`, `backend/uploads/`, and `.venv/` are ignored.

Phase 2 added:

- `backend/api/auth.py`, `db.py`, `models.py`, `images.py`, `storage.py`,
  `upload_utils.py`, `routes/auth.py`.
- Rewrote `backend/api/routes/upload.py` and `avatar.py`; updated
  `backend/main.py`, `requirements.txt`, `.env.example`, and `.gitignore`.
- Updated the Worker proxy and its tests.
- Reworked backend tests and added auth, avatar, and R2 coverage.
- Updated `README.md`, `docs/PROJECT_STATUS.md`, and `docs/DECISIONS.md`.

## Verified checks (2026-12-14, local)

| Check | Result |
|---|---|
| `backend\.venv\Scripts\python.exe -m pytest backend\tests -q` | Pass, 56 tests |
| `npx tsc -b --force` | Pass |
| `npm run lint` | Pass |
| `npm run test:worker` | Pass, 12 tests |
| `npm run build` | Pass (includes static-output verification; Vite reports a >500 kB client chunk warning) |
| `npx wrangler deploy --dry-run` | Pass (8 assets, 4.89 KiB Worker) |
| `docker build -t ai-studio-backend backend` | Pass; non-root image with healthcheck and `/data` volume |
| Container smoke test (local) | Pass: health, register, me, upload/serve/delete, logout, post-logout 401 |
| Live HTTP smoke test (uvicorn, temporary DB/uploads) | Pass: register, me, upload/serve, avatar/mesh, deletes, logout, post-logout 401 |
| Browser functional testing of Phase 2 | **Not performed** (no frontend auth UI in this milestone) |
| Live-server upload suite (`test/run_tests.py`) | Not rerun after auth changes; it predates required authentication |
| Actual Cloudflare deployment | Not performed; Cloudflare Containers requires the unenabled Workers Paid plan |
| Deployed backend / photo analysis | Not verified; no production inference path |

## Deployment preparation (2026-12-14)

- `backend/Dockerfile` builds a non-root Python 3.12 image with a healthcheck,
  `/data` volume defaults, and uvicorn on port 8000.
- `backend/.dockerignore` excludes tests, local data/uploads, environments, and
  databases from the image.
- CI job `backend-container` builds the image and runs a health/register smoke
  test. It does not deploy.
- Cloudflare is the selected target: Workers Static Assets for the frontend and
  Cloudflare Containers for the backend. Containers require the Workers Paid
  plan ($5/month plus usage); the account is on Workers Free.
- Wrangler OAuth has `workers` write access but no billing scope, so it cannot
  enable Workers Paid or add a payment method.
- `docs/DEPLOYMENT.md` lists required plan, database, storage, inference, and
  Cloudflare configuration, plus the ephemeral-disk limitation.
- No production database, R2 S3 credentials, inference endpoint, or paid plan
  has been configured. Nothing has been deployed.

## Phase 2 authentication and persistence

Implemented:

- Email/password registration and login with Argon2id password hashes.
- Opaque session tokens; only SHA-256 token hashes are stored.
- HttpOnly `ai_studio_session` cookie (`SameSite=Lax`; `Secure` when the request
  arrives over HTTPS or with `X-Forwarded-Proto: https`), 7-day default TTL
  (`SESSION_TTL_DAYS`, clamped to 1-30). `Authorization: Bearer <session>` is
  also accepted.
- `/auth/register`, `/auth/login`, `/auth/logout`, `/auth/me`. Auth responses
  use `Cache-Control: no-store`; login failures are generic.
- SQLAlchemy persistence with SQLite by default at
  `backend/data/ai_studio.db` (override with `DATABASE_URL`). Tables are created
  at startup; there are no migrations.
- `users`, `auth_sessions`, `uploads`, `avatars`, and `avatar_assets` tables.
- Every upload, avatar, and avatar asset is scoped to the signed-in user.
  Cross-user reads/deletes return 404.
- `/uploads/{filename}` requires authentication and a matching database record;
  arbitrary files in `UPLOAD_DIR` are not served. Avatar assets under
  `avatars/` are also owner-checked.
- Uploaded images are streamed to a temporary file with a hard 10 MiB cap,
  validated by Pillow, and re-encoded to strip EXIF, GIF comments/extensions,
  and other metadata.
- Ordinary image uploads support local disk or R2. R2 reads/deletes now go
  through the authenticated backend; R2 errors return a generic 502 without
  bucket/endpoint/credential details. Avatar assets remain on local disk.
- The Worker forwards `cookie` and `authorization` headers and preserves
  `set-cookie`; it no longer strips session credentials.
- The Worker still enforces a 10 MiB request cap on `/api/*` and `/uploads/*`.

Known gaps:

- No frontend registration/login UI. The routed Dashboard still uses demo state
  and browser object URLs and does not call the protected APIs.
- No rate limiting, email verification, password reset, account deletion, CSRF
  token, or multi-factor authentication. Cookie auth relies on `SameSite=Lax`
  and the same-origin proxy.
- No database migrations, backup, restore, or retention procedure.
- Avatar assets are not stored in R2, and the 25 MiB avatar-asset limit cannot be
  reached through the 10 MiB Worker proxy (direct backend access only).
- Sessions are not revoked when a password changes (password change is not
  implemented).
- `init_db()` runs at import/startup; a multi-process deployment would need a
  migration/initialization strategy.

## Current Worker request-body behavior

`worker/index.ts` enforces a 10 MiB (10 × 1024 × 1024 bytes) request limit.

- A valid `Content-Length` over 10 MiB is rejected with HTTP 413 **before** the
  body is touched or forwarded.
- A malformed `Content-Length` is rejected with HTTP 400.
- Requests without `Content-Length` are passed through a `TransformStream` byte
  counter. The body is forwarded as it is read; the Worker does not consume a
  stream and then forward the consumed stream.
- If the streamed body exceeds 10 MiB, the stream errors and the proxy returns
  HTTP 413.
- GET and HEAD requests without bodies work normally, and a POST with a null
  body is forwarded without a body.
- Session headers are forwarded; response `set-cookie` is preserved. Hop-by-hop
  headers, `origin`, `referer`, and Cloudflare client headers are removed, and
  proxy/security headers are added.

Known limitation: for a chunked body the 413 is produced while streaming. If the
upstream stops reading before the full client body is consumed, the remainder is
not read by the Worker.

## Test coverage

### Automated backend tests (`backend/tests`, run by pytest)

56 tests pass in-process without a running server. `tests/conftest.py` sets a
temporary `DATABASE_URL`, `UPLOAD_DIR`, and `USE_R2=false` before importing the
application.

- `test_auth_api.py` (9 tests): registration, normalized email and duplicate
  rejection, generic login failures, logout invalidation, bearer tokens, Argon2
  storage, expired-session rejection, secure cookie behind HTTPS proxy, and
  input validation with password redaction.
- `test_upload_api.py` (12 tests): authenticated upload/serve/delete, multipart
  field name, MIME/format validation, empty/oversized bodies, exact 10 MiB
  boundary, filename sanitization, EXIF/GIF metadata stripping, authentication
  required, and
  cross-user isolation.
- `test_avatar_api.py` (10 tests): persistence, listing/detail, bearer access,
  procedural mesh generation and serving, texture re-encoding, deletion of
  records/files, ownership isolation, authentication, measurement validation,
  missing file, and 25 MiB asset cap.
- `test_security_regressions.py` (16 tests): upload-directory configuration,
  path-resolution containment, authenticated serve/delete traversal rejection,
  orphan-file non-serving, cross-user upload isolation, avatar asset confinement
  and extension rules, compromised asset-row deletion safety, and avatar asset
  isolation.
- `test_r2_storage.py` (5 tests): fake R2 round trip, idempotent delete,
  sanitized storage errors, upload/serve/delete route integration, and R2
  failure sanitization.
- `test_tryon_utils.py` (4 tests): bounded image reading for the estimate
  endpoint (valid, empty/missing name, non-image type, and size limit).

### Worker tests (`worker/__tests__/proxy.test.ts`, Vitest)

Twelve tests cover GET/POST body handling, declared and streamed size limits,
chunked forwarding, the exact 10 MiB boundary, empty `BACKEND_URL`, credential
forwarding with preserved `Set-Cookie`, and security/proxy headers.

These run in Vitest's Node environment, not full `workerd`; the Wrangler dry-run
separately validates the bundle and deployment configuration.

### Live-server tests (not in CI)

`test/run_tests.py` is the manual 8-case upload runner. It requires a separately
started backend and defaults to `http://127.0.0.1:9003`; set
`AI_STUDIO_LIVE_URL` to override. It predates authentication and has not been
updated for the required session cookie; expect 401s until it is adapted.

`test/upload_test.py` is an opt-in pytest live suite (6 tests), skipped unless
`AI_STUDIO_LIVE_URL` is set. It likewise predates authentication.

## Backend limitations

- SQLite is the default and is suitable for local development only; there are no
  migrations or production database configuration.
- Uploads are re-encoded through Pillow, which may alter quality/animation; this
  is intentional metadata stripping, not byte-preserving storage.
- Avatar assets stay on local disk even with R2 enabled.
- `POST /generate/tryon` returns HTTP 501; CatVTON is not installed.
- `/avatar/{id}/generate-mesh` writes a labelled procedural OBJ box, not the
  Three.js mannequin.
- The backend binds `127.0.0.1` when started with `python main.py`; a production
  host must provide a container/process configuration and a reachable bind.
- No structured logging, request IDs, storage readiness probe, monitoring, or
  alerts are configured.
- The Worker's 10 MiB cap is lower than the backend's 25 MiB avatar-asset cap.

## Deployment configuration

- The project deploys **Cloudflare Workers Static Assets**, not Cloudflare
  Pages. `wrangler.jsonc` is the only Wrangler configuration.
- `assets.run_worker_first` sends `/api/*` and `/uploads/*` to the Worker.
- `public/_headers` is copied to `dist/client/_headers` and applies CSP, HSTS,
  `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`,
  `Permissions-Policy`, COOP, and CORP to static assets. Vite's dev and preview
  servers do not apply this file.
- `vars.BACKEND_URL` is empty. The deployed proxy therefore returns JSON HTTP
  503 for API and upload requests. The static UI remains loadable.
- A `localhost` `BACKEND_URL` cannot be reached by a deployed Worker.
- Deployment is manual (`npm run deploy`); no deployment has been performed.
- CI is `.github/workflows/ci.yml`. It runs frontend lint, type-check, Worker
  tests, production build, and backend pytest. It does not deploy. See GitHub
  Actions for the result of the Phase 2 commit.

## AI inference and product workflow

- Photo analysis runs in the browser against a user-supplied llama.cpp endpoint
  (default `http://127.0.0.1:8080`). The Worker and FastAPI backend do not proxy
  llama.cpp.
- The vision model is local **Qwen2.5-VL-7B-Instruct** on an Intel Arc A750
  (8 GB VRAM) with llama.cpp. It is reachable only from the local machine unless
  the operator exposes a CORS-enabled endpoint.
- Deployed visitors cannot reach the local GPU, and no production inference
  service exists.
- DeepSeek is a development tool only. It is not an application runtime
  dependency and is not configured in the application.
- The only routed page is the Dashboard. Projects, Analytics, and Settings are
  not routed; the upload/avatar API hooks are used only by unrendered
  components.
- Wardrobe items are seeded demo data and browser object URLs; they are lost on
  reload. Measurements and worn items are React session state and are also lost
  on reload.
- The “After” view toggles pre-modelled jacket/jeans; it is not AI try-on. The
  viewer note and site-wide demo banner state this explicitly.
- The site-wide demo banner, “Демо” wardrobe badges, demo credits, local-workflow
  label, privacy note, and navigation notices identify mock/unimplemented
  functionality.

## Mannequin limitations

- The mannequin is procedural Three.js geometry (lathe torso, limb primitives),
  not a reconstruction from the user’s photo.
- Chest/waist/hip bands and height/weight scaling use clamped hard-coded
  ratios. There is no anatomical calibration, garment drape, collision, or fit
  validation.
- The backend mesh export is a separate placeholder box, not the rendered
  mannequin.

## Security posture

Implemented:

- Argon2id password hashing; SHA-256-hashed opaque session tokens; HttpOnly
  session cookies; secure cookies behind HTTPS; expired-session cleanup.
- Authentication required on upload, avatar, and `/uploads` routes; owner checks
  prevent cross-user access.
- 10 MiB Worker limit with 413 responses and streamed-body counting; 10 MiB
  image and 25 MiB avatar-asset limits in the backend.
- MIME allowlist, Pillow format/full-decode validation, metadata-stripping
  re-encoding, server-generated filenames, and `Path.is_relative_to`
  containment checks.
- R2 failures are logged server-side and returned as generic 502s; objects are
  served through the authenticated backend.
- Worker forwards session credentials, preserves `Set-Cookie`, removes
  hop-by-hop/Cloudflare headers, and adds `X-Content-Type-Options`,
  `X-Frame-Options`, and CSP to proxied responses.
- Validation-error responses redact submitted password values.
- Static assets receive CSP, HSTS, `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`,
  `Permissions-Policy`, COOP, and CORP from `public/_headers`.
- No secrets were found in tracked files; `.dev.vars`, `backend/.env`, the local
  database, and model weights are ignored or outside the repository.

Not implemented:

- Frontend auth UI, CSRF tokens, rate limiting, abuse protection, WAF rules,
  email verification, password reset, account deletion, and MFA.
- Retention, backup, restore, and rollback procedures.
- Virus/content scanning and structured/PII-safe logging with alerts.

### Security review follow-ups (2026-12-14, pre-deployment)

The local Phase 2 review found no blocker or high-severity issue. The following
items must be addressed or explicitly accepted before exposing the backend:

- **MEDIUM - CSRF/login CSRF**: cookie-auth state-changing routes rely on
  `SameSite=Lax` and the same-origin Worker; there is no CSRF token or Origin
  validation. Login/registration require no existing session, so login CSRF
  remains possible. The Worker also removes `Origin`/`Referer`, so a backend
  origin check would need a Worker-side check or forwarded origin.
- **MEDIUM - brute force**: no rate limiting, lockout, or CAPTCHA on
  registration/login. Login messages are generic, but unknown emails skip the
  Argon2 verification and can be distinguished by timing.
- **MEDIUM - decode-memory DoS**: Pillow uses its default decompression-bomb
  threshold; there is no explicit pixel-dimension or animation-frame cap.
  Add limits before accepting untrusted public uploads.
- **MEDIUM - unauthenticated inference**: `/generate/tryon` and
  `/generate/tryon/estimate` do not require authentication and can consume the
  local llama.cpp/GPU. Add auth and quotas before exposing the backend.
- **LOW - private caching**: `/uploads` responses use
  `Cache-Control: private, max-age=300`; consider `no-store` for private photos.
- **LOW - local CORS breadth**: any `http://localhost:<port>`/`127.0.0.1` origin
  is allowed with credentials. Restrict this outside local development.
- **LOW - forwarded-proto trust**: direct backend requests can set
  `X-Forwarded-Proto`; production must terminate TLS at a trusted proxy that
  sanitizes this header.
- **Cleanup**: `backend/.venv` files exist in early Git history, although the
  current tree does not track them. Do not rewrite history for this milestone;
  handle repository-size cleanup separately.

## Known blockers for production

1. No deployed FastAPI backend; `BACKEND_URL` is empty, so `/api/*` returns 503.
2. No frontend authentication UI or protected API usage on routed pages.
3. No production database/migrations, backup, or session/account lifecycle.
4. No production inference path for Qwen2.5-VL; browser access to localhost is
   not viable for visitors.
5. No virtual try-on implementation (HTTP 501).
6. No rate limiting or cost controls.
7. Cloudflare is selected, but Cloudflare Containers requires the Workers Paid
   plan. The account is on Workers Free, and the current OAuth token cannot
   change billing or add a payment method.
8. Deployment also requires a durable database/upload design (Container disk is
   ephemeral), a production inference path, and resolution or acceptance of the
   pre-deployment security follow-ups. The Phase 2 commits are pushed and CI is
   green.

The static CSP allows all `http:`/`https:` connect targets because the llama.cpp
endpoint is user-configurable; this is broader than a single-origin app. It does
not make a deployed HTTPS page able to reach arbitrary LAN HTTP endpoints, which
browsers may block as mixed or private-network content. `_headers` is not applied
by Vite's dev or preview servers, so local header checks use the built output and
`wrangler dev`.

## Next step

Phase 2's first milestone (local auth/persistence foundation) is implemented,
verified locally, committed, pushed, and CI-green. Cloudflare is the selected
target, but it is **not deployed**. The immediate blocker is the Workers Paid
plan required by Cloudflare Containers; the account is on Workers Free and this
session cannot change billing. After the plan is enabled, the backend still
needs a durable database/upload design (Container disk is ephemeral), a
production inference path, and the security follow-ups. Frontend auth UI,
live-server test adaptation, and protected API usage on routed pages remain
future work. No Phase 3 feature-page implementation is present in the
repository; `864506d` adds deployment preparation only.
