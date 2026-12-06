# Pull request CI

GitHub Actions runs `npm ci`, `npm test` and `npm run build` on pull requests,
pushes and manual runs with Node 22. The job name is **Frontend CI**.

Workflow failure alone does not prohibit merging. On GitHub, protect `main` and
require the **Frontend CI** status check before merging, including administrators.
Preserve existing protection rules and required checks. Do not add path filters or
`continue-on-error`, because this is a required merge gate.

The workflow uses a read-only GitHub token, no application secrets and no deployment
steps. Existing deployment behavior is independent. Backend has its own
**Backend CI** required check in the `vinaphone-m2m-api-gateway` repository.
