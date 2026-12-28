# Product guide

CareHarmony HIMS is a web app for hospitals and clinics in India. It follows a patient from the front desk to the doctor, the laboratory, the pharmacy, the bill and the discharge. The patient sees their own visits, medicines and results in a portal.

This page says what the app is and what it is not. The role guides say which button to press. All documents are listed in [INDEX.md](INDEX.md).

## Who uses it

There are seven roles ([ADR-0002](adr/0002-seven-canonical-roles-and-billing-boundary.md)). A person sees only the pages of their role.

| Role           | What they do                                                         | Guide                                                     |
| -------------- | -------------------------------------------------------------------- | --------------------------------------------------------- |
| Receptionist   | Register patients, book visits, check people in, take payments       | [receptionist](workflows/receptionist.md)                 |
| Nurse          | Vital signs, preparing patients, giving medicines, shift handover    | [nurse](workflows/nurse.md)                               |
| Doctor         | Visits, prescriptions, tests, scans, video visits, signing discharge | [doctor](workflows/doctor.md)                             |
| Lab Technician | Samples, results, scans, telling a doctor about a critical result    | [lab technician](workflows/lab_technician.md)             |
| Pharmacist     | Checking and dispensing prescriptions, stock, suppliers              | [pharmacist](workflows/pharmacist.md)                     |
| Admin          | Hospital settings, staff, reports, bills, audit log                  | [admin](workflows/admin.md)                               |
| Patient        | Own visits, medicines, results and messages in the portal            | [patient](workflows/patient.md)                           |

Two pages are shared by more than one role: [billing](workflows/billing.md) and [radiology](workflows/radiology.md). Doctors and nurses do not see invoices. Who may open what is in [RBAC_PERMISSIONS.md](RBAC_PERMISSIONS.md).

## How a patient moves through the hospital

1. **Booking.** The front desk books the visit, or the patient asks for one in the portal. The front desk answers these requests under **Portal requests**.
2. **Arrival.** The front desk checks the patient in, and the patient joins the queue.
3. **Preparation.** A nurse takes the vital signs and marks the patient ready.
4. **Visit.** The doctor writes the note and orders medicines, tests and scans.
5. **Tests and scans.** The laboratory enters the result, or the scan is reported. The doctor who ordered it gets a notice for a test result.
6. **Medicines.** A pharmacist checks the prescription, then dispenses it. The state is on the prescription itself: waiting, a question to the doctor, checked, partly dispensed, dispensed ([ADR-0004](adr/0004-strict-pharmacist-gated-prescription-dispensing.md)).
7. **Bill.** The front desk makes the invoice and writes down the payment.
8. **Discharge, if there is one.** The doctor signs. Pharmacy and billing clear it in any order. The nurse releases the patient ([ADR-0014](adr/0014-concurrent-staging-with-sequential-sign-off-gate-for-discharge.md)). Ending a visit does not start a discharge.

[WORKFLOW_OVERVIEW.md](workflows/WORKFLOW_OVERVIEW.md) has the page, the button, who gets a notice and what stops each step.

## Safety rules the app keeps

- **Medicines are checked before they are sent.** Allergies, interactions and doses are compared with built-in rules and with the hospital's own interaction list. If the check cannot run, the prescription is not sent. The doctor must write a reason to go on with a smaller risk.
- **Only a pharmacist dispenses**, and only after the prescription has been checked.
- **A critical result stays on every page** in a red bar until a doctor or nurse has read it back and that has been recorded. The bar cannot be closed. The phone calls in [the telephone procedure](operations/CRITICAL_RESULT_ESCALATION_SOP.md) come first; the app only helps to remember.
- **A discharge has three clearances.** The nurse cannot release the patient before the doctor, pharmacy and billing have done their part.
- **Without a connection** a nurse can still record vital signs. They are kept on the device and sent later. Dispensing, billing and discharge wait for the connection.
- **An action is saved or it says that it is not.** What was typed stays on the screen.

## Starting a new hospital

Sign-up has two steps: the hospital, then the account of the first administrator. The administrator sets up an authenticator app. After that the dashboard lists **First steps**: add departments, invite the staff, list the medicines. The [admin guide](workflows/admin.md) goes through them in order.

The app has no emails for join links. The administrator copies the link and sends it.

## AI help is optional

AI is off until an administrator turns it on in **Hospital settings** ([ADR-0016](adr/0016-optional-ai-assistance.md)). When it is on, a doctor can open a panel in a visit and ask for diagnoses and tests to consider. The patient must agree each time. It never suggests a medicine or a dose, nothing it says is saved by itself, and no task needs it. Medicine checks, critical values and early-warning scores are fixed rules, not AI.

## What the app does not do

- It sends no SMS, WhatsApp message or phone call, and no email about visits, results or bills. The only emails are about the sign-in: confirming an address and resetting a password.
- It takes no money. It writes down what was received in cash, by card or by UPI.
- It sends no claim to an insurer. Claims are written down and moved from step to step by hand.
- It has no list of admitted patients, no ward map and no theatre list. Administrators can keep a list of beds, rooms and equipment.
- It is not connected to laboratory analysers, scanners, image systems, other pharmacies or suppliers. See [laboratory equipment](integrations/lab-equipment-integration.md) and [pharmacies and suppliers](integrations/pharmacy-systems-integration.md).
- It records no refunds, and has no price list for tests and visits.
- It does not record video visits. See [video visits](integrations/telemedicine-integration.md).

## For developers

Start with the [README](../README.md), then [SYSTEM_ARCHITECTURE.md](product/SYSTEM_ARCHITECTURE.md) and [DEVELOPMENT_STANDARDS.md](product/DEVELOPMENT_STANDARDS.md). The words used in the code and the documents are in [CONTEXT.md](../CONTEXT.md).
