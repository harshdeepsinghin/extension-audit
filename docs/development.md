# Development

## Prerequisites

- Python 3.12 or newer
- Node.js 20 or newer
- Docker (optional, for the Compose quickstart)

## Local setup

```bash
git clone https://github.com/harshdeepsinghin/extension-audit.git
cd extension-audit
make install          # creates .venv, installs Python deps, installs frontend deps
make seed             # optional: populate the demo database
```

Run the two servers in separate terminals:

```bash
make dev-api          # http://localhost:8000
make dev-web          # http://localhost:3000
```

Open `http://localhost:3000` for the dashboard. API docs are at `http://localhost:8000/docs`.

## Environment variables

The defaults are repo-relative and work without any `.env`. To override them, copy `.env.example` to `.env`:

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:///backend/extension_audit.db` | SQLAlchemy URL. Use `postgresql+psycopg2://...` for PostgreSQL. |
| `DATA_DIR` | `<repo>/data` | Downloaded packages and unpacked sources. |
| `RULES_PATH` | `backend/app/analysis/rules.json` | Static scan rules. |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | Frontend API base (set in `frontend/.env.local`). |

## Tests, lint, build

```bash
make test             # pytest (backend only)
make lint             # eslint (frontend)
make build            # next build
```

The backend suite uses an isolated SQLite database per test. No network calls are made.

## Docker

```bash
make docker-up        # builds and starts db + api + web
make docker-down
```

`SEED_DEMO_DATA=true` is set in `docker-compose.yml`, so the first start seeds the demo extensions and employees. Unset it for a real deployment. The API waits for the Postgres healthcheck before starting.

## Project layout

```text
backend/app/analysis/   manifest parser, scanner, reputation, risk, recommendation
backend/app/api/        FastAPI routers
backend/app/services/   background scan orchestration
backend/tests/          pytest suite
frontend/app/           Next.js routes
frontend/lib/           API config and helpers
extension/              Manifest V3 companion extension
docs/                   public documentation
```

## Adding a static-analysis rule

1. Add an entry to `backend/app/analysis/rules.json` with `rule_id`, `category`, `severity`, `pattern`, and `description`.
2. For a file-level co-occurrence rule, use `primary_pattern` and `co_occurs_with` instead of `pattern`.
3. Add a test in `backend/tests/test_analysis.py` that scans a small fixture containing the signal.
4. Update `docs/scoring.md` if the severity changes the score.

Keep patterns linear. Patterns with unbounded `[\s\S]*` on both sides of two anchors can backtrack badly on minified bundles.

## Regenerating screenshots

The README images were captured against a throwaway demo database with Playwright at 1440×900. To reproduce:

1. Start the API with a temporary database:
   ```bash
   DATABASE_URL=sqlite:////tmp/extensionaudit-demo.db \
   DATA_DIR=/tmp/extensionaudit-demo-data \
   PYTHONPATH=backend .venv/bin/python backend/app/seed.py
   ```
2. Run `make dev-api` with the same two variables.
3. Run `make dev-web`.
4. Capture the dashboard, inventory, detail, and employee pages. Use synthetic data only.
5. The scan-flow GIF uses a deterministic Playwright route interception for the scan request so it does not depend on the live Chrome Web Store.

## Troubleshooting

- **Port already in use** — stop the other process or change the port in the command.
- **Rules not found** — run from the repository root, or set `RULES_PATH`.
- **Store scan fails** — the Chrome Web Store may block the request; upload a CRX/ZIP instead. The placeholder row can be deleted and retried.
- **Postgres connection error in Docker** — check `docker compose logs db`; the API waits for the healthcheck.
- **Frontend shows no data** — verify `NEXT_PUBLIC_API_URL` points at the running API and that CORS is not blocked.

## Contributing

See [CONTRIBUTING.md](../CONTRIBUTING.md).
