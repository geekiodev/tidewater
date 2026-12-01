# Lab 2: dependency checks in CI, with a gate that can be tested

Closes DEPS-001 and passes G3.6 (dependency checks). Run Dec 1, 2026. It's the agent's PR (#30), approved by the owner, with no relaxation. Evidence is in [`evidence/lab-02/`](../../evidence/lab-02/). All times are UTC.

**Who did what.**

- **The owner (@geekiodev):**
  - chose the gate's design (a required check, plus an accepted-advisories file with expiry dates);
  - approves the PR;
  - adds "Dependency audit" to `main`'s required checks.
- **The agent:** wrote the workflow, the gate and its tests; made the updates; and ran the failing-run test.

## 1. The gate and why it matters

**G3.6, dependency checks (L3).** Known-vulnerable packages are the cheapest way into an app: the advisory is public, and often so is the exploit. A check only works if it runs without anyone remembering to run it, if its result is kept with a date, and if a failure stops something.

The baseline also showed why the date and place matter (DEPS-001). The same lockfile gave **5 high** on macOS on Oct 20 and **0** in the Linux workspace on Oct 26. Evidence that changes with where and when it runs can't support a remediation rule.

Maps to: NIST 800-53 RA-5 (vulnerability monitoring and scanning), SI-2 (flaw remediation), SA-22 (unsupported components), CM-3; SOC 2 CC7.1, CC8.1; ISO 27001:2022 A.8.8 (management of technical vulnerabilities), A.8.32.

## 2. Starting point

`main` at `1a1f556`, after Lab 12.

- **Dependabot** (weekly npm and GitHub Actions updates) is on.
- **CI's audit:** "Type check, lint, test, build" ended with one step, `npm audit --omit=dev --audit-level=high`.
  - That job is the one the **Vercel Deployment Check** waits on, so a newly published advisory would have held every production deploy, including a fix.
  - Nothing was kept: no dated output, no way to accept an advisory for a while, and no weekly run between pull requests.

## 3. The checks

```bash
npm audit                                    # all dependencies
npm audit --omit=dev                         # what ships
node scripts/audit-gate.mjs                  # the gate, locally
gh run list --workflow dependency-audit.yml  # the CI runs
gh api repos/geekiodev/tidewater/branches/main/protection/required_status_checks
```

## 4. Before

Local, macOS, Node 22.18, npm 10.9.3, Dec 1 10:30:50 (`evidence/lab-02/before-local-audit.txt` and `.json`). There were **10 advisories**:

| Package | Severity | Where | Fix |
| --- | --- | --- | --- |
| `cross-spawn` 7.0.6 | **critical** (Windows command injection) | dev only, via `eslint` | `npm audit fix` |
| `minimatch`, through `typescript-eslint` (6 packages) | moderate | dev only | `npm audit fix` |
| `glob` 14.0.4 | moderate | **production**, via `@sentry/nextjs`'s bundler plugin | `npm audit fix` |
| `next` 16.4.2, 7 advisories | moderate | **production** | `next` 16.4.6, outside the exact pin |

Production had **0 high or critical**, so the gate would have passed (`before-local-gate.txt`). The critical one is in lint tooling. It's Windows-only and was never shipped.

## 5. The fix

### The check: "Dependency audit"

`.github/workflows/dependency-audit.yml`, its own workflow:

- **When:** on every pull request, every Monday at 07:17 UTC against `main`, and on demand.
- **What it runs:** `npm audit` reads `package-lock.json` only. Nothing is installed and no package script runs.
- **What it keeps:** a dated artifact, `dependency-audit-<date>-run-<id>`, with the header, the full audit of all dependencies (JSON and text), the production audit, and the gate's summary. It's kept for **90 days**, GitHub's maximum for this repo.
- **When the weekly run fails:** it opens an issue assigned to @geekiodev, or comments on the open one, so the result reaches a named person. A scheduled run has no pull request to show red on.
- **Kept away from deploys:** the audit step left "Type check, lint, test, build". The Vercel Deployment Check still waits only on that job, so **a new advisory blocks merges, never a production deploy**. A fix, or a roll-forward after a rollback, still ships.

### The gate: `scripts/audit-gate.mjs`

It uses no dependencies, only Node and `npm audit`.

- **Blocks on high and critical advisories in production dependencies** (`npm audit --omit=dev`). Why this threshold:
  - **Production dependencies** are what Vercel ships and what handles customer data.
  - **Dev dependencies** (lint, test and build tooling) run only on developer machines and in CI. They are in the full report, which is kept, and Dependabot updates them weekly, but they don't block.
  - **Moderate and low** advisories are reported and left to Dependabot and the weekly report. Blocking on them would keep the check red most weeks (7 moderate in `next` alone today), and a check that's always red stops being read.
- **Accepted advisories:** `audit/accepted-advisories.json`. It's owned, so adding an entry needs the owner's approval.
  - **Fields:** each entry needs the GHSA id, the package, a reason, an owner, the register finding and an expiry date.
  - **What it ignores:** only the listed id.
  - **Expiry:** an entry counts while today is before its expiry date. **On the expiry date the advisory fails the gate again.**
  - **Bad entries:** a missing reason, owner, finding or date makes the gate fail.
  - **Stale entries:** an entry whose advisory has gone is reported for removal.
  - **Register:** every accepted advisory gets a row in `audit/risk-register.md`. Today the list is empty.
- **Fails closed:** if `npm audit` returns an error instead of a report, the gate fails.
- **Tests:** `tests/unit/audit-gate.test.ts`, 13 cases, run in CI.

### Updates, in the same PR

- `next` and `eslint-config-next` 16.4.2 → **16.4.6**: patch releases in the same minor, published Nov 9.
- `npm audit fix` (without `--force`):
  - `typescript-eslint` 8.72.0 → 8.74.0;
  - `minimatch` 10.2.6 → 11.0.10, inside `typescript-estree`;
  - `cross-spawn` 7.0.6 → 7.1.2;
  - `glob` 14.0.4 → 14.0.7.
- No package added or removed.
- Type check, lint, 105 unit tests and the production build pass locally; CI on #30 runs the full suite with the database tests.

Nothing was suppressed or accepted.

## 6. After

| What | Evidence | Result |
| --- | --- | --- |
| Local audit after the updates | `after-local-audit.txt` | **0 vulnerabilities** in all dependencies; gate PASS |
| **Failing run**, on a throwaway branch with `lodash` 4.17.20 as a production dependency (draft PR #31, based on this branch, never merged) | `runs/1-vulnerable-fails.txt` | Run 46628379580: **failure**. Blocking: GHSA-35jh-r3h4-6jhm and GHSA-r5fr-rjxr-66jc (both high); two moderate lodash advisories listed as not blocking |
| Same branch, both accepted until Dec 15 | `runs/2-accepted-passes.txt` | Run 46628474981: **success**. Both shown as accepted, with owner, expiry and reason |
| Same branch, the acceptances' expiry moved to today | `runs/3-expired-fails.txt` | Run 46628549590: **failure**. Both blocking again, listed as expired |
| Throwaway PR closed | `runs/pr31-closed.txt` | Closed 10:38:42, never merged, branch deleted |
| **Green run on this PR** | `runs/4-real-pr-passes.txt` | Run 46628330656: **success**, 0 advisories |
| Dated output kept | each run file | One artifact per run, expiring 90 days later (Mar 1, 2027) |
| Not in the Deployment Check | `ci.yml` | The audit step is gone from "Type check, lint, test, build" |
| Required on `main` | `required-check.txt` | Added by the owner. The 10:45:35 export shows both required checks, "Type check, lint, test, build" and "Dependency audit" (`strict` false); Code Owner review and `enforce_admins` are unchanged |

**Relaxations used in this lab: 0.**

## 7. Evidence kept

`evidence/lab-02/`:

- **Before:** `before-local-audit.txt`, `before-local-audit.json`, `before-local-gate.txt`.
- **After:** `after-local-audit.txt`.
- **CI runs:** `runs/` (the three throwaway runs, the closed PR and the green run, each with its gate output and artifact name).
- **Branch protection:** `required-check.txt`.

The CI artifacts themselves live in GitHub Actions for 90 days.

## 8. Done when

- [x] `npm audit` runs in CI on every PR and weekly, outside the job the Vercel Deployment Check waits on.
- [x] The dated output is kept as an artifact; a failed weekly run reaches the owner.
- [x] The threshold is written down with its reasons; accepting an advisory needs an owner, a reason, a register finding and an expiry, in an owned file.
- [x] The safe updates were made: 10 advisories → 0, nothing suppressed.
- [x] One failing run on a deliberately vulnerable branch, never merged; one green run on the real PR.
- [x] "Dependency audit" is a required check on `main`, added by the owner (10:45:35 export).

## Open after this lab

- **Artifacts expire after 90 days.** The weekly runs leave a rolling 90-day record in GitHub. For a longer record, a scheduled job could commit the summary, but that would need a write token in CI, which isn't worth it here.
- **The rubric's 30-day rule:** with this gate, a high or critical production advisory blocks from the day it's reported. Its only way through is an acceptance, and the owner sets its expiry. The gate doesn't cap that expiry at 30 days; keeping it within 30 days is the owner's call per entry.
- **Dev dependencies don't block.** A critical in lint tooling (like `cross-spawn` today) shows in the full report and in Dependabot's PRs, not as a failure.
