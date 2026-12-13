# AI Studio - Project Status

**Last updated:** 2026-12-13
**Status:** local/demo workspace; **not production ready**.

## Git baseline and working tree

- Branch: `main` (renamed from `master` to match the GitHub default)
- Baseline commit: `f5b0be9` — the Phase 0/1 hardening commit
  `feat: harden worker and static demo security` (2026-12-13).
- `main` and `origin/main` contain this baseline plus documentation updates.
- `8ebe9a4` is an ancestor of HEAD.
- Remote: `origin` → https://github.com/maksim-r-kostadinov/AI-Studio
  (public repository).
- `main` was pushed on 2026-12-13, and local `main` tracks `origin/main`.
- GitHub Actions run `49123179025` completed successfully (frontend and
  backend jobs). CI lints, type-checks, tests, and builds; it does not deploy.
- The working tree is clean except for untracked local `test/` content.

Tracked modifications present at the start of Phase 0 (user security work,
preserved and included in the commit):

- `backend/api/routes/avatar.py`
- `backend/api/routes/tryon.py`
- `backend/api/routes/upload.py`
- `docs/PROJECT_STATUS.md`
- `worker/index.ts`

Untracked at the start of Phase 0 (user/local artifacts, not deleted):

- `TEMP/` (ignored)
- `test/` (still untracked)

Phase 0 and Phase 1 were committed together on 2026-12-13 after explicit
approval and pushed to `origin/main`. No reset, clean, or deployment was
performed. Phase 1 modified `src/App.tsx`, `src/pages/Dashboard.tsx`,
`src/components/features/Layout.tsx`, `src/components/features/Sidebar.tsx`,
`src/components/features/PhotoToMannequin.tsx`,
`src/design-system/main.css`, `index.html`, `package.json`, `README.md`, and
these docs. It added `public/_headers` and
`scripts/verify-static-demo.mjs`.

## Verified checks (2026-12-13)

| Check | Result |
|---|---|
| `npx tsc -b --force` | Pass |
| `npm run lint` | Pass |
| `npm run test:worker` | Pass, 11 tests |
| `npm run build` | Pass (includes static-output verification; Vite reports a >500 kB client chunk warning) |
| `npx wrangler deploy --dry-run` | Pass (8 assets, 4.98 KiB Worker) |
| `wrangler dev` static headers | Pass: 1 valid header rule; `_headers` values returned on `/` and the JS bundle |
| Headless Chrome, production build under the `_headers` CSP | Pass: desktop 1440×1000 and mobile 390×844; no console errors, CSP violations, or overflow |
| `backend\.venv\Scripts\python.exe -m pytest backend\tests -q` | Pass, 20 tests |
| `test/run_tests.py` against a fresh backend on port 9013 | Pass, 8/8 live tests |
| `pytest test/upload_test.py -m live` against the same backend | Pass, 6 tests |
| Actual Cloudflare deployment | Not performed |
| Deployed photo analysis | Not verified; no production inference path |

The previous claims that the tree was clean, that the repository had no
commits, and that chunked uploads always returned 413 were incorrect. They are
superseded by this document.

## Current Worker request-body behavior

`worker/index.ts` enforces a 10 MiB (10 × 1024 × 1024 bytes) request limit.

- A valid `Content-Length` over 10 MiB is rejected with HTTP 413 **before** the
  body is touched or forwarded.
- A malformed `Content-Length` is rejected with HTTP 400.
- Requests without `Content-Length` (including chunked/streamed uploads) are
  passed through a `TransformStream` byte counter. The body is forwarded as it
  is read; the Worker does not consume a stream and then forward the consumed
  stream.
- If the streamed body exceeds 10 MiB, the stream errors and the proxy returns
  HTTP 413.
- GET and HEAD requests without bodies work normally, and a POST with a null
  body is forwarded without a body.
- Existing routing (`/api/*`, `/uploads/*`), hop-by-hop header filtering, the
  empty-`BACKEND_URL` 503 response, and the existing security headers are
  preserved.

Known limitation: for a chunked body, the 413 is produced while streaming. If
the upstream stops reading before the full client body is consumed, the
remainder is not read by the Worker. Declared `Content-Length` requests are
rejected before any forwarding.

## Test coverage

### Automated backend tests (`backend/tests`, run by pytest)

`test_security_regressions.py` contains 11 tests:

- Upload directory configuration: unset, empty, and custom `UPLOAD_DIR`.
- Upload serve/delete path confinement (including `../` and absolute paths).
- Avatar asset upload/delete confinement and server-generated names.
- Avatar asset-type allowlist and extension rules.
- Deletion ignores filenames outside the avatar directory.

`test_upload_api.py` contains 9 in-process FastAPI `TestClient` tests:

- Valid PNG upload, serve, and delete.
- The multipart field must be named `file` (wrong field returns 422).
- Unsupported MIME type, malformed image, and declared/actual format mismatch.
- Empty upload and oversized upload (413).
- Exactly 10 MiB reaches image validation (400), proving the size boundary is
  inclusive.
- Traversal filenames are sanitised and stored inside `UPLOAD_DIR`.

These 20 tests do **not** require a running server and are the backend gate in
CI.

### Worker tests (`worker/__tests__/proxy.test.ts`, Vitest)

Eleven tests cover:

- GET without a body.
- POST with a null body.
- `Content-Length` over the limit (413, upstream not called).
- Invalid `Content-Length` (400).
- Streamed body under the limit forwarded intact.
- Chunked body under the limit forwarded intact.
- Streamed body over the limit (413).
- A `Content-Length` that understates a body over the limit (413 while
  streaming).
- A body of exactly 10 MiB forwarded intact (inclusive boundary).
- Empty `BACKEND_URL` (503).
- Header stripping and security/proxy headers.

