import { Link, useNavigate } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';

import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

// Mock prescription data for testing. No query feeds this page.
const SAMPLE_PRESCRIPTIONS = [
  {
    id: 'rx_001',
    patient: 'Test Patient',
    medication: 'Amoxicillin',
    dosage: '500mg',
    status: 'Pending approval',
  },
  {
    id: 'rx_002',
    patient: 'Jane Doe',
    medication: 'Penicillin',
    dosage: '250mg',
    status: 'Pending review',
  },
];

export default function PharmacistQueue() {
  const navigate = useNavigate();
  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Prescription queue"
          description="Sample prescriptions"
          actions={
            <Button asChild>
              <Link to="/pharmacy">Open pharmacy</Link>
            </Button>
          }
        />

        <Alert variant="warning">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>These prescriptions are sample data</AlertTitle>
          <AlertDescription>
            They do not belong to real patients. Review and dispense from the pharmacy page.
          </AlertDescription>
        </Alert>

        <div className="surface">
          <Table scrollLabel="Sample prescriptions">
            <TableHeader>
              <TableRow>
                <TableHead>Patient</TableHead>
                <TableHead>Medication</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {SAMPLE_PRESCRIPTIONS.map((rx) => (
                <TableRow key={rx.id}>
                  <TableCell className="font-medium">{rx.patient}</TableCell>
                  <TableCell>
                    {rx.medication} <span className="identifier">{rx.dosage}</span>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{rx.status}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button variant="outline" size="sm" onClick={() => navigate('/pharmacy')}>
                      Review
                      <span className="sr-only"> for {rx.patient}</span>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </DashboardLayout>
  );
}
