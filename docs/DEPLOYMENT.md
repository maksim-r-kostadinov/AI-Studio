# Deployment Readiness

**Status:** Phase 2 backend build is containerized and locally smoke-tested.
No frontend, Worker, or backend deployment has been performed. This is not a
production-ready application.

## Required services and credentials

| Item | Required value / permission | Status |
|---|---|---|
| Backend host | Account and API token/CLI access for the chosen host (Fly.io, Render, Railway, a VPS, or Cloudflare Containers) | **Missing**; no host selected |
| Backend image registry | Registry credentials if the host does not build from the repository | Missing |
| Production database | `DATABASE_URL` and credentials, or a persistent volume for SQLite | Missing |
| Persistent uploads | Volume/path mounted at `UPLOAD_DIR` | Missing |
| R2 (optional) | `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT` | An R2 bucket exists; S3 API credentials are not configured |
| Inference | A reachable HTTPS llama.cpp/VLM endpoint, or acceptance that vision stays unavailable | Missing |
| Cloudflare | Worker deploy permission for the current Cloudflare account | Available locally via Wrangler OAuth; CI deploy token not configured |
| Frontend URL | HTTPS origin used in `ALLOWED_ORIGINS` and for smoke tests | Missing until deployment |
| TLS/reverse proxy | Trusted HTTPS termination that sanitizes `X-Forwarded-Proto` | Missing |

Do not commit these values. Supply them through the host's secret manager or
environment configuration.

## Backend environment

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | SQLAlchemy URL. Defaults to `sqlite:////data/db/ai_studio.db` in the image |
| `UPLOAD_DIR` | Local upload directory. Defaults to `/data/uploads` |
| `USE_R2` | `true` to store ordinary uploads in R2; avatar assets remain local |
| `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT` | Required when `USE_R2=true` |
| `ALLOWED_ORIGINS` | Comma-separated deployed frontend origin(s) |
| `SESSION_TTL_DAYS` | Session lifetime, clamped to 1-30; default 7 |
| `LLAMA_CPP_BASE_URL` | Reachable OpenAI-compatible inference base URL |
| `LLAMA_CPP_MODEL`, `LLAMA_CPP_TIMEOUT` | Optional model pin and timeout |
| `PORT` | Backend port; the image exposes 8000 |

The container runs as UID/GID `10001` and needs a writable `/data` volume.
Mount it at `/data`; Docker initializes an empty named volume with the image's
ownership.

## Build and run

```powershell
docker build -t ai-studio-backend backend
docker run --rm -p 8000:8000 -v ai-studio-data:/data `
  -e ALLOWED_ORIGINS=https://example.invalid ai-studio-backend
```

CI builds the image and runs a health/register smoke test in the
`backend-container` job.

## Database and migrations

There is no migration framework yet. `init_db()` creates missing tables at
startup. That is acceptable for a new empty database but not for schema changes
to an existing production database. Before any production schema change:

1. Back up the database.
2. Add and validate a migration (Alembic or equivalent).
3. Run only non-destructive migrations.

## Deployment sequence

1. Provision the database and persistent upload volume.
2. Start the backend container and verify `/health`.
3. Configure R2 and inference values if those features are enabled.
4. Verify `/auth/register`, `/auth/login`, `/auth/me`, upload/serve/delete, and
   logout through HTTPS.
5. Set `vars.BACKEND_URL` in `wrangler.jsonc` to the backend HTTPS origin.
6. Run `npm run build` and `npx wrangler deploy --dry-run`.
7. Deploy the Worker with `npm run deploy`.
8. Run end-to-end smoke tests against the deployed frontend and backend.

## Rollback

- Keep the previous Worker version and backend image tag available.
- Roll back the Worker with Wrangler's version/deployment rollback command.
- Redeploy the previous backend image tag without deleting the database or
  upload volume.
- Do not delete production buckets, volumes, or user files during rollback.

## Current blockers

- No backend host selected, no host credentials, and no registry.
- No production database or persistent volume.
- No R2 S3 credentials or inference endpoint.
- No frontend auth UI; routed pages do not call the protected APIs.
- Try-on returns 501 and 3D reconstruction is a placeholder.
- MEDIUM security follow-ups in `docs/PROJECT_STATUS.md` remain: CSRF/login
  CSRF, auth rate limiting, image decode-memory limits, and unauthenticated
  inference endpoints.
