# Lab 12: the agent gets its own GitHub identity

Closes AGENT-001 for GitHub, and passes G3.8 (human review of agent changes, enforced): every agent pull request since the switch merged without a relaxation. Run Dec 1, 2026. Evidence is in [`evidence/lab-12/`](../../evidence/lab-12/). All times are UTC.

**Who did what.** The owner (@geekiodev) took every step that creates or accepts something:

- created the account `geekiodev-agent` and sent and accepted the invitation;
- created the token and logged it in;
- approves owned-path PRs;
- lowered the required approvals on `main` to 0;
- asked for the CODEOWNERS change from "risky paths only" to "owned by default" (step 5b).

The agent wrote the changes, prepared the commands, and read and verified the results.

## 1. The gates and why they matter

- **G3.8, human review of agent changes, enforced (L3).** Until now the agent worked as the owner (`gh`, git and Vercel). GitHub doesn't let authors approve their own pull requests, so every merge to `main` needed the owner to switch off "apply to admins" for a few seconds: a one-off relaxation. A control that needs an exception every time isn't a control.
- **AGENT-001.** The agent's changes couldn't be told apart from the owner's, and the agent could do anything the owner could.

Maps to: NIST 800-53 AC-2 (account management), AC-5 (separation of duties), AC-6 (least privilege), IA-2, CM-3 (change control), AU-10 (non-repudiation); SOC 2 CC6.1, CC6.3, CC8.1; ISO 27001:2022 A.5.3 (segregation of duties), A.5.16, A.8.32.

## 2. Starting point

`main` at `649bbe2`, after Lab 10. Branch protection on `main` (`evidence/lab-12/protection-before.json`):

- 1 required approval, with Code Owner review required and stale approvals dismissed;
- `enforce_admins` on;
- CI "Type check, lint, test, build" required, pinned to GitHub Actions.

CODEOWNERS had a catch-all `*` line, so every file was owned by @geekiodev.

## 3. The checks

```bash
# Every merged PR since Lab 3, and which carried a relaxation record
gh pr list --state merged --json number,title,mergedAt,author
gh api repos/geekiodev/tidewater/issues/<n>/comments    # "one-off relaxation" records
# Who git and gh act as in this repo (names and scopes only)
git config user.email; printf 'protocol=https\nhost=github.com\n\n' | git credential fill | grep username
GH_CONFIG_DIR=~/.config/gh-tidewater-agent gh auth status
# Branch protection, before and after
gh api repos/geekiodev/tidewater/branches/main/protection
```

## 4. Before

**Every one of the 12 merges to `main` since Lab 3 needed a relaxation**, each approved in chat and recorded:

| PR | Merged | What |
| --- | --- | --- |
| #6 | Nov 3 | Lab 3 (recorded in `evidence/lab-03/lab-pr-merge-relaxation.txt`) |
| #8 | Nov 5 | Lab 3 merge record (timestamps recorded in #10) |
| #9 | Nov 5 | ABUSE-001 acceptance (timestamps recorded in #10) |
| #10 | Nov 5 | Lab 3 relaxation timestamps |
| #11 | Nov 10 | Lab 9 |
| #15 | Nov 12 | Lab 5 |
| #16 | Nov 12 | Re-audit, G2.1 and G2.6 review |
| #17 | Nov 12 | AUTHZ-001 and VALID-001 fixes |
| #19 | Nov 19 | Lab 11 |
| #20, #21, #22 | Nov 24 | Lab 10, merges A, B and C |

The agent used the owner's GitHub login, Vercel CLI login and `.env.local`. Every PR showed `geekiodev` as author.

## 5. The fix

### The agent's GitHub account

- **`geekiodev-agent`** (id 363372134), created by the owner Dec 1 04:39:36:
  - a machine account, as GitHub's terms allow ("We do permit machine accounts");
  - 2FA on, email private, recovery codes in the owner's password manager;
  - **Write** on `geekiodev/tidewater` (not Maintain or Admin), and no repositories of its own.
