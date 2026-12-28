# ADR-0016: AI Assistance Is Optional and Off by Default

## Status

Accepted

## Context

The app had seven AI pages, an "AI Assistant" in the consultation, an "AI interpretation" of lab results, a queue optimizer, voice notes and an AI usage chart. None of them called a model. They showed example data, or matched keywords and attached a made-up confidence figure. The consultation assistant could write its guess into the final diagnosis. The lab interpretation reported "within normal limits" for any result it did not recognise.

Hospitals want to choose whether AI is used at all. Staff must never need it to finish a task.

## Decision

1. **One switch per hospital.** `feature_flags.flag_name = 'ai_assistance'`, changed by an Admin in Hospital settings. A missing row, a failed read and a loading state all count as off.
2. **One assistant, in one place.** A Doctor can open an optional panel in the consultation and ask for diagnoses, questions and tests to consider. It is collapsed until opened, and no step waits for it.
3. **The server enforces the switch.** The edge function `ai-clinical-support` checks the switch, the role and the hospital itself, so hiding the panel is not the control.
4. **The Doctor decides.** Suggestions are never saved on their own. A diagnosis can only be added as a differential, and only when its ICD-10 code exists in the hospital's code list. Medicines and doses are never suggested.
5. **Less data leaves the hospital.** The patient's name, email addresses and long numbers are removed first. The Doctor confirms the patient's agreement each time. The request is written to the activity log before anything is sent, and is not sent if that fails.
6. **Rules are not AI.** Drug interaction checks, critical lab values and early-warning scores are fixed rules. They run whether the switch is on or off, and are never labelled AI.

## Consequences

- The sample AI pages are gone. Their addresses redirect to the page where the work is done.
- The assistant needs an `ANTHROPIC_API_KEY` secret on the Supabase project. Without it the panel says that the service is not connected.
- A hospital that turns AI on must cover it in its patient consent notice.
- A new AI feature goes behind the same switch, or it needs a new ADR.
