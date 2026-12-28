# Critical lab result escalation: interim telephone procedure

Status: interim, in force until roadmap task S0-08 is signed off (automatic escalation verified in staging).
Owner: Laboratory lead and Medical Director. Review weekly while in force.

## Why this exists

When a critical laboratory result is saved, the server queues three notices: to the ordering doctor at once, to the doctor on call after 5 minutes, and to the Emergency Department after 10 minutes. They are notices inside the app. **No one is phoned, paged, texted or emailed automatically**, and a notice helps only a person who is signed in and looks. The drill that proves these notices in this hospital has not been signed off yet (see the last section). The telephone procedure below is therefore the escalation mechanism, and the app is only a reminder.

## The bar in the app

- Every page shows a red bar at the bottom for each critical laboratory result or scan whose read-back has not been recorded. It says what was found, for which patient, for how long it has been open, and what this person does now. **More** shows the step of this procedure and the whole result.
- **Who sees it:**
  - **From 0 min:** the ordering doctor, laboratory staff and administrators.
  - **From 5 min:** every doctor and nurse in the hospital.
  - **From 10 min:** the same people, and the bar names the Emergency Department.
  - **From 15 min:** the same people, and the bar names the Medical Director or the administrator on duty.
- It cannot be closed. It goes away for everyone only when the read-back is recorded: **Record read-back** in the bar, on **Laboratory** or on **Radiology**. Recording it also stops the notices of the server that are still waiting.
- **I have reviewed this result** hides the bar for that doctor or nurse only, and is written to the activity log. It does **not** replace the read-back, and it does not stop the notices.
- If the bar says "Critical-result safeguard unavailable", the app cannot load critical results. Use the telephone procedure for every critical result, and tell IT.
- The bar checks every 30 seconds. It works only while someone is signed in, so it does not replace the phone calls.

## Procedure (laboratory staff)

1. **0 min: result verified as critical.** Phone the ordering clinician immediately. Read the result and ask the clinician to repeat it back. Record the read-back in the app with the clinician's name and role, and the time.
2. **5 min: ordering clinician not reached.** Phone the on-call doctor for the ward or service. Use the posted on-call rota; the app has no on-call list yet. Record the read-back with the on-call doctor's name.
3. **10 min: on-call not reached.** Phone the Emergency Department lead or charge nurse. Record the read-back.
4. **15 min: still not acknowledged.** Phone the Medical Director or administrator on duty, and file an incident report.

At every step, write down who you called, at what time, and the outcome, including unanswered calls. Put it under **Notes (optional)** when you record the read-back. The app has no place for it before that, so keep a paper log until then.

## Procedure (clinicians)

- If the bar shows a result for your patient, review the patient and phone the laboratory to complete the read-back. **I have reviewed this result** is not enough.
- If you are on call and see the bar after 5 or 10 minutes, treat it as a page.

## Ending this procedure

Retire this SOP only after the S0-08 Definition of Done is met in staging: an unacknowledged critical result escalates to on-call at 5 minutes and to the ED at 10 minutes, with audit rows, and a manual drill has passed. Record the sign-off date here.
