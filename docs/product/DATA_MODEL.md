# Data model

Written by `npm run docs:data-model` from `src/integrations/supabase/types.ts`. Do not edit it by hand.

The live database has 80 tables and 56 functions. The types are its best record: the SQL in
`supabase/migrations` cannot rebuild it (`supabase/baseline/REPLAY_FINDINGS_2026-11-05.md`).

## Rules

- **One hospital, one tenant.** Row-level security limits each row to the hospital that owns it. Every query also
  filters by `hospital_id` where the table has it.
- **Staff** are rows in `profiles`, with their roles in `user_roles`. A patient who signs in is linked by `patients.user_id`.
- **Code may only ask for what is listed here.** `tests/contract/live-schema.test.ts` fails when it asks for more.
- **Changes** go in `supabase/pending-migrations/` as SQL that can run twice. An operator applies it, then the types are
  generated again and this file with them.

## Tables

Each foreign key is a relationship to the table named in the last column.

### activity_logs

| Column        | Type   | Needed to insert | Foreign key      |
| ------------- | ------ | ---------------- | ---------------- |
| `action_type` | string | yes              |                  |
| `created_at`  | string |                  |                  |
| `details`     | Json   |                  |                  |
| `entity_id`   | string |                  |                  |
| `entity_type` | string |                  |                  |
| `hospital_id` | string |                  | hospitals.id     |
| `id`          | string |                  |                  |
| `ip_address`  | string |                  |                  |
| `new_values`  | Json   |                  |                  |
| `old_values`  | Json   |                  |                  |
| `severity`    | string |                  |                  |
| `user_agent`  | string |                  |                  |
| `user_id`     | string | yes              | profiles.user_id |

### appointment_no_shows

| Column                         | Type   | Needed to insert | Foreign key     |
| ------------------------------ | ------ | ---------------- | --------------- |
| `appointment_id`               | string | yes              | appointments.id |
| `flagged_at`                   | string |                  |                 |
| `flagged_by`                   | string | yes              | profiles.id     |
| `follow_up_notes`              | string |                  |                 |
| `follow_up_status`             | string |                  |                 |
| `hospital_id`                  | string | yes              | hospitals.id    |
| `id`                           | string |                  |                 |
| `patient_notification_channel` | string |                  |                 |
| `patient_notified_at`          | string |                  |                 |
| `reason_code`                  | string | yes              |                 |
| `updated_at`                   | string |                  |                 |

### appointment_recurrence_patterns

| Column            | Type   | Needed to insert | Foreign key     |
| ----------------- | ------ | ---------------- | --------------- |
| `appointment_id`  | string | yes              | appointments.id |
| `created_at`      | string |                  |                 |
| `created_by`      | string | yes              | profiles.id     |
| `end_date`        | string |                  |                 |
| `exceptions`      | Json   |                  |                 |
| `hospital_id`     | string | yes              | hospitals.id    |
| `id`              | string |                  |                 |
| `max_occurrences` | number |                  |                 |
| `pattern_type`    | string | yes              |                 |
| `recurrence_rule` | Json   |                  |                 |
| `start_date`      | string | yes              |                 |
| `updated_at`      | string |                  |                 |
| `updated_by`      | string |                  | profiles.id     |

### appointment_requests

| Column                   | Type   | Needed to insert | Foreign key     |
| ------------------------ | ------ | ---------------- | --------------- |
| `alternate_date`         | string |                  |                 |
| `alternate_time`         | string |                  |                 |
| `appointment_type`       | string | yes              |                 |
| `created_appointment_id` | string |                  | appointments.id |
| `created_at`             | string |                  |                 |
| `doctor_id`              | string |                  | profiles.id     |
| `hospital_id`            | string | yes              | hospitals.id    |
| `id`                     | string |                  |                 |
| `notes`                  | string |                  |                 |
| `patient_id`             | string | yes              | patients.id     |
| `preferred_date`         | string | yes              |                 |
| `preferred_time`         | string |                  |                 |
| `reason_for_visit`       | string |                  |                 |
| `reviewed_at`            | string |                  |                 |
| `reviewed_by`            | string |                  | profiles.id     |
| `matched_patient_id`     | string |                  |                 |
| `verification_tier`      | string |                  |                 |
| `status`                 | string |                  |                 |
| `updated_at`             | string |                  |                 |

### appointments

| Column                   | Type               | Needed to insert | Foreign key  |
| ------------------------ | ------------------ | ---------------- | ------------ |
| `appointment_date`       | string             |                  |              |
| `appointment_type`       | string             | yes              |              |
| `attended_at`            | string             |                  |              |
| `attended_by`            | string             |                  | profiles.id  |
| `cancellation_reason`    | string             |                  |              |
| `check_in_time`          | string             |                  |              |
| `created_at`             | string             |                  |              |
| `created_by`             | string             |                  | profiles.id  |
| `doctor_id`              | string             |                  | profiles.id  |
| `duration_minutes`       | number             |                  |              |
| `end_time`               | string             |                  |              |
| `follow_up_contact_sent` | boolean            |                  |              |
| `follow_up_required`     | boolean            |                  |              |
| `hospital_id`            | string             | yes              | hospitals.id |
| `id`                     | string             |                  |              |
| `no_show_flagged_at`     | string             |                  |              |
| `notes`                  | string             |                  |              |
| `patient_id`             | string             | yes              | patients.id  |
| `priority`               | priority_level     |                  |              |
| `queue_number`           | number             |                  |              |
| `reason_for_visit`       | string             |                  |              |
| `reminder_sent`          | boolean            |                  |              |
| `reminder_sent_at`       | string             |                  |              |
| `room_number`            | string             |                  |              |
| `scheduled_date`         | string             | yes              |              |
| `scheduled_time`         | string             | yes              |              |
| `start_time`             | string             |                  |              |
| `status`                 | appointment_status |                  |              |
| `updated_at`             | string             |                  |              |
| `waitlist_position`      | number             |                  |              |

### audit_logs

| Column          | Type   | Needed to insert | Foreign key  |
| --------------- | ------ | ---------------- | ------------ |
| `action`        | string |                  |              |
| `action_type`   | string |                  |              |
| `actor_id`      | string |                  |              |
| `changes`       | Json   |                  |              |
| `created_at`    | string |                  |              |
| `details`       | Json   |                  |              |
| `hospital_id`   | string | yes              | hospitals.id |
| `id`            | string |                  |              |
| `ip_address`    | string |                  |              |
| `performed_by`  | string |                  |              |
| `record_id`     | string |                  |              |
| `resource`      | string |                  |              |
| `resource_id`   | string |                  |              |
| `resource_type` | string |                  |              |
| `severity`      | string |                  |              |
| `table_name`    | string |                  |              |
| `timestamp`     | string |                  |              |
| `user_id`       | string |                  |              |

### break_glass_overrides

| Column                 | Type    | Needed to insert | Foreign key      |
| ---------------------- | ------- | ---------------- | ---------------- |
| `approved_by_role`     | string  | yes              |                  |
| `created_at`           | string  |                  |                  |
| `emergency_level`      | string  | yes              |                  |
| `escalated_to_admin`   | boolean |                  |                  |
| `escalation_timestamp` | string  |                  |                  |
| `expires_at`           | string  | yes              |                  |
| `hospital_id`          | string  | yes              | hospitals.id     |
| `id`                   | string  |                  |                  |
| `override_type`        | string  | yes              |                  |
| `patient_id`           | string  | yes              | patients.id      |
| `reason_hash`          | string  | yes              |                  |
| `reason_sanitized`     | string  | yes              |                  |
| `status`               | string  |                  |                  |
| `triggered_by_user_id` | string  | yes              | profiles.user_id |
| `updated_at`           | string  |                  |                  |

### consultations

| Column                       | Type                | Needed to insert | Foreign key     |
| ---------------------------- | ------------------- | ---------------- | --------------- |
| `appointment_id`             | string              |                  | appointments.id |
| `auto_save_data`             | Json                |                  |                 |
| `billing_notified`           | boolean             |                  |                 |
| `chief_complaint`            | string              |                  |                 |
| `clinical_notes`             | string              |                  |                 |
| `completed_at`               | string              |                  |                 |
| `created_at`                 | string              |                  |                 |
| `current_step`               | number              |                  |                 |
| `diagnoses`                  | Json                |                  |                 |
| `doctor_id`                  | string              | yes              | profiles.id     |
| `encryption_metadata`        | Json                |                  |                 |
| `final_diagnosis`            | string[]            |                  |                 |
| `follow_up_date`             | string              |                  |                 |
| `follow_up_notes`            | string              |                  |                 |
| `handoff_notes`              | string              |                  |                 |
| `history_of_present_illness` | string              |                  |                 |
| `hospital_id`                | string              | yes              | hospitals.id    |
| `id`                         | string              |                  |                 |
| `lab_notified`               | boolean             |                  |                 |
| `lab_orders`                 | Json                |                  |                 |
| `last_auto_save`             | string              |                  |                 |
| `nurse_id`                   | string              |                  | profiles.id     |
| `patient_id`                 | string              | yes              | patients.id     |
| `pharmacy_notified`          | boolean             |                  |                 |
| `physical_examination`       | Json                |                  |                 |
| `prescriptions`              | Json                |                  |                 |
| `provisional_diagnosis`      | string[]            |                  |                 |
| `referrals`                  | Json                |                  |                 |
| `started_at`                 | string              |                  |                 |
| `status`                     | consultation_status |                  |                 |
| `symptoms`                   | string[]            |                  |                 |
| `treatment_plan`             | string              |                  |                 |
| `updated_at`                 | string              |                  |                 |
| `vitals`                     | Json                |                  |                 |

