# ExtensionAudit

**Self-hosted browser-extension risk auditor.** Scan any Chrome extension by Web Store ID/URL, CRX/ZIP upload, or raw manifest; inspect its permissions and JavaScript; and get a transparent 0–100 risk score with a recommended action.

[![CI](https://github.com/harshdeepsinghin/extension-audit/actions/workflows/ci.yml/badge.svg)](https://github.com/harshdeepsinghin/extension-audit/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Python 3.12+](https://img.shields.io/badge/python-3.12%2B-3776ab.svg)](https://www.python.org/)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-black.svg)](https://nextjs.org/)

[![ExtensionAudit promo — scan, score, and weighted risk breakdown](docs/assets/promo.gif)](docs/assets/promo.mp4)

*15-second promo: scan by store ID → score and recommendation → weighted breakdown. Click for the MP4 with sound. Demo data.*

Prefer the step-by-step version? [Annotated scan flow](docs/assets/scan-flow.gif).

## What it does

- **Audits the package, not just the listing.** Parses `manifest.json`, downloads and unpacks CRX/ZIP files, and scans the shipped JavaScript against a readable rule set.
- **Scores risk transparently.** Permission weights, finding severities, privacy signals, store reputation, and update recency combine into a 0–100 score. Every weight is documented.
- **Maps risk to people.** Import an employee roster and see who carries the riskiest extension footprint, plus a recommended action per extension.

It does **not** execute extensions in a sandbox, block or uninstall them, or monitor them continuously. Findings are review signals, not verdicts.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/assets/dashboard.png" alt="Dashboard overview" width="100%"></td>
    <td width="50%"><img src="docs/assets/extensions.png" alt="Extension inventory" width="100%"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/extension-detail.png" alt="Extension detail and score breakdown" width="100%"></td>
    <td width="50%"><img src="docs/assets/employees.png" alt="Employee roster and risk exposure" width="100%"></td>
  </tr>
</table>

## Features

- Three ingestion paths: Chrome Web Store ID or listing URL, `.crx`/`.zip` upload, or a pasted `manifest.json`.
- Async store scans: the API returns a placeholder immediately and runs the network-bound download and analysis in the background; the UI polls it to completion.
- Manifest analysis for MV2 and MV3, including permissions, host permissions, background and content scripts.
- 11 static-analysis rules: dynamic execution, remote script injection, DOM injection, cookie/history exfiltration patterns, clipboard access, obfuscation, cryptominers, and trackers.
- Best-effort Chrome Web Store reputation: rating, installs, publisher verification, last update, and logo.
- Version history with permission diffs and a "re-review immediately" recommendation on permission creep.
- Employee roster CSV import and per-employee maximum risk.
- CSV export and per-extension Markdown report copy/download.
- Manifest V3 companion extension that lists the user's installed extensions and bridges them into the dashboard.

## Quickstart

### Docker (recommended)

```bash
git clone https://github.com/harshdeepsinghin/extension-audit.git
cd extension-audit
docker compose up --build
```

Open **http://localhost:3000**. The stack starts PostgreSQL, the API, and the dashboard, and seeds demo data on first run (`SEED_DEMO_DATA=true`). API docs: **http://localhost:8000/docs**.

> The quickstart has **no authentication** and publishes every port on loopback only (`127.0.0.1` by default). Do not expose it to a network or the internet as-is; read [docs/security-model.md](docs/security-model.md) first.

### Local development

Requires Python 3.12+ and Node 20+.

```bash
make install        # .venv, backend deps, frontend deps
make seed           # optional demo extensions + employees
make dev-api        # terminal 1 — http://localhost:8000
make dev-web        # terminal 2 — http://localhost:3000
```

Without Docker, the database defaults to SQLite at `backend/extension_audit.db`. See [docs/development.md](docs/development.md) for environment variables and troubleshooting.

## How scoring works

```text
total = permission×0.30 + code×0.30 + privacy×0.15 + reputation×0.15 + maintenance×0.10
```

If store reputation cannot be fetched, the weights become `40/40/20` over permission, code, and privacy instead. The total maps to **Safe / Low / Medium / High / Critical** and a recommendation from **Allow** to **Block Enterprise-wide**.

Every weight, threshold, and recommendation rule is documented in [docs/scoring.md](docs/scoring.md). There is no ML model and no hidden adjustment.

## Architecture

```mermaid
flowchart LR
    A[Store ID / URL] --> B[Ingest]
    C[CRX / ZIP] --> B
    D[manifest.json] --> B
    B --> E[Manifest parser]
    B --> F[JS scanner]
    B --> G[Reputation scraper]
    E --> H[Risk engine]
    F --> H
    G --> H
    H --> I[Recommendation]
    I --> J[(SQLite / PostgreSQL)]
    J --> K[Next.js dashboard]
```

FastAPI + SQLAlchemy on the backend, Next.js App Router + Tailwind + Recharts on the frontend, and a Manifest V3 companion extension. Full details in [docs/architecture.md](docs/architecture.md).

## Companion Chrome extension

The dashboard can import the extensions actually installed in the browser through the companion bridge in [`extension/`](extension/).

1. Open `chrome://extensions/` and enable **Developer mode**.
2. Click **Load unpacked** and select the `extension/` folder.
3. Open the dashboard and click **Auto-fetch from browser**.

The bridge requests only the `management` permission and passes results to the page over `window.postMessage`.

## Documentation

- [Architecture](docs/architecture.md)
- [Risk scoring](docs/scoring.md)
- [Security model and limitations](docs/security-model.md)
- [Development](docs/development.md)
- [Contributing](CONTRIBUTING.md)
- [Security policy](SECURITY.md)

## Limitations

- Static analysis only; dynamically fetched or heavily obfuscated code can evade the rules.
- The store reputation scraper is best-effort and may be blocked or broken by markup changes.
- Maintenance scoring is year-granular, not month-accurate.
- Chrome/Manifest V3 only.
- No enforcement, continuous monitoring, or threat-intelligence feed.

See [docs/security-model.md](docs/security-model.md) for the full scope and legal/ethical guidance.

## Related tools

- **CRXcavator** (Cisco Duo Labs) was the reference free extension analyzer before it was discontinued; ExtensionAudit is a self-hostable revival of that idea plus an organization layer.
- **ExtensionShield** is an open-source scanner using Semgrep for AST-level analysis.
- **Spin.AI** and **LayerX** are commercial platforms with enforcement and continuous monitoring.
- **extensionauditor.com** and **ExtLens** are separate commercial products with similar names; this project is not affiliated with them.

## Origin

ExtensionAudit began as an academic project and is now maintained as a standalone open-source tool. See the commit history for the full record.

## License

[MIT](LICENSE). Copyright (c) 2026 ExtensionAudit contributors.
