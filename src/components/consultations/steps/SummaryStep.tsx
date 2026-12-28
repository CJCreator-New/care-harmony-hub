import type { ReactNode } from 'react';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Consultation } from '@/hooks/useConsultations';
import { VitalsTrendChart } from '@/components/consultations/VitalsTrendChart';
import { StepHeading, StepSection } from './StepSection';

const SOAP_FIELDS = [
  {
    key: 'soap_subjective',
    label: "S - Subjective (Patient's Report)",
    placeholder:
      "Patient's chief complaint, history of present illness, relevant medical history...",
  },
  {
    key: 'soap_objective',
    label: 'O - Objective (Clinical Findings)',
    placeholder: 'Physical examination findings, vital signs, lab results, imaging...',
  },
  {
    key: 'soap_assessment',
    label: 'A - Assessment (Diagnosis)',
    placeholder: 'Clinical impression, differential diagnosis, diagnostic reasoning...',
  },
  {
    key: 'soap_plan',
    label: 'P - Plan (Management)',
    placeholder: 'Treatment plan, medications, follow-up, patient education...',
  },
];

interface SummaryStepProps {
  data: Record<string, any>;
  onUpdate: (field: string, value: any) => void;
  consultation: Consultation;
}

export function SummaryStep({ data, onUpdate, consultation }: SummaryStepProps) {
  const sanitizeClinicalText = (value: unknown) => {
    if (typeof value !== 'string') return '';
    return value.startsWith('__ENCRYPTED__') ? '' : value;
  };

  const hasPrescriptions = (data.prescriptions?.length || 0) > 0;
  const hasLabOrders = (data.lab_orders?.length || 0) > 0;

  const notifications = [
    {
      key: 'pharmacy_notified',
      label: 'Notify Pharmacy (for prescriptions)',
      hint: hasPrescriptions ? null : 'Add a prescription to enable this.',
    },
    {
      key: 'lab_notified',
      label: 'Notify Laboratory (for lab orders)',
      hint: hasLabOrders ? null : 'Add a lab order to enable this.',
    },
    { key: 'billing_notified', label: 'Notify Billing Department', hint: null },
  ];

  return (
    <div className="space-y-6">
      <StepHeading
        title="Summary & Handoff"
        description="Review the consultation and prepare for handoff"
      />

      <dl aria-label="Consultation summary" className="divide-y border-y text-sm">
        <SummaryRow label="Chief Complaint">
          {sanitizeClinicalText(data.chief_complaint) || 'Not documented'}
        </SummaryRow>
        <SummaryRow label="Final Diagnosis">
          {data.final_diagnosis?.length > 0 ? (
            <ul className="space-y-1">
              {data.final_diagnosis.map((dx: string) => (
                <li key={dx}>{dx}</li>
              ))}
            </ul>
          ) : (
            'No diagnoses confirmed'
          )}
        </SummaryRow>
        <SummaryRow label={`Prescriptions (${data.prescriptions?.length || 0})`}>
          {hasPrescriptions ? (
            <ul className="space-y-1">
              {data.prescriptions.map((rx: any) => (
                <li key={`${rx.medication_name}-${rx.dosage}-${rx.frequency}`}>
                  {[rx.medication_name, rx.dosage, rx.frequency].filter(Boolean).join(', ')}
                </li>
              ))}
            </ul>
          ) : (
            'No prescriptions'
          )}
        </SummaryRow>
        <SummaryRow label={`Lab Orders (${data.lab_orders?.length || 0})`}>
          {hasLabOrders ? (
            <ul className="space-y-1">
              {data.lab_orders.map((order: any) => (
                <li key={`${order.test}-${order.priority}`}>
                  {order.test} ({order.priority})
                </li>
              ))}
            </ul>
          ) : (
            'No lab orders'
          )}
        </SummaryRow>
      </dl>

      <div className="space-y-2">
        <Label htmlFor="clinical_notes">Clinical Notes</Label>
        <Textarea
          id="clinical_notes"
          placeholder="Additional clinical notes and observations..."
          className="min-h-24"
          value={sanitizeClinicalText(data.clinical_notes)}
          onChange={(e) => onUpdate('clinical_notes', e.target.value)}
        />
      </div>

      <StepSection title="SOAP Notes">
        {SOAP_FIELDS.map((field) => (
          <div key={field.key} className="space-y-2">
            <Label htmlFor={field.key}>{field.label}</Label>
            <Textarea
              id={field.key}
              placeholder={field.placeholder}
              className="min-h-20"
              value={
                sanitizeClinicalText(data[field.key]) ||
                (field.key === 'soap_subjective' ? sanitizeClinicalText(data.chief_complaint) : '')
              }
              onChange={(e) => onUpdate(field.key, e.target.value)}
            />
          </div>
        ))}
      </StepSection>

      <StepSection
        title="Vitals trends"
        description="Historical tracking of physiological indicators."
      >
        <VitalsTrendChart />
      </StepSection>

      <StepSection title="Follow-up">
        <div className="space-y-2">
          <Label htmlFor="follow_up_date">Follow-up Date</Label>
          <Input
            id="follow_up_date"
            type="date"
            className="sm:w-56"
            value={data.follow_up_date || ''}
            onChange={(e) => onUpdate('follow_up_date', e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="follow_up_notes">Follow-up Instructions</Label>
          <Textarea
            id="follow_up_notes"
            placeholder="Instructions for follow-up..."
            value={data.follow_up_notes || ''}
            onChange={(e) => onUpdate('follow_up_notes', e.target.value)}
          />
        </div>
      </StepSection>

      <StepSection title="Handoff & Notifications">
        <div className="space-y-2">
          <Label htmlFor="handoff_notes">Handoff Notes</Label>
          <Textarea
            id="handoff_notes"
            placeholder="Notes for pharmacy, lab, or billing..."
            value={data.handoff_notes || ''}
            onChange={(e) => onUpdate('handoff_notes', e.target.value)}
          />
        </div>
        <fieldset className="space-y-3">
          <legend className="text-sm font-medium">Notify Departments</legend>
          {notifications.map((item) => (
            <div key={item.key} className="flex items-start gap-3">
              <Checkbox
                id={item.key}
                checked={data[item.key] || false}
                disabled={Boolean(item.hint)}
                aria-describedby={item.hint ? `${item.key}-hint` : undefined}
                onCheckedChange={(checked) => onUpdate(item.key, checked)}
              />
              <div className="text-sm">
                <label htmlFor={item.key} className="cursor-pointer">
                  {item.label}
                </label>
                {item.hint && (
                  <p id={`${item.key}-hint`} className="text-muted-foreground">
                    {item.hint}
                  </p>
                )}
              </div>
            </div>
          ))}
        </fieldset>
      </StepSection>
    </div>
  );
}

function SummaryRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}
