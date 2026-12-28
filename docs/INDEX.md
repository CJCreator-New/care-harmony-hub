# Documentation

Every document in this repository, one line each. If a document and the app differ, the app is right: correct the document.

## Guides for the people in the hospital

| Role           | Guide                                              | What is in it                                         |
| -------------- | -------------------------------------------------- | ----------------------------------------------------- |
| Doctor         | [doctor.md](./workflows/doctor.md)                 | Visits, prescriptions, tests, video visits, discharge |
| Nurse          | [nurse.md](./workflows/nurse.md)                   | Vital signs, preparing patients, medicines, handover  |
| Receptionist   | [receptionist.md](./workflows/receptionist.md)     | Registration, bookings, check-in, waiting times       |
| Pharmacist     | [pharmacist.md](./workflows/pharmacist.md)         | Checking and dispensing prescriptions, stock, orders  |
| Lab Technician | [lab_technician.md](./workflows/lab_technician.md) | Samples, results, critical results                    |
| Admin          | [admin.md](./workflows/admin.md)                   | First set-up, staff, settings, reports, audit log     |
| Patient        | [patient.md](./workflows/patient.md)               | The portal: visits, medicines, results, messages      |

| Shared page             | Guide                                                    | What is in it                                                  |
| ----------------------- | -------------------------------------------------------- | -------------------------------------------------------------- |
| Billing                 | [billing.md](./workflows/billing.md)                     | Invoices, payments, receipts, claims, for front desk and Admin |
| Radiology               | [radiology.md](./workflows/radiology.md)                 | Safety check, report and critical findings, for scans          |
| From arrival to payment | [WORKFLOW_OVERVIEW.md](./workflows/WORKFLOW_OVERVIEW.md) | Who does what in which order, and who is told                  |

## The product and how it is built

| Document                                                           | What is in it                                                       |
| ------------------------------------------------------------------ | ------------------------------------------------------------------- |
| [PRODUCT_GUIDE.md](./PRODUCT_GUIDE.md)                             | What the app is, its safety rules, and what it does not do          |
| [CONTEXT.md](../CONTEXT.md)                                        | The words we use                                                    |
| [RBAC_PERMISSIONS.md](./RBAC_PERMISSIONS.md)                       | Roles, pages and permissions                                        |
| [SYSTEM_ARCHITECTURE.md](./product/SYSTEM_ARCHITECTURE.md)         | The parts of the system and how the clinical steps run through them |
| [DATA_MODEL.md](./product/DATA_MODEL.md)                           | Every table, column and relation, generated from the database types |
| [FRONTEND_DEVELOPMENT.md](./product/FRONTEND_DEVELOPMENT.md)       | Where things are in `src/`, and how to add a page                   |
| [DESIGN_SYSTEM.md](./product/DESIGN_SYSTEM.md)                     | Tokens, components, states, wording, accessibility                  |
| [FORMS_DEVELOPMENT_GUIDE.md](./product/FORMS_DEVELOPMENT_GUIDE.md) | How we build and test forms                                         |
| [DEVELOPMENT_STANDARDS.md](./product/DEVELOPMENT_STANDARDS.md)     | Rules for the code                                                  |
| [TESTING_STRATEGY.md](./product/TESTING_STRATEGY.md)               | Which tests exist and how to run them                               |
| [src/modules/README.md](../src/modules/README.md)                  | The safety modules and their boundaries                             |
| [REMOVED_ITEMS.md](./product/REMOVED_ITEMS.md)                     | What was removed in December 2026, why, and what to use instead     |
| [adr/](./adr)                                                      | Decisions 0001 to 0016 and their reasons                            |

## Connections to other systems

| Document                                                                          | In short                                                 |
| --------------------------------------------------------------------------------- | -------------------------------------------------------- |
| [lab-equipment-integration.md](./integrations/lab-equipment-integration.md)       | Not built. Values are typed by hand                      |
| [pharmacy-systems-integration.md](./integrations/pharmacy-systems-integration.md) | Not built. Prescriptions and orders stay in the app      |
| [telemedicine-integration.md](./integrations/telemedicine-integration.md)         | Built in, without an outside video service. How it works |

## Security

| Document                                                   | What is in it                                  |
| ---------------------------------------------------------- | ---------------------------------------------- |
| [SECURITY_CHECKLIST.md](./product/SECURITY_CHECKLIST.md)   | What to check in a change and before a release |
| [SECURITY_ROTATION_GUIDE.md](./SECURITY_ROTATION_GUIDE.md) | Where secrets live and how to change them      |
| [MFA_MIGRATION.md](./security/MFA_MIGRATION.md)            | The second sign-in step                        |

## Procedures

| Document                                                                                  | When you need it                                                              |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| [CRITICAL_RESULT_ESCALATION_SOP.md](./operations/CRITICAL_RESULT_ESCALATION_SOP.md)       | A critical result: whom to phone, and when                                    |
| [CI_REQUIRED_CHECKS.md](./operations/CI_REQUIRED_CHECKS.md)                               | A check on a pull request is red, or you change the checks                    |
| [GO_LIVE.md](./operations/GO_LIVE.md)                                                     | Putting a version in front of staff: database, functions, settings, decisions |
| [DOWNTIME_RUNBOOK.md](./operations/DOWNTIME_RUNBOOK.md)                                   | The app or its data is lost: paper first, then the system                     |
| [SECRET_ROTATION_AND_HISTORY_PURGE.md](./operations/SECRET_ROTATION_AND_HISTORY_PURGE.md) | A secret was committed                                                        |
| [Pending migrations](../supabase/pending-migrations/README.md)                            | A change of the database has to be applied                                    |
| [Database baseline](../supabase/baseline/README.md)                                       | Bringing the SQL files and the live database together                         |

## For coding agents

| Document                                      | What is in it                           |
| --------------------------------------------- | --------------------------------------- |
| [issue-tracker.md](./agents/issue-tracker.md) | Where issues and specs are kept         |
| [triage-labels.md](./agents/triage-labels.md) | The labels for triage                   |
| [domain.md](./agents/domain.md)               | Which documents to read before a change |
