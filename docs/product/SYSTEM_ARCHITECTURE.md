# System architecture

How CareHarmony HIMS is built. The decisions behind it are in [the ADRs](../adr). The screens and buttons are in [the role guides](../INDEX.md).

## 1. Overview

```
Browser (React app, installable as a PWA)
   |
   |  HTTPS and WebSocket, with the token of the person who is signed in
   v
Supabase
   Auth        password, authenticator app, sessions
   Postgres    all data, row level security, SQL functions
   Realtime    row changes, and the start of a video visit
   Storage     uploaded documents
   Functions   Deno edge functions for work that needs a secret or more than one step
```

There is no application server of our own ([ADR-0001](../adr/0001-supabase-native-backend.md)). The browser reads and writes tables through the Supabase client, and the database decides what each person may see. Provider keys and the key for encrypted notes stay in the edge functions.

## 2. The app in the browser

| Part           | What we use                                                                                        |
| -------------- | -------------------------------------------------------------------------------------------------- |
| Screens        | React 18, TypeScript in strict mode, Vite 7, Tailwind CSS 3, shadcn/ui on Radix                    |
| Pages          | React Router 6. Routes in `src/routes/routeDefinitions.tsx`, menu in `src/config/routeManifest.ts` |
| Server data    | TanStack Query 5. One client in `src/lib/queryClient.ts`                                           |
| Forms          | react-hook-form 7 and Zod 4. See [FORMS_DEVELOPMENT_GUIDE.md](FORMS_DEVELOPMENT_GUIDE.md)          |
| Shared state   | Two contexts only: `AuthContext` (person, hospital, roles) and `ThemeContext`                      |
| Charts, toasts | Recharts, Sonner                                                                                   |
| Errors         | An error boundary for each page, and Sentry when a DSN is set                                      |

Pages and the seven dashboards are loaded when they are opened. More is in [FRONTEND_DEVELOPMENT.md](FRONTEND_DEVELOPMENT.md); how screens look and speak is in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).

### Modules

Rules that matter for patient safety live in `src/modules/`, each behind one `index.ts`. `npm run lint:boundaries` refuses an import from the inside of a module. See [src/modules/README.md](../../src/modules/README.md).

| Module                    | What it decides                                                      |
| ------------------------- | -------------------------------------------------------------------- |
| `rbac`                    | Who may do what, and who may open which page                         |
| `order-safety`            | Whether a medicine is safe for this patient                          |
| `prescription-dispensing` | When a prescription may be dispensed, and from which stock           |
| `critical-lab-escalation` | Normal and critical ranges, and the call to the server check         |
| `vital-signs`             | Units, impossible values, NEWS2                                      |
| `discharge-pipeline`      | Whose turn it is in a discharge                                      |
| `offline-store`           | What may wait on the device, encrypted, until the connection is back |

## 3. Data

- **One database for all hospitals.** Nearly every table has `hospital_id`. Row level security limits a person to their own hospital and role, and a patient to their own record. A filter in the app is there for speed and clarity; it is not the control.
- **All tables, columns and relations** are in [DATA_MODEL.md](DATA_MODEL.md), generated from the types of the live database.
- **Who may do what** is in [RBAC_PERMISSIONS.md](../RBAC_PERMISSIONS.md).
- **A change of the database** is an SQL file in `supabase/pending-migrations/`. An operator applies it, then the types and DATA_MODEL.md are generated again. The steps are in [its README](../../supabase/pending-migrations/README.md). The files in `supabase/migrations/` cannot rebuild the live database; see [the baseline notes](../../supabase/baseline/README.md).
- **An update that the database refuses can look like a success**: it changes no row and returns no error. The app asks for the changed row back and treats an empty answer as "not saved".

## 4. Edge functions

These are the functions the app calls. They are in `supabase/functions/`, with shared code for the caller, CORS, rate limits and logs in `_shared/`.

| Function                                                | What it does                                                                                      |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `create-hospital-admin`                                 | Creates a hospital with its first administrator                                                   |
| `validate-invitation-token`, `accept-invitation-signup` | Join link for staff                                                                               |
| `register-patient`                                      | Links a portal account to the record the hospital already has                                     |
| `generate-backup-codes`, `verify-backup-code`           | Backup codes for the second sign-in step                                                          |
| `phi-crypto`                                            | Encrypts and decrypts the text of notes                                                           |
| `critical-lab-check`                                    | Compares a result with the critical ranges and sends the notices that follow                      |
| `discharge-workflow`                                    | Every step of a discharge                                                                         |
| `check-low-stock`                                       | Counts medicines that are out, low or expired, and leaves pharmacists and administrators a notice |
| `health-check`                                          | The answers on **System health**                                                                  |
| `ai-clinical-support`                                   | Optional AI suggestions, off by default ([ADR-0016](../adr/0016-optional-ai-assistance.md))       |

The folder also holds functions that the app does not call, and stubs that answer 410 or 501. Do not take a function in the folder as proof that a feature exists.

A function takes the person, the role and the hospital from the verified token and the database (`getAuthorizedActor` in `_shared/authorize.ts`), never from the request body.

## 5. Live updates and working offline

