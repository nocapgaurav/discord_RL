#!/usr/bin/env bash
# Modes (first arg):
#   --dev                     Local FE+BE build; always re-seeds the DB (pnpm reset)
#   fp | --force-pull         pull_db.sh --force-pull, then docker build
#   (default)                 pull_db.sh (skips if DB exists), then docker build
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")" && pwd)"
APP_CONFIG="${REPO_ROOT}/app.config"
MODE="${1:-}"

# Pull the DB snapshot from the maintainer S3 mirror. No-op when the database
# is already present.
ensure_db() {
    local force="${1:-}"
    "$REPO_ROOT/scripts/pull_db.sh" ${force:+--force-pull}
}

case "$MODE" in
    --dev)
        echo "[*] Skipping DB pull for --dev build (will be re-seeded from scratch)"
        ;;
    fp|--force-pull)
        ensure_db --force-pull
        ;;
    "")
        ensure_db
        ;;
    *)
        echo "Error: unknown mode '$MODE'" >&2
        echo "Usage: $0 [--dev | fp | --force-pull]" >&2
        exit 1
        ;;
esac

PROJECT_INFO=$(APP_CONFIG_PATH="$APP_CONFIG" python3 - <<'PY'
import json, os, pathlib, re
config_path = pathlib.Path(os.environ.get("APP_CONFIG_PATH", "app.config"))
try:
    data = json.loads(config_path.read_text())
except (FileNotFoundError, json.JSONDecodeError):
    data = {}
name = data.get("project_name") or "rl-env"
slug = re.sub(r"[^a-z0-9_.-]+", "-", name.lower()).strip("-") or "rl-env"
print(f"{name}::{slug}")
PY
)
PROJECT_NAME="${PROJECT_INFO%%::*}"
PROJECT_SLUG="${PROJECT_INFO##*::}"
IMAGE_NAME="${PROJECT_SLUG}:latest"

if [[ "$MODE" == "--dev" ]]; then
    echo "[*] Building for local development (project: ${PROJECT_NAME})..."

    echo ""
    echo "=== Backend ==="
    cd "${REPO_ROOT}/backend"
    ./build.sh

    echo ""
    echo "=== Database reset (migrate + seed) ==="
    cd "${REPO_ROOT}"
    pnpm reset

    echo ""
    echo "=== Frontend ==="
    cd "${REPO_ROOT}/frontend"
    ./build.sh

    echo ""
    echo "[*] Development build complete!"
    exit 0
fi

echo ""
echo "Building Docker image '${IMAGE_NAME}' for project '${PROJECT_NAME}'..."
docker build -t "${IMAGE_NAME}" "${REPO_ROOT}"
echo "Done."
