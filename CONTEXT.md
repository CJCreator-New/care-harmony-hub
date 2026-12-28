# CareHarmony HIMS

The words we use in the code, the documents and on the screen. CareHarmony HIMS is a hospital app: a patient moves from the front desk to the nurse, the doctor, the laboratory, the pharmacy and the bill, and each role hands over to the next.

## Rules that hold everywhere

- **Supabase is the whole back end.** Rules, access and data live in PostgreSQL and in Deno edge functions. There is no other server (ADR-0001, ADR-0007).
- **If a safety check cannot run, the action does not go through.** A medicine whose check failed is not sent, and a discharge without its clearances is not released (ADR-0005).
- **Seven roles, and billing apart from clinical work.** Doctors and nurses do not see invoices (ADR-0002).
- **One name.** The product is called **CareHarmony HIMS** (ADR-0011).

## Language

### Roles

**User Role**:
One of seven kinds of access: admin, doctor, nurse, receptionist, pharmacist, lab_technician, patient. It decides the pages, the permissions and the notices a person gets.
_Avoid_: User type, profile level, account type, super_admin

**Admin**:
Runs the app for the hospital: staff, settings, reports, bills and the audit log.
_Avoid_: Superuser, IT admin, manager

**Doctor**:
Sees patients, writes the note, orders medicines, tests and scans, and signs a discharge.
_Avoid_: Provider, clinician, physician

**Nurse**:
Takes vital signs, prepares patients, manages the queue, gives medicines and releases a patient at discharge.
_Avoid_: Medical assistant, caregiver, sister

**Receptionist**:
Registers patients, books visits, checks people in, makes bills and takes payments. The place is called the front desk.
_Avoid_: Front desk clerk, receptionist-biller, registrar

**Pharmacist**:
Checks and dispenses prescriptions and keeps the stock.
_Avoid_: Chemist, druggist, dispensary staff

**Lab Technician**:
Takes samples, enters results, reports scans and sees to it that a doctor hears a critical result.
_Avoid_: Lab tech, pathologist, tester

**Patient**:
The person who receives care. A patient can have an account for the portal, and sees only their own record there.
_Avoid_: Client, consumer, customer

### Arrival and visit

**Patient Queue**:
The list of patients who are in the hospital today (`patient_queue`). Its states are `waiting`, `called`, `in_prep`, `in_service` and `completed`. Check-in puts a patient in it. A doctor can take the next patient, or a nurse or receptionist can send a patient to a doctor (ADR-0012).
_Avoid_: Nurse triage queue, waiting room list

**Emergency Triage Bypass**:
Sending a patient to a doctor without the nurse's preparation. It needs a written reason, which stays in the record.
_Avoid_: Unchecked walk-in, skip triage

**Consultation**:
The doctor's part of a visit, with the note, the diagnoses and the orders. On the screen we say "visit". Completing it does not start a discharge (ADR-0009). A completed note is not changed; an addendum is added.
_Avoid_: Appointment session, doctor meeting

**Moderated Portal Appointment**:
A visit that a patient asks for in the portal (`appointment_requests`). The front desk sees it under Portal requests. It blocks no time in the calendar until the front desk has confirmed it (ADR-0015).
_Avoid_: Self-booking, instant booking

**Offline Clinical Queue**:
Vital signs that a nurse recorded without a connection. They wait encrypted on the device and are sent later. Dispensing, billing and discharge need the connection (ADR-0013).
_Avoid_: Offline prescribing, offline mode

### Laboratory

**Lab Order**:
A test that a doctor ordered (`lab_orders`). It goes `pending` ➔ `sample_collected` ➔ `completed`, or is `cancelled`. When a sample cannot be used, the same order goes back to `pending`. A scan is a lab order too, and is worked on under Radiology.
_Avoid_: Test requisition, diagnostic request

**Critical Result**:
A laboratory value or a finding on a scan that a doctor must know now. The row for a laboratory value in `lab_critical_alerts` is a Critical Lab Alert. It shows in a red bar on every page that nobody can close (ADR-0010).
_Avoid_: High-priority test, panic value

**Read-back**:
The doctor or nurse repeats the critical result to the laboratory, and the laboratory records it. Only this ends a Critical Result. Marking it as reviewed does not.
_Avoid_: Acknowledgement, sign-off

**Critical Lab Escalation Queue**:
The notices that the server sends while a Critical Result has no Read-back: the ordering doctor at once, the doctor on call after 5 minutes, the Emergency Department after 10 minutes. They are notices in the app only. The phone calls in the telephone procedure come first.
_Avoid_: Automatic call, pager alert

### Medicines

**Prescription**:
What the doctor ordered (`prescriptions`). Its state is `prescriptions.status` and nothing else: `pending` ➔ `verified` ➔ `partially_dispensed` or `dispensed`. It waits in `pending_clarification` while the doctor answers a question, and can be `cancelled` (ADR-0004).
_Avoid_: Script, drug order

**Dispensing**:
The pharmacist gives out a checked prescription, all of it or a part. The stock goes down in the same step.
_Avoid_: Manual dispensing, issue

**Fail-Closed Clinical Decision Support (CDS)**:
Fixed rules that compare a medicine with the patient's allergies, other medicines, age and weight before it is sent. A dangerous finding cannot be overridden: the medicine is changed or removed. For a smaller one, or when a part of the patient's data is missing, the doctor writes the reason. If the check cannot run at all, nothing is sent. It is not AI.
_Avoid_: Fail-open alert, passive warning, AI check

**Emergency Floor Stock Override**:
Giving an emergency medicine from the ward's own stock before a pharmacist has checked it. Decided in ADR-0006, not built yet.
_Avoid_: Off-book dispensing

### Discharge

**Discharge Workflow**:
The steps before a patient may leave, on the page Discharge. The doctor signs, pharmacy and billing clear in any order, then the nurse releases (ADR-0014). Anyone in it can send it back with a reason.
_Avoid_: Checkout, release flow

**Discharge Order**:
The doctor's signature that starts a Discharge Workflow. Ending a Consultation is not one.
_Avoid_: Consultation sign-off

**Clearance**:
One part of a Discharge Workflow that is done: by the doctor, pharmacy, billing or the nurse.
_Avoid_: Approval stage

### Billing

**Front-Desk Billing**:
Making an invoice and writing down the payment. Receptionists and admins do it. No money moves through the app.
_Avoid_: Cashiering, bookkeeping

**Billing Boundary**:
The rule that only admins and receptionists see invoices of other people. A patient sees their own (ADR-0002).
_Avoid_: Clinical billing access

### Between people

**Notice**:
A message in the app that tells the next person to act. It is under the bell. It is never an SMS, an email or a call.
_Avoid_: Alert, push message

**Task**:
Work that waits for one person or one role on the page Hand-offs until somebody presses Done.
_Avoid_: To-do, ticket

**Patient Portal**:
The pages for patients: visits, prescriptions, results, medical history and messages.
_Avoid_: Patient app

**Identity Verification**:
A member of staff has seen the patient and checked who they are. The levels of the portal are decided in ADR-0008.
_Avoid_: Online verification

**AI Assistance**:
Optional suggestions for the doctor in a visit. Off until an admin turns it on. No task needs it (ADR-0016).
_Avoid_: AI diagnosis, copilot
