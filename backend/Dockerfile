# Production image for the FastAPI backend.
#
# Build from the repository root:
#   docker build -t ai-studio-backend backend
#
# Run with a persistent /data volume (database and local uploads):
#   docker run --rm -p 8000:8000 -v ai-studio-data:/data ai-studio-backend
#
# The container does not include a reverse proxy or TLS termination. Deploy it
# behind a trusted HTTPS proxy and set DATABASE_URL/UPLOAD_DIR as needed.
# syntax=docker/dockerfile:1

FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PORT=8000 \
    USE_R2=false \
    DATABASE_URL=sqlite:////data/db/ai_studio.db \
    UPLOAD_DIR=/data/uploads

WORKDIR /app

RUN groupadd --system app \
    && useradd --system --gid app --uid 10001 --create-home app \
    && mkdir -p /data/db /data/uploads \
    && chown -R app:app /data

COPY requirements.txt ./
RUN python -m pip install --upgrade pip \
    && python -m pip install -r requirements.txt

COPY main.py ./
COPY api ./api
RUN chown -R app:app /app

USER app

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3)"

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
