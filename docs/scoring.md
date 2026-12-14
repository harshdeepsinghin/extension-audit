# Risk scoring

The score is intentionally transparent and rule-based. There is no machine-learning model. Every number below comes from `backend/app/analysis/risk_engine.py`, `manifest_parser.py`, and `recommendation.py`.

Scores are 0–100 and higher means riskier.

## Sub-scores

### 1. Permission score

Each declared API permission has a weight. The weights are summed and capped at 100.

| Weight | Permissions |
| --- | --- |
| 5 (low) | `storage`, `alarms`, `notifications`, `activeTab`, `contextMenus`, `unlimitedStorage`, `idle`, `declarativeContent`, `favicon`, `sidePanel` |
| 15 (medium) | `tabs`, `bookmarks`, `downloads`, `geolocation`, `topSites`, `sessions` |
| 30 (high) | `cookies`, `history`, `clipboardRead`, `clipboardWrite`, `management`, `scripting`, `privacy`, `webNavigation` |
| 50 (critical) | `webRequest`, `webRequestBlocking`, `debugger`, `proxy`, `nativeMessaging`, `declarativeNetRequest`, `declarativeNetRequestFeedback` |
| 0 | anything not listed |

Host permissions (`<all_urls>`, `*://*/*`, or any pattern containing `://`) all receive **30**.

Only **required** API permissions and host permissions are scored. Optional API permissions are parsed and stored in the manifest data but are not added to the permission score; optional host permissions are treated like required host permissions because they grant the same access once requested.

### 2. Code score

Every static-analysis finding adds points by severity, capped at 100.

| Severity | Points |
| --- | --- |
| Critical | 50 |
| High | 35 |
| Medium | 15 |
| Low | 5 |

The scanner also emits a low-severity `minified_or_obfuscated_code` finding for files with very long lines or high average line length.

### 3. Privacy score

Privacy signals are additive, capped at 100:

| Signal | Points |
| --- | --- |
| Broad host permission (`<all_urls>` or a `*://` pattern) | 40 |
| Cookie/history exfiltration pattern finding | 50 |
| Analytics/tracker domain finding | 20 |
| Clipboard interception finding | 20 |

### 4. Reputation score

When store data is available, three risks are computed and averaged:

- **Rating risk:** `(5.0 − rating) × 20`. A missing/zero rating contributes 50.
- **Install risk:** 100k+ = 0, 10k+ = 20, 1k+ = 40, 100+ = 70, under 100 = 90.
- **Developer risk:** 0 if the developer is verified, otherwise 30.

Average = `(rating_risk + install_risk + developer_risk) / 3`, capped at 100.

If the store page cannot be fetched, the reputation sub-score is **0** and the overall formula falls back (see below). The UI should treat missing reputation as "unavailable", not as proof of trustworthiness.

### 5. Maintenance score

Based on the year in the listing's "last updated" text:

| Age | Points |
| --- | --- |
| Current year or future | 0 |
| 1 year old | 30 |
| 2 years old | 60 |
| 3+ years old | 100 |
| Unknown / unparseable | 30 |

This is deliberately a year-granularity heuristic, not month-accurate.

## Overall score

When reputation data is available:

```text
total = permission×0.30 + code×0.30 + privacy×0.15 + reputation×0.15 + maintenance×0.10
```

When it is not available, the weights are redistributed:

```text
total = permission×0.40 + code×0.40 + privacy×0.20
```

The total is rounded to one decimal and clamped to 0–100.

## Classification

| Range | Classification |
| --- | --- |
| 0–20 | Safe |
| 20.1–40 | Low |
| 40.1–60 | Medium |
| 60.1–80 | High |
| 80.1–100 | Critical |

## Recommendation

| Condition | Recommendation |
| --- | --- |
| New permissions appeared since the previous scan | Re-review immediately |
| Safe or Low | Allow |
| Medium | Monitor |
| High with rating ≥ 3.5 and installs ≥ 10,000 | Restrict / Ask User |
| High otherwise | Uninstall |
| Critical | Block Enterprise-wide |

A recommendation is guidance for a human reviewer, not an automatic enforcement action.

## Known limits

- The scanner is regex-based, not an AST or taint-flow engine. Obfuscated or dynamically constructed code can evade it.
- Findings are signals, not proof of malicious intent. Review the file and line shown in the report.
- Reputation scraping depends on public store markup and may be blocked or change without notice.
- Maintenance scoring ignores months and is approximate by design.
