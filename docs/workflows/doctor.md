# Doctor

You see patients, write the visit note, and order medicines, tests and referrals. Your day starts on the **Dashboard**. When you sign in, the app asks for a code from the authenticator app on your phone.

## A normal day

1. If you see **Questions from the pharmacist** at the top, press **Answer** first. The patient's medicines are not given out until you do.
2. Look at **Ready for consultation**. The first patient is the one to see now. Each row shows how long the patient has waited, and the allergies. If you see no allergies, ask.
3. Press **See next patient**. The visit note opens. It is saved while you write, and the line beside the buttons says **Saved** and the time.
4. In **Chief complaint**, write why the patient came. If the nurse took vital signs, press **Use these vitals**. Then press **Next**.
5. In **Physical exam**, write what you examined. Leave the rest empty.
6. In **Diagnosis**, use **Add a diagnosis**. The first one is the main diagnosis; **Set as primary** changes it. If it is not clear yet, write your impression in words.
7. In **Treatment plan**, choose the medicine from the hospital's list, fill in **Dose**, **How often** and **For how many days**, check the **Quantity**, and press **Add prescription**. Read what appears under **Medication safety checks**.
8. For a lab test, press one of the common tests, or type it and press **Add test**. Tests go to the laboratory when you complete the visit. Press **Send now** if the patient can give the sample at once.
9. In **Summary and hand-off**, read your note and add a **Follow-up date** if you need one. Press **Complete consultation**. The pharmacy and the laboratory get your orders, and the front desk is told to prepare the bill.
10. Read the page that follows. It says what was sent, and **Still to do by hand** lists what was not. Then press **See next patient**.
11. During the day, look at **My results**. Read each result, act on it, and press **Mark reviewed**. A result stays there for 30 days if nobody marks it.

## The other things you do

**A patient who is not on your list.** Press **Start consultation** and choose from the queue, or search by name, MRN or phone. If this patient's visit is still open, the same note opens again. In the **Patient queue** on the Dashboard, **Claim** marks a waiting patient as yours, so that no other doctor takes them. It does not open the note: use **Start consultation** for that.

**A question from the pharmacist.** Press **Answer**. To correct a dose, press **Change** beside the medicine. Write **Your answer** and press **Send to the pharmacy**, or press **Cancel the prescription** if the patient should not have it.

**A safety finding.** Some findings say **Cannot be overridden**: change or remove the medicine. For the others, write your reason, at least 10 characters, and press **Document**. The pharmacist sees your reason.

**A mistake in a completed note.** Open the note from **Consultations** and press **Add signed addendum**. Your text is added with your name and the time. The first text does not change.

**The patient's history.** Open **Patients** and choose the name. **Clinical history**, **Vitals**, **Lab results**, **Documents** and **Insurance** are tabs on that page.

**Video visits.** Open **Telemedicine** and press **Call**. If the visit is not in the list, press **Call another patient**. Ask the patient to agree, and press **The patient agrees**. Then press **Call patient**. The patient must have **My appointments** open in the patient portal. **Visit note** opens the note in a new tab, so the call goes on.

**Discharge.** Press **Start discharge** after the visit, or open **Discharge** from the menu. Fill in the form and press **Sign and start**. The pharmacy, the front desk and the nurse then do their parts.

**Tasks.** Follow-ups and referrals are under **My tasks**. Press **Done** when one is finished.

## When something is wrong

| You see                                                 | What it means                                                        | What to do                                                                                                                                |
| ------------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **You are offline**                                     | The note and the orders cannot be saved or sent.                     | Keep the page open, because the last words are only on your screen. Write urgent orders on paper and tell the nurse.                      |
| **Not saved. Trying again.**                            | The last change is not in the record yet.                            | Do not close the page. Wait for **Saved**.                                                                                                |
| **The visit is not completed. The note is still open.** | One or more orders did not go through. The list says which, and why. | Correct what it names, then press **Complete consultation** again. What was already sent is not sent twice.                               |
| **Before you can complete the visit**                   | The complaint, the diagnosis or the plan is missing.                 | Fill in what it names. A medicine, a test or a referral counts as a plan.                                                                 |
| **Safety screening unavailable: order blocked**         | Allergies and current medicines could not be checked.                | Reload the page. Until the check works, no medicine can be sent from here.                                                                |
| **Your hospital's interaction list is empty**           | Only the built-in rules were checked.                                | Check less common combinations with the pharmacist. Ask your administrator to fill the list and make it readable (`20261228_doctor.sql`). |
| **Not chosen from the hospital's list.**                | You typed a medicine that the pharmacy may not have.                 | Choose it from the list if it is there. If not, tell the patient that they may have to buy it elsewhere.                                  |
| **Part of this note could not be read**                 | Some stored text did not open.                                       | Press **Load again** before you write there. New text would replace the stored text.                                                      |
| **The front desk was not told.**                        | The visit is complete, but nobody has a notice about the bill.       | Send the patient to the front desk.                                                                                                       |
| **Could not load**, then a name                         | That list could not be read. It does not mean that it is empty.      | Press **Retry**. If it is about results, phone the laboratory.                                                                            |
| A red bar at the bottom, **Critical result**            | A dangerous result has had no confirmed answer.                      | See the patient, and phone the laboratory to read the result back. **I have reviewed this result** records only that you saw it.          |
| **The browser is blocking the camera and microphone.**  | The video call cannot start.                                         | Allow both for this site and call again. If it still fails, phone the patient and tell your administrator.                                |

## What you cannot do here, and who can

- Give out medicines or change the stock. The Pharmacist does.
- Enter or correct a lab result. The Lab Technician does.
- Record that a dose was given, or let a patient leave the ward. The Nurse does.
- Make a bill or take payment. The Receptionist does.
- Change or delete a completed note. Nobody can; use **Add signed addendum**.

## Not in the app

- The follow-up date does not book a visit. The front desk is told to book any follow-up, but not the date, so tell the patient the date.
- A referral is not sent to the other hospital or doctor. It is written in the note and on your task list. Give the patient a letter.
- Video calls are not recorded, and there is no chat in the call.
- For an emergency outside the hospital, the patient must call 112 or 108. Do not wait for a video call.
