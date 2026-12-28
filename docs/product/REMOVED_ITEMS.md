# What was removed in December 2026, and why

An item went when it did one of these: showed made-up numbers or patients, asked for a table that the database does not have, repeated another page, or was not reachable from any page. The old address of every removed page opens the page that replaces it. Nothing was deleted from the database. The code is in the git history before commit `9db1896`.

## AI

AI help is now one optional panel, off until an administrator turns it on. In a visit, a doctor can ask it for diagnoses, questions and tests to consider ([ADR-0016](../adr/0016-optional-ai-assistance.md)).

| Removed                                                                                                                                          | Why                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| Pages: AI demo, differential diagnosis, treatment recommendations, treatment plan optimiser, voice notes, predictions, length of stay, resources | Sample answers, not a model. Some gave a made-up certainty in % |
| "AI assistant" in a visit, "AI interpretation" in the laboratory, "Health insights" for patients, symptom checker                                | Matching of keywords, shown as medical advice                   |
| Queue optimiser, scheduling suggestions, AI charts for the administrator                                                                         | Random or fixed numbers                                         |

## Pages and tabs

| Removed                                                                                            | Use instead                                    | Why                                           |
| -------------------------------------------------------------------------------------------------- | ---------------------------------------------- | --------------------------------------------- |
| Self check-in kiosk                                                                                | Queue                                          | Worked with made-up patients                  |
| Smart scheduler, appointment calendar                                                              | Appointments                                   | A second way to book, with other rules        |
| Laboratory automation                                                                              | Laboratory                                     | Simulated devices                             |
| System monitoring, performance, workflow optimisation                                              | System health, Reports                         | Invented uptime, targets and trends           |
| Activity log page                                                                                  | Audit log                                      | The same records                              |
| Clinical pharmacy, pharmacy inventory, second pharmacy queue                                       | Pharmacy, Inventory                            | Repeats, or no table behind them              |
| Mobile consultation page, second doctor dashboard, patient portal page, nurse protocols, test page | The page of the same name for every screen     | Repeats that had drifted apart                |
| Hospital set-up steps 3 and 4, separate profile and role set-up pages                              | Sign-up in two steps, then Settings            | Asked for things that were not saved          |
| Dashboard tabs: automation, staff performance, "My performance", queue optimisation                | Reports, or none                               | Sample numbers, or scores of colleagues       |
| Reports: staff performance, year on year, "quality compliance", PDF and e-mail export              | Reports: money, visits, work recorded, and CSV | No data behind them, or an export that failed |

## Things inside pages

| Where      | Removed                                                                                                                                 | Why                                                               |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Front desk | Second and third check-in and registration forms; insurance and co-payment steps; "approve automatically"                               | Not saved, or random insurance answers                            |
| Nurse      | 14 repeated or sample blocks; warnings by "prediction"; a second medicine form without the wristband check; "Standard Medication" lines | The checks for a safe dose are in one form now                    |
| Doctor     | A second interaction check with other rules; call recording; chat and notes in a video visit; code helper; vitals chart                 | Recordings were empty files, chat and notes were never saved      |
| Laboratory | Old result forms, three warning banners, the amendment list and timeline                                                                | One red banner stays. The list was always empty                   |
| Radiology  | Image viewer                                                                                                                            | Showed a made-up scan. Images stay in the hospital's image system |
| Pharmacy   | Old approval and dispensing forms, "clinical services" and "workflow tasks"                                                             | They went round the pharmacist's check, or had no table           |
| Stock      | Automatic reordering, a second stock list, "mark as shipped" and "mark as received"                                                     | Pressing them changed no stock. Receive an order on Suppliers     |
| Billing    | Older forms for payments, receipts, invoices, claims and plans; invented prices                                                         | One form for each, with sums that add up                          |
| Patient    | Lists of allergies and vaccines, medicine reminders                                                                                     | Read tables that do not exist                                     |
| Settings   | Working hours, messages to patients, password rules, fingerprint sign-in, device list                                                   | Saved nothing, or nothing read what was saved                     |
| Everywhere | Connection banner that never worked, repeated rows of numbers, five style sheets, pie charts                                            | Noise                                                             |

## Code, tests and documents

| Removed                                                                       | Why                                                                                                     |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 9 of 12 GitHub workflows, the Docker and nginx files, the deployment workflow | Failed on every run, or repeated the main one                                                           |
| About 190 unit tests and 445 browser tests                                    | Could not fail, or needed a server that is not there. Whole journeys through the built app replace them |
| Reference documents and two procedures for servers in several regions         | Described a system that was never built                                                                 |
| Server functions `workflow-automation` and `symptom-analysis`                 | Only the removed pages called them                                                                      |
| 10 libraries, 2 scripts for test accounts                                     | Not used, or did not work with the database. `npm run seed:test-data` replaces them                     |

## Still there, and not called by the app

These server functions have no caller in this repository. Another system may call them, so somebody who knows must decide:

`analytics-engine`, `appointment-reminders`, `audit-logger`, `backup-manager`, `billing-reconciliation`, `census-reports`, `clinical-pharmacy`, `drug-interaction-check`, `fhir-integration`, `insurance-integration`, `lab-automation`, `lab-critical-values`, `lab-result-notify`, `monitoring`, `optimize-queue`, `pediatric-dosing`, `predict-deterioration`, `prescription-approval`, `send-email`, `send-notification`, `system-monitoring`, `telemedicine`, `test-execution`

Kept on purpose: `drizzle/`, `.lovable/` and the `@lovable.dev` packages (Lovable uses them), and `sitemap.xml` (needs the final web address).