### critical_value_notifications

| Column               | Type    | Needed to insert | Foreign key      |
| -------------------- | ------- | ---------------- | ---------------- |
| `acknowledged_at`    | string  |                  |                  |
| `acknowledged_by`    | string  |                  | profiles.id      |
| `created_at`         | string  |                  |                  |
| `critical_value`     | string  | yes              |                  |
| `escalated_at`       | string  |                  |                  |
| `escalation_level`   | number  |                  |                  |
| `hospital_id`        | string  |                  | hospitals.id     |
| `id`                 | string  |                  |                  |
| `lab_result_id`      | string  |                  | lab_results.id   |
| `loinc_code`         | string  |                  | loinc_codes.code |
| `notification_level` | number  |                  |                  |
| `notified_at`        | string  |                  |                  |
| `patient_id`         | string  |                  | patients.id      |
| `read_back_verified` | boolean |                  |                  |
| `resolution_notes`   | string  |                  |                  |

### departments

| Column               | Type    | Needed to insert | Foreign key  |
| -------------------- | ------- | ---------------- | ------------ |
| `code`               | string  |                  |              |
| `created_at`         | string  |                  |              |
| `description`        | string  |                  |              |
| `head_of_department` | string  |                  | profiles.id  |
| `hospital_id`        | string  | yes              | hospitals.id |
| `id`                 | string  |                  |              |
| `is_active`          | boolean |                  |              |
| `name`               | string  | yes              |              |
| `updated_at`         | string  |                  |              |

### discharge_workflow_tasks

| Column                  | Type   | Needed to insert | Foreign key            |
| ----------------------- | ------ | ---------------- | ---------------------- |
| `assigned_to`           | string |                  | profiles.id            |
| `completed_at`          | string |                  |                        |
| `completed_by`          | string |                  | profiles.id            |
| `created_at`            | string |                  |                        |
| `discharge_workflow_id` | string | yes              | discharge_workflows.id |
| `evidence_data`         | Json   |                  |                        |
| `hospital_id`           | string | yes              | hospitals.id           |
| `id`                    | string |                  |                        |
| `notes`                 | string |                  |                        |
| `status`                | string |                  |                        |
| `step_number`           | number | yes              |                        |
| `task_category`         | string | yes              |                        |
| `task_name`             | string | yes              |                        |
| `updated_at`            | string |                  |                        |

### discharge_workflows

| Column                         | Type   | Needed to insert | Foreign key  |
| ------------------------------ | ------ | ---------------- | ------------ |
| `admission_id`                 | string | yes              |              |
| `billing_clearance_at`         | string |                  |              |
| `billing_clearance_by`         | string |                  | profiles.id  |
| `cancellation_reason`          | string |                  |              |
| `checkout_details`             | Json   |                  |              |
| `clinical_notes`               | Json   |                  |              |
| `created_at`                   | string |                  |              |
| `current_step`                 | number |                  |              |
| `doctor_clearance_at`          | string |                  |              |
| `doctor_clearance_by`          | string |                  | profiles.id  |
| `financial_details`            | Json   |                  |              |
| `hospital_id`                  | string | yes              | hospitals.id |
| `id`                           | string |                  |              |
| `initiated_by`                 | string | yes              | profiles.id  |
| `last_action_at`               | string |                  |              |
| `last_action_by`               | string |                  | profiles.id  |
| `medication_reconciliation`    | Json   |                  |              |
| `metadata`                     | Json   |                  |              |
| `nurse_confirmed_at`           | string |                  |              |
| `nurse_confirmed_by`           | string |                  | profiles.id  |
| `patient_id`                   | string | yes              | patients.id  |
| `pharmacist_reconciliation_at` | string |                  |              |
| `pharmacist_reconciliation_by` | string |                  | profiles.id  |
| `receptionist_checkout_at`     | string |                  |              |
| `receptionist_checkout_by`     | string |                  | profiles.id  |
| `rejection_reason`             | string |                  |              |
| `status`                       | string |                  |              |
| `updated_at`                   | string |                  |              |

### doctor_availability

| Column                  | Type    | Needed to insert | Foreign key  |
| ----------------------- | ------- | ---------------- | ------------ |
| `created_at`            | string  |                  |              |
| `day_of_week`           | number  | yes              |              |
| `doctor_id`             | string  | yes              | profiles.id  |
| `end_time`              | string  | yes              |              |
| `hospital_id`           | string  | yes              | hospitals.id |
| `id`                    | string  |                  |              |
| `is_active`             | boolean |                  |              |
| `is_telemedicine`       | boolean |                  |              |
| `slot_duration_minutes` | number  |                  |              |
| `start_time`            | string  | yes              |              |
| `updated_at`            | string  |                  |              |

### documents

| Column            | Type     | Needed to insert | Foreign key      |
| ----------------- | -------- | ---------------- | ---------------- |
| `consultation_id` | string   |                  | consultations.id |
| `created_at`      | string   |                  |                  |
| `description`     | string   |                  |                  |
| `document_type`   | string   | yes              |                  |
| `file_name`       | string   | yes              |                  |
| `file_path`       | string   | yes              |                  |
| `file_size`       | number   |                  |                  |
| `hospital_id`     | string   | yes              | hospitals.id     |
| `id`              | string   |                  |                  |
| `is_confidential` | boolean  |                  |                  |
| `mime_type`       | string   |                  |                  |
| `patient_id`      | string   |                  | patients.id      |
| `tags`            | string[] |                  |                  |
| `title`           | string   | yes              |                  |
| `updated_at`      | string   |                  |                  |
| `uploaded_by`     | string   | yes              | profiles.id      |

### drug_interaction_cache

| Column               | Type   | Needed to insert | Foreign key  |
| -------------------- | ------ | ---------------- | ------------ |
| `checked_at`         | string |                  |              |
| `checked_by`         | string |                  | profiles.id  |
| `created_at`         | string |                  |              |
| `details`            | Json   |                  |              |
| `expires_at`         | string |                  |              |
| `hospital_id`        | string | yes              | hospitals.id |
| `id`                 | string |                  |              |
| `interactions_found` | number |                  |              |
| `new_drug_name`      | string | yes              |              |
| `new_drug_rxcui`     | string | yes              |              |
| `patient_id`         | string | yes              | patients.id  |
| `severity_max`       | string |                  |              |

### drug_interactions

| Column                         | Type     | Needed to insert | Foreign key  |
| ------------------------------ | -------- | ---------------- | ------------ |
| `age_ranges`                   | Json     |                  |              |
| `clinical_recommendation`      | string   |                  |              |
| `contraindicated_in_lactation` | boolean  |                  |              |
| `contraindicated_in_pregnancy` | boolean  |                  |              |
| `created_at`                   | string   |                  |              |
| `description`                  | string   | yes              |              |
| `drug1_name`                   | string   | yes              |              |
| `drug1_rxcui`                  | string   | yes              |              |
| `drug2_name`                   | string   | yes              |              |
| `drug2_rxcui`                  | string   | yes              |              |
| `evidence_level`               | string   |                  |              |
| `excludes_formulations`        | string[] |                  |              |
| `excludes_routes`              | string[] |                  |              |
| `external_id`                  | string   |                  |              |
| `hospital_id`                  | string   | yes              | hospitals.id |
| `id`                           | string   |                  |              |
| `mechanism`                    | string   |                  |              |
| `pregnancy_note`               | string   |                  |              |
| `severity`                     | string   |                  |              |
| `source`                       | string   |                  |              |
| `updated_at`                   | string   |                  |              |

### feature_flags

| Column        | Type    | Needed to insert | Foreign key  |
| ------------- | ------- | ---------------- | ------------ |
| `created_at`  | string  |                  |              |
| `enabled`     | boolean |                  |              |
| `flag_name`   | string  | yes              |              |
| `hospital_id` | string  | yes              | hospitals.id |
| `id`          | string  |                  |              |
| `metadata`    | Json    |                  |              |
| `updated_at`  | string  |                  |              |

### hospital_resources

