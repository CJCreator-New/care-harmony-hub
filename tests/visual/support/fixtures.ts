/**
 * Synthetic data for the visual and UI-quality suites. Every person here is invented.
 * Rows carry their embedded relations, so one row satisfies any PostgREST `select`.
 */

/** Tuesday 17 March 2026, 09:40 IST. All suites pin the browser clock to this instant. */
export const FIXED_NOW = new Date('2026-03-17T04:10:00.000Z');

export const HOSPITAL_ID = '00000000-0000-0000-0000-000000000001';

type Row = Record<string, unknown>;

const minutesAgo = (minutes: number) =>
  new Date(FIXED_NOW.getTime() - minutes * 60_000).toISOString();
const daysAgo = (days: number) => minutesAgo(days * 24 * 60);
const TODAY = '2026-03-17';

const uuid = (group: number, index: number) =>
  `${String(group).padStart(8, '0')}-0000-4000-8000-${String(index).padStart(12, '0')}`;

const staffSeed = [
  ['Ananya', 'Iyer', 'doctor', 'General Medicine'],
  ['Farhan', 'Qureshi', 'doctor', 'Cardiology'],
  ['Meera', 'Nair', 'nurse', 'General Medicine'],
  ['Joseph', 'Mathew', 'nurse', 'Emergency'],
  ['Lakshmi', 'Subramanian', 'receptionist', 'Front desk'],
  ['Rohit', 'Deshpande', 'pharmacist', 'Pharmacy'],
  ['Sana', 'Shaikh', 'lab_technician', 'Laboratory'],
  ['Vikram', 'Rao', 'admin', 'Administration'],
] as const;

export const profiles: Row[] = staffSeed.map(
  ([first_name, last_name, role, department], index) => ({
    id: uuid(2, index + 1),
    user_id: uuid(2, index + 1),
    hospital_id: HOSPITAL_ID,
    first_name,
    last_name,
    email: `${first_name.toLowerCase()}@example.org`,
    phone: `+91 98400 1${String(index).padStart(4, '0')}`,
    avatar_url: null,
    role,
    department,
    is_staff: true,
    is_active: true,
    two_factor_enabled: true,
    last_login: minutesAgo(20 + index * 13),
    created_at: daysAgo(400 - index * 20),
    updated_at: daysAgo(3),
  })
);

const patientSeed = [
  [
    'Kavitha',
    'Ramanathan',
    'female',
    '1961-08-02',
    ['Penicillin'],
    ['Type 2 diabetes', 'Hypertension'],
    'O+',
  ],
  ['Arjun', 'Mehta', 'male', '1988-11-19', [], [], 'B+'],
  ['Fatima', 'Begum', 'female', '1974-03-30', ['Sulfa drugs'], ['Asthma'], 'A+'],
  [
    'Balasubramaniam',
    'Venkataraghavan',
    'male',
    '1949-01-12',
    ['Aspirin', 'Iodinated contrast'],
    ['Heart failure'],
    'AB+',
  ],
  ['Priya', 'Sharma', 'female', '1996-06-24', [], [], 'O-'],
  ['Thomas', 'Kurian', 'male', '1957-09-08', [], ['COPD'], 'A-'],
  ['Zoya', 'Khan', 'female', '2019-12-05', ['Peanuts'], [], 'B-'],
  ['Devendra', 'Patil', 'male', '1982-04-17', [], ['Hypothyroidism'], 'O+'],
] as const;

