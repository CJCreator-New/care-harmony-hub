import { useState } from 'react';
import { SmartChecklist } from '@/components/nurse/SmartChecklist';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Combobox } from '@/components/ui/combobox';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { DataError, DataStatus } from '@/components/common/DataStatus';
import { Info } from 'lucide-react';
import { usePatients } from '@/lib/hooks/patients';
import { useActiveQueue } from '@/hooks/useQueue';
import { DashboardLayout } from '@/components/layout/DashboardLayout';

const PROTOCOL_TEMPLATES = [
  {
    id: 'fall-risk',
    title: 'Fall risk prevention',
    description:
      'Mobility assessment, call bell access, assisted ambulation, and bedside safety checks.',
    steps: [
      'Assess gait and transfer ability',
      'Confirm bed rails and call bell',
      'Document fall precautions',
    ],
  },
  {
    id: 'post-procedure',
    title: 'Post-procedure observation',
    description: 'Focused vitals, pain scoring, wound/site checks, and escalation triggers.',
    steps: [
      'Record vitals at ordered interval',
      'Assess pain and procedure site',
      'Escalate abnormal findings',
    ],
  },
  {
    id: 'med-safety',
    title: 'Medication safety round',
    description: 'Medication reconciliation, allergy confirmation, and missed-dose review.',
    steps: [
      'Verify active medication list',
      'Confirm allergies',
      'Review due and missed administrations',
    ],
  },
];

export default function NurseCareProtocolsPage() {
  const [selectedPatient, setSelectedPatient] = useState<string>('');
  const [selectedProtocol, setSelectedProtocol] = useState(PROTOCOL_TEMPLATES[0].id);
  const {
    data: patientsData,
    isLoading: patientsLoading,
    isError: patientsError,
    refetch: refetchPatients,
  } = usePatients();
  const { data: activeQueue = [] } = useActiveQueue();
  const patients = patientsData?.patients || [];
  const queuePatients = activeQueue
    .map((entry) => entry.patient)
    .filter(
      (patient): patient is { id: string; first_name: string; last_name: string; mrn: string } =>
        Boolean(patient)
    );
  const selectablePatients = patients.length > 0 ? patients : queuePatients;
  const protocol =
    PROTOCOL_TEMPLATES.find((template) => template.id === selectedProtocol) ||
    PROTOCOL_TEMPLATES[0];

  return (
    <DashboardLayout>
      <div className="max-w-4xl space-y-6">
        <PageHeader
          title="Care protocols"
          description="Choose a patient and a protocol to see the steps"
        />

        <DataStatus
          isLoading={patientsLoading}
          isError={patientsError && selectablePatients.length === 0}
          resource="patients"
          onRetry={() => void refetchPatients()}
          loadingClassName="max-w-md"
        >
          {patientsError && (
            <DataError
              resource="all patients, so only patients in the queue are listed"
              onRetry={() => void refetchPatients()}
            />
          )}
          <div className="max-w-md space-y-2">
            <Label htmlFor="protocol-patient">Patient</Label>
            <Combobox
              id="protocol-patient"
              options={selectablePatients.map((patient) => ({
                value: patient.id,
                label: `${patient.first_name} ${patient.last_name}`,
                detail: `MRN ${patient.mrn}`,
              }))}
              value={selectedPatient}
              onValueChange={setSelectedPatient}
              placeholder="Choose a patient"
              searchPlaceholder="Name or MRN"
              emptyMessage="No matching patients"
            />
          </div>
        </DataStatus>

        <fieldset>
          <legend className="mb-2 text-base font-semibold">Protocol</legend>
          <RadioGroup
            value={selectedProtocol}
            onValueChange={setSelectedProtocol}
            aria-label="Protocol"
            className="surface gap-0 divide-y"
          >
            {PROTOCOL_TEMPLATES.map((template) => (
              <label
                key={template.id}
                htmlFor={template.id}
                className="flex cursor-pointer items-start gap-3 px-4 py-3"
              >
                <RadioGroupItem id={template.id} value={template.id} className="mt-0.5" />
                <span className="min-w-0 text-sm">
                  <span className="block font-semibold">{template.title}</span>
                  <span className="block text-muted-foreground">{template.description}</span>
                </span>
              </label>
            ))}
          </RadioGroup>
        </fieldset>

        {selectedPatient && (
          <>
            <section aria-labelledby="protocol-steps">
              <h2 id="protocol-steps" className="text-base font-semibold">
                {protocol.title}
              </h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                {protocol.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ul>
            </section>
            <Alert role="note">
              <Info className="text-muted-foreground" />
              <AlertDescription>
                Ticks below are not saved to the chart. Record the care you gave in the patient's
                record.
              </AlertDescription>
            </Alert>
            <SmartChecklist key={selectedPatient} patientId={selectedPatient} />
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