| Column               | Type    | Needed to insert | Foreign key    |
| -------------------- | ------- | ---------------- | -------------- |
| `capacity`           | number  |                  |                |
| `code`               | string  |                  |                |
| `created_at`         | string  |                  |                |
| `current_patient_id` | string  |                  | patients.id    |
| `department_id`      | string  |                  | departments.id |
| `floor`              | string  |                  |                |
| `hospital_id`        | string  | yes              | hospitals.id   |
| `id`                 | string  |                  |                |
| `is_active`          | boolean |                  |                |
| `name`               | string  | yes              |                |
| `notes`              | string  |                  |                |
| `resource_type`      | string  | yes              |                |
| `status`             | string  |                  |                |
| `updated_at`         | string  |                  |                |
| `wing`               | string  |                  |                |

### hospitals

| Column           | Type   | Needed to insert | Foreign key |
| ---------------- | ------ | ---------------- | ----------- |
| `address`        | string |                  |             |
| `city`           | string |                  |             |
| `created_at`     | string |                  |             |
| `email`          | string |                  |             |
| `id`             | string |                  |             |
| `license_number` | string |                  |             |
| `logo_url`       | string |                  |             |
| `name`           | string | yes              |             |
| `phone`          | string |                  |             |
| `settings`       | Json   |                  |             |
| `state`          | string |                  |             |
| `updated_at`     | string |                  |             |
| `zip`            | string |                  |             |

### icd10_codes

| Column              | Type    | Needed to insert | Foreign key |
| ------------------- | ------- | ---------------- | ----------- |
| `category`          | string  |                  |             |
| `chapter`           | string  |                  |             |
| `code`              | string  | yes              |             |
| `created_at`        | string  |                  |             |
| `id`                | string  |                  |             |
| `is_billable`       | boolean |                  |             |
| `long_description`  | string  |                  |             |
| `short_description` | string  | yes              |             |

### insurance_claims

| Column                   | Type     | Needed to insert | Foreign key  |
| ------------------------ | -------- | ---------------- | ------------ |
| `approved_amount`        | number   |                  |              |
| `claim_amount`           | number   |                  |              |
| `claim_number`           | string   | yes              |              |
| `created_at`             | string   |                  |              |
| `denial_reason`          | string   |                  |              |
| `diagnosis_codes`        | string[] |                  |              |
| `group_number`           | string   |                  |              |
| `hospital_id`            | string   | yes              | hospitals.id |
| `id`                     | string   |                  |              |
| `insurance_provider`     | string   | yes              |              |
| `invoice_id`             | string   |                  | invoices.id  |
| `notes`                  | string   |                  |              |
| `paid_amount`            | number   |                  |              |
| `paid_at`                | string   |                  |              |
| `patient_id`             | string   | yes              | patients.id  |
| `patient_responsibility` | number   |                  |              |
| `policy_number`          | string   |                  |              |
| `procedure_codes`        | string[] |                  |              |
| `reviewed_at`            | string   |                  |              |
| `status`                 | string   |                  |              |
| `submitted_at`           | string   |                  |              |
| `updated_at`             | string   |                  |              |

### invoice_items

| Column        | Type   | Needed to insert | Foreign key |
| ------------- | ------ | ---------------- | ----------- |
| `created_at`  | string |                  |             |
| `description` | string | yes              |             |
| `id`          | string |                  |             |
| `invoice_id`  | string | yes              | invoices.id |
| `item_type`   | string |                  |             |
| `quantity`    | number |                  |             |
| `total`       | number | yes              |             |
| `unit_price`  | number | yes              |             |

### invoices

| Column            | Type   | Needed to insert | Foreign key      |
| ----------------- | ------ | ---------------- | ---------------- |
| `appointment_id`  | string |                  | appointments.id  |
| `consultation_id` | string |                  | consultations.id |
| `created_at`      | string |                  |                  |
| `created_by`      | string |                  | profiles.id      |
| `discount`        | number |                  |                  |
| `due_date`        | string |                  |                  |
| `hospital_id`     | string | yes              | hospitals.id     |
| `id`              | string |                  |                  |
| `invoice_number`  | string | yes              |                  |
| `notes`           | string |                  |                  |
| `paid_amount`     | number |                  |                  |
| `patient_id`      | string | yes              | patients.id      |
| `status`          | string |                  |                  |
| `subtotal`        | number |                  |                  |
| `tax`             | number |                  |                  |
| `total`           | number |                  |                  |
| `updated_at`      | string |                  |                  |

### lab_alert_escalations

| Column             | Type   | Needed to insert | Foreign key            |
| ------------------ | ------ | ---------------- | ---------------------- |
| `alert_id`         | string | yes              | lab_critical_alerts.id |
| `attempt_count`    | number |                  |                        |
| `created_at`       | string |                  |                        |
| `delivery_log`     | Json   |                  |                        |
| `dispatched_at`    | string |                  |                        |
| `error_message`    | string |                  |                        |
| `escalation_level` | string | yes              |                        |
| `hospital_id`      | string | yes              | hospitals.id           |
| `id`               | string |                  |                        |
| `last_attempt_at`  | string |                  |                        |
| `scheduled_for`    | string | yes              |                        |
| `status`           | string |                  |                        |
| `target_user_id`   | string |                  | profiles.id            |
| `updated_at`       | string |                  |                        |

### lab_critical_acknowledgements

| Column                 | Type   | Needed to insert | Foreign key   |
| ---------------------- | ------ | ---------------- | ------------- |
| `ack_deadline`         | string |                  |               |
| `acknowledged_at`      | string |                  |               |
| `acknowledged_by`      | string |                  | profiles.id   |
| `acknowledgement_note` | string |                  |               |
| `alert_sent_at`        | string |                  |               |
| `created_at`           | string |                  |               |
| `critical_values`      | Json   |                  |               |
| `escalated_at`         | string |                  |               |
| `escalated_to`         | string |                  | profiles.id   |
| `escalation_level`     | number |                  |               |
| `escalation_reason`    | string |                  |               |
| `hospital_id`          | string | yes              | hospitals.id  |
| `id`                   | string |                  |               |
| `lab_order_id`         | string | yes              | lab_orders.id |
| `notified_physician`   | string | yes              | profiles.id   |
| `patient_id`           | string | yes              | patients.id   |
| `status`               | string |                  |               |
| `updated_at`           | string |                  |               |

### lab_critical_alert_events

| Column             | Type   | Needed to insert | Foreign key |
| ------------------ | ------ | ---------------- | ----------- |
| `actor_profile_id` | string |                  |             |
| `actor_user_id`    | string |                  |             |
| `alert_id`         | string | yes              |             |
| `created_at`       | string |                  |             |
| `details`          | Json   |                  |             |
| `escalation_id`    | string |                  |             |
| `escalation_level` | string |                  |             |
| `event_type`       | string | yes              |             |
| `from_status`      | string |                  |             |
| `hospital_id`      | string | yes              |             |
| `id`               | number |                  |             |
| `to_status`        | string |                  |             |

### lab_critical_alerts

| Column                    | Type    | Needed to insert | Foreign key            |
| ------------------------- | ------- | ---------------- | ---------------------- |
| `acknowledged_at`         | string  |                  |                        |
| `acknowledged_by`         | string  |                  | profiles.id            |
| `acknowledgment_channel`  | string  |                  |                        |
| `acknowledgment_details`  | Json    |                  |                        |
| `acknowledgment_notes`    | string  |                  |                        |
| `created_at`              | string  |                  |                        |
| `created_by`              | string  |                  | profiles.id            |
| `critical_range_id`       | string  |                  | lab_critical_ranges.id |
| `er_acknowledged_at`      | string  |                  |                        |
| `er_action_notes`         | string  |                  |                        |
| `er_action_taken`         | boolean |                  |                        |
| `er_notified_at`          | string  |                  |                        |
| `hospital_id`             | string  | yes              | hospitals.id           |
| `id`                      | string  |                  |                        |
| `is_resolved`             | boolean |                  |                        |
| `lab_order_id`            | string  |                  | lab_orders.id          |
| `lab_result_id`           | string  |                  | lab_results.id         |
| `metadata`                | Json    |                  |                        |
| `on_call_acknowledged_at` | string  |                  |                        |
| `on_call_action_notes`    | string  |                  |                        |
| `on_call_action_taken`    | boolean |                  |                        |
| `on_call_id`              | string  |                  | profiles.id            |
| `on_call_notified_at`     | string  |                  |                        |
| `patient_id`              | string  | yes              | patients.id            |
| `primary_acknowledged_at` | string  |                  |                        |
| `primary_action_notes`    | string  |                  |                        |
| `primary_action_taken`    | boolean |                  |                        |
| `primary_doctor_id`       | string  |                  | profiles.id            |
| `primary_notified_at`     | string  |                  |                        |
| `resolution_notes`        | string  |                  |                        |
| `resolved_at`             | string  |                  |                        |
| `resolved_by`             | string  |                  | profiles.id            |
| `result_text`             | string  |                  |                        |
| `result_value`            | number  |                  |                        |
| `severity`                | string  |                  |                        |
| `test_code`               | string  | yes              |                        |
| `test_name`               | string  | yes              |                        |
| `unit`                    | string  |                  |                        |
| `updated_at`              | string  |                  |                        |

### lab_critical_escalation_log