export const patients: Row[] = patientSeed.map(
  (
    [first_name, last_name, gender, date_of_birth, allergies, chronic_conditions, blood_type],
    index
  ) => ({
    id: uuid(1, index + 1),
    hospital_id: HOSPITAL_ID,
    user_id: index === 0 ? '00000000-0000-0000-0000-000000000016' : null,
    mrn: `MRN-26${String(10418 + index * 37)}`,
    first_name,
    last_name,
    gender,
    date_of_birth,
    phone: `+91 98840 2${String(index * 113).padStart(4, '0')}`,
    email: `${first_name.toLowerCase()}.${last_name.toLowerCase()}@example.org`,
    address: `${12 + index} Kamarajar Salai`,
    city: 'Chennai',
    state: 'Tamil Nadu',
    zip: '600004',
    blood_type,
    allergies: [...allergies],
    chronic_conditions: [...chronic_conditions],
    current_medications:
      index === 0 ? [{ name: 'Metformin 500 mg', frequency: 'twice daily' }] : [],
    emergency_contact_name: 'Family contact',
    emergency_contact_phone: '+91 98840 90000',
    emergency_contact_relationship: 'Spouse',
    insurance_provider: index % 2 === 0 ? 'Star Health' : null,
    insurance_policy_number: index % 2 === 0 ? `SH-${7001 + index}` : null,
    is_active: true,
    is_identity_verified: true,
    created_at: daysAgo(220 - index * 24),
    updated_at: daysAgo(index),
  })
);

const patientRef = (index: number) => patients[index % patients.length];
const staffRef = (index: number) => profiles[index % profiles.length];

const appointmentSeed = [
  [0, '09:00:00', 'completed', 'follow-up', 'Blood sugar review', 'normal'],
  [1, '09:20:00', 'in_progress', 'consultation', 'Fever for three days', 'normal'],
  [2, '09:40:00', 'checked_in', 'consultation', 'Wheezing at night', 'high'],
  [3, '10:00:00', 'checked_in', 'follow-up', 'Breathlessness on exertion', 'urgent'],
  [4, '10:20:00', 'scheduled', 'check-up', 'Annual health check', 'normal'],
  [5, '10:40:00', 'scheduled', 'follow-up', 'Spirometry results', 'normal'],
  [6, '11:00:00', 'scheduled', 'consultation', 'Skin rash', 'normal'],
  [7, '11:20:00', 'scheduled', 'follow-up', 'Thyroid dose adjustment', 'low'],
] as const;

export const appointments: Row[] = appointmentSeed.map(
  (
    [patientIndex, scheduled_time, status, appointment_type, reason_for_visit, priority],
    index
  ) => ({
    id: uuid(3, index + 1),
    hospital_id: HOSPITAL_ID,
    patient_id: patientRef(patientIndex).id,
    doctor_id: staffRef(0).id,
    scheduled_date: TODAY,
    scheduled_time,
    duration_minutes: 20,
    status,
    appointment_type,
    reason_for_visit,
    priority,
    queue_number: index + 1,
    check_in_time: status === 'scheduled' ? null : minutesAgo(45 - index * 5),
    notes: null,
    created_at: daysAgo(6),
    updated_at: minutesAgo(30),
    patient: patientRef(patientIndex),
    patients: patientRef(patientIndex),
    doctor: staffRef(0),
    profiles: staffRef(0),
  })
);

/** Last column: what the nurse's checklist says. `null` is "nobody has started". */
const queueSeed = [
  [3, 'waiting', 'emergency', 'red', 6, true, null],
  [2, 'waiting', 'urgent', 'amber', 18, false, 'ready'],
  [1, 'in_service', 'normal', 'green', 34, false, 'ready'],
  [4, 'called', 'normal', 'green', 26, false, 'ready'],
  [5, 'waiting', 'normal', 'green', 41, false, null],
  [7, 'in_prep', 'low', 'green', 12, false, 'started'],
] as const;

