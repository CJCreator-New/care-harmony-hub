# Billing

You make the bill, take the money and give the receipt. Receptionists and administrators do this on **Billing**, and receptionists can also take money on **Dashboard**, which is titled **Front desk**.

## A normal day

1. Open **Billing**. The line under the title says how much is still to collect, and on how many invoices. The list opens on **To collect**.
2. When a visit is over, press **New invoice** and find the patient by name, MRN or phone. Check the MRN, because two people can have one name.
3. Add what the patient had. As a receptionist you press **Add an item** and write each line yourself, because the front desk may not read tests, medicines and consultations. Ask the doctor, the laboratory or the pharmacy what to bill. An administrator sees the work of the last 90 days that has no bill yet.
4. Enter the **Unit price (₹)** of each item. The app never guesses a price; only for a medicine does an administrator find the pharmacy's price filled in. Type 0 if it is free. **GST (%)** starts at 0, so change it only for an item that is taxed.
5. If there is a discount, enter it as a percentage. Read the **Total** to the patient and press **Create invoice**. The payment opens next.
6. Under **Paid with**, choose **Cash**, **UPI**, **Card machine** or **Insurance**, and check the **Amount received (₹)**.
7. For UPI, type the **UPI reference (UTR)** from the patient's phone. For a card, use your card machine first, then type the **Approval code** from the slip. Never type a card number.
8. For cash, type what the patient hands you. If it is more than the bill, the app says how much change to give, and records only what is due.
9. Press the button that starts with **Record**. Wait for **Payment saved**: until you see it, the payment is not finished.
10. Press **Open the receipt**, check the name, then press **Print or save as PDF** and give it to the patient. Nobody else gets a notice of a payment.

## The other things you do

- **Take money for an older bill.** Search by invoice number, name or MRN and press **Take payment** on the row. On **Front desk**, press **Take a payment** and find the patient.
- **Part now, the rest later.** Enter only what you received. The invoice shows **Part paid** and stays under **To collect**.
- **Two ways of paying.** Press **Add another way of paying**, for example part cash and part UPI. Each part is saved by itself.
- **Print a bill or a receipt.** Press **Print bill** on the row. Once money has come in, the button is called **Receipt**. Paid invoices are under **Paid**.
- **Check a patient out.** On **Front desk**, press **Check out** and choose the patient. You see what they owe and can take the payment there. Money that is due does not stop the check-out.
- **A patient who is being discharged.** The link on **Discharge** opens **Billing** with the unpaid invoices of that patient only. Press **Show all patients** to go back to the full list.
- **Insurance claims.** Press **New claim** to write a claim down, and file it with the insurer or TPA yourself. Then press **Mark as sent**. When they reply, press **Enter the answer**. When their money arrives, press **Record insurer payment**: it goes on the invoice like any other payment.
- **Payment plans.** If the patient pays something today, take that first. Then press **New payment plan** and choose the invoice, how often, and how many instalments. Press **Collect instalment** each time. Late plans are at the top of the list.
- **For administrators: the receipt.** The hospital's name, address, phone, email and licence number on it come from **Hospital settings**. Check them before the first receipt is printed.
- **For administrators: reports.** Figures over a period are on **Reports**. Receptionists cannot open that page.

## When something is wrong

| You see                                                  | What it means                                                                                        | What to do                                                                                                          |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| "You are offline. Nothing was saved."                    | There is no connection. The app does not keep a bill or a payment to send later.                     | Write the payment on paper with the patient's MRN. Enter it when the connection is back.                            |
| "Not saved"                                              | The payment is not finished. The line below says why.                                                | Do not close the window. Read the line and press **Record** again: a part that is already saved is not taken twice. |
| "Only the payments listed above were saved"              | One part was saved and another was not.                                                              | Do not take the listed part again. Press **Record** for the rest.                                                   |
| "The payment is saved. Do not take it again"             | The money is recorded, but the invoice still shows the old balance.                                  | Press **Update the invoice**.                                                                                       |
| "… too much was paid"                                    | Two desks took money for one invoice at the same moment.                                             | Compare both receipts and tell an administrator.                                                                    |
| "This is more than the … due."                           | Only cash can give change.                                                                           | Correct the amount. If the card or UPI payment itself was too high, reverse it on the machine or in the UPI app.    |
| "This looks like a card number."                         | Card numbers may not be kept in the app.                                                             | Type the approval code from the slip.                                                                               |
| "Invoice not created"                                    | The message says whether anything was billed. What you typed is still there.                         | Read the message, then press **Create invoice** again.                                                              |
| "… is already on invoice …"                              | This work was billed before.                                                                         | Remove the item from the new invoice.                                                                               |
| "Could not load invoices." (or another list)             | The list was not read. It does not mean that nothing is due.                                         | Press **Retry**.                                                                                                    |
| "What this patient owes is not known."                   | The check for unpaid bills could not run.                                                            | Press **Retry** before the patient leaves.                                                                          |
| **Not sent**, next to a claim                            | The claim is only written down here.                                                                 | File it with the insurer, then press **Mark as sent**.                                                              |
| "… was written on this plan but is not in the payments." | An older version of the app wrote this money on the plan only, so the invoice still shows it as due. | Find the receipts, and ask an administrator before you collect it again.                                            |

## What you cannot do here, and who can

- See which tests, medicines and consultations have no bill, as a receptionist: ask the doctor, the laboratory, the pharmacy or an administrator.
- Open **Reports** or change **Hospital settings** as a receptionist: an administrator.
- Decide whether a patient may leave with money still due: follow your hospital's rule, or ask an administrator. At a discharge you must write the reason.

## Not in the app

- **Refunds and waivers.** Nobody can record them yet, not even an administrator. Follow your hospital's paper process and keep the invoice number on the form.
- **Changing or cancelling an invoice.** Check it before you press **Create invoice**. If it is wrong, take no money on it, make a correct one, and give both numbers to an administrator.
- **A price list for tests and consultations.** Use your hospital's printed list.
- **Taking the money itself.** The app is not connected to your card machine or to UPI. It writes down what you received, so look at the machine or the bank message first.
- **Sending claims, receipts or payment reminders.** The app sends no claim to an insurer, and no SMS, WhatsApp message or email about a bill. Print the receipt, and phone the patient.
- **A GSTIN on the receipt.** The app has no place for it. If the patient needs a GST invoice, make it the way your hospital does now.