- **Live updates** come from Supabase Realtime for the queue, lab orders, prescriptions, appointments, discharges, bills, messages and notices. When they stop for more than 10 seconds, a line on the page says so, and the lists are read again when they return. The bar for critical results does not depend on them: it asks again every 30 seconds.
- **Offline** ([ADR-0013](../adr/0013-bedside-offline-first-queue-with-fail-closed-gating.md)): vital signs that a nurse records without a connection are kept encrypted on the device and sent when the connection is back. The nurse sees them as **Only on this device**. Dispensing, billing and discharge need the connection.
- **The service worker** keeps the files of the app, never answers from Supabase.

---

## 6. Key Clinical Workflows

Who is told, and how, is one table in the code: `HANDOFFS` in `src/hooks/useWorkflowOrchestrator.ts`. A notice is a row in `notifications`, which the person sees under the bell; some notices also make a row in `task_assignments`. **Nobody is told by SMS, email, phone or pager.** The page and button for every step are in [WORKFLOW_OVERVIEW.md](../workflows/WORKFLOW_OVERVIEW.md).

### Prescription

1. The doctor writes the prescription in a visit. `src/modules/order-safety/` checks allergies, interactions and doses, and refuses what is not safe. If a check cannot run, nothing is sent.
2. All pharmacists of the hospital get a notice.
3. The pharmacist checks it. A question goes to the doctor who prescribed, as a notice and a task.
4. The pharmacist dispenses. The stock goes down in the same step. Nobody gets a notice: the patient is at the counter, or the nurse sees the medicine under **Administer medication**.

**Tables**: `prescriptions`, `prescription_items`, `medications`, `activity_logs`

### Laboratory order

1. The doctor orders a test in a visit, or with **New lab order** on **Laboratory**. The lab technicians get a notice. A scan goes to **Radiology** instead, and nobody gets a notice for it.
2. The lab technician takes the sample (`pending` to `sample_collected`). If the sample cannot be used, the same order goes back to `pending` with the reason. The doctor who ordered it and the nurses get a notice.
3. The lab technician enters the values. The app compares them with the ranges for the patient's age and sex (`src/modules/critical-lab-escalation/`), and the server function `critical-lab-check` compares them again.
4. The doctor who ordered the test gets a notice and a task. The patient can read the result in the portal at once. No second person has to approve it.
5. A critical result also shows in a bar on every page (ADR-0010) until a doctor or nurse has read it back and the laboratory has recorded that. Meanwhile the server sends notices to the ordering doctor, after 5 minutes to the doctor on call, and after 10 minutes to the Emergency Department. These are notices in the app only. The phone calls in [the telephone procedure](../operations/CRITICAL_RESULT_ESCALATION_SOP.md) are what counts.

**Tables**: `lab_orders` (order, sample, result and read-back), `lab_critical_alerts`, `lab_alert_escalations`

### Bill

1. The front desk or an administrator makes the invoice. If an administrator made it, the front desk gets a notice.
2. The payment is recorded by hand, with the receipt. Nobody gets a notice, and no money moves through the app.
3. For an insured patient, a claim is written down and moved from step to step by hand. The app sends nothing to an insurer.

**Tables**: `invoices`, `invoice_items`, `payments`, `insurance_claims`

---

## 7. Security

### What protects patient data

| Requirement         | How                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------ |
| **Stored data**     | Supabase encrypts the disk. The text of a visit note is also encrypted field by field.                 |
| **Transport**       | HTTPS only, with HSTS                                                                                  |
| **Record of use**   | `activity_logs`: who opened or changed what. Entries wait and are sent again when the connection fails |
| **Access**          | Row level security in the database, and the same roles in the app (`src/modules/rbac`)                 |
| **Consent**         | Recorded with the patient before a video visit and before data goes to the optional AI help            |
| **Sign-in**         | Password, and a code from an authenticator app for the roles that must use one. Ten backup codes       |
| **Unattended desk** | Sign-out after 30 minutes without use, with a warning 5 minutes before                                 |

Not built: fingerprint or face sign-in, forced password changes, automatic deletion after a retention
period.

More for reviewers is in [SECURITY_CHECKLIST.md](SECURITY_CHECKLIST.md). Key rotation is in [SECURITY_ROTATION_GUIDE.md](../SECURITY_ROTATION_GUIDE.md).

---

## 8. Build, checks and release

- `npm run build` makes a static site. Any web host can serve it; Supabase runs the rest.
- Every pull request goes through `.github/workflows/ci-pipeline.yml`. What it checks, and what is red today, is in [CI_REQUIRED_CHECKS.md](../operations/CI_REQUIRED_CHECKS.md). How the tests are built is in [TESTING_STRATEGY.md](TESTING_STRATEGY.md).
- Nothing is deployed by GitHub. The steps for the database, the server functions and the web site are in [GO_LIVE.md](../operations/GO_LIVE.md).

## 9. Decided or asked for, but not built

- Giving an emergency medicine from floor stock before a pharmacist has checked it ([ADR-0006](../adr/0006-emergency-floor-stock-override-and-stat-medication-flow.md)).
- Writing nurse progress notes offline. Only vital signs are kept and sent later.
- Connections to other systems: [laboratory equipment](../integrations/lab-equipment-integration.md), [pharmacies and suppliers](../integrations/pharmacy-systems-integration.md), insurers. Video visits are built: see [how they work](../integrations/telemedicine-integration.md).