export const patient_queue: Row[] = queueSeed.map(
  ([patientIndex, status, priority, triage_acuity, waited, emergency_bypass, prep], index) => ({
    id: uuid(4, index + 1),
    hospital_id: HOSPITAL_ID,
    patient_id: patientRef(patientIndex).id,
    appointment_id: appointments[patientIndex]?.id ?? null,
    queue_number: index + 1,
    priority,
    status,
    department: index % 2 === 0 ? 'General Medicine' : 'Cardiology',
    assigned_to: index % 2 === 0 ? staffRef(0).id : null,
    check_in_time: minutesAgo(waited),
    called_time: status === 'called' ? minutesAgo(2) : null,
    service_start_time: status === 'in_service' ? minutesAgo(9) : null,
    service_end_time: null,
    notes: null,
    created_at: minutesAgo(waited),
    updated_at: minutesAgo(2),
    claimed_by_doctor_id: null,
    claimed_at: null,
    assigned_room: index % 2 === 0 ? 'Room 4' : null,
    triage_acuity,
    emergency_bypass,
    bypass_rationale: emergency_bypass ? 'Acute breathlessness' : null,
    routed_by: null,
    routed_at: null,
    patient: patientRef(patientIndex),
    patients: patientRef(patientIndex),
    assigned_staff: index % 2 === 0 ? staffRef(0) : null,
    appointment: appointments[patientIndex],
    prep: prep
      ? [
          {
            id: uuid(18, index + 1),
            ready_for_doctor: prep === 'ready',
            vitals_completed: true,
            completed_at: prep === 'ready' ? minutesAgo(4) : null,
            created_at: minutesAgo(waited - 2),
            notes: null,
          },
        ]
      : [],
  })
);

const labSeed = [
  [3, 'Serum potassium', 'completed', 'stat', true, 'Biochemistry', 'serum'],
  [0, 'HbA1c', 'in_progress', 'normal', false, 'Biochemistry', 'whole blood'],
  [2, 'Complete blood count', 'sample_collected', 'urgent', false, 'Haematology', 'whole blood'],
  [7, 'Thyroid panel (T3, T4, TSH)', 'pending', 'normal', false, 'Immunoassay', 'serum'],
  [5, 'Arterial blood gas', 'pending', 'urgent', false, 'Biochemistry', 'arterial blood'],
] as const;

/** Scans are lab orders of the category Radiology. One waits for the safety check, one for the report. */
const imagingSeed = [
  [4, 'Ultrasound abdomen and pelvis', 'pending', 'normal', 'Pain on the right side for two days'],
  [6, 'CT head and brain', 'in_progress', 'urgent', 'Fall from a scooter, one episode of vomiting'],
  [1, 'X-ray chest', 'completed', 'normal', 'Cough for three weeks'],
] as const;

const imaging_orders: Row[] = imagingSeed.map(
  ([patientIndex, test_name, status, priority, clinicalIndication], index) => ({
    id: uuid(5, index + 51),
    hospital_id: HOSPITAL_ID,
    patient_id: patientRef(patientIndex).id,
    ordered_by: staffRef(0).id,
    test_name,
    test_category: 'Radiology',
    status,
    priority,
    is_critical: false,
    critical_notified: false,
    critical_notified_at: null,
    results: {
      imaging: {
        modality: (['ultrasound', 'ct', 'xray'] as const)[index],
        anatomicalRegion: (['abdomen_pelvis', 'brain_head', 'chest'] as const)[index],
        contrastProtocol: 'none',
        clinicalIndication,
        ...(status !== 'pending' && {
          preScanSafety: { clearedAt: minutesAgo(40), clearedBy: staffRef(4).id },
        }),
      },
      ...(status === 'completed' && {
        report: {
          findings: 'Both lungs are clear. The heart is of normal size.',
          impression: 'Normal chest X-ray.',
          radiologistName: 'Dr Ananya Krishnan',
          finalizedAt: minutesAgo(25),
        },
      }),
    },
    // As the radiology page writes it when a report is signed.
    result_notes:
      status === 'completed'
        ? 'Impression: Normal chest X-ray.\n\nFindings: Both lungs are clear. The heart is of normal size.\n\nReported by Dr Ananya Krishnan'
        : null,
    ordered_at: minutesAgo(90 - index * 20),
    completed_at: status === 'completed' ? minutesAgo(25) : null,
    created_at: minutesAgo(90 - index * 20),
    updated_at: minutesAgo(25),
    patient: patientRef(patientIndex),
    patients: patientRef(patientIndex),
    ordered_by_profile: staffRef(0),
    doctor: staffRef(0),
  })
);

