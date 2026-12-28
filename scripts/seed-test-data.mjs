#!/usr/bin/env node

/**
 * A test hospital to sign in to, for a local or test project: one account for each role, two
 * departments, a few medicines, patients, and appointments for today and the next two days.
 *
 *   npm run seed:test-data
 *
 * Needs SUPABASE_URL (or VITE_SUPABASE_URL in .env), SUPABASE_SERVICE_ROLE_KEY, and in
 * E2E_TEST_PASSWORD a password of 12 characters or more for the accounts. Refuses to run against
 * the production project. Each run makes a new hospital. Optional: PATIENT_COUNT (50) and
 * APPOINTMENT_COUNT (20).
 */

import { existsSync, readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { exitIfProductionTarget } from './lib/supabase-target-guard.mjs';

const envFile = new URL('../.env', import.meta.url);
const saved = existsSync(envFile)
  ? readFileSync(envFile, 'utf8').match(/^VITE_SUPABASE_URL=["']?([^"'\n]+)/m)?.[1]
  : undefined;
const url = process.env.SUPABASE_URL || saved;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Set SUPABASE_URL (or VITE_SUPABASE_URL in .env) and SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}
const password = process.env.E2E_TEST_PASSWORD ?? '';
// The second one is public: it is in .env.test, for the browser tests that use no real account.
if (password.length < 12 || password === 'MockAuthOnly-NotARealAccount-0') {
  console.error('Set E2E_TEST_PASSWORD to your own password of 12 characters or more.');
  process.exit(1);
}
exitIfProductionTarget(url, 'SUPABASE_URL / VITE_SUPABASE_URL', 'scripts/seed-test-data.mjs');

const PATIENTS = Number(process.env.PATIENT_COUNT) || 50;
const APPOINTMENTS = Math.min(Number(process.env.APPOINTMENT_COUNT) || 20, PATIENTS);
const supabase = createClient(url, key, { auth: { persistSession: false } });

/** The rows that were saved. Stops the script when they were not. */
async function save(table, rows) {
  const { data, error } = await supabase.from(table).insert(rows).select('id');
  if (error) throw new Error(`${table}: ${error.message}`);
  return data;
}

const pick = (list, index) => list[index % list.length];
const isoDay = (daysFromNow) => {
  const day = new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000);
  return day.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
};

const WOMEN = ['Priya', 'Kavitha', 'Fatima', 'Meena', 'Anjali', 'Zoya', 'Lakshmi'];
const MEN = ['Arjun', 'Thomas', 'Devendra', 'Imran', 'Karthik', 'Rahul', 'Suresh'];
const LAST = ['Sharma', 'Ramanathan', 'Begum', 'Patil', 'Kurian', 'Khan', 'Iyer', 'Das', 'Reddy'];
const CITIES = [
  ['Chennai', 'Tamil Nadu', '600001'],
  ['Pune', 'Maharashtra', '411001'],
  ['Kochi', 'Kerala', '682001'],
  ['Bengaluru', 'Karnataka', '560001'],
];

const STAFF = [
  ['admin', 'Asha', 'Menon'],
  ['doctor', 'Ananya', 'Iyer'],
  ['nurse', 'Grace', 'Joseph'],
  ['receptionist', 'Ravi', 'Kumar'],
  ['pharmacist', 'Nadia', 'Shaikh'],
  ['lab_technician', 'Vikram', 'Nair'],
];
const MEDICINES = [
  ['Paracetamol', '500 mg', 'tablet', 400],
  ['Metformin', '500 mg', 'tablet', 300],
  ['Amoxicillin', '500 mg', 'capsule', 0],
  ['Salbutamol inhaler', '100 mcg', 'inhaler', 12],
];

/** An account that can sign in: the sign-in, the profile and the role. */
async function addAccount(hospitalId, run, [role, first_name, last_name]) {
  const email = `${role.replace('_', '-')}.${run.toLowerCase()}@example.org`;
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw new Error(`${email}: ${error.message}`);
  const user_id = data.user.id;
  const is_staff = role !== 'patient';
  const [profile] = await save('profiles', [
    { user_id, email, first_name, last_name, is_staff, hospital_id: hospitalId },
  ]);
  await save('user_roles', [{ user_id, role, hospital_id: hospitalId }]);
  return { role, email, user_id, profileId: profile.id };
}

function samplePatient(hospitalId, run, index) {
  const isWoman = index % 2 === 0;
  const [city, state, zip] = pick(CITIES, index);
  return {
    hospital_id: hospitalId,
    mrn: `TEST-${run}-${String(index + 1).padStart(3, '0')}`,
    first_name: pick(isWoman ? WOMEN : MEN, index >> 1),
    last_name: pick(LAST, index),
    // From 2 to 81 years old, so that children's and older people's rules can be tried too.
    date_of_birth: `${new Date().getFullYear() - 2 - ((index * 7) % 80)}-06-15`,
    gender: isWoman ? 'female' : 'male',
    phone: `+91 90000 ${String(10000 + index)}`,
    email: `patient${index + 1}@example.org`,
    city,
    state,
    zip,
    blood_type: pick(['O+', 'B+', 'A+', 'AB+', 'O-'], index),
    allergies: pick([[], ['Penicillin'], [], ['Sulfa drugs'], []], index),
    chronic_conditions: pick([[], ['Type 2 diabetes'], ['Hypertension'], []], index),
  };
}

const run = Date.now().toString(36).toUpperCase(); // another run does not repeat a number
const [{ id: hospitalId }] = await save('hospitals', [
  { name: `Test Hospital ${run}`, city: 'Chennai', state: 'Tamil Nadu', zip: '600001' },
]);
await save('departments', [
  { hospital_id: hospitalId, name: 'General Medicine' },
  { hospital_id: hospitalId, name: 'Cardiology' },
]);
await save(
  'medications',
  MEDICINES.map(([name, strength, form, current_stock]) => ({
    hospital_id: hospitalId,
    name,
    strength,
    form,
    current_stock,
    minimum_stock: 40,
  }))
);

const accounts = [];
for (const person of STAFF) accounts.push(await addAccount(hospitalId, run, person));
const doctor = accounts.find((account) => account.role === 'doctor');
await save(
  'doctor_availability',
  [1, 2, 3, 4, 5, 6].map((day_of_week) => ({
    hospital_id: hospitalId,
    doctor_id: doctor.profileId,
    day_of_week,
    start_time: '09:00',
    end_time: '17:00',
  }))
);

const samples = Array.from({ length: PATIENTS }, (_, index) =>
  samplePatient(hospitalId, run, index)
);
const [first] = samples;
const portal = await addAccount(hospitalId, run, ['patient', first.first_name, first.last_name]);
Object.assign(first, { user_id: portal.user_id, email: portal.email });
const patients = await save('patients', samples);
const appointments = await save(
  'appointments',
  patients.slice(0, APPOINTMENTS).map((patient, index) => ({
    hospital_id: hospitalId,
    patient_id: patient.id,
    doctor_id: doctor.profileId,
    scheduled_date: isoDay(index % 3), // today and the two days after it
    scheduled_time: `${String(9 + (index % 8)).padStart(2, '0')}:${index % 2 ? '30' : '00'}`,
    duration_minutes: 30,
    appointment_type: pick(['Consultation', 'Follow-up', 'Check-up'], index),
    reason_for_visit: pick(['Fever for three days', 'Blood sugar review', 'Back pain'], index),
    priority: 'normal',
    status: 'scheduled',
  }))
);

console.log(`Test Hospital ${run}: ${patients.length} patients, ${appointments.length} visits.`);
console.log('Sign in with the password from E2E_TEST_PASSWORD:');
for (const { role, email } of [...accounts, portal]) console.log(`  ${role}: ${email}`);
