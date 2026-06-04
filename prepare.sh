#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")" && pwd)"

# =============================================================================
# DOWNLOADS CONFIGURATION — edit this array for your project
#
# Each entry is a string with space-separated key=value pairs:
#   GDRIVE_ID=<id>    Google Drive file ID or folder ID (from the share URL)
#   DEST=<path>       Destination path relative to repo root (file or folder)
#   TYPE=<type>       file (default) or folder — use folder for GDrive folder links
#   UNZIP=<bool>      true/false — unzip after download (supports .zip, .tar.gz, .gz)
#   UNZIP_DIR=<path>  (optional) Extract destination, defaults to parent dir of DEST
#
# Example entries:
#   "GDRIVE_ID=1Abc123 DEST=backend/data/data.db TYPE=file UNZIP=false"
#   "GDRIVE_ID=2Def456 DEST=tmp/users.zip TYPE=file UNZIP=true UNZIP_DIR=backend/data"
#   "GDRIVE_ID=3Ghi789 DEST=prisma/ TYPE=folder"
# =============================================================================
DOWNLOADS=(
  "GDRIVE_ID=1Keaa1m-77Hr5rnQPzKBQ-nx44XUZvfkN DEST=backend/data/data.db UNZIP=false"
)

# =============================================================================
# Script logic — no need to edit below this line
# =============================================================================

FORCE=0
DRY_RUN=0

# Colors & symbols
if [[ -t 1 ]]; then
  BOLD='\033[1m'
  DIM='\033[2m'
  GREEN='\033[32m'
  YELLOW='\033[33m'
  RED='\033[31m'
  CYAN='\033[36m'
  RESET='\033[0m'
  CHECK="${GREEN}✔${RESET}"
  CROSS="${RED}✘${RESET}"
  ARROW="${CYAN}→${RESET}"
  SKIP_SYM="${YELLOW}⏭${RESET}"
  DOWN="${CYAN}⬇${RESET}"
else
  BOLD="" DIM="" GREEN="" YELLOW="" RED="" CYAN="" RESET=""
  CHECK="[OK]" CROSS="[FAIL]" ARROW="->" SKIP_SYM="[SKIP]" DOWN="[DL]"
fi

log()      { echo -e "${BOLD}$*${RESET}"; }
log_step() { echo -e "  $*"; }
log_dim()  { echo -e "  ${DIM}$*${RESET}"; }

usage() {
  cat <<'EOF'
Usage: ./prepare.sh [OPTIONS]

Downloads required assets from Google Drive.

Options:
  --force      Re-download files even if they already exist
  --dry-run    Show what would be downloaded without doing anything
  -h, --help   Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --force)   FORCE=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 1 ;;
  esac
done

# Ensure gdown is available
ensure_gdown() {
  if command -v gdown >/dev/null 2>&1; then
    return
  fi
  log_step "${DOWN} gdown not found — installing..."
  if command -v pipx >/dev/null 2>&1 && pipx install gdown 2>/dev/null; then
    true
  elif pip install --quiet gdown 2>/dev/null; then
    true
  elif pip install --quiet --break-system-packages gdown 2>/dev/null; then
    true
  elif command -v uv >/dev/null 2>&1 && uv pip install --system gdown 2>/dev/null; then
    true
  else
    log_step "${CROSS} Could not install gdown. Install manually: ${BOLD}pip install gdown"
    exit 1
  fi
  if ! command -v gdown >/dev/null 2>&1; then
    log_step "${CROSS} gdown installed but not on PATH. Check your Python bin directory."
    exit 1
  fi
  log_step "${CHECK} gdown installed"
}

# Parse a download entry string into variables
parse_entry() {
  local entry="$1"
  GDRIVE_ID="" DEST="" TYPE="file" UNZIP="false" UNZIP_DIR=""
  for pair in $entry; do
    case "$pair" in
      GDRIVE_ID=*) GDRIVE_ID="${pair#GDRIVE_ID=}" ;;
      DEST=*)      DEST="${pair#DEST=}" ;;
      TYPE=*)      TYPE="${pair#TYPE=}" ;;
      UNZIP=*)     UNZIP="${pair#UNZIP=}" ;;
      UNZIP_DIR=*) UNZIP_DIR="${pair#UNZIP_DIR=}" ;;
    esac
  done
  if [[ -z "$GDRIVE_ID" || -z "$DEST" ]]; then
    log_step "${CROSS} Entry missing GDRIVE_ID or DEST: $entry"
    return 1
  fi
}

download_file() {
  local id="$1" dest="$2"
  local dest_dir
  dest_dir="$(dirname "$dest")"
  mkdir -p "$dest_dir"
  gdown "$id" -O "$dest"
}

download_folder() {
  local id="$1" dest="$2"
  mkdir -p "$dest"
  gdown --folder "$id" -O "$dest"
}

unzip_file() {
  local file="$1" target_dir="$2"
  mkdir -p "$target_dir"
  case "$file" in
    *.tar.gz|*.tgz) tar -xzf "$file" -C "$target_dir" ;;
    *.zip)          unzip -o "$file" -d "$target_dir" ;;
    *.gz)
      local out_name
      out_name="${target_dir}/$(basename "${file%.gz}")"
      gzip -d -c "$file" > "$out_name"
      ;;
    *) log_step "${YELLOW}WARNING:${RESET} Don't know how to unzip '$file', skipping" ;;
  esac
}