const sample_orders: Row[] = labSeed.map(
  (
    [patientIndex, test_name, status, priority, is_critical, test_category, specimen_type],
    index
  ) => ({
    id: uuid(5, index + 1),
    hospital_id: HOSPITAL_ID,
    patient_id: patientRef(patientIndex).id,
    ordered_by: staffRef(0).id,
    test_name,
    test_category,
    specimen_type,
    status,
    priority,
    is_critical,
    critical_notified: is_critical,
    critical_notified_at: is_critical ? minutesAgo(8) : null,
    results: is_critical ? { potassium: 6.8, unit: 'mmol/L' } : null,
    result_notes: is_critical ? 'Potassium 6.8 mmol/L. Repeat sample requested.' : null,
    normal_range: is_critical ? '3.5 to 5.1 mmol/L' : null,
    ordered_at: minutesAgo(150 - index * 22),
    collected_at: status === 'pending' ? null : minutesAgo(100 - index * 10),
    completed_at: status === 'completed' ? minutesAgo(9) : null,
    created_at: minutesAgo(150 - index * 22),
    updated_at: minutesAgo(9),
    patient: patientRef(patientIndex),
    patients: patientRef(patientIndex),
    ordered_by_profile: staffRef(0),
    doctor: staffRef(0),
  })
);

export const lab_orders: Row[] = [...sample_orders, ...imaging_orders];

const prescriptionSeed = [
  [0, 'pending', 'Metformin', '500 mg', 'Twice daily', 'normal'],
  [2, 'pending', 'Salbutamol inhaler', '100 mcg', 'As needed', 'urgent'],
  [3, 'approved', 'Furosemide', '40 mg', 'Once daily', 'urgent'],
  [7, 'dispensed', 'Levothyroxine', '75 mcg', 'Once daily', 'normal'],
] as const;

export const prescriptions: Row[] = prescriptionSeed.map(
  ([patientIndex, status, medication_name, dosage, frequency, priority], index) => ({
    id: uuid(6, index + 1),
    hospital_id: HOSPITAL_ID,
    patient_id: patientRef(patientIndex).id,
    prescribed_by: staffRef(0).id,
    consultation_id: null,
    status,
    priority,
    medication_name,
    dosage,
    frequency,
    notes: null,
    verified_by: null,
    dispensed_by: null,
    dispensed_at: status === 'dispensed' ? minutesAgo(25) : null,
    created_at: minutesAgo(90 - index * 15),
    updated_at: minutesAgo(20),
    drug_interactions: [],
    allergy_alerts: [],
    patient: patientRef(patientIndex),
    patients: patientRef(patientIndex),
    prescriber: staffRef(0),
    doctor: staffRef(0),
    items: [
      {
        id: uuid(7, index + 1),
        medication_name,
        dosage,
        frequency,
        duration: '30 days',
        quantity: 60,
        instructions: 'After food',
        is_dispensed: status === 'dispensed',
      },
    ],
    prescription_items: [
      {
        id: uuid(7, index + 1),
        medication_name,
        dosage,
        frequency,
        duration: '30 days',
        quantity: 60,
        instructions: 'After food',
        is_dispensed: status === 'dispensed',
      },
    ],
  })
);

