#!/usr/bin/env bash
# Lokal ishchi papkadan reliz arxivi: sirlar (.env*), node_modules, build va eski JSON baza KIRMAYDI.
#   scripts/make-release.sh [chiqish.tar.gz]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$ROOT/../iqtisodchi-release.tar.gz}"
tar -czf "$OUT" -C "$ROOT" \
  --exclude='./node_modules' --exclude='./.next' --exclude='./.git' --exclude='./.test-build' \
  --exclude='./.env' --exclude='./.env.local' --exclude='./.env.*.local' --exclude='./data' \
  --exclude='./__pycache__' --exclude='*.tsbuildinfo' --exclude='./.smoke.log' .
if tar -tzf "$OUT" | grep -E '(^|/)\.env(\.local)?$' >/dev/null; then echo "XATO: arxivda .env bor" >&2; rm -f "$OUT"; exit 1; fi
echo "$OUT ($(du -h "$OUT" | cut -f1), $(tar -tzf "$OUT" | wc -l) fayl)"