| Column             | Type   | Needed to insert | Foreign key                      |
| ------------------ | ------ | ---------------- | -------------------------------- |
| `ack_id`           | string | yes              | lab_critical_acknowledgements.id |
| `created_at`       | string |                  |                                  |
| `escalation_level` | number | yes              |                                  |
| `hospital_id`      | string | yes              | hospitals.id                     |
| `id`               | string |                  |                                  |
| `notification_id`  | string |                  |                                  |
| `notified_to`      | string | yes              | profiles.id                      |
| `reason`           | string |                  |                                  |

### lab_critical_ranges

| Column            | Type    | Needed to insert | Foreign key  |
| ----------------- | ------- | ---------------- | ------------ |
| `age_group`       | string  |                  |              |
| `created_at`      | string  |                  |              |
| `created_by`      | string  | yes              | profiles.id  |
| `critical_high`   | number  |                  |              |
| `critical_low`    | number  |                  |              |
| `gender`          | string  |                  |              |
| `hospital_id`     | string  | yes              | hospitals.id |
| `id`              | string  |                  |              |
| `is_active`       | boolean |                  |              |
| `notes`           | string  |                  |              |
| `test_code`       | string  | yes              |              |
| `test_name`       | string  | yes              |              |
| `unit_of_measure` | string  |                  |              |
| `updated_at`      | string  |                  |              |
| `warning_high`    | number  |                  |              |
| `warning_low`     | number  |                  |              |

### lab_interpretation_rules

| Column                | Type    | Needed to insert | Foreign key      |
| --------------------- | ------- | ---------------- | ---------------- |
| `auto_flag`           | boolean |                  |                  |
| `condition_criteria`  | Json    | yes              |                  |
| `condition_type`      | string  | yes              |                  |
| `created_at`          | string  |                  |                  |
| `id`                  | string  |                  |                  |
| `interpretation_text` | string  | yes              |                  |
| `loinc_code`          | string  |                  | loinc_codes.code |
| `severity_level`      | string  |                  |                  |

### lab_orders

| Column                  | Type           | Needed to insert | Foreign key      |
| ----------------------- | -------------- | ---------------- | ---------------- |
| `collected_at`          | string         |                  |                  |
| `collected_by`          | string         |                  |                  |
| `collection_notes`      | string         |                  |                  |
| `completed_at`          | string         |                  |                  |
| `consultation_id`       | string         |                  | consultations.id |
| `created_at`            | string         |                  |                  |
| `critical_notified`     | boolean        |                  |                  |
| `critical_notified_at`  | string         |                  |                  |
| `hospital_id`           | string         | yes              | hospitals.id     |
| `id`                    | string         |                  |                  |
| `is_critical`           | boolean        |                  |                  |
| `loinc_code`            | string         |                  | loinc_codes.code |
| `normal_range`          | string         |                  |                  |
| `ordered_at`            | string         |                  |                  |
| `ordered_by`            | string         | yes              |                  |
| `patient_id`            | string         | yes              | patients.id      |
| `priority`              | priority_level |                  |                  |
| `processed_by`          | string         |                  |                  |
| `result_notes`          | string         |                  |                  |
| `results`               | Json           |                  |                  |
| `sample_type`           | string         |                  |                  |
| `specimen_collected_at` | string         |                  |                  |
| `specimen_type`         | string         |                  |                  |
| `status`                | string         |                  |                  |
| `test_category`         | string         |                  |                  |
| `test_code`             | string         |                  |                  |
| `test_name`             | string         | yes              |                  |
| `updated_at`            | string         |                  |                  |

### lab_qc_results

| Column             | Type    | Needed to insert | Foreign key      |
| ------------------ | ------- | ---------------- | ---------------- |
| `actual_value`     | number  |                  |                  |
| `created_at`       | string  |                  |                  |
| `expected_value`   | number  |                  |                  |
| `hospital_id`      | string  |                  | hospitals.id     |
| `id`               | string  |                  |                  |
| `instrument_id`    | string  |                  |                  |
| `loinc_code`       | string  |                  | loinc_codes.code |
| `lot_number`       | string  |                  |                  |
| `qc_level`         | string  | yes              |                  |
| `run_date`         | string  | yes              |                  |
| `technician_id`    | string  |                  | profiles.id      |
| `variance_percent` | number  |                  |                  |
| `within_limits`    | boolean |                  |                  |

### lab_result_notifications

| Column                      | Type    | Needed to insert | Foreign key    |
| --------------------------- | ------- | ---------------- | -------------- |
| `acknowledged_at`           | string  |                  |                |
| `acknowledged_by`           | string  |                  | profiles.id    |
| `acted_upon_at`             | string  |                  |                |
| `action_notes`              | string  |                  |                |
| `consent_logged`            | boolean |                  |                |
| `consent_logged_at`         | string  |                  |                |
| `created_at`                | string  |                  |                |
| `hospital_id`               | string  | yes              | hospitals.id   |
| `id`                        | string  |                  |                |
| `is_critical`               | boolean |                  |                |
| `lab_result_id`             | string  | yes              | lab_results.id |
| `metadata`                  | Json    |                  |                |
| `notification_method`       | string  |                  |                |
| `notified_at`               | string  |                  |                |
| `ordering_doctor_id`        | string  | yes              | profiles.id    |
| `patient_id`                | string  | yes              | patients.id    |
| `requires_immediate_action` | boolean |                  |                |
| `status`                    | string  |                  |                |
| `updated_at`                | string  |                  |                |

### lab_results

| Column            | Type    | Needed to insert | Foreign key      |
| ----------------- | ------- | ---------------- | ---------------- |
| `abnormal_flag`   | string  |                  |                  |
| `created_at`      | string  |                  |                  |
| `critical_flag`   | boolean |                  |                  |
| `hospital_id`     | string  |                  | hospitals.id     |
| `id`              | string  |                  |                  |
| `interpretation`  | string  |                  |                  |
| `lab_order_id`    | string  |                  | lab_orders.id    |
| `lab_result`      | string  |                  |                  |
| `loinc_code`      | string  |                  | loinc_codes.code |
| `performed_at`    | string  |                  |                  |
| `reference_range` | string  |                  |                  |
| `result_numeric`  | number  |                  |                  |
| `result_status`   | string  |                  |                  |
| `result_unit`     | string  |                  |                  |
| `result_value`    | string  | yes              |                  |
| `verified_at`     | string  |                  |                  |
| `verified_by`     | string  |                  | profiles.id      |

### lab_trends

| Column               | Type   | Needed to insert | Foreign key      |
| -------------------- | ------ | ---------------- | ---------------- |
| `calculated_at`      | string |                  |                  |
| `created_at`         | string |                  |                  |
| `hospital_id`        | string |                  | hospitals.id     |
| `id`                 | string |                  |                  |
| `loinc_code`         | string |                  | loinc_codes.code |
| `patient_id`         | string |                  | patients.id      |
| `trend_data`         | Json   |                  |                  |
| `trend_direction`    | string |                  |                  |
| `trend_period`       | string | yes              |                  |
| `trend_significance` | string |                  |                  |

### loinc_codes

| Column            | Type   | Needed to insert | Foreign key |
| ----------------- | ------ | ---------------- | ----------- |
| `class`           | string |                  |             |
| `code`            | string | yes              |             |
| `component`       | string | yes              |             |
| `created_at`      | string |                  |             |
| `critical_values` | Json   |                  |             |
| `method_type`     | string |                  |             |
| `property`        | string |                  |             |
| `reference_range` | Json   |                  |             |
| `scale_type`      | string |                  |             |
| `specimen_type`   | string |                  |             |
| `system_type`     | string |                  |             |
| `time_aspect`     | string |                  |             |
| `units`           | string |                  |             |

### medical_records

| Column            | Type    | Needed to insert | Foreign key      |
| ----------------- | ------- | ---------------- | ---------------- |
| `consultation_id` | string  |                  | consultations.id |
| `created_at`      | string  |                  |                  |
| `data`            | Json    |                  |                  |
| `description`     | string  |                  |                  |
| `hospital_id`     | string  | yes              | hospitals.id     |
| `id`              | string  |                  |                  |
| `is_confidential` | boolean |                  |                  |
| `onset_date`      | string  |                  |                  |
| `patient_id`      | string  | yes              | patients.id      |
| `record_type`     | string  | yes              |                  |
| `recorded_by`     | string  |                  | profiles.id      |
| `resolution_date` | string  |                  |                  |
| `severity`        | string  |                  |                  |
| `source`          | string  |                  |                  |
| `status`          | string  |                  |                  |
| `title`           | string  | yes              |                  |
| `updated_at`      | string  |                  |                  |
| `verified_at`     | string  |                  |                  |
| `verified_by`     | string  |                  | profiles.id      |

### medication_administrations