export const medications: Row[] = [
  ['Metformin', 'Metformin hydrochloride', '500 mg', 1240, 300, 2.5],
  ['Furosemide', 'Furosemide', '40 mg', 86, 100, 1.8],
  ['Salbutamol inhaler', 'Salbutamol', '100 mcg', 12, 40, 148],
  ['Levothyroxine', 'Levothyroxine sodium', '75 mcg', 540, 120, 1.95],
  ['Amoxicillin', 'Amoxicillin trihydrate', '500 mg', 0, 200, 6.4],
].map(([name, generic_name, strength, current_stock, minimum_stock, unit_price], index) => ({
  id: uuid(8, index + 1),
  hospital_id: HOSPITAL_ID,
  name,
  generic_name,
  strength,
  category: 'Tablet',
  form: 'tablet',
  unit: 'units',
  manufacturer: 'Example Pharma',
  current_stock,
  minimum_stock,
  unit_price,
  expiry_date: '2027-06-30',
  batch_number: `B${4400 + index}`,
  is_active: true,
  created_at: daysAgo(90),
  updated_at: daysAgo(1),
}));

export const invoices: Row[] = [
  [0, 'paid', 1850, 1850],
  [1, 'pending', 640, 0],
  [2, 'partial', 12480, 5000],
  [3, 'overdue', 148250, 0],
  [5, 'pending', 2300, 0],
].map(([patientIndex, status, total, paid_amount], index) => ({
  id: uuid(9, index + 1),
  hospital_id: HOSPITAL_ID,
  patient_id: patientRef(patientIndex as number).id,
  invoice_number: `INV-2026-${String(812 + index).padStart(5, '0')}`,
  status,
  subtotal: total,
  tax: 0,
  discount: 0,
  total,
  paid_amount,
  due_date: '2026-03-31',
  created_at: daysAgo(index),
  updated_at: daysAgo(index),
  patient: patientRef(patientIndex as number),
  patients: patientRef(patientIndex as number),
  invoice_items: [
    {
      id: uuid(10, index + 1),
      description: 'Outpatient consultation',
      quantity: 1,
      unit_price: total,
      total,
      item_type: 'consultation',
    },
  ],
  items: [
    {
      id: uuid(10, index + 1),
      description: 'Outpatient consultation',
      quantity: 1,
      unit_price: total,
      total,
      item_type: 'consultation',
    },
  ],
  payments: [],
}));

export const consultations: Row[] = [
  [1, 'clinical_assessment', 2],
  [0, 'completed', 5],
].map(([patientIndex, status, current_step], index) => ({
  id: uuid(11, index + 1),
  hospital_id: HOSPITAL_ID,
  patient_id: patientRef(patientIndex as number).id,
  doctor_id: staffRef(0).id,
  nurse_id: null,
  appointment_id: null,
  status,
  current_step,
  chief_complaint: index === 0 ? 'Fever and body ache for three days' : 'Blood sugar review',
  vitals: {},
  symptoms: [],
  diagnoses: [],
  provisional_diagnosis: [],
  final_diagnosis: [],
  prescriptions: [],
  lab_orders: [],
  referrals: [],
  started_at: minutesAgo(30 + index * 60),
  completed_at: status === 'completed' ? minutesAgo(40) : null,
  created_at: minutesAgo(30 + index * 60),
  updated_at: minutesAgo(5),
  patient: patientRef(patientIndex as number),
  patients: patientRef(patientIndex as number),
  doctor: staffRef(0),
}));

export const vital_signs: Row[] = [0, 2, 3].map((patientIndex, index) => ({
  id: uuid(12, index + 1),
  hospital_id: HOSPITAL_ID,
  patient_id: patientRef(patientIndex).id,
  recorded_by: staffRef(2).id,
  recorded_at: minutesAgo(20 + index * 7),
  created_at: minutesAgo(20 + index * 7),
  temperature: 37,
  blood_pressure_systolic: 128 + index * 12,
  blood_pressure_diastolic: 82,
  heart_rate: 78 + index * 14,
  respiratory_rate: 16 + index * 3,
  oxygen_saturation: 98 - index * 3,
  weight: 64,
  height: 162,
  pain_level: 2,
  notes: null,
  patient: patientRef(patientIndex),
}));

