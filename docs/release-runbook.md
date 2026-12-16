# CaseFlow Release Runbook

This page describes the CI pipeline that exists today: one GitHub Actions workflow, [`.github/workflows/playwright.yml`](../.github/workflows/playwright.yml) ("Playwright Tests").

## Pipeline diagram

```mermaid
flowchart TD
    A(["Push or pull request to main or master"]) --> B["Checkout code"]
    B --> C["Set up Node.js LTS"]
    C --> D["Install dependencies - npm ci"]
    D --> E["Install Playwright browsers"]
    E --> F["Run Playwright tests"]
    F --> G{"Run cancelled?"}
    D -. "step fails" .-> G
    E -. "step fails" .-> G
    F -. "tests fail" .-> G
    G -- "No (pass or fail)" --> H["Upload playwright-report artifact - kept 30 days"]
    G -- "Yes" --> I["Report upload skipped"]
    H --> J(["Job result: pass or fail"])
    I --> K(["Job cancelled"])
```

## Stages and order

The workflow has a single job, `test`, on `ubuntu-latest` (60-minute timeout). Its steps run in this order:

1. **Checkout**: `actions/checkout@v4`.
2. **Set up Node.js**: `actions/setup-node@v4` with the latest LTS version.
3. **Install dependencies**: `npm ci`.
4. **Install Playwright browsers**: `npx playwright install --with-deps`.
5. **Run Playwright tests**: `npx playwright test`.
6. **Upload report**: `actions/upload-artifact@v4`.

If steps 1–5 fail, the remaining steps are skipped, except the report upload (see below).

## Triggers

- `push` to `main` or `master`
- `pull_request` targeting `main` or `master`

## Quality checks run

Only one: the Playwright end-to-end suite in `tests/`, run by `npx playwright test`. Per [`playwright.config.ts`](../playwright.config.ts):

- Projects: chromium, firefox, webkit, mobile-chrome (Pixel 7), mobile-safari (iPhone 14).
- In CI (`CI` is set by GitHub Actions): 2 retries, 1 worker, `forbidOnly` enabled.
- Playwright starts the Vite dev server itself (`npm run dev` on `127.0.0.1:5173`).
- Reporter: HTML, written to `playwright-report/`.

## Report artifact

- Artifact name: `playwright-report`, uploaded from `playwright-report/`.
- Retention: **30 days**.
- Condition: `if: ${{ !cancelled() }}`. The upload runs when earlier steps pass **or fail**, so the report is available for failed runs. It does not run if the workflow is cancelled.

## Scripts in `package.json` not run by the workflow

| Script | Command |
| --- | --- |
| `lint` | `eslint .` |
| `typecheck` | `tsc -b` |
| `test` | `vitest run` (unit/component tests) |
| `build` | `tsc -b && vite build` |
| `cypress:run`, `test:cypress` | Cypress E2E |

`test:e2e` (`playwright test`) is the same command the workflow already runs. `dev` and `preview` are local-use scripts.

## Current CI and preview deployment

The repository now has separate workflows for CI checks and PR preview deployments.

### CI workflow

File: `.github/workflows/ci.yml`

Triggered by pull requests and pushes to `main`. It runs linting, type checking, unit tests, the production build, and Playwright tests. The build output is uploaded as the `dist` artifact and retained for 7 days.

### PR preview deployment

File: `.github/workflows/preview-deploy.yml`

Triggered when a pull request is opened, updated, or reopened. It builds the application with a PR-specific base path, uploads the `caseflow-preview` artifact, and deploys it to the corresponding S3 prefix. CloudFront is invalidated so the updated preview becomes available.

- S3 prefix: `pr-<PR_NUMBER>/`
- Artifact name: `caseflow-preview`
- Artifact retention: 1 day
- Preview URL: `https://d36k9ue3iak7iz.cloudfront.net/pr-<PR_NUMBER>/`

The preview deployment is limited to pull requests originating from the same repository.

### Rollback safety

The rollback drill is performed only against an isolated PR preview. It must not introduce a deliberate failure into the production branch or production environment.

## Failure and rollback drill

The rollback drill was performed against PR #16's isolated preview environment.

### Release history

| Stage | Commit SHA |
|---|---|
| Known-good release | `5b2176679bf8cfcf4e102463234132d05a063f05` |
| Deliberate bad release | `67a41b3a76c89a1432543f2484f678247c1e13ca` |
| Rollback commit | `528b743f82f60cb1f22736cd8f130e2cfd6339b2` |

### Workflow runs

- Known-good preview: `49731910543`
- Bad release preview: `49784648437`
- Rollback preview: successful deployment after the revert.

### Recovery procedure

1. Identify the failed release using its commit SHA and GitHub Actions logs.
2. Roll back the code using `git revert` and push the revert commit.
3. Verify that the preview deployment succeeds and the application works.
4. For artifact-based recovery, download the known-good `caseflow-preview` artifact from its original workflow run.
5. Extract the ZIP and sync its contents to the corresponding S3 PR prefix using `aws s3 sync --delete`.
6. Invalidate the CloudFront cache and wait until the invalidation status is `Completed`.
7. Verify that the preview serves the restored application.

The known-good artifact was manually restored to `pr-16/` and CloudFront invalidation completed successfully.

**Result:** Code rollback and exact known-good artifact recovery were verified in the PR preview environment. No production deployment was affected.
