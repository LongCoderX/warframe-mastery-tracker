#!/usr/bin/env bash
# Resident Team Orca Worker Dispatcher for SolRelay (atinymodel)
# Usage:
#   ./team/dispatch.sh <role-id> <worktree-slug> <spec-file> [run-id]
# Roles: backend | asset-scout | frontend | qa-reviewer | security | modeler-3d
set -euo pipefail

ROLE="${1:-}"
SLUG="${2:-}"
SPEC_FILE="${3:-}"
RUN_ID="${4:-}"

if [[ -z "$ROLE" || -z "$SLUG" || -z "$SPEC_FILE" ]]; then
  echo "Usage: $0 <backend|asset-scout|frontend|qa-reviewer|security|modeler-3d> <worktree-slug> <spec-file> [run-id]" >&2
  exit 2
fi

case "$ROLE" in
  backend)
    AGENT="codex"
    MODEL="group/deepseek-v4.1-flash-1214"
    EFFORT="low"
    TITLE="Backend: $SLUG"
    ;;
  asset-scout)
    AGENT="pi"
    MODEL="magpie/group/deepseek-v4.1-flash-1017"
    EFFORT="high"
    TITLE="Assets: $SLUG"
    ;;
  frontend)
    AGENT="antigravity"
    MODEL="gemini-4-neon"
    EFFORT="high"
    TITLE="Frontend: $SLUG"
    ;;
  qa-reviewer)
    AGENT="claude"
    MODEL="group/deepseek-v4.1-flash-1017[1m]"
    EFFORT="max"
    TITLE="QA Review: $SLUG"
    ;;
  security)
    AGENT="antigravity"
    MODEL="gemini-helium"
    EFFORT="high"
    TITLE="Security Audit: $SLUG"
    ;;
  modeler-3d)
    AGENT="codex"
    MODEL="group/deepseek-v4.1-flash-1017"
    EFFORT="max"
    TITLE="3D Modeling: $SLUG"
    ;;
  *)
    echo "Unknown role: $ROLE" >&2
    exit 2
    ;;
esac

CMD=(
  orca orchestration worker-start
  --environment local
  --agent "$AGENT"
  --model "$MODEL"
  --effort "$EFFORT"
  --worktree new-child
  --name "$SLUG"
  --task-title "$TITLE"
  --spec-file "$SPEC_FILE"
  --json
)

if [[ -n "$RUN_ID" ]]; then
  CMD+=(--run "$RUN_ID")
fi

exec "${CMD[@]}"
