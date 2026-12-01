# Lab 12: does Vercel Hobby build a commit by the agent account?

Checked 2026-12-01 before any pull request. Docs: the commit-author check "does not apply to collaborators on personal Git accounts" (https://vercel.com/docs/git); geekiodev/tidewater is a personal, public repository.

| Time (UTC) | Step |
| --- | --- |
| 05:33:12 | geekiodev-agent pushed branch agent-vercel-check, one empty commit f4473c5 (author and committer geekiodev-agent) |
| 05:33:27 | Vercel commit status: pending, "Vercel is deploying your app"; deployment dpl_EnoW47UvJjRFNWGygZv7s9twfm9F, preview, building |
| 05:33:38 | Vercel commit status: success; deployment READY |
| 05:33:50 | Branch deleted by the agent |

Deployment record: `{"target":null,"readyState":"READY","meta":{"githubCommitRef":"agent-vercel-check","githubCommitSha":"f4473c5","githubCommitAuthorLogin":"geekiodev-agent","githubDeployment":"1"}}`

Result: Hobby builds commits authored and pushed by the agent account. No Vercel setting or plan was changed.