file_size_bytes() {
  local file="$1"
  if [[ "$(uname -s)" == "Darwin" ]]; then
    stat -f%z "$file" 2>/dev/null || echo 0
  else
    stat -c%s "$file" 2>/dev/null || echo 0
  fi
}

human_size() {
  local bytes=$1
  if   (( bytes >= 1073741824 )); then echo "$(( bytes / 1073741824 )).$(( (bytes % 1073741824) * 10 / 1073741824 )) GB"
  elif (( bytes >= 1048576 ));    then echo "$(( bytes / 1048576 )).$(( (bytes % 1048576) * 10 / 1048576 )) MB"
  elif (( bytes >= 1024 ));       then echo "$(( bytes / 1024 )).$(( (bytes % 1024) * 10 / 1024 )) KB"
  else echo "${bytes} B"
  fi
}

TOTAL=${#DOWNLOADS[@]}

echo ""
log "prepare.sh — downloading project assets"
log "========================================="
echo -e "${DIM}Found ${TOTAL} asset(s) to process${RESET}"
echo ""

downloaded=0
skipped=0
failed=0
GDOWN_CHECKED=0
SECONDS=0

for i in "${!DOWNLOADS[@]}"; do
  entry="${DOWNLOADS[$i]}"
  idx=$(( i + 1 ))
  parse_entry "$entry" || { ((failed++)) || true; continue; }

  dest_abs="${REPO_ROOT}/${DEST}"
  unzip_dir_abs="${REPO_ROOT}/${UNZIP_DIR:-$(dirname "$DEST")}"
  filename="$(basename "$DEST")"

  log "[${idx}/${TOTAL}] ${filename}"
  log_dim "dest: ${DEST}"

  # Skip if exists and not forcing
  if [[ "$TYPE" == "folder" ]]; then
    # For folders, check if dest directory exists and is non-empty
    if [[ -d "$dest_abs" && -n "$(ls -A "$dest_abs" 2>/dev/null)" && "$FORCE" -eq 0 ]]; then
      file_count=$(find "$dest_abs" -type f 2>/dev/null | wc -l)
      log_step "${SKIP_SYM} Already exists (${file_count} files) — use ${BOLD}--force${RESET} to re-download"
      ((skipped++)) || true
      echo ""
      continue
    fi
  else
    if [[ -f "$dest_abs" && "$FORCE" -eq 0 ]]; then
      existing_size=$(file_size_bytes "$dest_abs")
      log_step "${SKIP_SYM} Already exists ($(human_size "$existing_size")) — use ${BOLD}--force${RESET} to re-download"
      ((skipped++)) || true
      echo ""
      continue
    fi
  fi

  if [[ "$DRY_RUN" -eq 1 ]]; then
    log_step "${DIM}[DRY-RUN]${RESET} Would download ${TYPE} gdrive:${GDRIVE_ID} ${ARROW} ${DEST}"
    [[ "$UNZIP" == "true" ]] && log_step "          Would unzip ${ARROW} ${unzip_dir_abs}"
    ((downloaded++)) || true
    echo ""
    continue
  fi

  if [[ "$GDOWN_CHECKED" -eq 0 ]]; then
    ensure_gdown
    GDOWN_CHECKED=1
  fi

  log_step "${DOWN} Downloading ${TYPE} from Google Drive..."
  dl_start=$SECONDS
  if [[ "$TYPE" == "folder" ]]; then
    if download_folder "$GDRIVE_ID" "$dest_abs"; then
      dl_elapsed=$(( SECONDS - dl_start ))
      file_count=$(find "$dest_abs" -type f 2>/dev/null | wc -l)
      log_step "${CHECK} Downloaded folder (${file_count} files) in ${dl_elapsed}s"
      ((downloaded++)) || true
    else
      log_step "${CROSS} Folder download failed"
      ((failed++)) || true
    fi
  else
    if download_file "$GDRIVE_ID" "$dest_abs"; then
      dl_elapsed=$(( SECONDS - dl_start ))
      file_size=$(file_size_bytes "$dest_abs")
      log_step "${CHECK} Downloaded $(human_size "$file_size") in ${dl_elapsed}s"
      ((downloaded++)) || true

      if [[ "$UNZIP" == "true" ]]; then
        log_step "${ARROW} Extracting to ${unzip_dir_abs}..."
        if unzip_file "$dest_abs" "$unzip_dir_abs"; then
          log_step "${CHECK} Extracted"
        else
          log_step "${CROSS} Extraction failed"
          ((failed++)) || true
        fi
      fi
    else
      log_step "${CROSS} Download failed"
      ((failed++)) || true
    fi
  fi
  echo ""
done

total_elapsed=$SECONDS

echo -e "${BOLD}==========================================${RESET}"
echo -e "${BOLD}Summary${RESET} (${total_elapsed}s)"
[[ $downloaded -gt 0 ]] && echo -e "  ${CHECK} ${downloaded} downloaded"
[[ $skipped -gt 0 ]]    && echo -e "  ${SKIP_SYM} ${skipped} skipped"
[[ $failed -gt 0 ]]     && echo -e "  ${CROSS} ${failed} failed"
[[ $downloaded -eq 0 && $skipped -eq 0 && $failed -eq 0 ]] && echo -e "  ${DIM}Nothing to do${RESET}"
echo ""

[[ $failed -gt 0 ]] && exit 1
exit 0