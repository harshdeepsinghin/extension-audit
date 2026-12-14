# Contributing

Thanks for considering a contribution. ExtensionAudit is a small, transparent static-analysis tool; the most useful contributions are accurate rules, better docs, and tests that pin real behavior.

## Setup

```bash
make install
make seed        # optional demo data
```

Run the backend and frontend in separate terminals:

```bash
make dev-api
make dev-web
```

## Before opening a pull request

```bash
make test        # backend pytest
make lint        # frontend eslint (must be 0 warnings)
make build       # frontend production build
```

All three must pass. If you changed scoring or scanner behavior, add or update a test in `backend/tests/`.

## What to work on

- **Scanner rules** — add a rule to `backend/app/analysis/rules.json` with a test fixture and a scoring note. Avoid patterns with unbounded `[\s\S]*` on both sides of two anchors; they backtrack badly on minified bundles.
- **False positives** — include the extension ID (only if public), the file, the line, and why the finding is wrong.
- **Reputation scraper** — Chrome Web Store markup changes often. Include the page text or a minimal reproduction, not a screenshot only.
- **Docs** — setup friction and unclear scoring explanations are real bugs.

## Pull requests

- One logical change per pull request.
- Use Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
- Describe what changed, why, and the commands you ran.
- Do not include credentials, `.env` files, database dumps, downloaded extension packages, or personal data.
- Keep the diff focused; avoid unrelated refactors.

## Adding a rule

1. Add the rule entry with `rule_id`, `category`, `severity`, `pattern` (or `primary_pattern` + `co_occurs_with`), and `description`.
2. Add a test in `backend/tests/test_analysis.py` that scans a small fixture containing the signal.
3. Update `docs/scoring.md` if the severity affects the score.

## Reporting a security issue

Do not open a public issue. Use GitHub Security Advisories; see [SECURITY.md](SECURITY.md).

## Code of conduct

Participation is governed by [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