| Column                 | Type   | Needed to insert | Foreign key           |
| ---------------------- | ------ | ---------------- | --------------------- |
| `administered_at`      | string |                  |                       |
| `administered_by`      | string | yes              | profiles.id           |
| `created_at`           | string |                  |                       |
| `dosage`               | string | yes              |                       |
| `hospital_id`          | string | yes              | hospitals.id          |
| `id`                   | string |                  |                       |
| `medication_name`      | string | yes              |                       |
| `notes`                | string |                  |                       |
| `patient_id`           | string | yes              | patients.id           |
| `prescription_id`      | string |                  | prescriptions.id      |
| `prescription_item_id` | string |                  | prescription_items.id |
| `route`                | string |                  |                       |
| `scheduled_time`       | string |                  |                       |
| `status`               | string |                  |                       |
| `witness_id`           | string |                  | profiles.id           |

### medication_reconciliation_audit

| Column                   | Type   | Needed to insert | Foreign key                            |
| ------------------------ | ------ | ---------------- | -------------------------------------- |
| `action`                 | string | yes              |                                        |
| `actor_id`               | string | yes              | profiles.id                            |
| `actor_role`             | string | yes              |                                        |
| `created_at`             | string |                  |                                        |
| `discrepancies_resolved` | number |                  |                                        |
| `from_status`            | string |                  |                                        |
| `hospital_id`            | string | yes              | hospitals.id                           |
| `id`                     | string |                  |                                        |
| `notes`                  | string |                  |                                        |
| `to_status`              | string |                  |                                        |
| `workflow_id`            | string | yes              | medication_reconciliation_workflows.id |

### medication_reconciliation_workflows

| Column                   | Type   | Needed to insert | Foreign key  |
| ------------------------ | ------ | ---------------- | ------------ |
| `active_orders`          | Json   |                  |              |
| `admission_type`         | string |                  |              |
| `created_at`             | string |                  |              |
| `current_step`           | number |                  |              |
| `discrepancies`          | Json   |                  |              |
| `doctor_reviewed_at`     | string |                  |              |
| `doctor_reviewed_by`     | string |                  | profiles.id  |
| `home_medications`       | Json   |                  |              |
| `hospital_id`            | string | yes              | hospitals.id |
| `id`                     | string |                  |              |
| `initiated_by`           | string | yes              | profiles.id  |
| `interactions_found`     | Json   |                  |              |
| `metadata`               | Json   |                  |              |
| `notes`                  | string |                  |              |
| `nurse_reconciled_at`    | string |                  |              |
| `nurse_reconciled_by`    | string |                  | profiles.id  |
| `patient_id`             | string | yes              | patients.id  |
| `pharmacist_reviewed_at` | string |                  |              |
| `pharmacist_reviewed_by` | string |                  | profiles.id  |
| `reconciled_list`        | Json   |                  |              |
| `status`                 | string |                  |              |
| `updated_at`             | string |                  |              |

### medications

| Column          | Type    | Needed to insert | Foreign key  |
| --------------- | ------- | ---------------- | ------------ |
| `batch_number`  | string  |                  |              |
| `category`      | string  |                  |              |
| `created_at`    | string  |                  |              |
| `current_stock` | number  |                  |              |
| `expiry_date`   | string  |                  |              |
| `form`          | string  |                  |              |
| `generic_name`  | string  |                  |              |
| `hospital_id`   | string  | yes              | hospitals.id |
| `id`            | string  |                  |              |
| `is_active`     | boolean |                  |              |
| `manufacturer`  | string  |                  |              |
| `minimum_stock` | number  |                  |              |
| `name`          | string  | yes              |              |
| `strength`      | string  |                  |              |
| `unit`          | string  |                  |              |
| `unit_price`    | number  |                  |              |
| `updated_at`    | string  |                  |              |

### messages

| Column              | Type    | Needed to insert | Foreign key  |
| ------------------- | ------- | ---------------- | ------------ |
| `content`           | string  | yes              |              |
| `created_at`        | string  |                  |              |
| `hospital_id`       | string  | yes              | hospitals.id |
| `id`                | string  |                  |              |
| `is_read`           | boolean |                  |              |
| `parent_message_id` | string  |                  | messages.id  |
| `patient_id`        | string  |                  | patients.id  |
| `read_at`           | string  |                  |              |
| `recipient_id`      | string  | yes              |              |
| `sender_id`         | string  | yes              |              |
| `subject`           | string  |                  |              |
| `updated_at`        | string  |                  |              |

### mfa_backup_code_attempts

| Column         | Type    | Needed to insert | Foreign key |
| -------------- | ------- | ---------------- | ----------- |
| `attempted_at` | string  |                  |             |
| `id`           | number  |                  |             |
| `succeeded`    | boolean | yes              |             |
| `user_id`      | string  | yes              |             |

### mfa_backup_codes

| Column         | Type   | Needed to insert | Foreign key |
| -------------- | ------ | ---------------- | ----------- |
| `batch_id`     | string | yes              |             |
| `code_hash`    | string | yes              |             |
| `created_at`   | string |                  |             |
| `hash_version` | string |                  |             |
| `id`           | string |                  |             |
| `pepper_id`    | string | yes              |             |
| `salt`         | string | yes              |             |
| `used_at`      | string |                  |             |
| `user_id`      | string | yes              |             |

### notifications

| Column         | Type    | Needed to insert | Foreign key      |
| -------------- | ------- | ---------------- | ---------------- |
| `action_url`   | string  |                  |                  |
| `category`     | string  |                  |                  |
| `created_at`   | string  |                  |                  |
| `expires_at`   | string  |                  |                  |
| `hospital_id`  | string  | yes              | hospitals.id     |
| `id`           | string  |                  |                  |
| `is_read`      | boolean |                  |                  |
| `message`      | string  | yes              |                  |
| `metadata`     | Json    |                  |                  |
| `priority`     | string  |                  |                  |
| `read_at`      | string  |                  |                  |
| `recipient_id` | string  | yes              | profiles.user_id |
| `sender_id`    | string  |                  | profiles.user_id |
| `title`        | string  | yes              |                  |
| `type`         | string  | yes              |                  |

### on_call_schedule

| Column        | Type    | Needed to insert | Foreign key  |
| ------------- | ------- | ---------------- | ------------ |
| `created_at`  | string  |                  |              |
| `created_by`  | string  |                  | profiles.id  |
| `ends_at`     | string  | yes              |              |
| `hospital_id` | string  | yes              | hospitals.id |
| `id`          | string  |                  |              |
| `is_active`   | boolean |                  |              |
| `notes`       | string  |                  |              |
| `profile_id`  | string  | yes              | profiles.id  |
| `specialty`   | string  |                  |              |
| `starts_at`   | string  | yes              |              |
| `tier`        | string  | yes              |              |
| `updated_at`  | string  |                  |              |

### patient_claim_attempts

| Column         | Type    | Needed to insert | Foreign key |
| -------------- | ------- | ---------------- | ----------- |
| `attempted_at` | string  |                  |             |
| `client_key`   | string  | yes              |             |
| `hospital_id`  | string  |                  |             |
| `id`           | number  |                  |             |
| `record_key`   | string  | yes              |             |
| `succeeded`    | boolean | yes              |             |

### patient_consents

| Column                    | Type    | Needed to insert | Foreign key  |
| ------------------------- | ------- | ---------------- | ------------ |
| `consent_date`            | string  |                  |              |
| `created_at`              | string  |                  |              |
| `data_processing_consent` | boolean |                  |              |
| `data_sharing_consent`    | boolean |                  |              |
| `hospital_id`             | string  | yes              | hospitals.id |
| `id`                      | string  |                  |              |
| `patient_id`              | string  | yes              | patients.id  |
| `telemedicine_consent`    | boolean |                  |              |
| `treatment_consent`       | boolean |                  |              |
| `updated_at`              | string  |                  |              |

### patient_prep_checklists

| Column                     | Type    | Needed to insert | Foreign key      |
| -------------------------- | ------- | ---------------- | ---------------- |
| `allergies_verified`       | boolean |                  |                  |
| `appointment_id`           | string  |                  | appointments.id  |
| `chief_complaint_recorded` | boolean |                  |                  |
| `completed_at`             | string  |                  |                  |
| `consent_obtained`         | boolean |                  |                  |
| `created_at`               | string  |                  |                  |
| `hospital_id`              | string  | yes              | hospitals.id     |
| `id`                       | string  |                  |                  |
| `medications_reviewed`     | boolean |                  |                  |
| `notes`                    | string  |                  |                  |
| `nurse_id`                 | string  |                  | profiles.id      |
| `patient_id`               | string  | yes              | patients.id      |
| `queue_entry_id`           | string  |                  | patient_queue.id |
| `ready_for_doctor`         | boolean |                  |                  |
| `updated_at`               | string  |                  |                  |
| `vitals_completed`         | boolean |                  |                  |

### patient_queue

| Column               | Type           | Needed to insert | Foreign key     |
| -------------------- | -------------- | ---------------- | --------------- |
| `appointment_id`     | string         |                  | appointments.id |
| `assigned_to`        | string         |                  | profiles.id     |
| `called_time`        | string         |                  |                 |
| `check_in_time`      | string         |                  |                 |
| `created_at`         | string         |                  |                 |
| `department`         | string         |                  |                 |
| `hospital_id`        | string         | yes              | hospitals.id    |
| `id`                 | string         |                  |                 |
| `notes`              | string         |                  |                 |
| `patient_id`         | string         | yes              | patients.id     |
| `priority`           | priority_level |                  |                 |
| `queue_number`       | number         | yes              |                 |
| `service_end_time`   | string         |                  |                 |
| `service_start_time` | string         |                  |                 |
| `status`             | string         |                  |                 |

