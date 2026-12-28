// Columns that several screens select together, so that a list never asks for more than it shows.

export const PATIENT_COLUMNS = {
  detail:
    'id, mrn, first_name, last_name, date_of_birth, gender, phone, email, address, city, state, zip, blood_type, allergies, chronic_conditions, current_medications, emergency_contact_name, emergency_contact_phone, insurance_provider, insurance_policy_number, is_active, created_at',
};

export const APPOINTMENT_COLUMNS = {
  list: 'id, scheduled_date, scheduled_time, status, appointment_type, priority, patient_id, doctor_id, duration_minutes, queue_number',
};

export const CONSULTATION_COLUMNS = {
  // CLIN-05 / CLIN-06: encryption_metadata lets PHI fields decrypt; diagnoses carries the structured ICD-10 codes.
  detail:
    'id, hospital_id, appointment_id, patient_id, doctor_id, nurse_id, status, current_step, vitals, chief_complaint, history_of_present_illness, physical_examination, symptoms, diagnoses, provisional_diagnosis, final_diagnosis, treatment_plan, prescriptions, lab_orders, referrals, clinical_notes, follow_up_date, follow_up_notes, handoff_notes, pharmacy_notified, lab_notified, billing_notified, started_at, completed_at, auto_save_data, last_auto_save, encryption_metadata, created_at, updated_at',
};

export const LAB_ORDER_COLUMNS = {
  list: 'id, test_name, status, priority, ordered_at, patient_id, ordered_by, is_critical, critical_notified_at, completed_at, test_category, specimen_type, results, result_notes, hospital_id',
};

export const MEDICATION_COLUMNS = {
  list: 'id, hospital_id, name, generic_name, category, form, strength, unit, manufacturer, current_stock, minimum_stock, unit_price, expiry_date, batch_number, is_active, created_at, updated_at',
};
