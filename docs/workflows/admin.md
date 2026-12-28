# Administrator

You set the hospital up, give people access, and see to it that nothing is left waiting. Your day starts on **Dashboard**, where **Needs attention** is at the top; on a phone it is the **Home** tab.

## The first set-up, in this order

1. **Register.** Open **Register your hospital**, enter the hospital and press **Continue**, then make your own account and press **Create Account**. Your **Dashboard** then lists the **First steps** until they are done: departments, staff and medicines.
2. **Protect your sign-in.** Administrators must use an authenticator app on their phone. Scan the code and type the 6 digits. Then press **Print codes** or **Copy codes**, keep them away from your phone, and press **I have saved them**. Each code lets you in once if you lose the phone.
3. **Hospital settings.** Check the name, licence number, address and phone, and press **Save changes**. They are printed on every bill and receipt.
4. **Departments.** On **Dashboard**, open **Departments** and press **Add department**. Beds, rooms and equipment are next to it, under **Resources**.
5. **Staff.** On **Staff management**, press **Invite staff**, enter the email address, choose the role and press **Create join link**. Press **Copy link** and send it yourself, because the app sends no email. The link works once, until the date shown. The person opens it and chooses a password.
6. **A second administrator.** When that person has joined, open the menu on their row, press **Change roles**, add the administrator role and press **Save roles**. Then the hospital is not locked out if you are away.
7. **Medicines.** On **Inventory**, press **Add item** for each medicine: name, strength, price, how many are on the shelf, and the number at which to order more. Your pharmacist can do this too.

## A normal day

1. Open **Dashboard** and read **Needs attention**. It shows only what is waiting, how much, and the longest wait. Each line opens the page where it is solved. It is counted again every minute.
2. Start with the lines marked in red: critical results that nobody has acknowledged, and patients who have waited an hour or more. Phone the doctor or the front desk. The app has not done that for you.
3. Go through the rest: prescriptions waiting at the pharmacy, medicines out of stock or low, discharges waiting for the bill, and invitations that nobody has used.
4. **Nothing needs you now** means that every check ran and found nothing. If a check fails, you see **Could not load** for that check instead.
5. Look at **Today so far**: appointments, patients checked in, average wait to be seen, and money received.
6. When somebody leaves the hospital, remove their access the same day.

## The other things you do

**Remove access.** On **Staff management**, open the menu on the row, press **Remove access** and write the reason. The person loses all roles, and what they wrote stays. To let them back in, invite the same email address: they get access at once with their old password, without a link.

**A join link that is lost or too old.** Under **Invitations**, open the menu on the row and press **Show the join link** or **Make a new join link**. **Cancel invitation** stops a link you sent to the wrong person.

**See who did what.** **Audit log** shows the entries with time, user and details. Narrow them with **Search**, **Action**, **Entity**, **User**, **From** and **To**. Press **Export all entries**, or **Export these entries** when a filter is on, and you get a file for a spreadsheet with every page of the list.

**Export records.** On the same page, under **Export records**, choose patients, appointments, prescriptions or lab results. The file has patients' names in it. Keep it as safe as the paper records. Each export is written to the audit log with your name.

**System health.** The page shows if the database, sign-in and file storage work. It checks every 30 seconds; press **Check again** to check now. If something is **Not working**, tell your technical team what the page names, and tell the wards to write on paper. **Not set up** beside **Email** is not a fault.

**AI assistance.** It is off until you turn it on, and no task needs it. On **Hospital settings**, use the switch **Let doctors ask for AI suggestions** and press **Turn on**; it works at once. Before that, check that your patient consent notice covers it and that your technical team has connected the service.

- When it is on, a doctor can open **AI suggestions (optional)** in a consultation. Nothing is sent until the doctor ticks **The patient has agreed to this** and presses **Get suggestions**.
- Then the age, sex, complaint, history, findings, vital signs, conditions, medicines and allergies of that visit go to an AI service outside your hospital. The name and phone number are removed first.
- The audit log keeps who asked, for which visit, and that the patient agreed. It does not keep what was sent or answered.

**Bills and reports.** You can do everything on **Billing**; see [the billing guide](billing.md). Figures over a period are on **Reports**.

## When something is wrong

| You see                                                | What it means                                                      | What to do                                                                                                                        |
| ------------------------------------------------------ | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| A bar that starts with **Critical:**                   | A dangerous result has no confirmed answer from a doctor.          | Press **Open the laboratory** and check that they are phoning a doctor. After 15 minutes, phone them yourself if you are on duty. |
| **Critical-result safeguard unavailable.**             | Critical results cannot be shown here.                             | Phone the laboratory and radiology, and ask.                                                                                      |
| **You are offline**                                    | There is no connection. What you change now is not saved.          | Wait for the connection. Nurses can go on with vital signs; the rest goes on paper until then.                                    |
| **Could not load** and a name                          | This was not read. It does not mean that there is nothing.         | Press **Retry**.                                                                                                                  |
| **Could not save the settings**                        | Nothing was changed. What you typed is still there.                | Check the connection and press **Save changes** again.                                                                            |
| **This is the only administrator.**                    | Without this person nobody could manage the hospital.              | Make somebody else an administrator first.                                                                                        |
| **Only some of the roles were changed**                | One change was saved and another was not.                          | Read which roles the person has now, then change the rest.                                                                        |
| **… already works here**                               | This email address belongs to somebody in your staff list.         | Use **Change roles** on their row.                                                                                                |
| **Invalid Invitation**, says a new colleague           | The link was used, cancelled or is too old.                        | Press **Make a new join link** and send the new one.                                                                              |
| **The export failed and no file was made. Try again.** | You have no file, or it could not be written to the audit log.     | Try again. If it stays, look at **System health**.                                                                                |
| **… the service is not connected yet**, says a doctor  | AI assistance is on, but your technical team has not connected it. | Ask them to connect it, or turn the switch off.                                                                                   |

## What you cannot do here, and who can

- Turn off the authenticator app for yourself. Your role requires it. New backup codes are on **My profile**, under **Make new codes**.
- See or set another person's password. They press the forgotten password link on the sign-in page.
- Change a colleague's name or phone number. There is no page for it yet; ask your technical team.
- Change or delete an entry in the audit log. Nobody can do that in the app.
- Connect the AI service or email. Your technical team does.

## Not in the app

- **Emails with join links, and SMS, WhatsApp messages or emails to patients.** Send the link yourself, and phone the patient.
- **Refunds.** Use your hospital's paper process.
- **A price list for tests and consultations.** The front desk enters the prices from your printed list.