export const notifications: Row[] = [
  [
    'critical_lab',
    'Potassium 6.8 mmol/L',
    'Balasubramaniam Venkataraghavan needs review now.',
    'urgent',
    8,
    false,
  ],
  [
    'appointment',
    'Next patient checked in',
    'Fatima Begum is waiting in General Medicine.',
    'normal',
    18,
    false,
  ],
  ['system', 'Backup finished', 'Nightly backup finished at 02:00.', 'low', 460, true],
].map(([type, title, message, priority, minutes, is_read], index) => ({
  id: uuid(13, index + 1),
  hospital_id: HOSPITAL_ID,
  recipient_id: uuid(2, 1),
  type,
  title,
  message,
  priority,
  is_read,
  read_at: null,
  category: 'clinical',
  action_url: null,
  created_at: minutesAgo(minutes as number),
}));

export const activity_logs: Row[] = [
  ['patient_check_in', 'appointment', 12],
  ['prescription_dispense', 'prescription', 25],
  ['lab_result_entry', 'lab_order', 41],
  ['consultation_start', 'consultation', 58],
].map(([action_type, entity_type, minutes], index) => ({
  id: uuid(14, index + 1),
  hospital_id: HOSPITAL_ID,
  user_id: staffRef(index).id,
  action_type,
  entity_type,
  entity_id: null,
  details: {},
  severity: 'info',
  ip_address: null,
  user_agent: null,
  created_at: minutesAgo(minutes as number),
  user: staffRef(index),
  profile: staffRef(index),
  profiles: staffRef(index),
}));

export const user_roles: Row[] = staffSeed.map(([, , role], index) => ({
  id: uuid(15, index + 1),
  user_id: uuid(2, index + 1),
  hospital_id: HOSPITAL_ID,
  role,
  assigned_at: daysAgo(300),
  profile: staffRef(index),
  profiles: staffRef(index),
}));

export const payments: Row[] = [
  {
    id: uuid(16, 1),
    hospital_id: HOSPITAL_ID,
    invoice_id: uuid(9, 1),
    amount: 1850,
    payment_method: 'upi',
    payment_date: minutesAgo(35),
    created_at: minutesAgo(35),
    patient_id: patientRef(0).id,
  },
  {
    id: uuid(16, 2),
    hospital_id: HOSPITAL_ID,
    invoice_id: uuid(9, 3),
    amount: 5000,
    payment_method: 'cash',
    payment_date: minutesAgo(80),
    created_at: minutesAgo(80),
    patient_id: patientRef(2).id,
  },
];

export const departments: Row[] = [
  'General Medicine',
  'Cardiology',
  'Emergency',
  'Paediatrics',
].map((name, index) => ({
  id: uuid(17, index + 1),
  hospital_id: HOSPITAL_ID,
  name,
  is_active: true,
}));

export const hospitals: Row[] = [
  {
    id: HOSPITAL_ID,
    name: 'Test General Hospital',
    city: 'Chennai',
    state: 'Tamil Nadu',
    phone: '+91 44 4000 0000',
    email: 'desk@example.org',
    address: '1 Marina Road',
    zip: '600004',
    license_number: 'TN-0001',
    is_active: true,
  },
];

/** One discharge at each stop. Pharmacy and billing work side by side (ADR-0014). */
export const discharge_workflows: Row[] = (
  [
    [0, 'staging', 'pharmacist', true, false, true, 190],
    [5, 'staging', 'billing', true, true, false, 145],
    [7, 'in_progress', 'nurse', true, true, true, 60],
    [2, 'completed', 'completed', true, true, true, 1500],
  ] as const
).map(
  (
    [patientIndex, status, current_step, doctor_signed, pharmacy_cleared, billing_cleared, minutes],
    index
  ) => ({
    id: uuid(19, index + 1),
    hospital_id: HOSPITAL_ID,
    patient_id: patientRef(patientIndex).id,
    initiated_by: staffRef(0).id,
    status,
    current_step,
    doctor_signed,
    pharmacy_cleared,
    billing_cleared,
    rejection_reason: null,
    clinical_notes: {
      diagnosis: 'Community-acquired pneumonia',
      goingTo: 'home',
      condition: 'Stable',
      followUpDate: '2026-03-24',
      followUpWith: 'Dr Ananya Iyer',
      instructions: 'Come back at once if breathing gets harder.',
    },
    metadata: { history: [] },
    created_at: minutesAgo(minutes),
    updated_at: minutesAgo(Math.round(minutes / 2)),
    patient: patientRef(patientIndex),
  })
);

