import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { PatientCombobox } from '@/components/patients/PatientCombobox';
import { SmartScheduler } from '@/components/receptionist/SmartScheduler';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { usePatients } from '@/lib/hooks/patients';

export default function SmartSchedulerPage() {
  const navigate = useNavigate();
  const [selectedPatient, setSelectedPatient] = useState('');
  const patients = usePatients();

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="space-y-2">
          <Button variant="ghost" size="sm" className="-ml-3 w-fit" onClick={() => navigate(-1)}>
            <ArrowLeft />
            Back
          </Button>
          <PageHeader
            title="Smart scheduler"
            description="Book one of today's free times. Choose the patient first."
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="scheduler-patient">Patient</Label>
          <PatientCombobox
            id="scheduler-patient"
            patients={patients}
            value={selectedPatient}
            onValueChange={setSelectedPatient}
          />
        </div>

        {selectedPatient && <SmartScheduler key={selectedPatient} patientId={selectedPatient} />}
      </div>
    </DashboardLayout>
  );
}
