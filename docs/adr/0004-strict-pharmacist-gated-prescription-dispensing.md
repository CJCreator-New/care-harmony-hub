# 0004: Strict Pharmacist-Gated Prescription Dispensing

## Context

In hospital information systems, medication dispensing errors are a major source of adverse drug events. System designs often face a choice between allowing rapid direct dispensing (such as in emergency rooms) or requiring formal clinical pharmacist review prior to drug release.

## Decision

The prescription approval lifecycle strictly requires pharmacist verification:
initiated ➔ pending_approval ➔ pproved ➔ dispensed ➔ completed.
Direct transition from pending_approval or initiated to dispensed is rejected at the database CHECK constraint, the edge function authorization layer, and the service layer. Only users holding the pharmacist role can transition an order to pproved.

## Consequences

- Every dispensed medication undergoes automated and clinical allergy, dosage appropriateness, and drug-drug interaction verification.
- Dispensation without pharmacist verification is structurally prevented by database constraints and RLS.

## Update, December 2026

The separate approval table (`prescription_approval_workflows`) was never in step with the
prescription, and its writes were refused. The app no longer uses it. `prescriptions.status` is the
only state, and the decision above is unchanged:

`pending` ➔ `verified` by a pharmacist ➔ `partially_dispensed` or `dispensed`. A question to the
prescriber holds the prescription in `pending_clarification` until the doctor answers. Then it is
`pending` again and is checked again.

In the live database the app enforces this. The database enforces it after
`20261105000007_state_machines.sql` and then `20261228_doctor.sql` in
`supabase/pending-migrations/` are applied.
