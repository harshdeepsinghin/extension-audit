# Security policy

## Reporting a vulnerability

Please use GitHub's **private vulnerability reporting** (Security → Advisories → Report a vulnerability). Do not open a public issue for a vulnerability.

Include:

- the affected version or commit
- reproduction steps
- impact and any proof of concept
- whether you need credit in the advisory

Do not include third-party extension code you do not have permission to share.

## Scope

In scope:

- the API, scanner, scoring engine, dashboard, and companion extension
- authentication bypass, injection, path traversal, SSRF, or data exposure in the application itself
- supply-chain issues in the pinned dependencies

Out of scope:

- the accuracy of a third-party extension's risk score, unless it exposes a bug in our scoring or scanner
- malware analysis guarantees for an extension we did not write
- denial-of-service through intentionally huge uploads beyond documented limits (report it anyway; we want to know)
- the security of a self-hosted instance whose operator misconfigured the database or network

## Supported versions

Security fixes target the latest tagged release on the default branch. Older tags are not maintained.

## Legal and ethical use

ExtensionAudit performs static analysis of packages you provide or that are publicly listed. Use it on extensions you own or have permission to inspect, and do not build a high-volume crawler against the Chrome Web Store. See [docs/security-model.md](docs/security-model.md) for the full model and limitations.

## Disclosure

We will acknowledge a report as soon as practical, investigate, and coordinate a fix and advisory. Please give us a reasonable window before public disclosure.
