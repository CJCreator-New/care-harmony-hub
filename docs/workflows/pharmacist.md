# Pharmacist

You check every prescription, give out the medicines, and keep the stock right. Your day starts on the **Dashboard**; on a phone it is the **Home** tab. The work itself is on the **Pharmacy** page.

## A normal day

1. Look at **Prescription queue** on the **Dashboard**. The most urgent come first, then the ones that have waited longest. Allergy and interaction warnings show in the row.
2. Press **Review** on the first prescription. The **Pharmacy** page opens, with the check already on screen. The same button is on the **Pharmacy** page, in the list **To do**.
3. Read **Documented allergies**, the notes and **Safety checks**. If a finding asks for a **Pharmacist verification note**, write at least 10 characters and press **Document**.
4. Press **Approve & Release to Dispense**. The window **Dispense medicines** opens by itself. The medicine and strength from your stock, the quantity and the batch are filled in when the app found them. The batch that expires first is chosen.
5. Compare what is on screen with the pack in your hand. If the pack has another batch, choose it under **From stock**. If the app says **Not found in stock. Choose it here.**, choose the item yourself, or tick **Not from our stock** and write who supplied it.
6. If you need labels for the packs now, press **Print labels**. Each label has the patient, the medicine and how to take it in plain words.
7. Tick the two checks under **Before you hand it over**, then press **Dispense**. The stock goes down at once, and the prescription moves to **Finished**. The message has a **Print labels** button for ten seconds. Later, open **Finished** and press **Details**.
8. Tell the patient how to take each medicine. The app does not do this for you.

## The other things you do

**You cannot give everything.** Change **Quantity to give**, or enter 0 for a medicine you do not have. Choose what happens with the rest. **Give it later** keeps the prescription in **To do** with the button **Dispense remainder**, and the next time the app offers only what is left. **Do not give it** finishes the prescription. Write the **Reason**, then press **Dispense part** or **Finish without the rest**.

**A question for the doctor.** Press **Ask prescriber**, write **Your question** and press **Send question**. The doctor gets a notice, and the message says so by name. The prescription waits under **With the prescriber**, and nobody can dispense it. When the doctor answers, it is back in **To do**. Read the answer, then check the prescription again.

**Another brand.** If you are short of a medicine and have the same medicine and strength under another name, the app shows it. Press **Ask prescriber** beside it: the question is already written. After the doctor agrees, choose that item and tick that **The prescriber agreed**. Another strength is always refused: the doctor has to change the prescription.

**Controlled and high-alert medicines.** The app asks for a second check. Enter the witness's name and role, tick both boxes and write why the medicine is given.

**A discharge.** Open **Discharge** and press **Clear medicines** on the patient. For each medicine choose **Takes home**, **Buys outside** or **Stops**. **Takes home** is refused until the medicine is dispensed. Press **Clear the medicines**. If something is wrong, press **Send back to the doctor**. If the page says that discharges cannot be shown or saved yet, ask your administrator (`20261228_discharge.sql`).

**Refill requests.** Patients ask for these in the app. Open the **Refill requests** tab and press **Approve** or **Deny**. Approving does not make a prescription: ask the doctor for a new one, dispense it, then open **Processed** and press **Mark fulfilled**.

**Stock.** The **Inventory** page and the **Stock** part of the **Dashboard** show the same counts: what is out of stock, low, expiring within 30 days and out of date. A medicine that is out of date never counts as stock. Dispensing takes stock down by itself. For everything else press **Change stock** and say what happened, for example **I counted the shelf** or **Broken, spilt or lost**. The app keeps the reason with your name. The pencil changes the name, the price or the number at which to order more.

**Ordering.** Press **Order low stock**. The list is filled in: what is low and not on order yet, how many, and the supplier you used last. Correct it and press **Save order**. Each supplier gets an order of their own. An order you save is only in this app: open it on the **Suppliers** page, press **Copy for the supplier**, send it yourself and press **Mark as sent**.

**Deliveries.** Press **Receive** at the order. Enter what came, with the batch number and the expiry as printed: **08/2027** means the last day of August. Leave the number empty for what did not come, and the order stays open for it. Press **Add to stock**: only now does the stock go up, and the app shows what was added. If the rest will never come, open the order and press **The rest will not come**. For goods without an order, use **Change stock** and **Received without an order**.

**Tasks.** Work that a colleague gives you by name is on the **Tasks** tab of the **Pharmacy** page.

## When something is wrong

| You see                                                               | What it means                                                      | What to do                                                                                                                   |
| --------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| **You are offline**                                                   | There is no connection. Nothing can be dispensed or approved.      | Wait for the connection. If the patient cannot wait, follow your hospital's paper procedure, and record it in the app later. |
| **Nothing was given or changed.** and a reason                        | The app stopped before it saved anything.                          | Read the reason, correct it and press the button again.                                                                      |
| **Someone else changed this prescription in the meantime.**           | A colleague or the doctor was faster.                              | Close the window and open the prescription again. Do not hand anything over before you do.                                   |
| **Hand over only what is marked as given**                            | Some medicines were saved and some were not. Each line says which. | Hand over only the lines marked **Given and taken from stock**. The others are still to be given.                            |
| **Not taken from stock, but the prescription says that it was given** | The record and the stock disagree.                                 | Do not hand this one over. Tell your administrator the patient's MRN and the medicine.                                       |
| **Not saved: a colleague changed the stock to 30 in the meantime**    | Somebody dispensed or received while you were counting.            | Close the window, count again and enter the new number.                                                                      |
| **The order says that it came, but it is not in stock**               | The delivery was only half saved.                                  | Add it on **Inventory** with **Change stock** and **Received without an order**.                                             |
| **This batch has expired. Choose another one.**                       | The expiry date in the stock has passed.                           | Take the pack off the shelf and choose another batch.                                                                        |
| **Safety screening unavailable: order blocked**                       | Allergies and interactions could not be checked.                   | Reload the page. Do not give the medicine until the check has run.                                                           |
| **Your hospital's interaction list is empty**                         | Only the built-in rules were checked.                              | Check less common combinations in your own reference. Ask your administrator to fill the list (`20261228_doctor.sql`).       |
| **Not approved** or **Not sent**                                      | It was not saved. What you wrote is still there.                   | Press the button again.                                                                                                      |
| **Question saved, but nobody was told**                               | The question is on the doctor's dashboard, but no notice went out. | Call the doctor.                                                                                                             |
| **Could not load prescriptions.**                                     | The list is unknown. It is not empty.                              | Press **Retry**.                                                                                                             |
| **One prescription was saved without medicines**                      | The doctor's prescription broke off while it was saved.            | Ask the doctor to write it again, then press **Cancel empty prescriptions**.                                                 |

## What you cannot do here, and who can

- Change a dose, a medicine or a quantity prescribed. The Doctor does, usually as the answer to your question.
- Give a medicine before it is approved, or while the doctor has a question to answer. Nobody can skip this.
- Give more than was prescribed, or more than is in stock.
- Give another brand on your own decision. The Doctor has to agree in the app.
- Undo a dispensing. Correct the stock with **Change stock**, and tell the doctor and your administrator.
- Take payment or print a bill. The Receptionist does.

## Not in the app

- No SMS, email or app notice goes to the patient when medicines are ready or a refill is answered. Call the patient.
- Orders are not sent to suppliers. Send them yourself.
- There is no barcode scanning. Read the batch and the expiry date on the pack.
- There is no register of controlled medicines to print. The witness and the reason are saved, but keep your paper register.
