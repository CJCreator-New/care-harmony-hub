/**
 * RadiologyReportingModal.tsx
 * Structured ACR Diagnostic Radiology Reporting Workspace
 *
 * Implements:
 * - Structured ACR reporting sections: History, Technique, Comparison, Findings, Impression
 * - Two-Stage Sign-Off: Preliminary Wet Read vs Finalized Digital Signature
 * - Critical Findings (Panic Read) flag & Closed-Loop Verbal Read-Back Documentation
 */

import { useState, useEffect } from 'react';
import { format } from 'date-fns';
import { OctagonAlert } from 'lucide-react';
import { toast } from 'sonner';

import { Field } from '@/components/inventory/Field';
import { LabOrderSummary } from '@/components/lab/LabOrderSummary';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { RadiologyOrder, useRadiologyOrders } from '@/hooks/useRadiologyOrders';
import {
  CRITICAL_RADIOLOGY_FINDINGS,
  validateCriticalReadBack,
} from '@/lib/clinical/radiologyWorkflowRules';
import { cn } from '@/lib/utils';

interface RadiologyReportingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: RadiologyOrder | null;
}

/** A signed report cannot be edited, so it reads as text instead of as greyed out fields. */
function FinalReport({ order }: { order: RadiologyOrder }) {
  const report = order.results ?? {};
  const finding = CRITICAL_RADIOLOGY_FINDINGS.find(
    ({ code }) => code === order.metadata?.criticalFindingCode
  );
  const readBack = order.metadata?.readBackDetails;
  const sections = [
    ['Impression (diagnostic conclusion)', report.impression],
    ['Detailed findings', report.findings],
    ['Clinical history and indication', report.clinicalHistory],
    ['Technique and protocol', report.technique],
    ['Comparison studies', report.comparison],
  ];
  return (
    <>
      {order.is_critical && (
        <Alert variant="destructive">
          <OctagonAlert aria-hidden="true" />
          <AlertTitle>
            Critical finding: {finding ? finding.name : 'classification not recorded'}
          </AlertTitle>
          <AlertDescription>
            {finding && <p>{finding.recommendedAction}</p>}
            <p>
              {readBack
                ? `Read-back confirmed by ${readBack.orderingDoctorName}, called on ${readBack.doctorPhoneNumber}, ${format(new Date(readBack.calledAt), 'd MMM yyyy, HH:mm')}`
                : order.critical_notified_at
                  ? `Physician notified ${format(new Date(order.critical_notified_at), 'd MMM yyyy, HH:mm')}`
                  : 'No physician read-back is recorded for this finding.'}
            </p>
          </AlertDescription>
        </Alert>
      )}
      <dl className="space-y-4 text-sm">
        {sections.map(([label, text]) => (
          <div key={label}>
            <dt className="font-medium text-muted-foreground">{label}</dt>
            <dd className="whitespace-pre-line break-words">{text || 'Not recorded'}</dd>
          </div>
        ))}
        <div>
          <dt className="font-medium text-muted-foreground">Signed by</dt>
          <dd>
            {report.radiologistName || 'Not recorded'}
            {report.finalizedAt && `, ${format(new Date(report.finalizedAt), 'd MMM yyyy, HH:mm')}`}
          </dd>
        </div>
      </dl>
    </>
  );
}

