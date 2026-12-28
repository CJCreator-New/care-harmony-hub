/** Who still has to do their part. Pharmacy and billing can both be open at once. */
export type DischargePart = 'doctor' | 'pharmacy' | 'billing' | 'nurse';

export interface DischargeHistoryEntry {
  at: string;
  action:
    | 'started'
    | 'signed_again'
    | 'pharmacy_cleared'
    | 'billing_cleared'
    | 'released'
    | 'sent_back'
    | 'cancelled'
    | 'left_against_advice';
  by: string;
  from: string | null;
  to: string;
  reason: string | null;
}

/** What the doctor writes when starting a discharge. Kept in `clinical_notes`. */
export interface DischargeOrder {
  diagnosis?: string;
  goingTo?: string;
  condition?: string;
  followUpDate?: string | null;
  followUpWith?: string | null;
  instructions?: string | null;
}

export interface Discharge {
  id: string;
  patient_id: string;
  initiated_by: string;
  status: 'in_progress' | 'staging' | 'completed' | 'completed_ama' | 'cancelled';
  current_step:
    'doctor' | 'pharmacist' | 'billing' | 'nurse' | 'completed' | 'completed_ama' | 'cancelled';
  doctor_signed: boolean;
  pharmacy_cleared: boolean;
  billing_cleared: boolean;
  rejection_reason: string | null;
  clinical_notes: DischargeOrder | null;
  metadata: { history?: DischargeHistoryEntry[] } | null;
  created_at: string;
  updated_at: string;
  patient: {
    id: string;
    first_name: string;
    last_name: string;
    mrn: string;
    date_of_birth: string;
    gender: string;
    /** null and [] both mean that nothing is on record, not that there are none. */
    allergies: string[] | null;
    /** Free text or a list, as it was taken down. Read it with `medicationsFromRecord`. */
    current_medications: unknown;
    insurance_provider: string | null;
    insurance_policy_number: string | null;
  } | null;
}

/** How many people of each role have a notice about the step that was just saved. */
export type Told = Partial<Record<'doctor' | 'pharmacist' | 'receptionist' | 'nurse', number>>;

export interface PatientMedicine {
  itemId: string;
  prescriptionId: string;
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string | null;
  isDispensed: boolean;
  prescribedAt: string;
}

/** A step that was not saved. `message` is written for the person who asked for it. */
export class DischargeError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    /** Rupees still owed, when that is why. */
    readonly due?: number
  ) {
    super(message);
    this.name = 'DischargeError';
  }
}
