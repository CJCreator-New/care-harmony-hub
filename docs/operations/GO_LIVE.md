# Go live

What to do, in this order, to put this version in front of staff. Try every step on a test project first. Each step names how you know that it worked.

## 1. Before anything else

- Take a restore point of the database (point-in-time recovery or a fresh backup).
- Rotate every credential named in [SECRET_ROTATION_AND_HISTORY_PURGE.md](./SECRET_ROTATION_AND_HISTORY_PURGE.md).
- Protect the branch `main` on GitHub: see [CI_REQUIRED_CHECKS.md](./CI_REQUIRED_CHECKS.md).

## 2. Database

Run `supabase/pending-migrations/consolidated/99-verify.sql` in the SQL editor. It only reads, and answers `ok` or `MISSING` for each check, so it shows what the database has already. Then apply what is missing, one file at a time, in this order:

| File                                                            | What stays closed without it                                                                |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `consolidated/part-07` (`20261105000005`)                       | Removes test functions that can delete data                                                 |
| `supabase/migrations/20261113000001…`                           | A doctor claiming a patient, emergency bypass, requests for a visit from the patient portal |
| `20261228_portal_requests.sql`, in the same sitting             | A patient whose identity is not checked can ask for a visit, and withdraw it                |
| `consolidated/part-09` (`20261105000007`)                       | The database refuses illegal steps of a prescription                                        |
| `20261228_doctor.sql`, straight after it                        | The hospital's own interaction list; the steps the doctor's and pharmacist's screens make   |
| `20261228_discharge.sql`, after part 09 and never before it     | Every discharge                                                                             |
| `20261228_critical_read_back.sql`                               | Only a recorded read-back closes a critical result                                          |
| `20261228_no_double_records.sql`                                | The same dose recorded twice, or one time booked twice, by two people at the same moment    |
| `consolidated/part-10`, `part-11` (`20261105000008`, `…000009`) | The audit log cannot be changed; patients cannot be deleted for good                        |

Read the header and the `README.md` next to each file first. Several change what people may do.

**It worked when** `99-verify.sql` shows only `ok`. Then regenerate `src/integrations/supabase/types.ts` and run `npm run docs:data-model` and `npx vitest run tests/contract`.

## 3. Server functions

Deploy these; the screens of this version call them:

`accept-invitation-signup`, `ai-clinical-support`, `check-low-stock`, `create-hospital-admin`, `critical-lab-check`, `discharge-workflow`, `generate-backup-codes`, `health-check`, `phi-crypto`, `register-patient`, `validate-invitation-token`, `verify-backup-code`

Secrets that they read: `CORS_ALLOWED_ORIGINS`, `ENVIRONMENT`, `PHI_ENCRYPTION_KEY`, `BACKUP_CODE_PEPPER`, `CRITICAL_LAB_WORKER_SECRET`, and `ANTHROPIC_API_KEY` only if the hospital wants AI help.

Remove these from the project if they are there; the code is gone: `workflow-automation`, `symptom-analysis`.

**It worked when** the administrator's **System health** page shows every service as working.

## 4. Settings outside the code

- Supabase Auth: minimum password length 12, sign-ins with an authenticator app (TOTP) on.
- Web host: the header `Permissions-Policy: camera=(self), microphone=(self)`, or video visits cannot start.
- For video visits across mobile networks: a TURN server. Without one, some calls do not connect.
- AI help is off. An administrator turns it on under **Settings**. Patient data then leaves the hospital's systems, so agree on the notice to patients first.

## 5. Decisions by the hospital

The app cannot decide these. Write down who decided and when.

- The posted on-call list, and who files the incident report: [CRITICAL_RESULT_ESCALATION_SOP.md](./CRITICAL_RESULT_ESCALATION_SOP.md).
- How early a repeat dose may be given. Today the app waits for the full interval, so three doses a day at 08:00, 14:00 and 20:00 are stopped at 14:00.
- Normal ranges for children in the laboratory. The built-in ranges are mostly for adults, and the screen says so.
- The rate of GST and the price list. The app starts at 0% and has no list.

## 6. Try it with real people

One person per role, on the test project, with their guide from [docs/workflows](../workflows/WORKFLOW_OVERVIEW.md): register a patient, check them in, record vitals, see the doctor, order a test and a medicine, record the result, check and dispense, bill, discharge. Then hold the critical result drill of the SOP.

## 7. If it goes wrong

Follow [DOWNTIME_RUNBOOK.md](./DOWNTIME_RUNBOOK.md). Do not undo a database file by hand: use the restore point. The previous build was not tested with the changed database, so try the way back on the test project before the day.
