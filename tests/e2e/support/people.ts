/**
 * Who and what is in the hospital when a test starts. Everybody is invented. The sign-in id and the
 * profile id of a person differ, as they do live, so that code which mixes them up fails.
 */
import type { Database, Row } from './database';

/** Tuesday 17 March 2026, 09:40 in India. The clock runs on from here. */
export const START = new Date('2026-03-17T04:10:00.000Z');

export const HOSPITAL_ID = '00000000-0000-4000-8000-000000000001';

export type Role =
  | 'admin'
  | 'doctor'
  | 'nurse'
  | 'receptionist'
  | 'pharmacist'
  | 'lab_technician'
  | 'patient';

export interface Person {
  role: Role;
  name: string;
  email: string;
  /** auth.users.id: notifications, messages and the activity log use this one. */
  userId: string;
  /** profiles.id: the clinical tables use this one. */
  profileId: string;
}

const person = (index: number, role: Role, name: string): Person => ({
  role,
  name,
  email: `${name.split(' ')[0].toLowerCase()}@example.org`,
  userId: `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
  profileId: `20000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
});

/** One person for each role, who does the work in the journeys. */
export const PEOPLE: Record<Role, Person> = {
  admin: person(1, 'admin', 'Vikram Rao'),
  doctor: person(2, 'doctor', 'Ananya Iyer'),
  nurse: person(3, 'nurse', 'Meera Nair'),
  receptionist: person(4, 'receptionist', 'Lakshmi Subramanian'),
  pharmacist: person(5, 'pharmacist', 'Rohit Deshpande'),
  lab_technician: person(6, 'lab_technician', 'Sana Shaikh'),
  patient: person(7, 'patient', 'Kavitha Ramanathan'),
};
/** Colleagues: a second nurse to witness a dose, a second doctor who did not order the test. */
export const SECOND_NURSE = person(8, 'nurse', 'Joseph Mathew');
export const SECOND_DOCTOR = person(9, 'doctor', 'Farhan Qureshi');

const patientId = (index: number) => `30000000-0000-4000-8000-${String(index).padStart(12, '0')}`;

/** Kavitha uses the patient portal and is allergic to penicillin. The others have no account. */
export const PATIENTS = {
  kavitha: { id: patientId(1), name: 'Kavitha Ramanathan', mrn: 'MRN-26010418' },
  arjun: { id: patientId(2), name: 'Arjun Mehta', mrn: 'MRN-26010455' },
  priya: { id: patientId(3), name: 'Priya Sharma', mrn: 'MRN-26010492' },
  thomas: { id: patientId(4), name: 'Thomas Kurian', mrn: 'MRN-26010529' },
};

export const MEDICINES = {
  paracetamol: { id: '40000000-0000-4000-8000-000000000001', name: 'Paracetamol' },
  amoxicillin: { id: '40000000-0000-4000-8000-000000000002', name: 'Amoxicillin' },
  warfarin: { id: '40000000-0000-4000-8000-000000000003', name: 'Warfarin' },
  aspirin: { id: '40000000-0000-4000-8000-000000000004', name: 'Aspirin' },
};

export function seedHospital(db: Database) {
  const hospital = { hospital_id: HOSPITAL_ID };
  const longAgo = '2025-01-06T04:00:00.000Z';
  db.seed('hospitals', {
    id: HOSPITAL_ID,
    name: 'Kaveri General Hospital',
    address: '4 Kamarajar Salai',
    city: 'Chennai',
    state: 'Tamil Nadu',
    zip: '600004',
    phone: '+91 44 4000 1234',
    email: 'office@example.org',
    license_number: 'TN-2201',
  });
  for (const one of [...Object.values(PEOPLE), SECOND_NURSE, SECOND_DOCTOR]) {
    const [first_name, last_name] = one.name.split(' ');
    db.seed('profiles', {
      id: one.profileId,
      user_id: one.userId,
      ...hospital,
      first_name,
      last_name,
      email: one.email,
      is_staff: one.role !== 'patient',
      two_factor_enabled: one.role === 'admin' || one.role === 'doctor',
      two_factor_required: one.role === 'admin' || one.role === 'doctor',
      created_at: longAgo,
    });
    db.seed('user_roles', { user_id: one.userId, role: one.role, ...hospital });
  }

  for (const [code, short_description, category] of [
    ['J06.9', 'Acute upper respiratory infection, unspecified', 'Respiratory'],
    ['I10', 'Essential (primary) hypertension', 'Circulatory'],
  ])
    db.seed('icd10_codes', { code, short_description, category });

  const patient = (who: { id: string; name: string; mrn: string }, more: Row) => {
    const [first_name, last_name] = who.name.split(' ');
    db.seed('patients', {
      id: who.id,
      mrn: who.mrn,
      ...hospital,
      first_name,
      last_name,
      phone: '+91 98840 20000',
      address: '12 Kamarajar Salai',
      city: 'Chennai',
      state: 'Tamil Nadu',
      zip: '600004',
      created_at: longAgo,
      ...more,
    });
  };
  patient(PATIENTS.kavitha, {
    user_id: PEOPLE.patient.userId,
    gender: 'female',
    date_of_birth: '1961-08-02',
    allergies: ['Penicillin'],
    chronic_conditions: ['Hypertension'],
  });
  patient(PATIENTS.arjun, { gender: 'male', date_of_birth: '1988-11-19' });
  patient(PATIENTS.priya, { gender: 'female', date_of_birth: '1996-06-24' });
  patient(PATIENTS.thomas, { gender: 'male', date_of_birth: '1957-09-08' });

  const medicine = (who: { id: string; name: string }, strength: string, more: Row = {}) =>
    db.seed('medications', {
      id: who.id,
      ...hospital,
      name: who.name,
      generic_name: who.name,
      strength,
      form: 'tablet',
      category: 'Tablet',
      unit: 'tablet',
      current_stock: 500,
      minimum_stock: 50,
      unit_price: 2,
      expiry_date: '2027-06-30',
      batch_number: 'B4401',
      ...more,
    });
  medicine(MEDICINES.paracetamol, '500 mg');
  medicine(MEDICINES.amoxicillin, '500 mg', { form: 'capsule', category: 'Capsule' });
  medicine(MEDICINES.warfarin, '5 mg');
  medicine(MEDICINES.aspirin, '75 mg');
}