### patients

| Column                           | Type        | Needed to insert | Foreign key  |
| -------------------------------- | ----------- | ---------------- | ------------ |
| `address`                        | string      |                  |              |
| `allergies`                      | string[]    |                  |              |
| `blood_type`                     | string      |                  |              |
| `chronic_conditions`             | string[]    |                  |              |
| `city`                           | string      |                  |              |
| `created_at`                     | string      |                  |              |
| `current_medications`            | Json        |                  |              |
| `date_of_birth`                  | string      | yes              |              |
| `email`                          | string      |                  |              |
| `emergency_contact_name`         | string      |                  |              |
| `emergency_contact_phone`        | string      |                  |              |
| `emergency_contact_relationship` | string      |                  |              |
| `first_name`                     | string      | yes              |              |
| `gender`                         | gender_type | yes              |              |
| `hospital_id`                    | string      | yes              | hospitals.id |
| `id`                             | string      |                  |              |
| `insurance_group_number`         | string      |                  |              |
| `insurance_policy_number`        | string      |                  |              |
| `insurance_provider`             | string      |                  |              |
| `is_active`                      | boolean     |                  |              |
| `last_name`                      | string      | yes              |              |
| `mrn`                            | string      | yes              |              |
| `notes`                          | string      |                  |              |
| `phone`                          | string      |                  |              |
| `state`                          | string      |                  |              |
| `updated_at`                     | string      |                  |              |
| `user_id`                        | string      |                  |              |
| `zip`                            | string      |                  |              |

### payment_plans

| Column                  | Type   | Needed to insert | Foreign key  |
| ----------------------- | ------ | ---------------- | ------------ |
| `created_at`            | string |                  |              |
| `created_by`            | string |                  | profiles.id  |
| `down_payment`          | number |                  |              |
| `hospital_id`           | string | yes              | hospitals.id |
| `id`                    | string |                  |              |
| `installment_amount`    | number | yes              |              |
| `installment_frequency` | string |                  |              |
| `invoice_id`            | string |                  | invoices.id  |
| `next_due_date`         | string |                  |              |
| `notes`                 | string |                  |              |
| `paid_installments`     | number |                  |              |
| `patient_id`            | string | yes              | patients.id  |
| `remaining_balance`     | number | yes              |              |
| `status`                | string |                  |              |
| `total_amount`          | number | yes              |              |
| `total_installments`    | number | yes              |              |
| `updated_at`            | string |                  |              |

### payments

| Column             | Type   | Needed to insert | Foreign key  |
| ------------------ | ------ | ---------------- | ------------ |
| `amount`           | number | yes              |              |
| `created_at`       | string |                  |              |
| `hospital_id`      | string | yes              | hospitals.id |
| `id`               | string |                  |              |
| `invoice_id`       | string | yes              | invoices.id  |
| `notes`            | string |                  |              |
| `payment_date`     | string |                  |              |
| `payment_method`   | string |                  |              |
| `received_by`      | string |                  | profiles.id  |
| `reference_number` | string |                  |              |

### prescription_approval_workflows

| Column                | Type     | Needed to insert | Foreign key      |
| --------------------- | -------- | ---------------- | ---------------- |
| `approved_at`         | string   |                  |                  |
| `approved_by`         | string   |                  | profiles.id      |
| `clarification_notes` | string   |                  |                  |
| `created_at`          | string   |                  |                  |
| `current_step`        | number   |                  |                  |
| `dur_check_passed`    | boolean  |                  |                  |
| `dur_warnings`        | string[] |                  |                  |
| `hospital_id`         | string   | yes              | hospitals.id     |
| `id`                  | string   |                  |                  |
| `initiated_by`        | string   | yes              | profiles.id      |
| `metadata`            | Json     |                  |                  |
| `patient_id`          | string   | yes              | patients.id      |
| `prescription_id`     | string   | yes              | prescriptions.id |
| `rejected_at`         | string   |                  |                  |
| `rejection_reason`    | string   |                  |                  |
| `status`              | string   |                  |                  |
| `updated_at`          | string   |                  |                  |

### prescription_dur_reviews

| Column                      | Type     | Needed to insert | Foreign key      |
| --------------------------- | -------- | ---------------- | ---------------- |
| `age_appropriate`           | boolean  |                  |                  |
| `age_checked`               | boolean  |                  |                  |
| `age_note`                  | string   |                  |                  |
| `allergy_checked`           | boolean  |                  |                  |
| `allergy_conflicts`         | string[] |                  |                  |
| `created_at`                | string   |                  |                  |
| `ddi_checked`               | boolean  |                  |                  |
| `ddi_details`               | Json     |                  |                  |
| `ddi_severity`              | string   |                  |                  |
| `doctor_approval_at`        | string   |                  |                  |
| `doctor_approval_note`      | string   |                  |                  |
| `doctor_approval_status`    | string   |                  |                  |
| `doctor_approved_by`        | string   |                  | profiles.id      |
| `hepatic_checked`           | boolean  |                  |                  |
| `hepatic_dosage_ok`         | boolean  |                  |                  |
| `hepatic_note`              | string   |                  |                  |
| `hospital_id`               | string   | yes              | hospitals.id     |
| `id`                        | string   |                  |                  |
| `patient_child_pugh_score`  | string   |                  |                  |
| `patient_egfr`              | number   |                  |                  |
| `patient_id`                | string   | yes              | patients.id      |
| `pharmacist_notes`          | string   |                  |                  |
| `pharmacist_recommendation` | string   |                  |                  |
| `pregnancy_checked`         | boolean  |                  |                  |
| `pregnancy_note`            | string   |                  |                  |
| `pregnancy_safe`            | boolean  |                  |                  |
| `prescription_id`           | string   | yes              | prescriptions.id |
| `renal_checked`             | boolean  |                  |                  |
| `renal_dosage_ok`           | boolean  |                  |                  |
| `renal_note`                | string   |                  |                  |
| `requires_doctor_approval`  | boolean  |                  |                  |
| `reviewed_at`               | string   |                  |                  |
| `reviewed_by`               | string   | yes              | profiles.id      |
| `status`                    | string   |                  |                  |
| `updated_at`                | string   |                  |                  |

### prescription_items

| Column            | Type    | Needed to insert | Foreign key      |
| ----------------- | ------- | ---------------- | ---------------- |
| `created_at`      | string  |                  |                  |
| `dosage`          | string  | yes              |                  |
| `duration`        | string  | yes              |                  |
| `frequency`       | string  | yes              |                  |
| `hospital_id`     | string  | yes              | hospitals.id     |
| `id`              | string  |                  |                  |
| `instructions`    | string  |                  |                  |
| `is_dispensed`    | boolean |                  |                  |
| `medication_id`   | string  |                  | medications.id   |
| `medication_name` | string  | yes              |                  |
| `prescription_id` | string  | yes              | prescriptions.id |
| `quantity`        | number  |                  |                  |

### prescription_refill_requests

| Column            | Type   | Needed to insert | Foreign key      |
| ----------------- | ------ | ---------------- | ---------------- |
| `created_at`      | string |                  |                  |
| `hospital_id`     | string | yes              | hospitals.id     |
| `id`              | string |                  |                  |
| `notes`           | string |                  |                  |
| `patient_id`      | string | yes              | patients.id      |
| `prescription_id` | string | yes              | prescriptions.id |
| `reason`          | string |                  |                  |
| `requested_at`    | string |                  |                  |
| `reviewed_at`     | string |                  |                  |
| `reviewed_by`     | string |                  | profiles.id      |
| `status`          | string |                  |                  |
| `updated_at`      | string |                  |                  |

### prescriptions

| Column                  | Type    | Needed to insert | Foreign key      |
| ----------------------- | ------- | ---------------- | ---------------- |
| `allergy_alerts`        | Json    |                  |                  |
| `consultation_id`       | string  |                  | consultations.id |
| `created_at`            | string  |                  |                  |
| `dispensed_at`          | string  |                  |                  |
| `dispensed_by`          | string  |                  | profiles.id      |
| `drug_interactions`     | Json    |                  |                  |
| `encryption_metadata`   | Json    |                  |                  |
| `hospital_id`           | string  | yes              | hospitals.id     |
| `id`                    | string  |                  |                  |
| `notes`                 | string  |                  |                  |
| `patient_id`            | string  | yes              | patients.id      |
| `prescribed_by`         | string  | yes              | profiles.id      |
| `priority`              | string  |                  |                  |
| `status`                | string  |                  |                  |
| `updated_at`            | string  |                  |                  |
| `verification_required` | boolean |                  |                  |
| `verified_at`           | string  |                  |                  |
| `verified_by`           | string  |                  | profiles.id      |
| `version`               | number  |                  |                  |

