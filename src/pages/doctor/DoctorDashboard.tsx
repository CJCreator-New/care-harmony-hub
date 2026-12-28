import { Link, useNavigate } from 'react-router-dom';

import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';

/** Entry point kept for old links. The live worklist is on `/dashboard`. */
export default function DoctorDashboard() {
  const navigate = useNavigate();

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Doctor Dashboard"
          actions={
            <>
              <Button variant="outline" onClick={() => navigate('/appointments')}>
                Appointments
              </Button>
              <Button variant="outline" onClick={() => navigate('/patients')}>
                View Patients
              </Button>
              <Button onClick={() => navigate('/patients')}>New Prescription</Button>
            </>
          }
        />
        <section className="surface flex flex-wrap items-center justify-between gap-x-6 gap-y-4 p-5">
          <p className="max-w-measure text-sm">
            Patients ready for you, results to review and today&apos;s figures are on the main
            dashboard.
          </p>
          <Button variant="outline" asChild>
            <Link to="/dashboard">Open main dashboard</Link>
          </Button>
        </section>
      </div>
    </DashboardLayout>
  );
}
