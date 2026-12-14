# Security model and scope

ExtensionAudit is a **read-only, static analysis** tool. It is built to help a reviewer decide whether an extension deserves trust, not to guarantee safety.

## What it does

- Parses declared permissions and manifest fields.
- Reads extension JavaScript and matches the rules in `rules.json`.
- Fetches public Chrome Web Store metadata on a best-effort basis.
- Produces a transparent score and a recommended action.

## What it does not do

- **No dynamic execution.** Extensions are never run in a sandbox or browser to observe real network traffic or runtime behavior.
- **No enforcement.** It does not block, disable, uninstall, or quarantine extensions. The recommendation is advisory.
- **No continuous monitoring.** Scores are point-in-time. A later update from the developer is not re-evaluated automatically.
- **No threat-intelligence feed.** It does not check VirusTotal, malware databases, or code-signing reputation.
- **No deobfuscation.** Minified or packed code is flagged but not unpacked or beautified.
- **Chrome only.** The companion bridge and store integration target Chrome / Manifest V3.

## Data handling

- Scanned packages and unpacked sources are stored under `DATA_DIR` on the machine running the backend.
- Scan results are stored in the configured database (SQLite by default, PostgreSQL in Docker).
- The backend sends no telemetry. Outbound requests go only to Chrome Web Store endpoints for the CRX package and listing page.
- The dashboard stores no credentials. It talks to the API at `NEXT_PUBLIC_API_URL`.
- The API has **no authentication**. Docker binds it, the dashboard, and PostgreSQL to `127.0.0.1` so a quickstart on a laptop is not reachable from the local network. If you change the bindings, put it behind an authenticating proxy first.

If you deploy this for a team, treat the database and `data/` directory as sensitive: they contain the extension inventory and employee mapping. Restrict API access with `ALLOWED_ORIGINS`, and keep the service on a trusted network.

## Legal and ethical use

- Analyze extensions that are publicly listed in the Chrome Web Store, or ones you own or have permission to inspect.
- Do not use the scraper to hammer the store. Requests are per-scan and best-effort; do not build a high-volume crawler on top of it.
- Respect the Chrome Web Store terms of service and your organization's policies.
- A finding is not an accusation. Validate findings before taking action against a developer or employee.

## False positives and false negatives

Static regex rules trade precision for speed and transparency. Expect both:

- A legitimate extension may match `eval`, `innerHTML`, or analytics domains for benign reasons.
- A malicious extension may hide behavior behind obfuscation, remote code loading, or native code that the scanner does not model.

The report shows the file, line, and snippet so a human can check the context.

## Reporting a vulnerability in ExtensionAudit

Please use GitHub's private vulnerability reporting (Security → Advisories → Report a vulnerability) rather than a public issue. Include the affected version, reproduction steps, and impact. Do not include third-party extension code you do not have permission to share.

## Supported versions

Security fixes target the latest tagged release on the default branch. Older tags are not maintained.