### profile_security_answers

| Column        | Type   | Needed to insert | Foreign key |
| ------------- | ------ | ---------------- | ----------- |
| `answer_hash` | string | yes              |             |
| `hash_scheme` | string |                  |             |
| `migrated_at` | string |                  |             |
| `question`    | string |                  |             |
| `user_id`     | string | yes              |             |

### profiles

| Column                  | Type    | Needed to insert | Foreign key  |
| ----------------------- | ------- | ---------------- | ------------ |
| `avatar_url`            | string  |                  |              |
| `created_at`            | string  |                  |              |
| `email`                 | string  | yes              |              |
| `failed_login_attempts` | number  |                  |              |
| `first_name`            | string  | yes              |              |
| `hospital_id`           | string  |                  | hospitals.id |
| `id`                    | string  |                  |              |
| `is_active`             | boolean |                  |              |
| `is_staff`              | boolean |                  |              |
| `last_login`            | string  |                  |              |
| `last_name`             | string  | yes              |              |
| `locked_until`          | string  |                  |              |
| `password_changed_at`   | string  |                  |              |
| `phone`                 | string  |                  |              |
| `two_factor_enabled`    | boolean |                  |              |
| `two_factor_required`   | boolean |                  |              |
| `updated_at`            | string  |                  |              |
| `user_id`               | string  | yes              |              |

### profiles_legacy_2fa_archive

| Column              | Type     | Needed to insert | Foreign key |
| ------------------- | -------- | ---------------- | ----------- |
| `archived_at`       | string   |                  |             |
| `backup_codes`      | string[] |                  |             |
| `two_factor_secret` | string   |                  |             |
| `user_id`           | string   | yes              |             |

### purchase_order_items

| Column              | Type   | Needed to insert | Foreign key        |
| ------------------- | ------ | ---------------- | ------------------ |
| `created_at`        | string |                  |                    |
| `id`                | string |                  |                    |
| `item_name`         | string | yes              |                    |
| `medication_id`     | string |                  | medications.id     |
| `purchase_order_id` | string | yes              | purchase_orders.id |
| `quantity`          | number |                  |                    |
| `received_quantity` | number |                  |                    |
| `total`             | number |                  |                    |
| `unit_price`        | number |                  |                    |

### purchase_orders

| Column                   | Type   | Needed to insert | Foreign key  |
| ------------------------ | ------ | ---------------- | ------------ |
| `created_at`             | string |                  |              |
| `expected_delivery_date` | string |                  |              |
| `hospital_id`            | string | yes              | hospitals.id |
| `id`                     | string |                  |              |
| `notes`                  | string |                  |              |
| `order_number`           | string | yes              |              |
| `ordered_at`             | string |                  |              |
| `ordered_by`             | string |                  | profiles.id  |
| `received_at`            | string |                  |              |
| `received_by`            | string |                  | profiles.id  |
| `status`                 | string |                  |              |
| `supplier_id`            | string | yes              | suppliers.id |
| `total_amount`           | number |                  |              |
| `updated_at`             | string |                  |              |

### reorder_rules

| Column                  | Type    | Needed to insert | Foreign key    |
| ----------------------- | ------- | ---------------- | -------------- |
| `auto_reorder`          | boolean |                  |                |
| `created_at`            | string  |                  |                |
| `hospital_id`           | string  | yes              | hospitals.id   |
| `id`                    | string  |                  |                |
| `is_active`             | boolean |                  |                |
| `last_auto_order_date`  | string  |                  |                |
| `medication_id`         | string  | yes              | medications.id |
| `preferred_supplier_id` | string  |                  | suppliers.id   |
| `reorder_point`         | number  |                  |                |
| `reorder_quantity`      | number  |                  |                |
| `updated_at`            | string  |                  |                |

### shift_handovers

| Column              | Type   | Needed to insert | Foreign key  |
| ------------------- | ------ | ---------------- | ------------ |
| `acknowledged_at`   | string |                  |              |
| `created_at`        | string |                  |              |
| `critical_patients` | Json   |                  |              |
| `handover_time`     | string |                  |              |
| `hospital_id`       | string | yes              | hospitals.id |
| `id`                | string |                  |              |
| `incoming_nurse_id` | string |                  | profiles.id  |
| `notes`             | string |                  |              |
| `outgoing_nurse_id` | string | yes              | profiles.id  |
| `pending_tasks`     | Json   |                  |              |
| `shift_date`        | string |                  |              |
| `shift_type`        | string |                  |              |
| `status`            | string |                  |              |
| `updated_at`        | string |                  |              |

### shift_schedules

| Column          | Type   | Needed to insert | Foreign key    |
| --------------- | ------ | ---------------- | -------------- |
| `created_at`    | string |                  |                |
| `created_by`    | string |                  | profiles.id    |
| `department_id` | string |                  | departments.id |
| `end_time`      | string | yes              |                |
| `hospital_id`   | string | yes              | hospitals.id   |
| `id`            | string |                  |                |
| `notes`         | string |                  |                |
| `shift_date`    | string | yes              |                |
| `shift_type`    | string |                  |                |
| `staff_id`      | string | yes              | profiles.id    |
| `start_time`    | string | yes              |                |
| `status`        | string |                  |                |
| `updated_at`    | string |                  |                |

### staff_invitations

| Column        | Type              | Needed to insert | Foreign key  |
| ------------- | ----------------- | ---------------- | ------------ |
| `accepted_at` | string            |                  |              |
| `created_at`  | string            |                  |              |
| `email`       | string            | yes              |              |
| `expires_at`  | string            |                  |              |
| `hospital_id` | string            | yes              | hospitals.id |
| `id`          | string            |                  |              |
| `invited_by`  | string            | yes              | profiles.id  |
| `role`        | app_role          | yes              |              |
| `status`      | invitation_status |                  |              |
| `token`       | string            |                  |              |

### stock_alerts

| Column               | Type    | Needed to insert | Foreign key        |
| -------------------- | ------- | ---------------- | ------------------ |
| `acknowledged_at`    | string  |                  |                    |
| `acknowledged_by`    | string  |                  | profiles.id        |
| `alert_type`         | string  | yes              |                    |
| `auto_order_created` | boolean |                  |                    |
| `created_at`         | string  |                  |                    |
| `current_quantity`   | number  | yes              |                    |
| `hospital_id`        | string  | yes              | hospitals.id       |
| `id`                 | string  |                  |                    |
| `medication_id`      | string  | yes              | medications.id     |
| `purchase_order_id`  | string  |                  | purchase_orders.id |
| `resolved_at`        | string  |                  |                    |
| `status`             | string  |                  |                    |
| `threshold_quantity` | number  | yes              |                    |

### suppliers

| Column           | Type    | Needed to insert | Foreign key  |
| ---------------- | ------- | ---------------- | ------------ |
| `address`        | string  |                  |              |
| `city`           | string  |                  |              |
| `contact_person` | string  |                  |              |
| `created_at`     | string  |                  |              |
| `email`          | string  |                  |              |
| `hospital_id`    | string  | yes              | hospitals.id |
| `id`             | string  |                  |              |
| `is_active`      | boolean |                  |              |
| `name`           | string  | yes              |              |
| `notes`          | string  |                  |              |
| `payment_terms`  | string  |                  |              |
| `phone`          | string  |                  |              |
| `state`          | string  |                  |              |
| `updated_at`     | string  |                  |              |
| `zip`            | string  |                  |              |

### system_config

| Column         | Type    | Needed to insert | Foreign key  |
| -------------- | ------- | ---------------- | ------------ |
| `category`     | string  |                  |              |
| `config_key`   | string  | yes              |              |
| `config_value` | Json    |                  |              |
| `created_at`   | string  |                  |              |
| `description`  | string  |                  |              |
| `hospital_id`  | string  | yes              | hospitals.id |
| `id`           | string  |                  |              |
| `is_sensitive` | boolean |                  |              |
| `updated_at`   | string  |                  |              |

### system_metrics

| Column             | Type   | Needed to insert | Foreign key  |
| ------------------ | ------ | ---------------- | ------------ |
| `ai_calls_count`   | number |                  |              |
| `ai_cost_estimate` | number |                  |              |
| `ai_feature`       | string |                  |              |
| `ai_model`         | string |                  |              |
| `ai_tokens_used`   | number |                  |              |
| `created_at`       | string |                  |              |
| `hospital_id`      | string | yes              | hospitals.id |
| `id`               | string |                  |              |
| `measured_at`      | string |                  |              |
| `memory_usage_mb`  | number |                  |              |
| `notes`            | string |                  |              |
| `response_time_ms` | number |                  |              |

### task_assignments