- **Token:** a **classic** personal access token, created by the owner, expires **Dec 31, 2026**.
  - **Why classic:** a fine-grained token can't write to another personal account's repository as a collaborator. GitHub's docs say a fine-grained token "is limited to access resources owned by a single user or organization", and that "Only personal access tokens (classic) have write access for public repositories that are not owned by you" (https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens).
  - **Scopes:** `repo`, `workflow` and `read:org`. GitHub's UI forces full `repo` when `workflow` is ticked, and `gh` needs `read:org`.
  - **Residual risk:** full `repo` reaches every private repository the account can access. Today that is none: it has no repositories and Write only on public `tidewater`. If the account is ever invited to a private repository, this token will reach it.
- **This repo only** (`evidence/lab-12/setup.md`):
  - git author `geekiodev-agent <363372134+geekiodev-agent@users.noreply.github.com>`;
  - pushes use the agent's `gh` login, through a local credential helper that ignores the owner's global helpers;
  - `gh` runs with `GH_CONFIG_DIR=~/.config/gh-tidewater-agent`.

  The owner's own `gh` and git identity are unchanged outside this folder.
- **Vercel Hobby check** (`evidence/lab-12/vercel-hobby-check.md`): a throwaway commit by the agent built a preview deployment normally (pushed 05:33:12, ready 05:33:38), then the branch was deleted. No Vercel setting or plan was changed.

### Review only where it matters

**The rule:**

- CI is required on every pull request.
- @geekiodev's approval is required **only when a pull request touches an owned path**.
- **The agent may merge pull requests that touch only unowned paths, once CI is green. Anything owned waits for the owner's approval.**
- `enforce_admins` stays on.

**How it's configured:**

