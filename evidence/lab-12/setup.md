# Lab 12: the agent's GitHub identity, set up 2026-12-01T05:33:10Z

Account geekiodev-agent (id 363372134, created 2026-12-01T04:39:36Z) created by the owner: 2FA on, email private, recovery codes in the owner's password manager. Invited to geekiodev/tidewater with Write; accepted by the owner as the agent.

Token: classic PAT created by the owner, scopes repo, workflow, read:org, expires 2026-12-31. GitHub's UI forces full repo when workflow is ticked; read:org is required by gh. Logged in by the owner in their own terminal into a separate gh config (GH_CONFIG_DIR=~/.config/gh-tidewater-agent); the agent never saw it.

## This repo only (git config --local)
```
user.name=geekiodev-agent
user.email=363372134+geekiodev-agent@users.noreply.github.com
credential.helper=
credential.helper=!GH_CONFIG_DIR=/Users/geekio/.config/gh-tidewater-agent gh auth git-credential
```
The empty credential.helper entry clears the owner's global helpers for this repo, so the agent's token is never stored in the owner's credential files.

## Checks (names and scopes only, no tokens)
```
git credential for github.com from this repo: username=geekiodev-agent
agent gh:
  ✓ Logged in to github.com account geekiodev-agent (keyring)
  - Token scopes: 'read:org', 'repo', 'workflow'
agent permissions on geekiodev/tidewater: admin=false maintain=false pull=true push=true triage=true
owner's default gh, from a folder outside tidewater:
  ✓ Logged in to github.com account geekiodev (keyring)
  - Token scopes: 'gist', 'read:org', 'repo', 'workflow'
```