export const task_assignments: Row[] = (
  [
    [0, 'Call about HbA1c result', 'follow_up', 'high', 'pending', 60],
    [5, 'Refer to pulmonology', 'referral', 'medium', 'pending', -180],
    [2, 'Arrange spirometry', 'follow_up', 'low', 'in_progress', -1440],
  ] as const
).map(([patientIndex, title, task_type, priority, status, overdueBy], index) => ({
  id: uuid(20, index + 1),
  hospital_id: HOSPITAL_ID,
  title,
  description: null,
  notes: null,
  task_type,
  priority,
  status,
  due_date: minutesAgo(overdueBy),
  completed_at: null,
  assigned_to: staffRef(0).id,
  assigned_by: staffRef(0).id,
  patient_id: patientRef(patientIndex).id,
  patient: patientRef(patientIndex),
  assignee: staffRef(0),
  assigner: staffRef(0),
  created_at: minutesAgo(300),
  updated_at: minutesAgo(300),
}));

export const shift_handovers: Row[] = [
  {
    id: uuid(21, 1),
    hospital_id: HOSPITAL_ID,
    shift_type: 'night',
    shift_date: '2026-03-16',
    status: 'pending',
    outgoing_nurse_id: staffRef(3).id,
    incoming_nurse_id: null,
    critical_patients: [
      {
        patient_id: patientRef(3).id,
        patient_name: 'Balasubramaniam Venkataraghavan',
        notes: 'Potassium 6.8 mmol/L, repeat sample sent at 08:50.',
      },
    ],
    pending_tasks: ['Repeat ECG at 10:00'],
    notes: 'Quiet night in General Medicine.',
    handover_time: minutesAgo(150),
    acknowledged_at: null,
    created_at: minutesAgo(150),
    updated_at: minutesAgo(150),
    outgoing_nurse: staffRef(3),
    incoming_nurse: null,
  },
];

export const medication_administrations: Row[] = [
  {
    id: uuid(22, 1),
    hospital_id: HOSPITAL_ID,
    patient_id: patientRef(3).id,
    prescription_id: uuid(6, 3),
    prescription_item_id: uuid(7, 3),
    medication_name: 'Furosemide',
    dosage: '40 mg',
    route: 'oral',
    status: 'given',
    scheduled_time: null,
    administered_at: minutesAgo(100),
    administered_by: staffRef(3).id,
    witness_id: null,
    notes: null,
    created_at: minutesAgo(100),
    patient: patientRef(3),
    nurse: staffRef(3),
  },
];

export const tables: Record<string, Row[]> = {
  activity_logs,
  appointments,
  consultations,
  departments,
  discharge_workflows,
  hospitals,
  invoices,
  lab_orders,
  medication_administrations,
  medications,
  notifications,
  patient_queue,
  patients,
  payments,
  prescriptions,
  profiles,
  shift_handovers,
  task_assignments,
  user_roles,
  vital_signs,
};

export const rpcResults: Record<string, unknown> = {
  get_doctor_stats: {
    todaysPatients: 14,
    completedConsultations: 5,
    pendingLabs: 3,
    avgConsultationDuration: 14,
    pendingLabReviews: 3,
    pendingPrescriptions: 2,
    pendingFollowUps: 4,
  },
  get_next_queue_number: 7,
  detect_workflow_bottlenecks: [],
};