- **Branch protection:** required approvals 1 → 0, applied by the owner (`evidence/lab-12/approvals-zero.txt`). Code Owner review stays required, so an owned path still needs the owner. `enforce_admins` stays on.
- **CODEOWNERS, first version (#23):** the risky paths only, with no catch-all line. Owned were `.github/`, `supabase/`, `src/proxy.ts`, `src/instrumentation.ts`, the `auth/`, `login/`, `signup/`, `invite/`, `onboarding/` and `api/` folders, `(app)/settings/`, `(app)/clients/actions.ts`, `src/lib/`, `tests/`, the dependency, build and deploy config files, `AGENTS.md`, `audit/`, `labs/` and `evidence/`.
- **5b. CODEOWNERS, owned by default (#27).** Reviewing the first version showed that **any new file had no owner**. A root build config such as `postcss.config.mjs` runs during the Vercel build with the secret key in its environment, and could have merged on CI alone. So could a route handler outside `src/app/api/` or a new server actions file. At the owner's request, CODEOWNERS is now:
  - `*` owned by @geekiodev;
  - an **unowned allowlist** of specific patterns (lines with no owner): `/README.md`, `/BUILD_LOG.md`, `/PROMPTS.md`, `/src/components/`, `/src/app/globals.css`, `/src/app/**/page.tsx`;
  - the risky folders listed again after the allowlist, so their pages stay owned (the last match wins): `src/app/auth/`, `login/`, `signup/`, `invite/`, `onboarding/`, `api/` and `(app)/settings/`.

  Layouts, route handlers, `actions.ts`, error pages and every config file stay owned.

**What the review covers now** (`evidence/lab-12/codeowners-matrix.txt`, computed with git's gitignore matcher, which CODEOWNERS follows):

- **174 of 184 tracked files are owned**, up from 168 under #23. Six became owned and none lost an owner.
- **The 10 unowned files:**
  - `README.md`, `BUILD_LOG.md`, `PROMPTS.md`;
  - `src/components/action-form.tsx`, `confirm-submit.tsx`, `pagination.tsx`;
  - `src/app/globals.css`;
  - `src/app/page.tsx`, `src/app/(app)/clients/page.tsx`, `src/app/(app)/clients/[id]/page.tsx`.
- **New files:**
  - `postcss.config.mjs`, `src/middleware.ts`, `src/instrumentation-client.ts`, `src/app/foo/route.ts`, `.npmrc` and `scripts/x.sh` would be owned;
  - a new page such as `src/app/(app)/reports/page.tsx` would not.
- GitHub's CODEOWNERS validator reports 0 errors.

**What GitHub documents:**

- A pull request "that modifies content with a code owner" must be approved by that owner.
- A line with no owner leaves the matching files without one.
- Branch protection and code owners are included for public repositories on GitHub Free.

No page states the exact combination of 0 approvals with Code Owner review required. The README PRs #26 and #28 were the test.

### Backstop for unowned paths: lint

An unowned page could import the admin client, which uses the Supabase secret key and bypasses RLS, and still merge on CI alone. `eslint.config.mjs` (owned) now makes that fail lint, and so CI:

- **`no-restricted-imports`:**
  - `@/lib/supabase/admin`, whether imported by alias or by a relative path, is allowed only in the four files that use it today, all owned: `src/app/api/clients/[id]/brief/route.ts`, `src/app/api/health/route.ts`, `src/lib/rate-limit.ts` and `src/lib/billing/supabase-store.ts`.
  - `@supabase/supabase-js`, so a client can't be built directly, is allowed only in `src/lib/supabase/`.
  - `supabaseServiceEnv` from `@/lib/env` is allowed only in `src/lib/supabase/admin.ts`.
- **`no-restricted-syntax`:** `process.env.SUPABASE_SECRET_KEY` may not be read anywhere.
- **`linterOptions.noInlineConfig: true`:** an `// eslint-disable` comment in an unowned file is ignored, so the rules can't be switched off without changing an owned file. The repo had no inline ESLint comments.
- **Test:** `tests/unit/lint-guard.test.ts`, 7 cases, runs the real config against snippets placed at unowned and owned paths. With the old config, 6 of the 7 fail.

The lint test's "unowned file" example moved from `(app)/layout.tsx`, now owned, to a clients page in #27.

**What the backstop doesn't cover:**

- **Data:** unowned pages still read data through the user's own Supabase client, so a page could show more than it should only if RLS allowed it. RLS lives in `supabase/`, which is owned.
- **Deliberate misuse:** an unowned `page.tsx` is server code, and the secret key is in its environment on Vercel. Lint catches `process.env.SUPABASE_SECRET_KEY`, but not a dynamic read such as `Object.values(process.env)`. **It stops mistakes, not deliberate misuse.** Recorded as CHANGE-004, open.

### Changes written by hand

The owner can't approve their own pull request. **A change the owner writes that touches an owned path still needs a one-off relaxation, plus a one-line written reason in the PR**, next to the relaxation record. That gap stays open, with the owner as its owner, until a second person can review. Recorded as SOD-001.

## 6. After

**Every agent pull request merged without a relaxation.** The agent merged each one itself with `gh pr merge --squash --match-head-commit`, with no `--admin`. `enforce_admins` was `true` after every merge, read with the owner's `gh`: the agent's token gets a 404 on branch protection, which needs admin. Records: `evidence/lab-12/merges/`.

| PR | What | Paths | Before approval | Approved | Merged by the agent |
| --- | --- | --- | --- | --- | --- |
| #23 | CODEOWNERS for risky paths, lint backstop | owned | **Blocked** (`REVIEW_REQUIRED`), twice | 06:38:16 | 06:39:10 → `d275f3f` |
| #25 | UX-001: name the email field when Supabase rejects the address | owned (`src/app/auth/`, `tests/`) | **Blocked** with CI green; review requested from @geekiodev | 09:49:57 | 09:50:36 → `a4685f6` |
| #26 | README: status, CODEOWNERS and deployment lines | unowned only | No review needed or requested | none | 09:53:16 → `0ddec65` |
| #27 | CODEOWNERS owned by default, with an unowned allowlist | owned | **Blocked** with CI green | 10:18:49 | 10:19:52 → `f67f199` |
| #28 | README: describe the default-owned CODEOWNERS | unowned allowlist | No review needed or requested | none | 10:22:10 → `0a4667c` |

- **Author on every commit:** `geekiodev-agent <363372134+geekiodev-agent@users.noreply.github.com>`. `main`'s history now tells the agent's changes apart from the owner's.
- **Branch protection after** (`protection-after.json`, 09:32:49): the only change from `protection-before.json` is required approvals, 1 → 0.
- **#28's first merge attempt** came before CI had started (`gh pr checks --watch` returned early), so it was blocked on the required check, not on review. It merged once CI was green.
- **UX-001** is fixed: the new test fails without the change, and the message says nothing about whether an account exists.

## Relaxations

| | One-off relaxations |
| --- | --- |
| Before (Lab 3 to Lab 10, 12 merges) | **12** |
| This lab (#23, #25, #26, #27, #28) | **0**. This write-up goes the same way: the agent's PR, the owner's approval, the agent's merge |

## 7. Evidence kept

`evidence/lab-12/`:

- **Setup:** `setup.md`, `vercel-hobby-check.md`.
- **Protection:** `protection-before.json`, `protection-after.json`, `approvals-zero.txt` (the owner's change).
- **Ownership:** `codeowners-matrix.txt` (every tracked file, old and new owner, plus hypothetical new files).
- **Merges:** `merges/` (each blocked attempt and each merge, with times, reviews and `enforce_admins`).

No token or key values are in any of them.

## 8. Done when

- [x] The agent has its own GitHub account, Write only, with its own token, used for this repo only.
- [x] Vercel Hobby builds the agent's commits.
- [x] CODEOWNERS owns everything except a short allowlist, and lint stops unowned code from reaching the secret key by mistake.
- [x] Required approvals lowered to 0 by the owner, with Code Owner review kept.
- [x] An owned-path PR by the agent is blocked until the owner approves, then merges with no relaxation (#25, and #23 and #27).
- [x] An unowned-path PR by the agent merges on green CI with no approval and no relaxation (#26, and #28 after the switch to owned by default).

## Open (AGENT-001, the parts outside GitHub), due Dec 31, 2026

GitHub is done. Two parts remain, still on the owner's identity:

- **Vercel:** the agent still uses the owner's Vercel CLI login, for environment variables, rollbacks and reading deployments.
  - Since Lab 10, deploys come from Git, so most of the agent's Vercel work can move to Git or to the owner.
  - A separate Vercel identity would need a second member on the team. On Hobby that appears to need Pro, which this project won't use, so check before relying on it.
  - **Without a paid plan:**
    - the owner makes dashboard changes (environment variables, promotions);
    - the agent's CLI use is limited to read-only commands;
    - or the owner creates a dedicated, expiring Vercel token for the agent, which still acts as the owner in Vercel's activity log.
- **Supabase:** the lab commands use the owner's `SUPABASE_ACCESS_TOKEN` from `.env.local`, a personal token with the owner's full account access.
  - **Separating:** check whether the free plan lets the owner invite a second member with a limited role, and give the agent its own token there. Otherwise, keep the agent to read-only queries, with the owner applying migrations and creating keys (as in Labs 10 and 11).
- **Due Dec 31, 2026,** the same day the agent's GitHub token expires. Both decisions belong to the owner, and both are before the first real customer (Gate 2).

## Open after this lab

- **CHANGE-004:** an unowned page can read the secret key dynamically; lint catches mistakes only.
- **SOD-001:** the owner's own changes to owned paths still need a relaxation and a written reason.
- **The agent's token** has full `repo` scope (see the residual risk in section 5), and expires Dec 31, 2026.
