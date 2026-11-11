# syntax=docker/dockerfile:1.7
# PROD-15 / D64: imagen de la API. Un solo proceso uvicorn detrás de Caddy.

FROM python:3.13.18-slim-bookworm AS build
COPY --from=ghcr.io/astral-sh/uv:0.13.7 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
WORKDIR /app
COPY pyproject.toml uv.lock ./
# Solo dependencias de ejecución, fijadas por uv.lock (PROD-05).
RUN uv sync --frozen --no-dev --no-install-project
COPY app ./app
COPY alembic ./alembic
COPY alembic.ini ./
RUN uv sync --frozen --no-dev

FROM python:3.13.18-slim-bookworm AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PATH="/app/.venv/bin:$PATH" \
    SAFE_ENVIRONMENT=production
# pip no se usa en ejecución (el venv lo arma uv en `build`) y sus librerías
# vendorizadas arrastraban CVEs altas (Trivy, CI-4): se elimina de la imagen.
RUN python -m pip uninstall --yes --quiet pip \
    && groupadd --system --gid 10001 safe \
    && useradd --system --uid 10001 --gid safe --no-create-home --shell /usr/sbin/nologin safe
WORKDIR /app
COPY --from=build --chown=root:root /app /app
USER safe
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health/ready', timeout=4).status == 200 else 1)"]
# Un worker (D64: el throttling vive en memoria del proceso). La IP real la
# deriva TrustedProxyMiddleware, así que uvicorn no interpreta cabeceras de proxy.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", \
     "--no-proxy-headers", "--no-server-header", "--timeout-graceful-shutdown", "20", \
     "--timeout-keep-alive", "5"]
