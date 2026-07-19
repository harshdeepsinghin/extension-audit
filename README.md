# ExtensionAudit

**ExtensionAudit** is a browser extension security scanning and organization audit system. It parses manifest declarations, scans Javascript files for suspicious behavioral patterns, fetches store rating/install metrics, and aggregates scores to recommend actions.

---

## Technical Stack

* **Backend**: FastAPI (Python 3.12/3.14), SQLAlchemy ORM (PostgreSQL / SQLite).
* **Frontend**: Next.js App Router (TypeScript + TailwindCSS + Recharts).
* **Static Scanner**: Custom regex engine parsing rules defined in `rules.json`.
* **Reputation Module**: Best-effort Google Chrome Web Store JSON-LD schema scraper.

---

## Getting Started

You can run the system in two modes: **Docker Compose** (production configuration with PostgreSQL) or **Locally** (with SQLite).

### Mode A: Docker Compose (Recommended)

To compile and launch the containers (Database, API service, and Frontend portal):

```bash
docker compose up --build
```

* **Frontend Dashboard**: `http://localhost:3000`
* **API Service Docs**: `http://localhost:8000/docs`

### Mode B: Local Development (Fastest Setup)

#### 1. Setup Backend (FastAPI + SQLite)
From the root workspace folder:

```bash
# Create python virtual environment
python3 -m venv venv
source venv/bin/activate

# Install dependencies
pip install -r backend/requirements.txt

# Run database seeder (Optional, seeds demo extensions & employees)
PYTHONPATH=backend python backend/app/seed.py

# Launch FastAPI server
PYTHONPATH=backend uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

#### 2. Setup Frontend (Next.js)
In a new terminal window:

```bash
cd frontend
npm install --legacy-peer-deps
npm run dev
```

* **Frontend Dashboard**: `http://localhost:3000`

---

## Security Audit Rule Definitions (`rules.json`)
The static scanner evaluates source files line-by-line and file-by-file against rules:
1. **Dynamic execution** (`eval`, `new Function`, string-timers).
2. **Remote script execution** (dynamic creation of script tags / external script URLs).
3. **DOM injection vulnerability** (`innerHTML`, `document.write`).
4. **Data exfiltration** (matching `chrome.cookies` or `chrome.history` alongside network request scopes in the same file).
5. **Privacy leaks** (clipboard monitoring, trackers e.g. GA, Facebook Pixel).
6. **WASM Cryptominers** (cryptonight, coinhive loop signatures).

---

## Chrome Extension Helper ("ExtensionAudit Live")

The Chrome Extension resides in the `/extension` directory and is built using Manifest V3. It connects the user's active browser context to the security console.

### Installation
1. Open Google Chrome and navigate to `chrome://extensions/`.
2. Enable **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked** in the top-left corner.
4. Select the `extension` folder inside this project directory.

### Secure Messaging Bridge
- **Injection**: The content script `content.js` runs in the webpage context of `http://localhost:3000/*` and injects `data-extensionaudit-installed="true"` on the DOM root.
- **Message Passing**:
  1. The Next.js webpage posts a window message: `window.postMessage({ source: "page", action: "get_extensions" })`.
  2. `content.js` listens to this event and proxies it to the background worker `background.js` using `chrome.runtime.sendMessage`.
  3. `background.js` queries `chrome.management.getAll` to fetch installed extensions and filters out itself.
  4. The result travels back to `content.js`, which fires a return window event `get_extensions_response` populated with the active extensions.

---

## DB Auto-Migrations & Store Logo Crawling
- **SQL Migration**: An automated startup hook inside `main.py` uses SQLAlchemy `inspect` to check if `logo_url` exists in the `extensions` table. If missing (e.g. in PostgreSQL database), it executes an `ALTER TABLE` statement safely without poisoning active SQL transactions.
- **CWS Scraper**: Scraping logic inside `reputation.py` dynamically parses the extension's official icon/logo URL from Schema.org JSON-LD or OpenGraph (`og:image` / `twitter:image`) meta tags on Chrome Web Store pages.

---

## Report Exporting
- On the **Extension Details Page**, click **Copy Report** to copy a structured Markdown analysis of the scanned extension (including permission risk weights and code findings) directly to the clipboard.
- Click **Export MD** to trigger local download of the analysis report as a `.md` file.
