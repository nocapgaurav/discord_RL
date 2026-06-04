# ─── Frontend build stage ───
# Pinned to pnpm v10 — v11 ships breaking changes (Node 22+ required, config
# moved out of package.json into pnpm-workspace.yaml, new security defaults).
# The version of pnpm is pinned to match the `packageManager` field in
# package.json so a re-tag doesn't silently change the build behavior.
FROM node:20-bullseye-slim AS frontend-build
WORKDIR /app/frontend
RUN npm install -g pnpm@10.33.4

# Copy BOTH package.json and lock file - layer only rebuilds when deps change
COPY frontend/package.json frontend/pnpm-lock.yaml ./

# Cache mount keeps the pnpm store across builds (even across platforms).
# --ignore-scripts: the `postinstall` hook (scripts/build-emoji.mjs) needs the
# scripts/ dir, which isn't in this deps-only layer yet. We run it explicitly
# after the full source is copied, below — this keeps the install layer cached
# on package.json/lockfile only.
RUN --mount=type=cache,target=/root/.local/share/pnpm/store,id=pnpm \
    pnpm install --frozen-lockfile --ignore-scripts

COPY frontend/ .
# Run the emoji asset pipeline (skipped above) now that scripts/ is present,
# then build. build-emoji.mjs generates public/emoji/, which next build bundles.
RUN pnpm run postinstall && pnpm build

# ─── Backend dependencies stage ───
FROM python:3.13-slim AS backend-build
WORKDIR /app/backend

# Pin the venv location so it lands at /app/backend/.venv regardless of how
# uv is invoked. This also makes the COPY --from=backend-build in the final
# stage deterministic.
ENV UV_PROJECT_ENVIRONMENT=/app/backend/.venv

# Cache apt packages across builds
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt/lists,sharing=locked \
    apt-get update \
    && apt-get install -y --no-install-recommends build-essential pkg-config git

RUN pip install --no-cache-dir uv

# Copy dependency spec + lock file only
COPY backend/pyproject.toml backend/uv.lock* ./

# Cache the uv/pip cache directory - this is the BIG win for Python
RUN --mount=type=cache,target=/root/.cache/uv,id=uv \
    uv sync --no-dev

# Now copy app code (does NOT re-trigger dependency install).
# IMPORTANT: this runs AFTER `uv sync`, and the host's `backend/.venv/` must
# NOT leak in here — if it does, it overwrites the fresh Linux venv with a
# macOS arm64 venv whose `bin/python` symlink dangles. `.dockerignore`
# excludes `**/.venv` to prevent that; the verification step below catches
# any future regression of this bug.
COPY backend/ .

# Fail the build loudly if the venv layout is broken at this point — either
# because uv didn't produce one, OR because the COPY above clobbered it with
# a host-local venv that has dangling symlinks. Running the check AFTER the
# COPY (not before) is critical: the previous failure mode was that uv
# produced a valid venv, the pre-COPY check passed, then `COPY backend/ .`
# overwrote `.venv/bin/` with macOS binaries.
RUN test -x /app/backend/.venv/bin/python \
    && test -x /app/backend/.venv/bin/uvicorn \
    && /app/backend/.venv/bin/python --version \
    || (echo "ERROR: /app/backend/.venv/bin is broken in backend-build stage" \
        && ls -la /app/backend/.venv/bin 2>/dev/null \
        && exit 1)

# ─── Node runtime source stage ───
# Pinned upstream image is the source of truth for the runtime Node binary;
# avoids `curl | bash` for the NodeSource setup script and removes the
# unpinned-`nodejs`-via-apt supply-chain dependency. The COPY in the final
# stage below pulls a deterministic Node 20 from this image.
FROM node:20-bullseye-slim AS node-runtime

# ─── Final runtime stage ───
FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt/lists,sharing=locked \
    apt-get update \
    && apt-get install -y --no-install-recommends curl supervisor nginx sqlite3

# Copy ONLY the Node 20 binary from the pinned upstream image. The runtime
# image needs `node` to invoke `node /app/frontend/node_modules/next/dist/bin/next`
# from `docker/supervisor.conf`; nothing here uses npm/npx, so we don't drag
# them in (they're shell stubs whose symlinks Docker COPY would dereference
# into broken scripts anyway). This replaces the previous
# `curl https://deb.nodesource.com/setup_20.x | bash -` flow — no remote-script
# execution at build time, reproducible binary across rebuilds.
COPY --from=node-runtime /usr/local/bin/node /usr/local/bin/node

WORKDIR /app

COPY . .
COPY docker/nginx.conf /etc/nginx/nginx.conf
COPY docker/supervisor.conf /etc/supervisor/conf.d/supervisor.conf

RUN chmod +x ./docker/start.sh

COPY --from=frontend-build /app/frontend/.next frontend/.next
COPY --from=frontend-build /app/frontend/node_modules frontend/node_modules

# Bring in the backend source first, THEN the venv. Order matters: copying the
# whole /app/backend tree after the venv copy was clobbering the .venv layout
# (resulting in `ENOENT: /app/backend/.venv/bin/uvicorn` at supervisor start
# and `502 Bad Gateway` from nginx because the backend never came up).
COPY --from=backend-build /app/backend /app/backend
# Explicit re-copy for defense-in-depth (already included above, but ensures .venv is intact)
COPY --from=backend-build /app/backend/.venv /app/backend/.venv

# Final defense: verify the venv survived the COPYs before we EXPOSE 80.
RUN test -x /app/backend/.venv/bin/python \
    && test -x /app/backend/.venv/bin/uvicorn \
    || (echo "ERROR: /app/backend/.venv/bin missing in final image" \
        && ls -la /app/backend/.venv 2>/dev/null \
        && exit 1)

ENV PATH="/app/backend/.venv/bin:$PATH"

RUN cd /app/backend && python scripts/sync_state_and_triggers.py

# Each container gets its own copy of /app/backend/data, seeded from the image.
# Set RL_ENV_DATABASE_SEED to an in-container path to launch against a
# different DB; see README "Launching with a different DB".
VOLUME ["/app/backend/data", "/app/backend/uploads"]

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
CMD curl -fsS http://localhost/api/health || exit 1

CMD ["./docker/start.sh"]
