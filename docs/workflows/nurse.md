# Nurse

You prepare patients for the doctor, record vital signs, give medicines and hand over at the end of your shift. Your day starts on the **Dashboard**, where the page is called **Nursing**; on a phone it is the **Home** tab.

## A normal day

1. Read what the last shift left you. Under **Shift handover**, press **Read handover**, then **Acknowledge handover**.
2. Look at **To prepare**. Emergencies come first, then priority, then token. Each row shows how long the patient has waited, and allergies in red. If you see no allergy line, nothing is on record: ask.
3. Press **Start prep** on the first patient. Ask for the name and compare the MRN with the patient's card.
4. Enter the vital signs. Leave a reading blank if you did not take it. If vitals were taken since check-in, you see them and can press **Take again**. If you could not take any, tick **Vitals could not be taken** and write why.
5. Ask why the patient came today, and about allergies and medicines. Write new ones, and tick the box that starts with **I asked** under each. To take a wrong one off, use **Edit allergies** on the patient's page.
6. Press **Mark ready for doctor**. The patient moves to **Ready for the doctor**, and the message tells you if the doctor has a notice.
7. For medicines, press **Administer medication**, or **Medicines due** on a patient's row. The page opens on the **Scheduled** tab, with one list for each patient.
8. Press **Give**. Scan the wristband, or type the MRN printed on it, and press **Check**. Choose the route, tick each of the 5 Rights, then press **Record as given**. The dose moves to **Given, not due yet**.
9. If a dose is not given, press **Not given**. Choose **Held by staff** or **Patient refused**, say why and what you saw, and press **Record as held** or **Record as refused**. The doctor who prescribed it gets a notice, unless you untick it.
10. Before you leave, press **Hand over my shift**. Choose the **Receiving nurse**, check what is already filled in, add your notes and press **Save handover**. It waits on that nurse's dashboard.

## The other things you do

**A patient who looks unwell.** Press **Record vitals** at any time; the patient does not have to be in the queue. For adults the app adds up NEWS2 as you type. If a reading is critical, or NEWS2 is 5 or more, **Save vitals** also sends a notice. It goes to the patient's doctor. It goes to every active doctor if nobody is assigned, if the assigned person is not a doctor, or if that person is you. If no other doctor is active, the administrators are told. If the numbers look fine but you are still worried, tick **I am worried about this patient: tell the doctor now**. **Notice sent to 1 doctor.** tells you how many have it. If it says **No doctor has this**, only the administrators were told: call a doctor at once. A notice can be missed, so call if nobody comes. NEWS2 is not for patients under 16 or for pregnancy.

**An emergency.** A row that says **Emergency bypass: straight to the doctor, no preparation** has no **Start prep** button. Take the patient to the doctor. To mark one yourself, open **Queue**, then the menu on the row, **Send to a doctor**, and tick **Emergency triage bypass**. You must choose the doctor and write a reason.

**High-alert medicines.** A second nurse must check the dose with you and be named as the witness. Some medicines also need a reading first, such as blood glucose, heart rate or systolic BP. If the reading is below the safe minimum, you need the doctor's verbal override and must write the reason and the doctor's name.

**A medicine the patient may be allergic to.** If the record has an allergy to it, the form says **Do not give this yet**, also when the allergy was written down after the medicine was prescribed. Call the doctor or the pharmacist. If they confirm the dose, write who did; the name is saved with the dose. If not, close the form and press **Not given**.

**Allergies and current medicines.** Open the patient and press **Edit allergies**. Add what is missing, or press **Remove** beside a wrong entry; an allergy asks you to confirm by name. Nothing changes until you press **Save changes**. If a colleague changed the list while you had it open, you see the new list and save again. Doctors can do this too.

**A dose you gave earlier.** Press **Give**. Under **Time given** choose **Earlier** and enter the true time, up to 12 hours back. For a high-alert medicine, name the nurse who checked it with you then, and use the reading from before that dose. If you have several to record, start with the oldest. **History** shows both times when they are more than 15 minutes apart.

**Medicines given when needed.** Use the **PRN** tab and **Give PRN dose**. Write why it is needed and the symptom score before the dose. Later, press **Reassess** and record how the patient responded. If the response is an adverse reaction, call the doctor: this form sends no notice.

**The queue.** On **Queue** you can **Call** a patient, **Send to a doctor**, **Register walk-in**, and press **Start service** and **Complete**. **Complete** cannot be undone.

