import { lazy, Suspense } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { useRealtimeUpdates } from '@/hooks/useRealtimeUpdates';
import { RoleSwitchErrorBoundary } from '@/components/DashboardErrorBoundary';
import { PageSkeleton } from '@/components/common/PageSkeleton';
import { getDevTestRole } from '@/utils/devRoleSwitch';
import { UserRole } from '@/types/auth';

// Lazy load role-specific dashboards
const AdminDashboard = lazy(() =>
  import('@/components/dashboard/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const DoctorDashboard = lazy(() =>
  import('@/components/dashboard/DoctorDashboard').then((m) => ({ default: m.DoctorDashboard }))
);
const NurseDashboard = lazy(() =>
  import('@/components/dashboard/NurseDashboard').then((m) => ({ default: m.NurseDashboard }))
);
const ReceptionistDashboard = lazy(() =>
  import('@/components/dashboard/ReceptionistDashboard').then((m) => ({
    default: m.ReceptionistDashboard,
  }))
);
const PharmacistDashboard = lazy(() =>
  import('@/components/dashboard/PharmacistDashboard').then((m) => ({
    default: m.PharmacistDashboard,
  }))
);
const LabTechDashboard = lazy(() =>
  import('@/components/dashboard/LabTechDashboard').then((m) => ({ default: m.LabTechDashboard }))
);
const PatientDashboard = lazy(() =>
  import('@/components/dashboard/PatientDashboard').then((m) => ({ default: m.PatientDashboard }))
);

export default function Dashboard() {
  const { primaryRole, roles } = useAuth();
  useRealtimeUpdates();
  const devTestRole = getDevTestRole(roles);
  const activeRole = devTestRole || primaryRole;

  const renderDashboard = () => {
    if (!activeRole) {
      return <PageSkeleton label="Loading dashboard" />;
    }

    switch (activeRole as UserRole) {
      case 'admin':
        return <AdminDashboard />;
      case 'doctor':
        return <DoctorDashboard />;
      case 'nurse':
        return <NurseDashboard />;
      case 'receptionist':
        return <ReceptionistDashboard />;
      case 'pharmacist':
        return <PharmacistDashboard />;
      case 'lab_technician':
        return <LabTechDashboard />;
      case 'patient':
        return <PatientDashboard />;
      default:
        return <PageSkeleton label="Loading dashboard" />;
    }
  };

  return (
    <DashboardLayout>
      <RoleSwitchErrorBoundary key={activeRole || 'loading'} currentRole={activeRole ?? undefined}>
        <Suspense fallback={<PageSkeleton />}>{renderDashboard()}</Suspense>
      </RoleSwitchErrorBoundary>
    </DashboardLayout>
  );
}
