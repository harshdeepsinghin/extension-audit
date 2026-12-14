# Architecture

ExtensionAudit is a single-repository application with three parts:

1. **Backend** — FastAPI + SQLAlchemy. Ingests, downloads, scans, scores, and stores extensions.
2. **Frontend** — Next.js dashboard for the inventory, detail reports, employee roster, and exports.
3. **Companion Chrome extension** — Manifest V3 bridge that lists the extensions actually installed in the browser.

The analysis is **static**. Nothing is executed in a sandbox, and the platform does not block or uninstall extensions.

## Data flow

```mermaid
flowchart LR
    A[Chrome Web Store ID or URL] --> B[Ingest]
    C[CRX / ZIP upload] --> B
    D[manifest.json] --> B
    B --> E[Manifest parser]
    B --> F[Static JS scanner]
    B --> G[Reputation scraper]
    E --> H[Risk engine]
    F --> H
    G --> H
    H --> I[Recommendation engine]
    I --> J[(SQLite / PostgreSQL)]
    J --> K[Next.js dashboard]
    L[Companion Chrome extension] --> K
```

## Ingestion

The API accepts three input types:

| Input | Endpoint | Behavior |
| --- | --- | --- |
| Web Store ID or listing URL | `POST /extensions/scan` | Returns a placeholder immediately, then downloads the CRX and scans in a background task. |
| CRX / ZIP upload | `POST /extensions/scan/file` | Extracts the package and scans it synchronously. |
| Raw `manifest.json` | `POST /extensions/scan` with `source=manifest` | Parses permissions and metadata only; no code scan. |

Chrome Web Store IDs are 32 characters in the range `a`–`p`. A full listing URL is accepted and the ID is extracted from it.

## Analysis modules

- **Manifest parser** (`backend/app/analysis/manifest_parser.py`) — normalizes `permissions`, `host_permissions`, `optional_permissions`, `optional_host_permissions`, background and content scripts, and the manifest version. Manifest V2 and V3 are both handled.
- **Static JS scanner** (`backend/app/analysis/js_scanner.py`) — walks `.js`/`.jsx`/`.ts`/`.tsx` files and applies the rules in `rules.json`. Has a minification heuristic and guards against pathological regex backtracking on large bundles.
- **Reputation scraper** (`backend/app/analysis/reputation.py`) — best-effort parse of the public Chrome Web Store listing: name, developer, rating, install band, last update, verification badge, privacy-policy URL, and logo.
- **Risk engine** (`backend/app/analysis/risk_engine.py`) — combines permission, code, privacy, reputation, and maintenance signals into a 0–100 score. See [scoring.md](scoring.md).
- **Recommendation engine** (`backend/app/analysis/recommendation.py`) — maps the classification and reputation to Allow / Monitor / Restrict / Uninstall / Block.

## Data model

| Table | Purpose |
| --- | --- |
| `extensions` | One row per extension (CWS ID or `local_*` for uploads). |
| `extension_versions` | One row per scanned version, with the raw manifest and permission diff. |
| `permissions` | Normalized permissions and their risk weight. |
| `findings` | Static-analysis matches with file, line, snippet, severity. |
| `reputation` | Store rating, install band, last update, verification. |
| `risk_scores` | Five sub-scores, total, classification, recommendation. |
| `employees` | Organization roster. |
| `employee_extensions` | Many-to-many link between employees and extensions. |

Version history is preserved: re-scanning an existing ID creates a new version row when the version string changes and marks the previous one non-current. Permission additions are stored as a diff and surface as "re-review immediately".

## Storage

- Database: SQLite by default, PostgreSQL when `DATABASE_URL` is set (Docker Compose uses PostgreSQL).
- Packages: downloaded CRX/ZIP files and unpacked sources live under `DATA_DIR` (`data/downloads` and `data/extensions`).
- No telemetry is sent anywhere. The only outbound calls are to the Chrome Web Store update endpoint and listing page.

## Frontend

Next.js App Router, React, Tailwind CSS, and Recharts.

| Route | Purpose |
| --- | --- |
| `/` | Overview counters, risk distribution, top risky extensions, permission heatmap. |
| `/extensions` | Inventory with search, risk/permission filters, scan dialog, auto-fetch bridge. |
| `/extensions/[id]` | Score breakdown, permission list, findings, version timeline, report copy/export. |
| `/employees` | CSV roster import, add/edit/delete, per-employee risk. |
| `/reports` | CSV export of the current inventory. |

The API base URL comes from `NEXT_PUBLIC_API_URL` (default `http://localhost:8000`).

## Companion Chrome extension

`extension/` is a Manifest V3 extension requesting only the `management` permission. It exposes the installed-extension list to the dashboard over a `window.postMessage` bridge. See the root README for installation.

## Deployment modes

- **Local** — SQLite + `uvicorn` + `next dev`.
- **Docker Compose** — PostgreSQL, API, and frontend. `SEED_DEMO_DATA=true` seeds demo data on first start.

## Project layout

```text
backend/
  app/
    api/          FastAPI routers (extensions, employees, dashboard, reports)
    analysis/     manifest parser, JS scanner, reputation, risk, recommendation
    services/     background scan orchestration
    models.py     SQLAlchemy models
    schemas.py    Pydantic request/response models
    seed.py       idempotent demo data
  tests/          pytest suite
frontend/         Next.js dashboard
extension/        Manifest V3 companion extension
data/             downloaded packages and unpacked sources (gitignored)
docs/             public documentation
```

## Limitations

See [security-model.md](security-model.md) for what the analysis can and cannot detect.
