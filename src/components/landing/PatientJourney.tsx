import { Check, Circle, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

import { PriorityBadge } from '@/components/common/PriorityBadge';
import { Badge } from '@/components/ui/badge';
import { formatCurrency } from '@/lib/format';

const VITALS = [
  ['BP', '148/92'],
  ['HR', '96'],
  ['SpO₂', '97%'],
  ['NEWS2', '1'],
];

const SIGN_OFFS = [
  { label: 'Doctor', done: true },
  { label: 'Pharmacy', done: true },
  { label: 'Billing', done: true },
  { label: 'Nurse', done: false },
];

const STEPS: { name: string; who: string; text: string; record: ReactNode }[] = [
  {
    name: 'Check-in',
    who: 'Reception',
    text: 'Reception checks the patient in. The patient gets a token and joins the queue, which is ordered by priority and then by token.',
    record: (
      <>
        <span className="identifier font-semibold">#7</span>
        <PriorityBadge priority="normal" />
        <span className="text-muted-foreground">Waiting 4 min</span>
      </>
    ),
  },
  {
    name: 'Vitals',
    who: 'Nurse',
    text: 'The nurse records the vital signs and the app works out the NEWS2 score. In patient prep, critical vital signs send the assigned doctor a notification.',
    record: VITALS.map(([label, value]) => (
      <span key={label}>
        <span className="text-muted-foreground">{label}</span>{' '}
        <span className="font-semibold tabular-nums">{value}</span>
      </span>
    )),
  },
  {
    name: 'Consultation',
    who: 'Doctor',
    text: 'The doctor opens the visit with vitals, allergies and chronic conditions in view, then orders tests and prescribes. Allergy and interaction checks run before a prescription is sent.',
    record: (
      <Badge variant="destructive">
        <TriangleAlert aria-hidden="true" />
        Allergy: penicillin
      </Badge>
    ),
  },
  {
    name: 'Laboratory',
    who: 'Lab technician',
    text: 'The order moves from sample collected to in analysis to completed, and the doctor can open the result.',
    record: (
      <>
        <span className="font-medium">Serum potassium</span>
        <span className="tabular-nums">4.4 mmol/L</span>
        <Badge variant="success">Completed</Badge>
      </>
    ),
  },
  {
    name: 'Pharmacy',
    who: 'Pharmacist',
    text: 'The Dispense button appears only after the prescription is approved in the pharmacy. The safety checks run again at approval, and a check that cannot run blocks it until a manual review is recorded.',
    record: (
      <>
        <span className="font-medium">Amlodipine 5 mg</span>
        <Badge variant="info">Approved</Badge>
      </>
    ),
  },
  {
    name: 'Billing',
    who: 'Reception',
    text: 'Reception raises the invoice and records the payment. Doctors and nurses cannot open billing.',
    record: (
      <>
        <span className="font-semibold tabular-nums">{formatCurrency(1450)}</span>
        <Badge variant="success">Paid</Badge>
      </>
    ),
  },
  {
    name: 'Discharge',
    who: 'Doctor, pharmacist, billing, nurse',
    text: "After the doctor signs, pharmacy and billing clear their parts. The nurse's release is refused until all three are done.",
    record: SIGN_OFFS.map(({ label, done }) => (
      <span key={label} className="inline-flex items-center gap-1.5">
        {done ? (
          <Check className="size-4 text-success" aria-hidden="true" />
        ) : (
          <Circle className="size-4 text-muted-foreground" aria-hidden="true" />
        )}
        {label}
        <span className="sr-only">{done ? 'signed off' : 'next'}</span>
      </span>
    )),
  },
];

/** One made-up patient, seven steps, each with an example of what it records. */
export function PatientJourney() {
  return (
    <ol className="cq mt-10 border-b">
      {STEPS.map((step, index) => (
        <li
          key={step.name}
          className="grid gap-x-8 gap-y-3 border-t py-5 cq-md:grid-cols-[2rem_11rem_minmax(0,1fr)] cq-xl:grid-cols-[2rem_11rem_minmax(0,1fr)_21rem] cq-xl:items-baseline"
        >
          <span
            aria-hidden="true"
            className="hidden text-sm tabular-nums text-muted-foreground cq-md:block"
          >
            {index + 1}
          </span>
          <div>
            <h3 className="text-base font-semibold">{step.name}</h3>
            <p className="text-sm text-muted-foreground">{step.who}</p>
          </div>
          <p className="max-w-measure">{step.text}</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm cq-md:col-start-3 cq-xl:col-start-4">
            {step.record}
          </div>
        </li>
      ))}
    </ol>
  );
}
