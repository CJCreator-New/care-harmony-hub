import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { OctagonAlert } from 'lucide-react';
import { toast } from 'sonner';

import { Field } from '@/components/inventory/Field';
import { ChoiceGroup } from '@/components/lab/ChoiceGroup';
import { labResults, orderNoteOf } from '@/components/lab/labOrder';
import { LabOrderSummary } from '@/components/lab/LabOrderSummary';
import { NotSaved, OrderDialog } from '@/components/lab/OrderDialog';
import { fullName } from '@/components/patients/patientFormat';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { useSaveReading, type RadiologyOrder } from '@/hooks/useRadiologyOrders';
import { CRITICAL_RADIOLOGY_FINDINGS } from '@/lib/clinical/radiologyWorkflowRules';
import { imagingOf, reportOf } from './imaging';

const FINDINGS = [
  ...CRITICAL_RADIOLOGY_FINDINGS.map(({ code, name }) => ({ value: code, label: name })),
  { value: 'OTHER', label: 'Another critical finding' },
];

const dayAndTime = (iso: string) => format(parseISO(iso), 'd MMM yyyy, HH:mm');

const isWebLink = (text: string) => {
  try {
    return ['https:', 'http:'].includes(new URL(text).protocol);
  } catch {
    return false;
  }
};

