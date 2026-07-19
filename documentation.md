# ExtensionAudit — Project Documentation

This document records the design, implementation, and verification steps of the **ExtensionAudit** platform. It is updated continuously as the system is developed.

---

## 1. Project Overview & Architecture

ExtensionAudit is a security tool designed to help enterprise IT and cybersecurity teams monitor, evaluate, and manage the security risks associated with browser extensions installed across their organization.

The application is structured as a mono-repo containing:
1. **Backend**: FastAPI (Python 3.14) REST API that handles extension ingestion, CRX download, manifest parsing, regex-based static code scanning, reputation scraping, risk assessment, and CSV roster importing.
2. **Frontend**: Next.js App Router (TypeScript + TailwindCSS + Recharts) for user dashboards, detailed extension reports, employee audit views, and report generation.
3. **Database**: PostgreSQL (with automatic SQLite fallback for lightweight development).
4. **Storage**: Local filesystem directory (`/data/extensions`) where downloaded and unpacked extension files are stored for analysis.

---

## 2. Ingestion & Analysis Workflow

```mermaid
graph TD
    A[Input: CWS ID / ZIP Upload / Manifest] --> B[Ingest Module]
    B --> C[Fetch CRX & Extract]
    C --> D[Manifest Parser]
    C --> E[Static JS Scanner]
    C --> F[Reputation Scraper]
    D --> G[Risk Scoring Engine]
    E --> G
    F --> G
    G --> H[Recommendation Engine]
    H --> I[Database Storage]
    I --> J[Next.js Dashboard UI]
```

### 2.1 Ingestion Options
- **Chrome Web Store (CWS) ID**: Fetches the CRX package directly from the official Google extension update endpoint.
- **Uploaded ZIP/CRX File**: Extracts files locally into the analysis directory.
- **Uploaded manifest.json**: Parses permissions and records a metadata-only extension record (no code scanning).

### 2.2 Analysis Engines
- **Manifest Parser**: Extracts declared API permissions, host permissions, background/content scripts, and checks manifest version (MV2 vs MV3).
- **Static Code Scanner**: Scans all Javascript source code file-by-file against a set of security rules defined in `rules.json`.
- **Reputation Scraper**: A best-effort scraper that fetches rating, reviews, user installation category (e.g., "10,000+ installs"), developer verification, and update status from the public Chrome Web Store page.

---

## 3. Scoring & Recommendation Formulas

### 3.1 Sub-Scores (0 to 100)
1. **Permission Score**: Computed as the sum of risk weights of all declared permissions (capped at 100).
   - Critical Permissions (e.g. `webRequest`, `debugger`, `proxy`, `nativeMessaging`): 50 points.
   - High Permissions (e.g. `cookies`, `history`, `clipboardRead`, `<all_urls>`): 30 points.
   - Medium Permissions (e.g. `tabs`): 15 points.
   - Low Permissions (e.g. `storage`, `alarms`, `activeTab`): 5 points.
2. **Code Score**: Sum of severity weights of static analysis findings (capped at 100).
   - Critical finding (e.g. coin-miner, remote script execution): 50 points.
   - High finding (e.g. `eval`, cookie exfiltration patterns): 35 points.
   - Medium finding (e.g. unsanitized `innerHTML` / `document.write`): 15 points.
   - Low finding: 5 points.
3. **Privacy Score**: Combines host permissions, trackers, and exfiltration patterns (0-100).
4. **Reputation Score**: Scaled based on user install counts, store rating, and verified developer status. Unverified developers add 30 points to the risk.
5. **Maintenance Score**: Computed based on age since last store update. Updates within 6 months = 0; updates > 2 years ago = 100.

### 3.2 Overall Score & Classification
```
total_score = (permission * 0.3) + (code * 0.3) + (privacy * 0.15) + (reputation * 0.15) + (maintenance * 0.1)
```
- **0–20**: Safe
- **21–40**: Low Risk
- **41–60**: Medium Risk
- **61–80**: High Risk
- **81–100**: Critical Risk

---