| Column         | Type   | Needed to insert | Foreign key  |
| -------------- | ------ | ---------------- | ------------ |
| `assigned_by`  | string |                  | profiles.id  |
| `assigned_to`  | string |                  | profiles.id  |
| `completed_at` | string |                  |              |
| `created_at`   | string |                  |              |
| `description`  | string |                  |              |
| `due_date`     | string |                  |              |
| `hospital_id`  | string | yes              | hospitals.id |
| `id`           | string |                  |              |
| `notes`        | string |                  |              |
| `patient_id`   | string |                  | patients.id  |
| `priority`     | string |                  |              |
| `status`       | string |                  |              |
| `task_type`    | string |                  |              |
| `title`        | string | yes              |              |
| `updated_at`   | string |                  |              |

### telehealth_messages

| Column                  | Type    | Needed to insert | Foreign key            |
| ----------------------- | ------- | ---------------- | ---------------------- |
| `attachment_name`       | string  |                  |                        |
| `attachment_size_bytes` | number  |                  |                        |
| `attachment_url`        | string  |                  |                        |
| `created_at`            | string  |                  |                        |
| `deleted_at`            | string  |                  |                        |
| `encryption_algorithm`  | string  |                  |                        |
| `hospital_id`           | string  | yes              | hospitals.id           |
| `id`                    | string  |                  |                        |
| `is_deleted`            | boolean |                  |                        |
| `is_encrypted`          | boolean |                  |                        |
| `message_content`       | string  | yes              |                        |
| `message_type`          | string  |                  |                        |
| `read_at`               | string  |                  |                        |
| `sender_id`             | string  | yes              | profiles.id            |
| `sender_role`           | string  | yes              |                        |
| `telehealth_session_id` | string  | yes              | telehealth_sessions.id |
| `updated_at`            | string  |                  |                        |

### telehealth_screen_shares

| Column                  | Type    | Needed to insert | Foreign key            |
| ----------------------- | ------- | ---------------- | ---------------------- |
| `created_at`            | string  |                  |                        |
| `duration_seconds`      | number  |                  |                        |
| `ended_at`              | string  |                  |                        |
| `id`                    | string  |                  |                        |
| `initiated_by`          | string  | yes              | profiles.id            |
| `is_encrypted`          | boolean |                  |                        |
| `recording_url`         | string  |                  |                        |
| `started_at`            | string  |                  |                        |
| `telehealth_session_id` | string  | yes              | telehealth_sessions.id |

### telehealth_sessions

| Column                       | Type    | Needed to insert | Foreign key     |
| ---------------------------- | ------- | ---------------- | --------------- |
| `actual_end_at`              | string  |                  |                 |
| `actual_start_at`            | string  |                  |                 |
| `allow_recording`            | boolean |                  |                 |
| `allow_screen_share`         | boolean |                  |                 |
| `appointment_id`             | string  | yes              | appointments.id |
| `created_at`                 | string  |                  |                 |
| `duration_minutes`           | number  |                  |                 |
| `encrypted_end_to_end`       | boolean |                  |                 |
| `has_recording`              | boolean |                  |                 |
| `hospital_id`                | string  | yes              | hospitals.id    |
| `host_id`                    | string  | yes              | profiles.id     |
| `id`                         | string  |                  |                 |
| `max_participants`           | number  |                  |                 |
| `prescription_ids`           | Json    |                  |                 |
| `provider`                   | string  | yes              |                 |
| `provider_session_id`        | string  | yes              |                 |
| `recording_duration_minutes` | number  |                  |                 |
| `recording_encrypted`        | boolean |                  |                 |
| `recording_url`              | string  |                  |                 |
| `scheduled_start_at`         | string  | yes              |                 |
| `status`                     | string  |                  |                 |
| `updated_at`                 | string  |                  |                 |

### telemedicine_sessions

| Column            | Type   | Needed to insert | Foreign key     |
| ----------------- | ------ | ---------------- | --------------- |
| `actual_end`      | string |                  |                 |
| `actual_start`    | string |                  |                 |
| `appointment_id`  | string |                  | appointments.id |
| `created_at`      | string |                  |                 |
| `doctor_id`       | string | yes              | profiles.id     |
| `hospital_id`     | string | yes              | hospitals.id    |
| `id`              | string |                  |                 |
| `meeting_url`     | string |                  |                 |
| `notes`           | string |                  |                 |
| `patient_id`      | string | yes              | patients.id     |
| `recording_url`   | string |                  |                 |
| `room_id`         | string |                  |                 |
| `scheduled_end`   | string | yes              |                 |
| `scheduled_start` | string | yes              |                 |
| `status`          | string |                  |                 |
| `updated_at`      | string |                  |                 |

### time_slots

| Column            | Type    | Needed to insert | Foreign key     |
| ----------------- | ------- | ---------------- | --------------- |
| `appointment_id`  | string  |                  | appointments.id |
| `created_at`      | string  |                  |                 |
| `doctor_id`       | string  | yes              | profiles.id     |
| `end_time`        | string  | yes              |                 |
| `hospital_id`     | string  | yes              | hospitals.id    |
| `id`              | string  |                  |                 |
| `is_booked`       | boolean |                  |                 |
| `is_telemedicine` | boolean |                  |                 |
| `slot_date`       | string  | yes              |                 |
| `start_time`      | string  | yes              |                 |

### two_factor_secrets

| Column              | Type     | Needed to insert | Foreign key |
| ------------------- | -------- | ---------------- | ----------- |
| `backup_codes`      | string[] |                  |             |
| `backup_codes_salt` | string   |                  |             |
| `created_at`        | string   |                  |             |
| `id`                | string   |                  |             |
| `secret`            | string   | yes              |             |
| `updated_at`        | string   |                  |             |
| `user_id`           | string   | yes              |             |
| `verified_at`       | string   |                  |             |

### user_roles

| Column        | Type     | Needed to insert | Foreign key  |
| ------------- | -------- | ---------------- | ------------ |
| `created_at`  | string   |                  |              |
| `hospital_id` | string   |                  | hospitals.id |
| `id`          | string   |                  |              |
| `role`        | app_role | yes              |              |
| `user_id`     | string   | yes              |              |

### vital_signs

| Column                     | Type   | Needed to insert | Foreign key      |
| -------------------------- | ------ | ---------------- | ---------------- |
| `blood_pressure_diastolic` | number |                  |                  |
| `blood_pressure_systolic`  | number |                  |                  |
| `bmi`                      | number |                  |                  |
| `client_recorded_at`       | string |                  |                  |
| `consultation_id`          | string |                  | consultations.id |
| `heart_rate`               | number |                  |                  |
| `height`                   | number |                  |                  |
| `hospital_id`              | string |                  | hospitals.id     |
| `id`                       | string |                  |                  |
| `notes`                    | string |                  |                  |
| `oxygen_saturation`        | number |                  |                  |
| `pain_level`               | number |                  |                  |
| `patient_id`               | string | yes              | patients.id      |
| `pulse`                    | number |                  |                  |
| `recorded_at`              | string |                  |                  |
| `recorded_by`              | string |                  | profiles.id      |
| `respiratory_rate`         | number |                  |                  |
| `temperature`              | number |                  |                  |
| `weight`                   | number |                  |                  |

## Fixed values

- `app_role`: admin, doctor, nurse, receptionist, pharmacist, lab_technician, patient
- `appointment_status`: scheduled, checked_in, in_progress, completed, cancelled, no_show, pending_confirmation
- `consultation_status`: pending, patient_overview, clinical_assessment, treatment_planning, final_review, handoff, completed
- `gender_type`: male, female, other, prefer_not_to_say
- `invitation_status`: pending, accepted, expired, cancelled
- `priority_level`: low, normal, high, urgent, emergency

## Functions

`accept_staff_invitation`, `assign_patient_role`, `approve_discharge_step`, `claim_queue_patient`, `route_queue_patient`, `consume_mfa_backup_code`, `create_hospital_with_admin`, `current_profile_id`, `expire_break_glass_overrides`, `generate_claim_number`, `generate_invoice_number`, `generate_mrn`, `generate_po_number`, `get_invitation_by_token`, `get_next_queue_number`, `get_user_hospital_id`, `has_any_role`, `has_role`, `increment_failed_login`, `invoice_hospital_id`, `invoice_patient_id`, `invoke_critical_lab_escalation_worker`, `is_account_locked`, `is_active_principal`, `is_active_staff_of`, `is_patient_self`, `lab_rls_can_access`, `lab_rls_is_active_admin`, `lab_rls_profile_active`, `lab_rls_result_access`, `lab_rls_staff_hospital_ids`, `log_security_event`, `mfa_satisfied`, `my_mfa_backup_codes_remaining`, `my_patient_hospital_ids`, `my_patient_ids`, `my_staff_hospital_ids`, `patient_claim_candidates`, `patient_dob_as_date`, `patient_hospital_id`, `prescription_hospital_id`, `prescription_patient_id`, `profile_is_active`, `purchase_order_hospital_id`, `recompute_two_factor_required`, `register_patient`, `replace_mfa_backup_codes`, `reset_failed_login`, `role_requires_2fa`, `show_limit`, `show_trgm`, `transition_discharge_workflow`, `user_belongs_to_hospital`, `user_is_member_of`, `user_is_staff_of`, `verify_patient_claim`