**Tasks.** Work that colleagues give you is under **Waiting for you**. Press **Done** when it is finished; **Undo** in the message brings it back. **Add my own task** is a reminder that only you see.

**Discharge.** When the doctor, pharmacy and billing are done, the patient is under **Waiting for you** on **Discharge**. Press **Release**, do the six checks at the bedside and write the NEWS2 score. Above 4 the patient cannot be released: press **Send back to the doctor**. If the page says that discharges cannot be shown or saved yet, ask your administrator (`20261228_discharge.sql`).

## When something is wrong

| You see                                                  | What it means                                                                    | What to do                                                                                                                                                                                                                  |
| -------------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **You are offline**                                      | Vitals are kept on this device. Doses, prep and notices cannot be saved or sent. | Go on with vitals. Call the doctor for anything urgent. Write doses on the paper chart; when the connection is back, press **Give**, set **Time given** to **Earlier** and enter the true time. Start with the oldest dose. |
| **Only on this device: 2**                               | These vitals have not reached the record. Doctors cannot see them.               | Press **Send now** when the connection is back.                                                                                                                                                                             |
| **Sign out and lose these?**                             | You are signing out and some vitals could not be sent.                           | Press **Stay signed in**. If you must leave, copy them on paper first.                                                                                                                                                      |
| **Not sent. Call the doctor now.**                       | The patient needs a doctor, and nobody has a notice.                             | Call now.                                                                                                                                                                                                                   |
| **No notice was sent.**                                  | The patient is on the doctor's list, but nobody was told.                        | Tell the doctor yourself if the patient should not wait.                                                                                                                                                                    |
| **Not saved**, **Nothing was saved** or **Not recorded** | The app has no proof that it reached the record. What you typed is still there.  | Read the message, check the connection and press the same button again. It is not saved twice.                                                                                                                              |
| **Wrong patient. Do not give this medicine.**            | The code is not this patient's.                                                  | Stop. Check the wristband and the name.                                                                                                                                                                                     |
| **Could not load the doses already given**               | The app cannot see if a dose was given a minute ago, so **Give** is not shown.   | Press **Retry**. Until it loads, use the chart.                                                                                                                                                                             |
| **Also given** and a time, **from another order**        | The patient had the same medicine on a different prescription.                   | Check with the doctor that both are meant before you give it.                                                                                                                                                               |
| **was not told. Call the doctor.**                       | The held or refused dose is recorded, but the notice failed.                     | Call the doctor who prescribed it.                                                                                                                                                                                          |
| **Not on the patient record** and what you wrote         | It is only in your note to the doctor. The allergy checks cannot use it yet.     | Press **Add it to the record**, write it again and save. If that fails too, tell the doctor before anything is prescribed.                                                                                                  |
| **A dose of this order is already on the record**        | It is too close to the time you gave.                                            | If it is the same dose, do nothing. If the patient had both, call the doctor now and write it on the chart: the app will not record the second one.                                                                         |
| A red bar at the bottom that starts with **Critical:**   | A dangerous lab result has had no confirmed answer for 5 minutes or more.        | See the patient, and phone the doctor and the laboratory. **I have reviewed this result** hides it for you only.                                                                                                            |
| **Critical-result safeguard unavailable.**               | Critical lab results cannot be shown here.                                       | Phone the laboratory directly.                                                                                                                                                                                              |

## What you cannot do here, and who can

- Give a dose before it is due, or a medicine the pharmacist has not checked. The doctor changes the order; the Pharmacist checks it.
- Give a medicine without a wristband match, or a high-alert medicine without a witness. Nobody can skip these.
- Prescribe, order tests or start a discharge. The Doctor does.
- Record a dose given more than 12 hours ago. Write it on the chart and tell the doctor.
- Change or delete a dose that is recorded. Tell the doctor, and record what happened in a note.
- Clear a critical result. The Lab Technician does, when a doctor has read it back on the phone.
- Take payment or print a bill. The Receptionist does.

## Not in the app

- **Call** does not send an SMS or ring a bell. Call out the token yourself.
- There is no list of admitted patients or beds, so the medicines page also shows prescriptions to take home. Check that the patient is yours before you give anything.
- Nothing reminds you to reassess a PRN dose or repeat vitals. Use **Add my own task**.
- There is no estimated waiting time. You see how long a patient has waited and how many are ahead.
- Acknowledging a handover does not move the other nurse's tasks to your list. Read them in the handover and add your own.
- The app does not call for help. Use your hospital's emergency number, or 112/108 outside the hospital.