export function RadiologyReportingModal({
  open,
  onOpenChange,
  order,
}: RadiologyReportingModalProps) {
  const { profile } = useAuth();
  const { submitPreliminaryRead, submitFinalReport, recordCriticalFindingReadBack } =
    useRadiologyOrders();

  const [clinicalHistory, setClinicalHistory] = useState('');
  const [technique, setTechnique] = useState('');
  const [comparison, setComparison] = useState('No prior comparison studies available on PACS.');
  const [findings, setFindings] = useState('');
  const [impression, setImpression] = useState('');

  // Critical finding alert state
  const [isCritical, setIsCritical] = useState(false);
  const [criticalCode, setCriticalCode] = useState<string>('PNEUMO-TENSION');
  const [doctorName, setDoctorName] = useState('');
  const [doctorPhone, setDoctorPhone] = useState('');
  const [readBackConfirmed, setReadBackConfirmed] = useState(false);

  // Initialize fields from order
  useEffect(() => {
    if (order && open) {
      setClinicalHistory(order.metadata?.clinicalIndication || order.notes || '');
      setTechnique(
        `${order.metadata?.modality?.toUpperCase() || 'CT'} examination of the ${order.metadata?.anatomicalRegion?.replace('_', ' ') || 'chest'} performed with ${
          order.metadata?.contrastProtocol?.replace('_', ' ') || 'standard protocol'
        }. Reconstructed in axial, coronal, and sagittal planes.`
      );

      // Existing preliminary read
      if (order.metadata?.preliminaryRead) {
        setImpression(order.metadata.preliminaryRead.impression);
      }

      // Existing final report results
      if (order.results) {
        setClinicalHistory(order.results.clinicalHistory || '');
        setTechnique(order.results.technique || '');
        setComparison(order.results.comparison || '');
        setFindings(order.results.findings || '');
        setImpression(order.results.impression || '');
      }

      setIsCritical(!!order.is_critical);
      if (order.metadata?.criticalFindingCode) {
        setCriticalCode(order.metadata.criticalFindingCode);
      }
      if (order.doctor) {
        setDoctorName(`Dr. ${order.doctor.first_name} ${order.doctor.last_name}`);
      }
    }
  }, [order, open]);

  if (!order) return null;

  const isAlreadyFinalized = order.status === 'completed';
  const radiologistName = profile
    ? `Dr. ${profile.first_name} ${profile.last_name}, MD (Radiology)`
    : 'Attending Radiologist';

  const handleSavePreliminary = () => {
    if (!impression.trim()) {
      toast.error('Preliminary impression text is required.');
      return;
    }

    submitPreliminaryRead.mutate(
      {
        orderId: order.id,
        impression: impression.trim(),
        radiologistName,
        isCritical,
        criticalFindingCode: isCritical ? criticalCode : undefined,
      },
      {
        onSuccess: () => {
          onOpenChange(false);
        },
      }
    );
  };

  const handleFinalizeReport = () => {
    if (!findings.trim()) {
      toast.error('Detailed findings are required for a finalized report.');
      return;
    }
    if (!impression.trim()) {
      toast.error('Impression summary is required for a finalized report.');
      return;
    }

    // If critical, enforce closed-loop read-back documentation
    if (isCritical) {
      const readBackValidation = validateCriticalReadBack({
        orderingDoctorName: doctorName,
        doctorPhoneNumber: doctorPhone,
        readBackConfirmed,
        calledAt: new Date().toISOString(),
        radiologistName,
      });

      if (!readBackValidation.valid) {
        toast.error(
          readBackValidation.error ||
            'Closed-loop verbal read-back documentation is mandatory for critical findings.'
        );
        return;
      }
    }

    submitFinalReport.mutate(
      {
        orderId: order.id,
        report: {
          clinicalHistory,
          technique,
          comparison,
          findings,
          impression,
          radiologistName,
          isCritical,
          criticalFindingCode: isCritical ? criticalCode : undefined,
        },
      },
      {
        onSuccess: () => {
          if (isCritical && readBackConfirmed) {
            recordCriticalFindingReadBack.mutate({
              orderId: order.id,
              readBack: {
                orderingDoctorName: doctorName,
                doctorPhoneNumber: doctorPhone,
                readBackConfirmed: true,
                calledAt: new Date().toISOString(),
                radiologistName,
              },
            });
          }
          onOpenChange(false);
        },
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Radiology report</DialogTitle>
          <DialogDescription>
            {isAlreadyFinalized
              ? 'This report is finalised and locked.'
              : 'Save a preliminary read, or finalise and sign the report.'}
          </DialogDescription>
        </DialogHeader>

        <LabOrderSummary order={order}>
          <p>
            <Badge variant={isAlreadyFinalized ? 'success' : 'secondary'}>
              {isAlreadyFinalized
                ? 'Finalised and signed'
                : order.metadata?.preliminaryRead
                  ? 'Preliminary read saved'
                  : 'Not reported yet'}
            </Badge>
          </p>
        </LabOrderSummary>

        {isAlreadyFinalized ? (
          <FinalReport order={order} />
        ) : (
          <div className="space-y-4">
            <Field id="report-history" label="Clinical history and indication">
              <Textarea
                id="report-history"
                rows={2}
                value={clinicalHistory}
                onChange={(e) => setClinicalHistory(e.target.value)}
                placeholder="Clinical reason, symptoms, or acute presentation..."
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="report-technique" label="Technique and protocol">
                <Textarea
                  id="report-technique"
                  rows={3}
                  value={technique}
                  onChange={(e) => setTechnique(e.target.value)}
                />
              </Field>
              <Field id="report-comparison" label="Comparison studies">
                <Textarea
                  id="report-comparison"
                  rows={3}
                  value={comparison}
                  onChange={(e) => setComparison(e.target.value)}
                />
              </Field>
            </div>

            <Field id="report-findings" label="Detailed diagnostic findings (needed to finalise)">
              <Textarea
                id="report-findings"
                rows={5}
                value={findings}
                onChange={(e) => setFindings(e.target.value)}
                placeholder="Systematic organ-by-organ evaluation (e.g. Lungs: No focal consolidation or pneumothorax. Mediastinum: Normal contour. Osseous: No acute fractures)..."
              />
            </Field>

            <Field id="report-impression" label="Impression (diagnostic conclusion) *">
              <Textarea
                id="report-impression"
                rows={4}
                value={impression}
                onChange={(e) => setImpression(e.target.value)}
                placeholder="1. Normal non-contrast head CT without acute intracranial hemorrhage or territorial infarction.&#10;2. No midline shift or mass effect."
                required
              />
            </Field>

            <div
              className={cn(
                'space-y-4 rounded-lg border p-4',
                isCritical && 'border-destructive bg-destructive-subtle'
              )}
            >
              <label
                htmlFor="report-critical"
                className="flex cursor-pointer items-start gap-3 text-sm font-semibold text-destructive"
              >
                <Checkbox
                  id="report-critical"
                  className="mt-0.5"
                  checked={isCritical}
                  onCheckedChange={(c) => setIsCritical(!!c)}
                />
                CRITICAL / LIFE-THREATENING FINDING (Joint Commission Panic Read)
              </label>

              {isCritical && (
                <>
                  <Field id="report-critical-code" label="Critical Finding Classification *">
                    <Select value={criticalCode} onValueChange={setCriticalCode}>
                      <SelectTrigger
                        id="report-critical-code"
                        className="h-auto min-h-10 bg-card text-left [&>span]:line-clamp-none"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CRITICAL_RADIOLOGY_FINDINGS.map((cf) => (
                          <SelectItem key={cf.code} value={cf.code}>
                            {cf.name} ({cf.recommendedAction})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>

                  <fieldset className="space-y-3">
                    <legend className="float-left mb-2 w-full text-sm font-semibold">
                      Closed-Loop Verbal Read-Back Documentation (Mandatory SLA: 30 Mins)
                    </legend>
                    <div className="clear-both grid gap-4 sm:grid-cols-2">
                      <Field id="report-doctor" label="Ordering Physician Spoken To *">
                        <Input
                          id="report-doctor"
                          className="bg-card"
                          placeholder="Dr. Name"
                          value={doctorName}
                          onChange={(e) => setDoctorName(e.target.value)}
                        />
                      </Field>
                      <Field id="report-phone" label="Direct Phone Number Called *">
                        {/* Not PhoneInput: an extension is a valid answer here. */}
                        <Input
                          id="report-phone"
                          type="tel"
                          className="bg-card"
                          placeholder="Ext / Mobile (e.g. +91 98765 43210)"
                          value={doctorPhone}
                          onChange={(e) => setDoctorPhone(e.target.value)}
                        />
                      </Field>
                    </div>
                    <label
                      htmlFor="report-read-back"
                      className="flex cursor-pointer items-start gap-3 text-sm font-medium"
                    >
                      <Checkbox
                        id="report-read-back"
                        className="mt-0.5"
                        checked={readBackConfirmed}
                        onCheckedChange={(c) => setReadBackConfirmed(!!c)}
                      />
                      Physician repeated verbal read-back of the critical finding and acknowledged
                      immediate clinical action.
                    </label>
                  </fieldset>
                </>
              )}
            </div>

            <p className="text-sm text-muted-foreground">
              Reporting radiologist:{' '}
              <span className="font-medium text-foreground">{radiologistName}</span>
            </p>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {!isAlreadyFinalized && (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={handleSavePreliminary}
                disabled={!impression.trim()}
                loading={submitPreliminaryRead.isPending}
              >
                Save preliminary read
              </Button>
              <Button
                type="button"
                onClick={handleFinalizeReport}
                disabled={!impression.trim() || !findings.trim()}
                loading={submitFinalReport.isPending}
              >
                Finalise and sign report
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
