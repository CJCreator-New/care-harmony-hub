# Security checklist

What to check when a change touches patient data, sign-in, access or a server function. What the app does to protect data is in [SYSTEM_ARCHITECTURE.md](SYSTEM_ARCHITECTURE.md#what-protects-patient-data).

This repository is public. **Never write a weakness, a key or a patient's data into an issue, a commit or a document here.** Tell the repository owner directly.

## In every pull request

### Patient data

- [ ] No real patient data in tests, screenshots, seeds or examples.
- [ ] Logs go through `src/utils/logger.ts` in the app and `supabase/functions/_shared/sanitizeLog.ts` in functions. Errors are passed through `sanitizeForLog`.
- [ ] An error on the screen says what to do. It does not show a database message or another patient's name.
- [ ] No patient data in an address, a page title or a file name.
- [ ] Nothing about a patient is written to `localStorage` or to a cache. Work that must wait for the connection goes through `src/modules/offline-store`, which encrypts it.
- [ ] A new place where the browser keeps something is cleared by `purgeClientState` (`src/lib/security/purgeClientState.ts`).
- [ ] Opening or changing clinical data is recorded with `logActivity`.

### Access

- [ ] A new page has a policy in `src/modules/rbac/lib/routePolicy.ts`. See [RBAC_PERMISSIONS.md](../RBAC_PERMISSIONS.md).
- [ ] A new table has row level security, a `hospital_id`, and a policy for each role that needs it. No policy lets everyone in.
- [ ] The change works for a role that may not do it: the server refuses, and the screen says "not saved".
- [ ] Doctors and nurses still cannot read invoices ([ADR-0002](../adr/0002-seven-canonical-roles-and-billing-boundary.md)).

### Input

- [ ] What people type is checked with a Zod schema in the browser and again in the edge function or the database.
- [ ] Search text goes through `sanitizePostgrestFilterValue` or `toIlikePattern` before it enters a filter.
- [ ] A link that a person entered is accepted only when it starts with `https://` or `http://`.
- [ ] No HTML is built from text.

### Edge functions

- [ ] The caller comes from `getAuthorizedActor`. The hospital and the role never come from the body.
- [ ] The function has an entry in `supabase/config.toml`, a rate limit, and the shared CORS headers.
- [ ] The service role key is used only after the caller has been checked, and each query is limited to the caller's hospital.
- [ ] The function refuses when something it needs is missing.

### Secrets

- [ ] No key in the code, in a document or in an example file.
- [ ] No secret in a variable that starts with `VITE_`. Everything with that name ends up in the public bundle. Provider keys belong in the secrets of the edge functions.

## Checks that run by themselves

| Check                                | Command                                                 |
| ------------------------------------ | ------------------------------------------------------- |
| Access, tenants, sign-in, functions  | `npm run test:security`                                 |
| Keys in the source                   | `npm run security:client-secrets`                       |
| Keys in the built app                | `npm run build`, then `npm run security:bundle-secrets` |
| Keys in new commits                  | gitleaks, on every pull request                         |
| Known problems in runtime packages   | `npm audit --omit=dev --audit-level=high`               |
| Tables and columns that do not exist | `npx vitest run tests/contract`                         |

Which of these block a merge is in [CI_REQUIRED_CHECKS.md](../operations/CI_REQUIRED_CHECKS.md).

## Before a release

- [ ] The checks above pass on the commit that is released.
- [ ] SQL that the release needs has been applied, in the order of [the README of the pending migrations](../../supabase/pending-migrations/README.md), and its verification query answers `ok`.
- [ ] The edge functions and their secrets are in place.
- [ ] Signing in, the second step, signing out and an expired session have been tried with a test account.
- [ ] One person of each role has opened their pages.

## Sign-in rules in the code

Keep these when you change something near them.

- A new password has at least 12 characters, with an uppercase and a lowercase letter, a number and a symbol (`src/utils/passwordPolicy.ts`).
- Administrators and doctors must use an authenticator app. If the app cannot find out whether the second step is needed, it asks for it (`src/lib/auth/mfa.ts`). See [MFA_MIGRATION.md](../security/MFA_MIGRATION.md).
- A person without activity is signed out after 30 minutes, with a warning 5 minutes before.
- Every way of signing out runs the same clean-up. Only the theme and the state of the menu stay on the device.
- Work that has not been sent yet is sent before the sign-out, or shown so that it can be written down.

## If something has gone wrong

1. **Tell** the repository owner and the hospital's administrator at once. Do not use the public issue list.
2. **Close the door.** Deactivate the account on **Staff management**. Change a key that may be known: [SECURITY_ROTATION_GUIDE.md](../SECURITY_ROTATION_GUIDE.md). If a key is in the git history, follow [this procedure](../operations/SECRET_ROTATION_AND_HISTORY_PURGE.md).
3. **Keep the traces.** Do not delete rows, logs or accounts. Export what you need from **Audit log**.
4. **Find out** which patients and which hospital are affected, and from when.
5. **The hospital decides** whom it has to inform, and by when. Give it the facts in writing.
6. **Write a test** that fails without the fix.
