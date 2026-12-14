#!/bin/sh
set -e

if [ "${SEED_DEMO_DATA:-false}" = "true" ]; then
  echo "Seeding demo data (idempotent)..."
  python -m app.seed
fi

exec uvicorn app.main:app --host 0.0.0.0 --port 8000
