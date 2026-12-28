# Testing strategy

Test what a person in the hospital would notice if it broke, at the lowest level that can notice it. A bug fix starts with a test that fails. A test that cannot fail is deleted.

## Which test goes where

| What you changed                                                          | Kind of test            | Where                                                         |
| ------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------- |
| A rule, a calculation, a format                                           | Unit test (Vitest)      | `tests/unit`, `tests/clinical`, or `tests/` inside the module |
| A form, a list, a hook                                                    | Component test (Vitest) | `src/test`, `tests/unit`                                      |
| A question to the database                                                | Contract test (Vitest)  | Nothing to write: `tests/contract` reads the source code      |
| A database function, trigger or access rule                               | PostgreSQL test         | `supabase/pending-migrations/tests/<migration>`               |
| How a screen looks, loads, fails or fits                                  | Interface check         | `tests/visual/support/screens.ts`: add the screen             |
| Work that passes from one person to the next, or that must never go wrong | Journey (Playwright)    | `tests/e2e`                                                   |

## The suites

**Unit and component tests.** `npm run test:unit:all` runs all of them, `npx vitest run <file>` runs one. They use jsdom and no network. Edge functions run on Deno, so their rules live in files without Deno imports (such as `supabase/functions/discharge-workflow/rules.ts`) and are tested here. `tests/security` has the tests for sign-in storage, audit, tenant scope and secrets, and `npm run test:security` runs them alone.

**Contract tests.** The Supabase client is typed loosely, so the compiler does not see a wrong column name. `tests/contract` compares every table, column, function and stored value that the app asks for with the generated `src/integrations/supabase/types.ts`. After a migration is applied, generate that file again.

**Interface checks.** `npm run test:visual` opens each kind of page in Chromium, with the role that uses it most, light and dark, with a stand-in for the backend: loading, empty, failed and loaded, layout shift, keyboard focus, 320 px wide and 200% zoom, dialogs, and axe for accessibility. The comparison with stored pictures runs on request only.

**Journeys.** `npm run test:e2e` builds the app as for production and plays whole journeys in several browsers at once. They share one hospital in memory, with the columns, the access rules and the edge functions of the real one, so what the desk saves is what the nurse sees. A request that breaks those rules fails the test. How it works and how to add one is in [tests/e2e/README.md](../../tests/e2e/README.md).

**Database tests.** `bash supabase/pending-migrations/tests/<name>/run.sh` applies a migration twice to a throwaway PostgreSQL 16 and checks the result. CI runs every `run.sh`. The older `s0-*` folders do not have one, so CI does not run them.

**Load tests.** Three k6 scripts in `tests/performance`, run by hand against a test deployment: see the [README](../../tests/performance/README.md). They do not run in CI.

## What runs when

| When                                  | What                                                                                                                                                      |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `git commit` (`.husky/pre-commit`)    | Prettier on the changed files, the type check, the module boundaries, the contract tests                                                                  |
| Every pull request, `main`, `develop` | All Vitest tests, journeys (`@smoke` first), interface checks, the pending migrations on PostgreSQL, type check, lint, build, secret and dependency scans |

[CI_REQUIRED_CHECKS.md](../operations/CI_REQUIRED_CHECKS.md) lists every check and says which ones block a merge.

## What no test shows

- Nothing here talks to a real Supabase project. Sign-in, e-mail, storage and live updates are stand-ins. Try a release on a test project before it goes live.
- Every browser test runs on Chromium. Nothing runs on Safari or Firefox.
- The hospital of the journeys has its own copy of the PostgreSQL functions, written by hand in `tests/e2e/support/server.ts`. When a function changes in a migration, change it there too. No test compares the two.
- The journeys use the access rules of `supabase/pending-migrations/20261105000004_role_aware_rls.sql`. Whether the live database has them, only `consolidated/99-verify.sql` in the same folder can tell.
