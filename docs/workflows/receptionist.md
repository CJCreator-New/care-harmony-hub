# Receptionist

You register patients, book their visits, check them in, and tell people how long they will wait. Your day starts on **Dashboard**, which is titled **Front desk**.

## A normal day

1. Read the line under **Front desk**: how many patients are still to arrive, how many requests need an answer, and how many people are waiting.
2. Under **Portal requests**, answer what patients asked for: **Confirm** (choose the doctor and a free time), **Another time** or **Turn down**. The patient reads your answer in the patient portal.
3. When a booked patient arrives, find them under **Still to arrive today** and press **Check in** on their row.
4. When someone comes without a booking, press **Check in** at the top and search by name, MRN or phone first, even for a new face.
5. If they are not on the list, press **Not on the list? Register a new patient**. First name, age and sex are enough. Then press **Register and add to queue**.
6. For a patient already on file, ask for the full name and age, then tick **The patient, or someone with them, gave this name and age**. Without the tick you cannot check in, because two people can have one name.
7. If you see fever with cough or rash, or another sign of an infection that spreads, tick the box under **Infection screening**. The visit becomes urgent and is marked for isolation. Give the patient a mask and seat them apart.
8. Press **Check in** and tell the patient the large **Queue number** on the screen. The nurses get a notice.
9. When someone asks how long it will take, look under **Queue** on the dashboard: "Next", "2 ahead" or "Called, go in now". Call the patient by name yourself. The app does not announce them.
10. When the visit is over, press **Check out** at the top, choose the patient and press **Check out**. The bill and payments are explained in [Billing](billing.md).

## The other things you do

- **Book a visit.** Press **Book** on the dashboard, or **Book appointment** on **Appointments**. Choose the patient, the doctor, the day and one of the **Free times**. The patient gets no message about a booking made at the desk, so tell them the day and time.
- **Move or cancel a visit.** On **Appointments**, open the "…" menu on the row: **Change day or time**, **Did not come** or **Cancel appointment**. To cancel, you must write a reason. The app then says whether the patient has a message in the portal or whether you must phone them.
- **Correct a patient's details.** On **Patients**, press the name, then **Edit details**. Use this for a new phone number, address or insurer.
- **Register a small child.** Under 5 years, give the age in months or the date of birth. Medicine doses depend on it.
- **Help in an emergency.** Take the patient to a nurse or doctor first. Then check them in with **Priority** set to **Emergency**. On **Queue**, open the "…" menu, choose **Send to a doctor**, tick **Emergency triage bypass** and write the reason. The doctor gets a notice. If your hospital cannot treat the patient, call 112 or 108.
- **Block a doctor's time.** For leave or a meeting, open **Doctor schedules**, choose the doctor and open **One day**. Press **Lay out slots**, then **Close** on single times or **Close the rest of the day**. Closed times are not offered for booking. Visits already booked stay, so move them one by one.
- **Messages.** Write to a colleague, or to a patient who uses the patient portal, and press **Send**. Your message says "read" once they have opened it. For anything urgent, phone or walk over.
- **Hand-offs.** **Waiting for you** shows work that a colleague gave to you by name. Press **Done** when it is finished. Below it you see where patients and bills are waiting, and since when. Rows marked **Your team** belong to the front desk.
- **Discharge.** When a patient is listed under **Waiting for you**, press **Clear bill**. If money is still due, or there is no invoice, you must write why the patient may leave. Use **Send back** if the pharmacy or the doctor has to change something. If the page says that a database update is missing, ask your administrator (`20261228_discharge.sql`).
- **Documents.** Press **Upload document**, choose the patient and the document type, and add the file. You can add documents but not open them; doctors, nurses and administrators can. So check the patient's name before you upload.

## When something is wrong

| You see                                            | What it means                                                                         | What to do                                                                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| "Live updates paused since 10:20."                 | The connection is down. New arrivals and queue changes may be missing.                | Press **Update now**. Until the message goes away, ask the nurses who is next.                                      |
| "Could not load the queue." (or another list)      | The list was not read. It does not mean that nobody is waiting.                       | Press **Retry**.                                                                                                    |
| "Someone like this is on file"                     | A patient with a similar name or the same phone number exists.                        | Compare the age and the phone number. Choose that person if it is them. If not, press **New person, add to queue**. |
| "Another record has this phone number"             | The portal request may come from someone who already has a record.                    | Compare the names and ages before you press **Confirm**. Families often share a phone.                              |
| "The patient was not registered"                   | Nothing was saved. What you typed is still there.                                     | Press the register button again.                                                                                    |
| "Check-in did not finish"                          | The message says what was not saved. What you typed is still there.                   | If it says to tell the nurse, do that first. Then press **Try again**.                                              |
| "No nurse has been told"                           | The patient is in the queue, but the notice was not sent.                             | Tell a nurse yourself.                                                                                              |
| "The photo ID check was not saved"                 | The patient is checked in, but the full patient portal stays closed for them.         | Tick the photo ID box again at the next visit.                                                                      |
| "Nothing was booked"                               | The message says why, for example that a colleague just booked this time.             | Choose another time.                                                                                                |
| "No hours are set for this doctor on Tuesday"      | The app cannot tell whether the doctor works that day.                                | Ask the doctor before you book.                                                                                     |
| "The request still shows as open."                 | The visit is booked, but the request was not closed.                                  | Press **Confirm** once more, as the message says.                                                                   |
| "The answer was not saved"                         | The patient has not heard from you.                                                   | Send the answer again.                                                                                              |
| "Not sent. Your message is still here, try again." | Your message did not go out.                                                          | Press **Send** again. If it fails again, phone the person.                                                          |
| "Not checked out"                                  | The visit is still open.                                                              | Press **Check out** again.                                                                                          |
| "1 file was not uploaded"                          | The file is not in the patient's record. It is still in your list.                    | Upload it again.                                                                                                    |
| "Are you still there?"                             | You have not used the app for a while. It signs you out to protect patients' privacy. | Press **Stay signed in**.                                                                                           |

## What you cannot do here, and who can

- Change a doctor's weekly hours: the doctor or an administrator does this on **Doctor schedules**.
- Record vital signs or prepare a patient: a nurse.
- Open consultations, prescriptions, or laboratory and scan results: the doctor. Do not explain results at the desk.
- Start a discharge: the doctor. Release the patient: a nurse.
- Remove a document that was added by mistake: an administrator.
- Add staff or change hospital settings: an administrator.

## Not in the app

- The app sends no SMS, WhatsApp or email about appointments, and no reminders. Phone patients who do not use the patient portal.
- It does not check insurance with the insurer. You can only write down the insurer and the policy number. Phone the insurer or the TPA.
- Checking out does not book the next visit. If the doctor wants to see the patient again, press **Book**.
