# ADR-0010: Persistent In-Session Critical Lab Result Alerts and Escalation

## Status

Accepted

## Context

When a laboratory assay produces panic or critical values (e.g., severe hypokalemia, acute cardiac troponin elevation), rapid physician notification is a vital safety requirement. While automated background SMS/pager dispatch exists, physicians logged into the web portal may not see a critical notification if it arrives in a standard notification toast that easily auto-dismisses.

## Decision

1. **Multi-Channel Escalation Mechanism**:
   - When a lab result with `is_critical = true` is committed by a Lab Technician:
     - The background `critical-lab-escalation` queue starts a 5-minute timer for primary doctor acknowledgment, followed by on-call escalation (5 min) and emergency department escalation (10 min).
2. **Persistent In-Session Safety Modal**:
   - The frontend application checks for unacknowledged critical alerts belonging to the physician's assigned or ordered patients via Supabase Realtime.
   - Any unacknowledged critical alert renders an unclosable, high-priority safety modal in the physician's active browser session.
   - The modal cannot be dismissed by clicking the background or pressing Escape; it requires the physician to click "Acknowledge & Sign", which records an immediate timestamped audit entry (`critical_lab_acknowledgments`).

## Consequences

- **Positive**: Guarantees zero missed critical lab values during active clinical sessions.
- **Positive**: Satisfies hospital accreditation requirements (Joint Commission / CAP) for critical value notification and signed doctor acknowledgment.
- **Negative**: Interrupts physician workflow in the portal until acknowledgment is provided.

## Amendment (28 December 2026)

What is built keeps the decision, "always visible until somebody has dealt with it", and changes the form:

- **A bar, not a modal.** The status dock at the bottom of every page (`CriticalResultSafeguardBanner`) shows each critical laboratory result and scan without a read-back. A modal would have covered the patient the doctor is working on. The bar cannot be closed.
- **Only a read-back ends it.** There is no "Acknowledge & Sign". A doctor's click proves that the doctor saw the result, not that the right result was heard, and it stopped the calls to the on-call doctor. The second banner that offered it is removed, with the escalation engine in the browser. **I have reviewed this result** hides the bar for that person only and is logged in `activity_logs`.
- **The ladder runs on the server only**, in `critical-lab-check`, and sends notices in the app. SMS and pager are not connected. The phone calls are in the [telephone procedure](../operations/CRITICAL_RESULT_ESCALATION_SOP.md).
- The bar reads `lab_orders` every 30 seconds instead of Realtime, so it works when Realtime does not.
- **No limit of age.** The bar used to forget a result after 72 hours. Now it stays until the read-back. Results that are open for 3 days or more share one line below the new ones, so that they cannot hide them.