/** A dose as typed, null when the field is empty, undefined when it is not a number. */
const doseOf = (text: string) => {
  if (!text.trim()) return null;
  const value = Number(text.trim().replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? value : undefined;
};

function SignedReport({ order, onClose }: { order: RadiologyOrder; onClose: () => void }) {
  const report = reportOf(order);
  const { criticalFindingCode } = imagingOf(order);
  const { acknowledgment } = labResults(order);
  const finding = CRITICAL_RADIOLOGY_FINDINGS.find(({ code }) => code === criticalFindingCode);
  const dose = [
    report?.doseDlp && `DLP ${report.doseDlp} mGy·cm`,
    report?.doseCtdiVol && `CTDIvol ${report.doseCtdiVol} mGy`,
  ].filter(Boolean);
  const parts = [
    ['Impression', report?.impression ?? order.result_notes],
    ['Findings', report?.findings],
    ['Reason for the scan', report?.clinicalHistory],
    ['How it was done', report?.technique],
    ['Compared with', report?.comparison],
    ['Dose', dose.join(', ')],
    ['Reported by', report && `${report.radiologistName}, ${dayAndTime(report.finalizedAt)}`],
  ] as const;
  return (
    <>
      <DialogHeader>
        <DialogTitle>Radiology report</DialogTitle>
        <DialogDescription>This report is signed and cannot be changed here.</DialogDescription>
      </DialogHeader>
      <LabOrderSummary order={order} />
      {order.is_critical && (
        <Alert variant="destructive">
          <OctagonAlert aria-hidden="true" />
          <AlertTitle>Critical finding{finding && `: ${finding.name}`}</AlertTitle>
          <AlertDescription>
            {acknowledgment
              ? `Read back by ${acknowledgment.clinicianName}, ${dayAndTime(acknowledgment.acknowledgedAt)}.`
              : 'No read-back is recorded yet.'}
          </AlertDescription>
        </Alert>
      )}
      <dl className="space-y-4 text-sm">
        {parts.map(
          ([label, text]) =>
            text && (
              <div key={label}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="whitespace-pre-line break-words">{text}</dd>
              </div>
            )
        )}
      </dl>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      </DialogFooter>
    </>
  );
}

interface ReportFormProps {
  order: RadiologyOrder;
  onClose: () => void;
  /** A critical finding is saved. Somebody has to be told now and say it back. */
  onCritical: (order: RadiologyOrder) => void;
}

function ReportForm({ order, onClose, onCritical }: ReportFormProps) {
  const { profile } = useAuth();
  const imaging = imagingOf(order);
  const save = useSaveReading();

  const [text, setText] = useState({
    findings: '',
    impression: imaging.preliminaryRead?.impression ?? '',
    clinicalHistory: imaging.clinicalIndication ?? orderNoteOf(order) ?? '',
    technique: '',
    comparison: '',
    studyLink: imaging.studyLink ?? '',
    doseDlp: '',
    doseCtdiVol: '',
  });
  const [isCritical, setIsCritical] = useState(!!order.is_critical);
  const [finding, setFinding] = useState(imaging.criticalFindingCode ?? '');
  const [problems, setProblems] = useState<Partial<Record<keyof typeof text | 'finding', string>>>(
    {}
  );

  const submit = (final: boolean) => {
    if (!profile) return;
    const doseDlp = doseOf(text.doseDlp);
    const doseCtdiVol = doseOf(text.doseCtdiVol);
    const studyLink = text.studyLink.trim();
    const found: typeof problems = {
      ...(final && !text.findings.trim() && { findings: 'Write what the images show.' }),
      ...(!text.impression.trim() && { impression: 'Write the impression.' }),
      ...(isCritical && !finding && { finding: 'Choose the critical finding.' }),
      ...(studyLink &&
        !isWebLink(studyLink) && {
          studyLink: 'This is not a link. It should start with https://',
        }),
      ...(doseDlp === undefined && { doseDlp: 'Type a number, or leave it empty.' }),
      ...(doseCtdiVol === undefined && { doseCtdiVol: 'Type a number, or leave it empty.' }),
    };
    setProblems(found);
    const [first] = Object.keys(found);
    if (first) {
      document.getElementById(`report-${first}`)?.focus();
      return;
    }
    const reading = {
      impression: text.impression.trim(),
      radiologistName: fullName(profile),
      isCritical,
      criticalFindingCode: isCritical ? finding : null,
      studyLink: studyLink || null,
    };
    save.mutate(
      {
        order,
        reading: final
          ? {
              final,
              ...reading,
              clinicalHistory: text.clinicalHistory.trim(),
              technique: text.technique.trim(),
              comparison: text.comparison.trim(),
              findings: text.findings.trim(),
              doseDlp,
              doseCtdiVol,
            }
          : { final, ...reading },
      },
      {
        onSuccess: ({ order: saved, doctorTold }) => {
          const done = final ? 'Report signed.' : 'First impression saved.';
          onClose();
          if (!isCritical) {
            toast.success(done);
            return;
          }
          toast.warning(done, {
            description: doctorTold
              ? 'The ordering doctor has a message in the app. Phone them as well.'
              : 'No doctor was messaged. Phone the ordering doctor now.',
            duration: 12_000,
          });
          onCritical(saved);
        },
      }
    );
  };

  /** Everything the label, the error and the control need to belong together. */
  const field = (key: keyof typeof text) => ({
    id: `report-${key}`,
    value: text[key],
    'aria-invalid': !!problems[key],
    'aria-describedby': problems[key] ? `report-${key}-error` : undefined,
    onChange: ({ target }: { target: { value: string } }) => {
      setText((now) => ({ ...now, [key]: target.value }));
      setProblems((now) => ({ ...now, [key]: undefined }));
    },
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>Radiology report</DialogTitle>
        <DialogDescription>
          If the doctor cannot wait for the full report, save the first impression.
        </DialogDescription>
      </DialogHeader>
      <LabOrderSummary order={order} />

      <div className="space-y-4">
        <Field id="report-findings" label="Findings *" error={problems.findings}>
          <Textarea rows={5} {...field('findings')} />
        </Field>
        <Field id="report-impression" label="Impression *" error={problems.impression}>
          <Textarea rows={3} {...field('impression')} />
        </Field>

        <div className="flex items-start gap-3">
          <Checkbox
            id="report-critical"
            className="mt-0.5"
            checked={isCritical}
            onCheckedChange={(checked) => setIsCritical(checked === true)}
          />
          <Label htmlFor="report-critical" className="font-normal leading-normal">
            Critical finding: a doctor must know now
          </Label>
        </div>
        {isCritical && (
          <div id="report-finding" tabIndex={-1} className="space-y-2">
            <ChoiceGroup
              label="Which finding? *"
              value={finding}
              onValueChange={(code) => {
                setFinding(code);
                setProblems((now) => ({ ...now, finding: undefined }));
              }}
              options={FINDINGS}
            />
            {problems.finding && (
              <p role="alert" className="text-sm text-destructive">
                {problems.finding}
              </p>
            )}
          </div>
        )}

        <Field id="report-clinicalHistory" label="Reason for the scan">
          <Textarea rows={2} {...field('clinicalHistory')} />
        </Field>
        <Field id="report-technique" label="How it was done (optional)">
          <Textarea rows={2} {...field('technique')} />
        </Field>
        <Field id="report-comparison" label="Compared with (optional)">
          <Input
            autoComplete="off"
            placeholder="Chest X-ray of 3 Mar 2026"
            {...field('comparison')}
          />
        </Field>
        <Field
          id="report-studyLink"
          label="Link to the images (optional)"
          error={problems.studyLink}
        >
          <Input inputMode="url" autoComplete="off" {...field('studyLink')} />
        </Field>
        {imaging.modality === 'ct' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="report-doseDlp" label="DLP (mGy·cm, optional)" error={problems.doseDlp}>
              <Input inputMode="decimal" autoComplete="off" {...field('doseDlp')} />
            </Field>
            <Field
              id="report-doseCtdiVol"
              label="CTDIvol (mGy, optional)"
              error={problems.doseCtdiVol}
            >
              <Input inputMode="decimal" autoComplete="off" {...field('doseCtdiVol')} />
            </Field>
          </div>
        )}
      </div>

      <NotSaved error={save.error} />
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="outline"
          onClick={() => submit(false)}
          disabled={!profile || save.isPending}
          loading={save.isPending && !save.variables.reading.final}
        >
          Save first impression
        </Button>
        <Button
          onClick={() => submit(true)}
          disabled={!profile || save.isPending}
          loading={save.isPending && save.variables.reading.final}
        >
          Sign report
        </Button>
      </DialogFooter>
    </>
  );
}

interface RadiologyReportingModalProps extends Omit<ReportFormProps, 'order'> {
  order: RadiologyOrder | null;
}

export function RadiologyReportingModal({ order, ...form }: RadiologyReportingModalProps) {
  return (
    <OrderDialog order={order} onClose={form.onClose} className="sm:max-w-2xl">
      {(study) =>
        study.status === 'completed' ? (
          <SignedReport order={study} onClose={form.onClose} />
        ) : (
          <ReportForm order={study} {...form} />
        )
      }
    </OrderDialog>
  );
}
