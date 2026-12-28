# End-to-end tests

Whole journeys through the built app, with real clicks, in several browsers at a time. The name of a
test says what it protects. No password and no server is needed.

| File                | What it protects                                                                                           |
| ------------------- | ---------------------------------------------------------------------------------------------------------- |
| `smoke.spec.ts`     | Every role signs in and gets its own first page. A wrong password or code does not.                        |
| `walk-in.spec.ts`   | Front desk, nurse and doctor see one new patient through to a finished note.                               |
| `pharmacy.spec.ts`  | Check, dispense, stock, part of a prescription, two pharmacists at once, what the patient reads.           |
| `lab.spec.ts`       | Sample, result, critical value, read-back, and the red bar on everybody's screen.                          |
| `billing.spec.ts`   | Invoice, payment, and a payment that is not taken twice.                                                   |
| `discharge.spec.ts` | Doctor, pharmacy, billing and nurse clear one patient, or hold them.                                       |
| `imaging.spec.ts`   | Order, safety questions before the scan, signed report.                                                    |
| `portal.spec.ts`    | A patient asks for a visit and gets a time.                                                                |
| `safety.spec.ts`    | Interactions, allergies, wristband, second nurse, and what happens when a check cannot run.                |
| `ward.spec.ts`      | Dangerous vitals, work without a connection, live lists, sign-out, a screen left alone.                    |
| `access.spec.ts`    | Every role against every address of `src/modules/rbac/lib/routePolicy.ts`, old addresses, search, no role. |

Not covered: hospital sign-up, setting up the authenticator app, invitations, video visits, stock, reports.

## Run

```sh
npm run test:e2e                                  # everything
npm run test:e2e:smoke                            # sign-in for each role and one visit
npm run test:e2e -- lab.spec.ts --project=desktop # one file, one screen size
npm run test:e2e:ui                               # watch it
```

Playwright builds the app and serves it on port 4180. A server that already runs there is used again:
stop it after a change in `src`. `E2E_CHROMIUM_PATH` points to another Chromium. When a test fails, `test-results/` has a picture and the text of each open screen.

The build uses the real sign-in, not the one for developers (`VITE_E2E_MOCK_AUTH`). That one skips the
second factor, the audit log, and the warning about work that is not sent yet.

## The hospital

`support/` holds a hospital in memory: the tables, their access rules and defaults (`database.ts`,
`access.ts`, read from the live schema and the migration), sign-in and live updates (`server.ts`), and
the code in `supabase/functions` as it is (`edge.ts`). A test fails when these rules refuse a
request, when the app asks for something the hospital does not know, and on any error in a console.
PostgreSQL functions are written again by hand in `server.ts`: change them there when a migration does.
Do not answer a request inside a test. Teach the hospital, or it is a bug in the app.

## Add a journey

```ts
test('lab: what must not break @phone', async ({ hospital }) => {
  const lab = await hospital.openAs('lab_technician', '/laboratory');
  await lab.getByRole('button', { name: 'Send order' }).click(); // words from the screen
  expect(hospital.db.find('lab_orders', { status: 'pending' })).toHaveLength(1);
});
```

Check the saved row and the next person's screen. `hospital.pass(5)` moves the clock five minutes,
`connection`, `loseAnswer` and `breakDown` make trouble. `@phone` also runs it with the nurse, doctor
and patient on a phone. `@smoke` runs first in CI: keep that part under a minute. Then break the app
on purpose, and see the test go red.
