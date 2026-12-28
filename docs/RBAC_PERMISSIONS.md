# Roles and permissions

Who may open which page, and who may do what. The tables below are copied from the code:

- `src/types/rbac.ts`: the roles and what each one may do.
- `src/modules/rbac/lib/routePolicy.ts`: which roles may open which page.

When this page and the code differ, the code is right. Correct this page.

## The seven roles

`admin`, `doctor`, `nurse`, `receptionist`, `pharmacist`, `lab_technician`, `patient` ([ADR-0002](adr/0002-seven-canonical-roles-and-billing-boundary.md)). There is no other role. Billing belongs to the receptionist and the administrator. Doctors and nurses do not see invoices.

A person can hold more than one role. They work as one at a time, and the app uses the permissions of that role only.

## How access is decided

1. **The database** decides about every row: the hospital, the role, and for a patient their own record. This is row level security.
2. **An edge function** checks the token, the role and the hospital of the caller again.
3. **The app** hides what a role may not do, so that nobody runs into a refusal. This is for clarity and is not the control.

Before a page opens, the app checks in this order: signed in, profile, second sign-in step, account set-up, role, then the policy of the page. A page without a policy is refused for everyone. A permission that the code does not know is refused too. A refused page shows **Access Denied**, and the attempt is logged.

## Pages

| Page                                                                      | Address                                                                    | Who                                            |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------- |
| Dashboard, My profile, Notifications                                      | `/dashboard`, `/profile`, `/notifications`                                 | Everyone                                       |
| Patients                                                                  | `/patients`                                                                | Admin, Doctor, Nurse, Receptionist             |
| Appointments                                                              | `/appointments`                                                            | Admin, Doctor, Nurse, Receptionist             |
| Queue                                                                     | `/queue`                                                                   | Admin, Doctor, Nurse, Receptionist             |
| Documents                                                                 | `/documents`                                                               | Admin, Doctor, Nurse, Receptionist             |
| Doctor schedules                                                          | `/scheduling`                                                              | Admin, Doctor, Receptionist                    |
| Hand-offs                                                                 | `/integration/workflow`                                                    | All staff                                      |
| Messages                                                                  | `/messages`                                                                | All staff                                      |
| Discharge                                                                 | `/workflow/discharge`                                                      | Admin, Doctor, Nurse, Receptionist, Pharmacist |
| Consultations                                                             | `/consultations`                                                           | Admin, Doctor, Nurse                           |
| Telemedicine                                                              | `/telemedicine`                                                            | Admin, Doctor, Nurse                           |
| Medication administration                                                 | `/hospital/nurse/medications`                                              | Nurse                                          |
| Pharmacy                                                                  | `/pharmacy`                                                                | Admin, Pharmacist                              |
| Inventory                                                                 | `/inventory`                                                               | Admin, Pharmacist                              |
| Suppliers                                                                 | `/suppliers`                                                               | Admin, Pharmacist                              |
| Laboratory                                                                | `/laboratory`                                                              | Admin, Doctor, Nurse, Lab Technician           |
| Radiology                                                                 | `/radiology`                                                               | Admin, Doctor, Nurse, Lab Technician           |
| Billing                                                                   | `/billing`                                                                 | Admin, Receptionist                            |
| Reports                                                                   | `/reports`                                                                 | Admin                                          |
| Hospital settings, Staff management, System health, Audit log             | `/settings`, `/settings/staff`, `/settings/health`, `/settings/audit-logs` | Admin                                          |
| My appointments, My prescriptions, Lab results, Medical history, Messages | `/patient/…`                                                               | Patient                                        |

To open a page is not to work on it. A nurse can read lab orders but not change them, and only a doctor can order a test.

## Permissions

R is read, W is write. Other words are the name of the permission after the colon, for example `prescription:dispense`.

| Area           | Admin                | Doctor    | Nurse        | Receptionist         | Pharmacist              | Lab Technician              | Patient |
| -------------- | -------------------- | --------- | ------------ | -------------------- | ----------------------- | --------------------------- | ------- |
| `patient`      | R W delete           | R W       | R W          | R W                  | R                       | R                           |         |
| `appointment`  | R W delete, check_in | R W       | R W check_in | R W check_in         |                         |                             | R       |
| `queue`        | R W manage           | R         | R W manage   | R W manage           |                         |                             |         |
| `consultation` | R                    | R W start | R            |                      | R                       | R                           |         |
| `vitals`       |                      | R         | R W          |                      |                         |                             | R       |
| `prescription` |                      | R W       |              |                      | R W dispense            |                             | R       |
| `pharmacy`     | R W                  | R         | R            |                      | R W dispense, inventory |                             |         |
| `inventory`    | R W                  |           | R            |                      | R W manage              |                             |         |
| `lab`          | R                    | R W       | R            |                      |                         | R W process, upload_results | R       |
| `billing`      | R W process, invoice |           |              | R W process, invoice |                         |                             | R       |
| `telemedicine` |                      | R W       |              |                      |                         |                             |         |
| `reports`      | R generate           | R         |              |                      |                         |                             |         |
| `settings`     | R W                  | R         | R            | R                    | R                       | R                           |         |
| `staff`        | R W manage, invite   |           |              |                      |                         |                             |         |

Admin alone also has `hospital:settings`, `workflow:read`, `activity_logs:read`, `audit:logs`, `compliance:reports` and `system:maintenance`. Patient alone has `portal:access`. A patient reads only their own record.

## Asking in the code

```tsx
import { usePermissions } from '@/hooks/usePermissions';

const canTakePayment = usePermissions().can('billing:write');
```

- `can`, `canAny` and `canAll` answer for the role the person works as now. `actingRole` is that role.
- Outside React, import `can`, `decideRouteAccess` or `findRoutePolicy` from `@/modules/rbac`. Import nothing from deeper inside the module.
- In an edge function, `getAuthorizedActor(req, ['doctor'])` from `supabase/functions/_shared/authorize.ts` returns the caller or a finished refusal.
- In SQL, use the helper functions that exist, such as `user_belongs_to_hospital`. Do not read a role from the token. The functions are listed in [DATA_MODEL.md](product/DATA_MODEL.md#functions).

Older names such as `prescriptions:write` still work. `resolveCapability` in the module turns them into the names above.

## Changing who may do what

1. If it moves a border between roles, write an ADR first.
2. Change `ROLE_PERMISSIONS` in `src/types/rbac.ts`, or the row of the page in `routePolicy.ts`. The menu follows by itself.
3. Change the row level security in a file in `supabase/pending-migrations/`. The table rules by role are in [this note](../supabase/pending-migrations/20261105000004.README.md).
4. Change the roles in the edge function, if one is involved.
5. Correct this page and the guide of the role.
6. Run `npm run test:unit:all`. It includes the tests of the roles and the pages.

Giving a person a role is done on **Staff management**. See the [admin guide](workflows/admin.md).
