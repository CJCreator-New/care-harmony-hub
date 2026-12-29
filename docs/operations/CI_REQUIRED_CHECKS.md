# CI required checks

Owner: repository admin.

Every check below stops a merge when it fails: no step uses `continue-on-error: true` or `|| true`. **Branch protection is not switched on.** The repository cannot do that itself, so today a failed check stops nobody.

## 1. What to switch on

1. In GitHub, open **Settings**, then **Rules**, then the ruleset `protection` (id 17399861). Its list of branches is empty, so it applies to none. Add the default branch.
2. Require a pull request before merging.
3. Require the status check **CI required gates**. It fails when any check below fails, is cancelled or is skipped, so it is the only one you need.

## 2. What each check stops

All are jobs in `ci-pipeline.yml`, except the last.

| Check                                               | Command                                                       | Stops                                                                                                                                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Type check`                                        | `npm run type-check`                                          | Type errors, and any app file that `tsc` does not look at                                                                                                                                 |
| `Lint`                                              | `npm run lint`                                                | ESLint errors                                                                                                                                                                             |
| `Architecture boundaries`                           | `npm run lint:boundaries`                                     | Imports that go round the `index.ts` of a module                                                                                                                                          |
| `Unit tests (vitest)`                               | `npm run test:unit:all`                                       | Broken rules and screens. `tests/contract` stops a request for a table, column or function that the live database does not have                                                           |
| `Interface checks (1 of 3)`, `(2 of 3)`, `(3 of 3)` | `npm run test:visual -- accessibility focus layout-shift ...` | Every kind of page in a browser, for the role that uses it most: loading, empty, failed and loaded; pages that jump; hidden focus; 200% and 400% zoom; dialogs; accessibility rules (axe) |
| `Journeys (Playwright, chromium)`                   | `npm run test:e2e`                                            | Work that no longer passes from one person to the next, or a safety rule that no longer holds                                                                                             |
| `Migration reversibility`                           | `npm run validate:migrations`                                 | A migration without a way back                                                                                                                                                            |
| `Pending migrations (PostgreSQL 16)`                | `supabase/pending-migrations/tests/*/run.sh`                  | A pending migration that does not run twice, or does not do what it says                                                                                                                  |
| `Client secret source scan`                         | `npm run security:client-secrets`                             | A provider key, or a `VITE_` name that looks like a secret, in the source                                                                                                                 |
| `Bundle canary scan`                                | `npm run security:bundle-secrets`                             | A secret that reaches the built files. It builds with test values that look like secrets first. Dynamic access to `import.meta.env` can still get past it                                 |
| `Dependency audit (runtime, high and critical)`     | `npm audit --omit=dev --audit-level=high`                     | A library in the app with a known serious fault. It can fail without a change in the repository, when a new fault is published. That is its purpose: update the library                   |
| `Build`                                             | `npm run build`                                               | A build that fails                                                                                                                                                                        |
| `gitleaks (new commits)`                            | `secret-scan.yml`                                             | A secret in the commits of a pull request                                                                                                                                                 |

`npm run verify` runs the types, lint, boundaries, unit tests and journeys before you push. The commit hook runs lint on changed files, the type check, boundaries and the contract tests.

## 3. Not required

| Check                                                      | Why                                                                                                                                                                                                                  |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Replay migrations from empty` (`db-migration-replay.yml`) | Runs only when SQL changes, and a required check that does not run blocks the pull request. It fails on the old migration history until the live baseline exists (`supabase/pending-migrations/README.md`)           |
| `gitleaks (tree + full history)`                           | Runs weekly. It fails until the history is cleaned (`SECRET_ROTATION_AND_HISTORY_PURGE.md`)                                                                                                                          |
| `Visual baselines (on request)`                            | Compares pictures pixel by pixel. Fonts differ between machines, so the pictures must be made on GitHub: run the job once, commit its `visual-baselines` files, then remove its `if:` and add it to `required-gates` |

## 4. What no check covers

- **Row-level security on the live database.** The tests see the SQL in the repository, not the policies that are live. `consolidated/99-verify.sql` checks the live database and must be run by hand.
- **Edge functions.** They are tested as text and types. Nothing calls a deployed function.
- **Deployment.** Nothing in GitHub deploys. `GO_LIVE.md` has the steps.

## 5. Versions

The pipeline runs on Node 22: `dependency-cruiser` 18 and `lint-staged` 17 do not run on Node 20. Actions are pinned to a major version (`@v4`), and the gitleaks image to `v8.21.2`. Every workflow has `permissions: contents: read`.
