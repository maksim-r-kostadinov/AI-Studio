# Deployment Readiness

**Status:** Cloudflare is the selected target. The Phase 2 backend build is
containerized and locally smoke-tested. Cloudflare Containers requires the
Workers Paid plan, which is not enabled on the current account. No frontend,
Worker, or backend deployment has been performed. This is not a production-ready
application.

## Required services and credentials

| Item | Required value / permission | Status |
|---|---|---|
| Backend host | Cloudflare Containers | **Blocked**: account is on Workers Free; Containers requires Workers Paid ($5/month plus usage) |
| Billing access | A Cloudflare account with a payment method and the Workers Paid plan | **Missing**; Wrangler OAuth has no billing scope |
| Backend image registry | Cloudflare managed registry (Wrangler builds and pushes the image) | Available once Containers is enabled |
| Production database | `DATABASE_URL` and a durable store | **Missing**; Container disk is ephemeral |
| Persistent uploads | R2 or another durable store mounted/configured at `UPLOAD_DIR` | **Missing**; local `/data` is ephemeral |
| R2 (optional) | `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT` | An R2 bucket exists; S3 API credentials are not configured |
| Inference | A reachable HTTPS llama.cpp/VLM endpoint, or acceptance that vision stays unavailable | Missing |
| Cloudflare | Worker deploy permission for the current Cloudflare account | Available locally via Wrangler OAuth; billing scope absent; CI deploy token not configured |
| Frontend URL | HTTPS origin used in `ALLOWED_ORIGINS` and for smoke tests | Missing until deployment |
| TLS/reverse proxy | Cloudflare terminates TLS in front of the Worker | Available once deployed |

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

- Cloudflare Containers is selected, but the account is on Workers Free and the
  OAuth token cannot enable Workers Paid or add a payment method.
- Container disk is ephemeral. SQLite and local avatar files need Container
  snapshots (`durable_object` scheduling policy) or a move to a managed database
  plus R2 before representing them as durable production storage.
- No production R2 S3 credentials or inference endpoint.
- No frontend auth UI; routed pages do not call the protected APIs.
- Try-on returns 501 and 3D reconstruction is a placeholder.
- MEDIUM security follow-ups in `docs/PROJECT_STATUS.md` remain: CSRF/login
  CSRF, auth rate limiting, image decode-memory limits, and unauthenticated
  inference endpoints.
