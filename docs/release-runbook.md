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
