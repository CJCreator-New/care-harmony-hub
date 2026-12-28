# When the app is down

Patients come first, then the system. Fill in the names below before go-live and print this page: nobody can open it when the app is down.

| Role                                           | Name | Phone |
| ---------------------------------------------- | ---- | ----- |
| Decides to go to paper (administrator on duty) |      |       |
| Fixes the app (IT)                             |      |       |
| Owner of the Supabase account and the web host |      |       |
| Laboratory lead, for critical results          |      |       |

## 1. Is it one device or everybody?

| You see                                                  | It means                                            | Do                                                                                                                                 |
| -------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **You are offline** at the bottom of one device          | That device has no connection                       | Use another device. Vitals typed on this one stay on it and are sent when it is back; doses go on the paper chart. Do not sign out |
| **Could not load** on many pages, for everybody          | The database does not answer                        | Go to paper (section 2). IT opens **System health** and [status.supabase.com](https://status.supabase.com)                         |
| The page does not open at all                            | The web host is down, or the last release is broken | Go to paper. IT puts the previous release back on the web host                                                                     |
| **Critical-result safeguard unavailable** in the red bar | The app cannot check for critical results           | Phone every critical result: [CRITICAL_RESULT_ESCALATION_SOP.md](./CRITICAL_RESULT_ESCALATION_SOP.md)                              |

## 2. On paper

Keep these on every ward, at the front desk, in the pharmacy and in the laboratory:

- a register with token, name, phone, time and doctor;
- a prescription pad: the doctor asks about allergies aloud and writes the answer on the sheet;
- a medicine chart with the time and the name of the person who gave each dose;
- a laboratory form with two ways to recognise the patient, and the log of critical calls;
- a receipt book.

Nothing on paper is checked for interactions, doses or allergies. The pharmacist reads every prescription before giving a medicine, as always.

## 3. Bring the system back (IT)

1. Note the time it started and what changed last: a release, a database file, a setting.
2. A release: put the previous one back on the web host.
3. A server function: deploy its previous version from git.
4. The database does not answer: restart the project in the Supabase dashboard, or wait for Supabase if their status page shows an incident.
5. Data is wrong or missing: stop. Restoring takes the whole hospital back to that moment, so everything recorded since then is lost. The administrator on duty decides. Copy the present database first, then restore from **Database, Backups** in the Supabase dashboard to a new project, compare, and only then replace.

How far back you can go depends on the Supabase plan: daily backups, or any moment if point-in-time recovery is switched on. Check which one you have before go-live, and restore once to a test project to know how long it takes.

## 4. Before staff use it again

- Sign in as each role on the live address. Open the queue, one patient, the pharmacy list, the laboratory list and billing.
- **System health** shows every service as working.
- Devices that were offline show no changes waiting. If one still does, keep it signed in and online.
- The laboratory phones again every critical result from the paper log that has no read-back in the app.

## 5. After

- Type in what was written on paper, with the true time of each event: vitals, doses, orders, results, payments. One person types, another compares.
- Write down what happened, how long it took and what would have helped. If patient data was lost or seen by the wrong person, the hospital has duties under the Digital Personal Data Protection Act: ask your legal adviser the same day.
