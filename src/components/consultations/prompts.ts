import type { EXAM_SYSTEMS } from './visitRules';

type ExamSystem = (typeof EXAM_SYSTEMS)[number]['key'];

/**
 * Prompts to answer, by complaint or specialty. They are questions, never answers: a finding that
 * nobody has looked for must not reach the record.
 */
export interface VisitTemplate {
  id: string;
  specialty: string;
  description: string;
  history: string[];
  examination: Partial<Record<ExamSystem, string[]>>;
  tests: string[];
}

export const HISTORY_PROMPTS = {
  OLDCARTS: [
    'Onset',
    'Location',
    'Duration',
    'Character',
    'Aggravating factors',
    'Relieving factors',
    'Timing',
    'Severity (1-10)',
  ],
  OPQRST: ['Onset', 'Provocation', 'Quality', 'Radiation', 'Severity (1-10)', 'Timing'],
} as const;

export const TEMPLATES: VisitTemplate[] = [
  {
    id: 'general',
    specialty: 'General medicine',
    description: 'Check-ups and long-term conditions',
    history: [
      'Onset',
      'Duration',
      'Other symptoms',
      'Past illness',
      'Medicines taken',
      'Smoking and alcohol',
    ],
    examination: {
      cardiovascular: ['Heart sounds', 'Ankle swelling'],
      respiratory: ['Breath sounds'],
      gastrointestinal: ['Tenderness', 'Liver and spleen'],
    },
    tests: ['CBC', 'HbA1c', 'Lipid profile', 'Kidney function', 'TSH', 'Urine routine'],
  },
  {
    id: 'cardiology',
    specialty: 'Cardiology',
    description: 'Chest pain, palpitations, breathlessness, high blood pressure',
    history: [
      'Onset',
      'Character of pain',
      'Radiation',
      'Severity (1-10)',
      'With effort or at rest',
      'Breathlessness',
      'Palpitations',
      'Sweating or nausea',
    ],
    examination: {
      cardiovascular: [
        'Pulse and rhythm',
        'Heart sounds',
        'Murmurs',
        'Neck veins',
        'Ankle swelling',
      ],
      respiratory: ['Breath sounds', 'Crackles'],
    },
    tests: ['ECG', 'Troponin I', 'Lipid profile', 'CBC', 'Kidney function'],
  },
  {
    id: 'respiratory',
    specialty: 'Chest medicine',
    description: 'Cough, asthma, COPD, breathlessness',
    history: [
      'Onset',
      'Cough',
      'Sputum',
      'Wheeze',
      'Fever',
      'Weight loss',
      'Smoking and exposures',
      'Contact with TB',
    ],
    examination: {
      respiratory: ['Breathing effort', 'Breath sounds', 'Wheeze', 'Crackles', 'Percussion'],
    },
    tests: ['Chest X-ray', 'CBC', 'Sputum for AFB', 'Spirometry'],
  },
  {
    id: 'pediatrics',
    specialty: 'Paediatrics',
    description: 'Fever, infections, growth and development',
    history: [
      'Told by',
      'Onset',
      'Fever',
      'Feeding',
      'Activity',
      'Urine and stools',
      'Vaccines',
      'Milestones',
    ],
    examination: {
      general: ['Alertness', 'Hydration'],
      heent: ['Ears', 'Throat'],
      respiratory: ['Breathing effort', 'Breath sounds'],
      skin: ['Rash'],
    },
    tests: ['CBC', 'Malaria test', 'Dengue NS1', 'Urine routine'],
  },
  {
    id: 'orthopedics',
    specialty: 'Orthopaedics',
    description: 'Joint pain, fractures, injuries',
    history: [
      'Injury and how it happened',
      'Site',
      'Onset',
      'Severity (1-10)',
      'Swelling',
      'What makes it worse',
      'Earlier injury',
    ],
    examination: {
      musculoskeletal: ['Swelling and deformity', 'Tenderness', 'Movement', 'Strength'],
      neurological: ['Sensation beyond the injury', 'Pulse beyond the injury'],
    },
    tests: ['X-ray', 'CBC', 'ESR', 'CRP', 'Uric acid', 'Vitamin D'],
  },
  {
    id: 'neurology',
    specialty: 'Neurology',
    description: 'Headache, fits, stroke, numbness',
    history: [
      'Onset',
      'Headache',
      'Fits',
      'Weakness or numbness',
      'Vision',
      'Speech',
      'Memory and mood',
    ],
    examination: {
      neurological: [
        'Alertness',
        'Cranial nerves',
        'Strength',
        'Sensation',
        'Reflexes',
        'Coordination and gait',
      ],
    },
    tests: ['CBC', 'Fasting blood sugar', 'TSH', 'Vitamin B12', 'MRI brain'],
  },
  {
    id: 'endocrinology',
    specialty: 'Diabetes and thyroid',
    description: 'Diabetes, thyroid and other hormone conditions',
    history: [
      'Home sugar readings',
      'Low sugar episodes',
      'Weight change',
      'Thirst and urination',
      'Heat or cold intolerance',
      'Medicines taken',
    ],
    examination: {
      general: ['Weight', 'Thyroid', 'Tremor'],
      neurological: ['Feeling in the feet'],
      skin: ['Wounds on the feet'],
    },
    tests: ['HbA1c', 'Fasting blood sugar', 'TSH', 'Kidney function', 'Urine albumin'],
  },
  {
    id: 'ent',
    specialty: 'Ear, nose and throat',
    description: 'Ear pain, blocked nose, sore throat, dizziness',
    history: [
      'Onset',
      'Ear pain or discharge',
      'Hearing',
      'Dizziness',
      'Nose block or bleeding',
      'Throat pain',
      'Voice change',
    ],
    examination: { heent: ['Ears', 'Nose', 'Throat', 'Neck glands'] },
    tests: ['Throat swab', 'Audiogram', 'CBC'],
  },
  {
    id: 'ophthalmology',
    specialty: 'Eye',
    description: 'Vision change, pain, redness',
    history: [
      'Which eye',
      'Onset',
      'Vision change',
      'Pain',
      'Discharge',
      'Light hurts',
      'Floaters or flashes',
      'Injury',
    ],
    examination: {
      heent: ['Vision right', 'Vision left', 'Pupils', 'Eye movement', 'Front of the eye'],
    },
    tests: ['Eye pressure', 'Visual field test', 'Fundus photograph'],
  },
  {
    id: 'emergency',
    specialty: 'Emergency',
    description: 'Sudden illness and injury',
    history: [
      'What happened',
      'When',
      'Pain (1-10)',
      'Loss of consciousness',
      'Last food or drink',
      'Medicines taken',
    ],
    examination: {
      general: ['Airway', 'Breathing', 'Circulation', 'Glasgow coma scale', 'Injuries seen'],
    },
    tests: ['CBC', 'Kidney function', 'ECG', 'Chest X-ray', 'Blood group', 'Troponin I'],
  },
];

