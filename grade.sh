#!/usr/bin/env bash
set -euo pipefail

uv run python grader/run.py "$@"