Environment limitation: these tests run in Vitest's Node environment against the
Worker module. They exercise proxy logic and Web Streams but are not a full
`workerd` runtime integration test. `npx wrangler deploy --dry-run` separately
validates the Worker bundle and deployment configuration.

### Live-server tests (not in CI)

`test/run_tests.py` is the manual 8-case runner. It requires a separately
started backend and defaults to `http://127.0.0.1:9003`; set
`AI_STUDIO_LIVE_URL` to override. It verifies valid JPEG, 20 MiB rejection,
exactly 10 MiB acceptance, 10 MiB + 1 byte rejection, malformed JPEG, empty
file, HTML disguised as an image, and a valid image under the limit.

`test/upload_test.py` is an opt-in pytest live suite (6 tests), skipped unless
`AI_STUDIO_LIVE_URL` is set. It covers valid JPEG, oversized body, malformed
image, empty file, HTML disguised as an image, and unsupported MIME type.

## Backend limitations

- `backend/api/routes/upload.py` still accumulates the full file in memory
  (`content += chunk`) after chunked size checks; a streaming failure falls
  back to an unbounded `await file.read()`.
- Uploads are stored as original bytes; EXIF metadata (including location) is
  preserved.
- Uploads are local disk by default. R2 upload exists through boto3, but
  `/uploads` serving and `DELETE /upload/image/{filename}` only handle local
  disk, and R2 errors can include endpoint/bucket details.
- The avatar registry is an in-memory dictionary and is lost on restart; it is
  not safe for multiple backend processes.
- There is no authentication, authorization, user isolation, rate limiting, or
  database.
- `POST /generate/tryon` returns HTTP 501; CatVTON is not installed.
- `/avatar/{id}/generate-mesh` writes a labelled procedural OBJ box, not the
  Three.js mannequin.
- The backend binds `127.0.0.1` when started with `python main.py`; a production
  host must provide a container/process configuration and a reachable bind.
- No structured logging, request IDs, readiness probe for storage, or
  monitoring/alerts are configured.

## Deployment configuration

- The project deploys **Cloudflare Workers Static Assets**, not Cloudflare
  Pages. `wrangler.jsonc` is the only Wrangler configuration.
- `assets.run_worker_first` sends `/api/*` and `/uploads/*` to the Worker.
- `public/_headers` is copied to `dist/client/_headers`. Wrangler parses it and
  applies CSP, HSTS, `X-Content-Type-Options`, `X-Frame-Options`,
  `Referrer-Policy`, `Permissions-Policy`, COOP, and CORP to static asset
  responses. Vite's dev and preview servers do not apply this file.
- `vars.BACKEND_URL` is empty. The deployed proxy therefore returns JSON HTTP
  503 for API and upload requests. The static UI remains loadable.
- A `localhost` `BACKEND_URL` cannot be reached by a deployed Worker.
- Deployment is manual (`npm run deploy`); no deployment has been performed.
- CI is `.github/workflows/ci.yml`. It runs frontend lint, type-check, Worker
  tests, production build, and backend pytest. It does not deploy.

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
  functionality. Footer/newsletter/navigation items show demo notices.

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

- 10 MiB Worker limit with 413 responses and streamed-body counting.
- Backend 10 MiB upload limit and 25 MiB avatar-asset limit.
- MIME allowlist, Pillow format/full-decode validation, server-generated
  filenames, and `Path.is_relative_to` containment checks.
- Worker strips cookies and authorization, hop-by-hop headers, and Cloudflare
  client headers; it adds `X-Content-Type-Options`, `X-Frame-Options`, and CSP
  to proxied responses.
- Static assets receive CSP, HSTS (`max-age=31536000`), `X-Content-Type-Options:
  nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`,
  `Permissions-Policy`, COOP, and CORP from `public/_headers`. The CSP has no
  inline scripts, allows Google Fonts, `data:`/`blob:` images, and
  `http:`/`https:` connections for the user-configured llama.cpp endpoint.
- No secrets were found in tracked files; `.dev.vars`, `backend/.env`, and
  model weights are ignored or outside the repository.

Not implemented:

- Authentication, authorization, user isolation, and account lifecycle.
- Rate limiting, abuse protection, WAF rules, and inference cost caps.
- Retention, deletion-by-user, backup, restore, and rollback procedures.
- Virus/content scanning and EXIF stripping.
- Structured logs, request IDs, PII redaction, and alerts.

The Worker’s deletion of `authorization` and `set-cookie` is a blocker for
session auth through the proxy and must be revisited in Phase 2.

## Known blockers for production

1. No deployed FastAPI backend; `BACKEND_URL` is empty, so `/api/*` returns 503.
2. No authentication or user isolation for personal photos and avatars.
3. No persistent database; avatars, wardrobe, and measurements do not survive.
4. No production inference path for Qwen2.5-VL; browser access to localhost is
   not viable for visitors.
5. No virtual try-on implementation (HTTP 501).
6. Backend upload buffering, EXIF retention, R2 parity, and error leakage.
7. No rate limiting or cost controls.
8. Docs and historical status sections elsewhere may still describe superseded
   Phase 4 plans; this file and the current README are authoritative.

The static CSP allows all `http:`/`https:` connect targets because the
llama.cpp endpoint is user-configurable; this is broader than a single-origin
app. It does not make a deployed HTTPS page able to reach arbitrary LAN HTTP
endpoints, which browsers may block as mixed or private-network content.
`_headers` is not applied by Vite's dev or preview servers, so local header
checks use the built output and `wrangler dev`.

## Next step

Phase 1 is implemented and verified locally: static demo disclosure, accurate
labels, and static-asset security headers. It has **not** been deployed.
Deployment remains a separate action requiring explicit approval. Phase 2
covers backend hosting, authentication, persistence, and storage.