const KNOWN = new Set<string>([
  ...Object.values(HISTORY_PROMPTS).flat(),
  ...TEMPLATES.flatMap(({ history, examination }) => [
    ...history,
    ...Object.values(examination).flat(),
  ]),
]);
const promptOf = (line = '') => {
  const [heading] = line.split(':');
  return line.includes(':') && KNOWN.has(heading.trim()) ? heading.trim() : null;
};
const isUnanswered = (line: string) => promptOf(line) !== null && line.trim().endsWith(':');

/** Adds the prompts below what is there. Text that somebody typed is never changed. */
export function addPrompts(text: string | undefined, prompts: readonly string[]): string {
  const current = text?.trimEnd() ?? '';
  const asked = new Set(current.split('\n').map(promptOf));
  const lines = prompts.filter((prompt) => !asked.has(prompt)).map((prompt) => `${prompt}: `);
  return [current, ...lines].filter(Boolean).join('\n');
}

/** Removes the prompts nobody answered, so that the record has no empty headings. */
export function dropUnanswered(text: string): string {
  const lines = text.split('\n');
  return lines
    .filter((line, index) => {
      if (!isUnanswered(line)) return true;
      // The answer may stand on the line below.
      const next = lines[index + 1];
      return Boolean(next?.trim()) && promptOf(next) === null;
    })
    .join('\n')
    .trimEnd();
}
