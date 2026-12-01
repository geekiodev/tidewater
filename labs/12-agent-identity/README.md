# Lab 12: the agent gets its own GitHub identity

Closes AGENT-001 for GitHub and G3.8 (human review of agent changes, enforced), if the two test pull requests merge without a relaxation. Run Dec 1, 2026. Evidence is in [`evidence/lab-12/`](../../evidence/lab-12/). All times are UTC.

**Status:** in progress. Sections 6 to 8 are completed in the Lab 12 write-up PR, after the UX-001 and docs PRs.

**Who did what.** The owner (@geekiodev) took every step that creates or accepts something:

- created the account `geekiodev-agent` and sent and accepted the invitation;
- created the token and logged it in;
- approves owned-path PRs;
- lowers the required approvals on `main`.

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

- **CODEOWNERS** has no catch-all. **Owned paths:**
  - `.github/`, `supabase/`
  - `src/proxy.ts`, `src/instrumentation.ts`
  - the `src/app/` folders `auth/`, `login/`, `signup/`, `invite/`, `onboarding/` and `api/`
  - `src/app/(app)/settings/` and `src/app/(app)/clients/actions.ts`
  - all of `src/lib/`
  - `tests/` and `vitest.config.mts`
  - `package.json`, `package-lock.json`, `next.config.ts`, `vercel.json`, `tsconfig.json`, `eslint.config.mjs`, `.env.example`, `.gitignore`
  - `AGENTS.md`
  - `audit/`, `labs/` and `evidence/`
- **Unowned:** README, BUILD_LOG, PROMPTS, the UI pages and components, and global styles.
- **Branch protection:** required approvals go from 1 to 0. Code Owner review stays required, so an owned path still needs the owner. The owner applies this change after the CODEOWNERS PR merges.

**What GitHub documents:**

- A pull request "that modifies content with a code owner" must be approved by that owner.
- Without an owner, changes "can be made with the approval of any user who has write access".
- Branch protection and code owners are included for public repositories on GitHub Free.

No page states the exact combination of 0 approvals with Code Owner review required. The docs PR in step 6 is the test.

### Backstop for unowned paths: lint

An unowned page could import the admin client, which uses the Supabase secret key and bypasses RLS, and still merge on CI alone. `eslint.config.mjs` (owned) now makes that fail lint, and so CI:

- **`no-restricted-imports`:**
  - `@/lib/supabase/admin`, whether imported by alias or by a relative path, is allowed only in the four files that use it today, all owned: `src/app/api/clients/[id]/brief/route.ts`, `src/app/api/health/route.ts`, `src/lib/rate-limit.ts` and `src/lib/billing/supabase-store.ts`.
  - `@supabase/supabase-js`, so a client can't be built directly, is allowed only in `src/lib/supabase/`.
  - `supabaseServiceEnv` from `@/lib/env` is allowed only in `src/lib/supabase/admin.ts`.
- **`no-restricted-syntax`:** `process.env.SUPABASE_SECRET_KEY` may not be read anywhere.
- **`linterOptions.noInlineConfig: true`:** an `// eslint-disable` comment in an unowned file is ignored, so the rules can't be switched off without changing an owned file. The repo had no inline ESLint comments.
- **Test:** `tests/unit/lint-guard.test.ts`, 7 cases, runs the real config against snippets placed at unowned and owned paths. With the old config, 6 of the 7 fail.

**What the backstop doesn't cover:** unowned pages still read data through the user's own Supabase client, so a page could show more than it should only if RLS allowed it. RLS lives in `supabase/`, which is owned.

### Changes written by hand

The owner can't approve their own pull request. **A change the owner writes that touches an owned path still needs a one-off relaxation, plus a one-line written reason in the PR**, next to the relaxation record. That gap stays open, with the owner as its owner, until a second person can review.

## 6. After

*Completed after the UX-001 (owned path) and docs (unowned path) pull requests.*

## 7. Evidence kept

`evidence/lab-12/`: `setup.md`, `vercel-hobby-check.md`, `protection-before.json`. More follows with the write-up.

## 8. Done when

- [x] The agent has its own GitHub account, Write only, with its own token, used for this repo only.
- [x] Vercel Hobby builds the agent's commits.
- [x] CODEOWNERS covers the risky paths, and lint stops unowned code from reaching the secret key.
- [ ] Required approvals lowered to 0 by the owner, with code-owner review kept.
- [ ] An owned-path PR by the agent is blocked until the owner approves, then merges with no relaxation.
- [ ] An unowned-path PR by the agent merges on green CI with no approval and no relaxation.

## Open (AGENT-001, the parts outside GitHub)

To be recorded in the write-up: on Vercel the agent still uses the owner's CLI login, and on Supabase the lab tokens.