## 4. Database Schema
See `models.py` for exact SQLAlchemy declarations. Key entities include:
- `extensions`: Top-level records.
- `extension_versions`: Holds version info, manifest JSON, and version comparison diffs.
- `permissions`: Individual permission flags parsed per version.
- `findings`: Static code scan matches.
- `reputation`: Store metrics.
- `risk_scores`: Calculated scores and suggestions.
- `employees`: Roster of users in the organization.
- `employee_extensions`: Join table mapping employees to extensions they are utilizing.

---

## 5. Development Steps Record

- **Step 1: Planning and Design**
  - Read PRD (`ExtensionAudit_PRD.md`).
  - Created implementation plan (`implementation_plan.md`) describing the architecture.
  - Setup system environment assessment: verified Python, Node, Docker, and Compose versions.
  - Created initial documentation structure (`documentation.md`).

- **Step 2: Backend Core & Seeder**
  - Implemented the database core (`db.py`, `models.py`) and schemas (`schemas.py`).
  - Created the static scan definitions (`rules.json`) and the engines (`manifest_parser.py`, `js_scanner.py`, `reputation.py`, `risk_engine.py`, `recommendation.py`).
  - Created a database seeder (`seed.py`) to initialize the database with standard popular extensions (uBlock Origin, Zoom Scheduler) and mock telemetry profiles (Shopping Assistant Plus, Cloud History Sync Pro).

- **Step 3: Verification & Integration Tests**
  - Wrote backend unit tests (`test_analysis.py`) verifying parser, scanner, and scoring calculations. All 5 test suites passed.
  - Resolved Chrome Web Store CRX download URL configuration by migrating to the modern update query layout (`installsource=ondemand` and four-place version parameter).
  - Verified local file scanning by zipping a test extension at root-level and uploading it via the files API endpoint, which correctly flagged `eval` code findings and computed fallback scores.

- **Step 4: Next.js Frontend App**
  - Bootstrapped Next.js App Router using TypeScript and Tailwind CSS v4 in the `frontend` folder.
  - Configured global security themed styling in `layout.tsx` and custom visuals (Recharts / Lucide icons).
  - Built the pages matching the PRD:
    - **Dashboard Overview**: charts and counters.
    - **Extension Inventory**: table grid and scanner modal (supporting ID, files, and manifest paste).
    - **Extension Details**: score charts, permission listings, scan code findings, and diff timeline.
    - **Employee Org View**: roster CSV upload portal, max risk index, and expandable profile drawers.
    - **Compliance Reports**: export and download portal.

- **Step 5: Docker Containerization**
  - Created separate Dockerfiles for Next.js (`frontend/Dockerfile` using `node:20-alpine`) and FastAPI (`backend/Dockerfile` using `python:3.12-slim` to prevent pyo3 native maturin build delays on Python 3.14).
  - Wrote `docker-compose.yml` to spin up PostgreSQL, FastAPI API service, and Next.js frontend with local volumes.
  - Verified local development servers running successfully on ports 8000 and 3000.

- **Step 6: Chrome Extension & Live Browser Auditing**
  - Created the "ExtensionAudit Live" Chrome Extension (`manifest_version: 3`) to list browser extensions natively.
  - Implemented the secure communication bridge between the extension context and the Next.js app context:
    - **background.js**: list browser extensions using the `chrome.management.getAll` API.
    - **content.js**: injects `data-extensionaudit-installed="true"` on the DOM and routes message-passing events.
  - Intercepted console redirects by configuring the open link in the extension popup to navigate to the dashboard with `?import_from_ext=true`.
  - Upgraded both the auto-fetch modal and dashboard confirmation popup to support scroll limits (`max-h-60 overflow-y-auto`) and selection checklists.

- **Step 7: Schema Migrations, CWS Scraper, and Report Export**
  - Added `logo_url` column to `Extension` database schema.
  - Designed a database-agnostic, transaction-safe auto-migration using SQLAlchemy `inspect` to alter existing tables at startup.
  - Upgraded the Chrome Web Store crawler in `reputation.py` to extract logo/icon URLs from JSON-LD schema or OpenGraph (`og:image` and `twitter:image`) meta tags.
  - Linked the details page to copy or download complete markdown-formatted audit reports locally.

