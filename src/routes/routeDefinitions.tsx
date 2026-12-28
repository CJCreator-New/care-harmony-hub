import { RouteFallback } from '@/components/common/RouteFallback';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { isShowingBackupCodes } from '@/components/auth/backupCodes';
import { CloudOff, UserRound } from 'lucide-react';
import { lazy } from 'react';
import { Navigate, Route } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { RoleProtectedRoute } from '@/components/auth/RoleProtectedRoute';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { getDevTestRole } from '@/utils/devRoleSwitch';
import { useMfaAssurance } from '@/lib/hooks/auth/useMfaAssurance';
import { MFA_CHALLENGE_PATH, MFA_ENROLL_PATH, type MfaGateDecision } from '@/lib/auth/mfa';
import { isHospitalSignupInFlight } from '@/lib/onboarding/hospitalSignupInFlight';

const LandingPage = lazy(() => import('../pages/hospital/LandingPage'));
const LoginPage = lazy(() => import('../pages/hospital/LoginPage'));
const SignupPage = lazy(() => import('../pages/hospital/SignupPage'));
const ForgotPasswordPage = lazy(() => import('../pages/hospital/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('../pages/hospital/ResetPasswordPage'));
const JoinPage = lazy(() => import('../pages/hospital/JoinPage'));
const AccountSetupPage = lazy(() => import('../pages/hospital/AccountSetupPage'));
const QuickAccessPage = lazy(() => import('../pages/hospital/QuickAccessPage'));
const RoleSelectionPage = lazy(() => import('../pages/hospital/RoleSelectionPage'));
const MandatoryTwoFactorSetupPage = lazy(
  () => import('../pages/hospital/MandatoryTwoFactorSetupPage')
);
const MfaChallengePage = lazy(() => import('../pages/hospital/MfaChallengePage'));
const PatientRegisterPage = lazy(() => import('../pages/patient/PatientRegisterPage'));
const PatientLoginPage = lazy(() => import('../pages/patient/PatientLoginPage'));
const Dashboard = lazy(() => import('../pages/Dashboard'));
const PatientsPage = lazy(() => import('../pages/patients/PatientsPage'));
const PatientProfilePage = lazy(() => import('../pages/patients/PatientProfilePage'));
const StaffManagementPage = lazy(() => import('../pages/settings/StaffManagementPage'));
const HospitalSettingsPage = lazy(() => import('../pages/settings/HospitalSettingsPage'));
const UserProfilePage = lazy(() => import('../pages/settings/UserProfilePage'));
const ConsultationsPage = lazy(() => import('../pages/consultations/ConsultationsPage'));
const ConsultationWorkflowPage = lazy(
  () => import('../pages/consultations/ConsultationWorkflowPage')
);
const AppointmentsPage = lazy(() => import('../pages/appointments/AppointmentsPage'));
const LaboratoryPage = lazy(() => import('../pages/laboratory/LaboratoryPage'));
const RadiologyPage = lazy(() => import('../pages/radiology/RadiologyPage'));
const PharmacyPage = lazy(() => import('../pages/pharmacy/PharmacyPage'));
const NurseMedicationsPage = lazy(() => import('../pages/nurse/NurseMedicationsPage'));
const QueueManagementPage = lazy(() => import('../pages/queue/QueueManagementPage'));
const BillingPage = lazy(() => import('../pages/billing/BillingPage'));
const InventoryPage = lazy(() => import('../pages/inventory/InventoryPage'));
const ReportsPage = lazy(() => import('../pages/reports/ReportsPage'));
const PatientAppointmentsPage = lazy(() => import('../pages/patient/PatientAppointmentsPage'));
const PatientPrescriptionsPage = lazy(() => import('../pages/patient/PatientPrescriptionsPage'));
const PatientLabResultsPage = lazy(() => import('../pages/patient/PatientLabResultsPage'));
const PatientMedicalHistoryPage = lazy(() => import('../pages/patient/PatientMedicalHistoryPage'));
const SystemHealthDashboard = lazy(() => import('../pages/admin/SystemHealthDashboard'));
const AuditLogViewer = lazy(() => import('../pages/admin/AuditLogViewer'));
const PatientMessagesPage = lazy(() => import('../pages/patient/PatientMessagesPage'));
const DoctorMessagesPage = lazy(() => import('../pages/messaging/DoctorMessagesPage'));
const TelemedicinePage = lazy(() => import('../pages/telemedicine/TelemedicinePage'));
const SuppliersPage = lazy(() => import('../pages/suppliers/SuppliersPage'));
const SchedulingPage = lazy(() => import('../pages/scheduling/SchedulingPage'));
const NotificationsPage = lazy(() => import('../pages/notifications/NotificationsPage'));
const DocumentsPage = lazy(() => import('../pages/documents/DocumentsPage'));
const WorkflowDashboard = lazy(() => import('../pages/integration/WorkflowDashboard'));
const DischargeWorkflowPage = lazy(() => import('../pages/workflow/DischargeWorkflowPage'));
const NotFound = lazy(() => import('../pages/NotFound'));
// Component and state gallery for designers and the visual tests. Not in the production bundle.
const DesignSystemPage = import.meta.env.DEV
  ? lazy(() => import('../pages/DesignSystemPage'))
  : null;

export type RouteDefinition = {
  path: string;
  element: React.ReactNode;
};

/**
 * Where the MFA gate sends a signed-in user, or null when the route may render.
 * Loading renders a static outline (no DashboardLayout, so nothing app-level is
 * fetched before the second factor is settled).
 */
function mfaGateElement(decision: MfaGateDecision): React.ReactElement | null {
  switch (decision) {
    case 'allow':
      return null;
    case 'loading':
      return <RouteFallback />;
    case 'enroll':
      return <Navigate to={MFA_ENROLL_PATH} replace />;
    case 'challenge':
    default:
      // Fail closed: lookup errors land on the challenge page too.
      return <Navigate to={MFA_CHALLENGE_PATH} replace />;
  }
}

/**
 * The single guard for every signed-in app route (SECF-01). Order:
 * session -> profile loaded -> second factor (aal2 / mandatory enrolment)
 * -> account setup -> roles -> role selection. `withRoleAccess` nests
 * RoleProtectedRoute inside this guard, so role-protected PHI routes get the
 * same checks as /dashboard.
 */
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const {
    isAuthenticated,
    isLoading,
    isProfileReady,
    hasAccountLoadError,
    profile,
    hospital,
    roles,
    pendingRoleSelection,
  } = useAuth();
  const { decision } = useMfaAssurance();
  const persistedTestRole = getDevTestRole();
  const effectiveRoleCount = persistedTestRole ? 1 : roles.length;

  if (isLoading) return <RouteFallback />;
  if (!isAuthenticated) return <Navigate to="/hospital/login" replace />;
  if (!isProfileReady) return <RouteFallback />;

  // SECURITY: second factor before anything else renders. A user with a
  // verified TOTP factor must reach aal2; admin/doctor must have a factor.
  const mfaRedirect = mfaGateElement(decision);
  if (mfaRedirect) return mfaRedirect;

  // A failed read is not a missing hospital: never ask a colleague to register a new one for it.
  const hasAccount = !!profile && !!hospital && effectiveRoleCount > 0;
  if (hasAccountLoadError && !hasAccount) return <AccountNotLoaded />;
  if (!profile?.hospital_id) return <Navigate to="/hospital/account-setup" replace />;

  // Before the hospital: without a role, the database does not show the hospital either.
  if (effectiveRoleCount === 0) {
    return (
      <DashboardLayout>
        <div className="surface">
          <EmptyState
            icon={UserRound}
            size="lg"
            title="You have no role yet"
            description="A role decides which pages you can open. Ask your administrator to give you one on the Staff management page, then check again."
            action={<Button onClick={() => window.location.reload()}>Check again</Button>}
          />
        </div>
      </DashboardLayout>
    );
  }

  if (!hospital) return <AccountNotLoaded />;
  if (pendingRoleSelection) return <Navigate to="/hospital/select-role" replace />;

  return <>{children}</>;
}

function AccountNotLoaded() {
  const { logout } = useAuth();
  return (
    <main id="main-content" tabIndex={-1} className="mx-auto max-w-2xl px-4 py-16 outline-none">
      <div className="surface">
        <EmptyState
          icon={CloudOff}
          size="lg"
          title="Your account could not be loaded"
          description="The app has no answer from the server. Check the connection, then try again. If it goes on, tell your administrator."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => window.location.reload()}>Try again</Button>
              <Button variant="outline" onClick={() => void logout()}>
                Sign out
              </Button>
            </div>
          }
        />
      </div>
    </main>
  );
}

/** Mandatory enrolment page: only for a signed-in user whose gate says `enroll`. */
function TwoFactorSetupRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading, isProfileReady } = useAuth();
  const { decision } = useMfaAssurance();

  if (isLoading) return <RouteFallback />;
  if (!isAuthenticated) return <Navigate to="/hospital/login" replace />;
  if (!isProfileReady || decision === 'loading') return <RouteFallback />;
  if (decision === 'challenge') return <Navigate to={MFA_CHALLENGE_PATH} replace />;
  // Confirming the authenticator allows the app at once, but the backup codes are shown only now.
  if (decision === 'allow' && !isShowingBackupCodes()) return <Navigate to="/dashboard" replace />;

  return <>{children}</>;
}

/** Login-time challenge page: only while the gate says `challenge`. */
function MfaChallengeRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading, isProfileReady } = useAuth();
  const { decision } = useMfaAssurance();

  if (isLoading) return <RouteFallback />;
  if (!isAuthenticated) return <Navigate to="/hospital/login" replace />;
  if (!isProfileReady || decision === 'loading') return <RouteFallback />;
  if (decision === 'enroll') return <Navigate to={MFA_ENROLL_PATH} replace />;
  if (decision === 'allow') return <Navigate to="/dashboard" replace />;

  return <>{children}</>;
}

function RoleSelectionRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading, isProfileReady, pendingRoleSelection } = useAuth();
  const { decision } = useMfaAssurance();

  if (isLoading) return <RouteFallback />;
  if (!isAuthenticated) return <Navigate to="/hospital/login" replace />;
  if (!isProfileReady) return <RouteFallback />;
  const mfaRedirect = mfaGateElement(decision);
  if (mfaRedirect) return mfaRedirect;
  if (!pendingRoleSelection) return <Navigate to="/dashboard" replace />;

  return <>{children}</>;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, pendingRoleSelection } = useAuth();
  // Hospital sign-up signs the account in before it creates the hospital; keep
  // the form on screen until that submit finishes (FUNC-03).
  if (isAuthenticated && !isHospitalSignupInFlight()) {
    return <Navigate to={pendingRoleSelection ? '/hospital/select-role' : '/dashboard'} replace />;
  }
  return <>{children}</>;
}

/**
 * Role and permission access for a route comes from the policy table in
 * `@/modules/rbac`, looked up by pathname.
 */
function withRoleAccess(page: React.ReactNode) {
  // ProtectedRoute is outermost so the session, MFA and role-selection checks
  // run before role checks render anything (SECF-01).
  return (
    <ProtectedRoute>
      <RoleProtectedRoute>{page}</RoleProtectedRoute>
    </ProtectedRoute>
  );
}

export const redirectRoutes: RouteDefinition[] = [
  { path: '/', element: <Navigate to="/hospital" replace /> },
  { path: '/login', element: <Navigate to="/hospital/login" replace /> },
  { path: '/auth/login', element: <Navigate to="/hospital/login" replace /> },
  { path: '/signup', element: <Navigate to="/hospital/signup" replace /> },
  { path: '/register', element: <Navigate to="/hospital/signup" replace /> },
  { path: '/forgot-password', element: <Navigate to="/hospital/forgot-password" replace /> },
  { path: '/patient/login', element: <Navigate to="/patient-login" replace /> },
  { path: '/patient/register', element: <Navigate to="/patient-register" replace /> },
  {
    path: '/patient/forgot-password',
    element: <Navigate to="/hospital/forgot-password" replace />,
  },
  { path: '/admin/dashboard', element: <Navigate to="/dashboard" replace /> },
  { path: '/doctor/dashboard', element: <Navigate to="/dashboard" replace /> },
  { path: '/dashboard/nurse', element: <Navigate to="/dashboard" replace /> },
  { path: '/patient/dashboard', element: <Navigate to="/dashboard" replace /> },
  { path: '/pharmacy/prescriptions', element: <Navigate to="/pharmacy" replace /> },
  { path: '/prescriptions', element: <Navigate to="/pharmacy" replace /> },
  { path: '/clinical-pharmacy', element: <Navigate to="/pharmacy" replace /> },
  { path: '/pharmacy/clinical', element: <Navigate to="/pharmacy" replace /> },
  { path: '/patient/portal', element: <Navigate to="/dashboard" replace /> },
  { path: '/nurse/protocols', element: <Navigate to="/dashboard" replace /> },
  { path: '/lab/orders', element: <Navigate to="/laboratory" replace /> },
  { path: '/lab', element: <Navigate to="/laboratory" replace /> },
  { path: '/pharmacy/inventory', element: <Navigate to="/inventory" replace /> },
  { path: '/staff', element: <Navigate to="/settings/staff" replace /> },
  { path: '/settings/staff-management', element: <Navigate to="/settings/staff" replace /> },
  { path: '/admin/settings', element: <Navigate to="/settings" replace /> },
  // The AI pages held sample data and saved nothing. Optional AI is now in the consultation.
  { path: '/ai-demo', element: <Navigate to="/dashboard" replace /> },
  { path: '/differential-diagnosis', element: <Navigate to="/consultations" replace /> },
  { path: '/treatment-recommendations', element: <Navigate to="/consultations" replace /> },
  { path: '/treatment-plan-optimization', element: <Navigate to="/consultations" replace /> },
  { path: '/treatment-plan-optimizer', element: <Navigate to="/consultations" replace /> },
  { path: '/voice-clinical-notes', element: <Navigate to="/consultations" replace /> },
  { path: '/predictive-analytics', element: <Navigate to="/dashboard" replace /> },
  { path: '/length-of-stay-forecasting', element: <Navigate to="/dashboard" replace /> },
  { path: '/length-of-stay-forecast', element: <Navigate to="/dashboard" replace /> },
  { path: '/resource-utilization-optimization', element: <Navigate to="/dashboard" replace /> },
  { path: '/resource-utilization', element: <Navigate to="/dashboard" replace /> },
  // Duplicate or sample-only pages. Each address now opens the one page that does the job.
  { path: '/consultations/mobile', element: <Navigate to="/consultations" replace /> },
  { path: '/hospital/doctor/dashboard', element: <Navigate to="/dashboard" replace /> },
  { path: '/hospital/pharmacy/queue', element: <Navigate to="/pharmacy" replace /> },
  { path: '/scheduler', element: <Navigate to="/appointments" replace /> },
  { path: '/receptionist/smart-scheduler', element: <Navigate to="/appointments" replace /> },
  { path: '/kiosk', element: <Navigate to="/queue" replace /> },
  { path: '/laboratory/automation', element: <Navigate to="/laboratory" replace /> },
  { path: '/settings/activity', element: <Navigate to="/settings/audit-logs" replace /> },
  { path: '/settings/monitoring', element: <Navigate to="/settings/health" replace /> },
  { path: '/workflow/optimization', element: <Navigate to="/integration/workflow" replace /> },
  { path: '/testing', element: <Navigate to="/dashboard" replace /> },
  { path: '/analytics', element: <Navigate to="/reports" replace /> },
  { path: '/settings/performance', element: <Navigate to="/reports" replace /> },
  { path: '/workflow', element: <Navigate to="/integration/workflow" replace /> },
  { path: '/administration', element: <Navigate to="/settings" replace /> },
  { path: '/pharmacy/queue', element: <Navigate to="/pharmacy" replace /> },
  { path: '/billing/invoices', element: <Navigate to="/billing" replace /> },
  { path: '/doctor/prescriptions/new', element: <Navigate to="/consultations" replace /> },
  { path: '/admin/users', element: <Navigate to="/settings/staff" replace /> },
];

export const publicRoutes: RouteDefinition[] = [
  ...(DesignSystemPage ? [{ path: '/design-system', element: <DesignSystemPage /> }] : []),
  {
    path: '/hospital',
    element: (
      <PublicRoute>
        <LandingPage />
      </PublicRoute>
    ),
  },
  {
    path: '/hospital/login',
    element: (
      <PublicRoute>
        <LoginPage />
      </PublicRoute>
    ),
  },
  {
    path: '/hospital/signup',
    element: (
      <PublicRoute>
        <SignupPage />
      </PublicRoute>
    ),
  },
  {
    path: '/hospital/forgot-password',
    element: (
      <PublicRoute>
        <ForgotPasswordPage />
      </PublicRoute>
    ),
  },
  { path: '/hospital/reset-password', element: <ResetPasswordPage /> },
  {
    path: '/hospital/select-role',
    element: (
      <RoleSelectionRoute>
        <RoleSelectionPage />
      </RoleSelectionRoute>
    ),
  },
  {
    path: MFA_ENROLL_PATH,
    element: (
      <TwoFactorSetupRoute>
        <MandatoryTwoFactorSetupPage />
      </TwoFactorSetupRoute>
    ),
  },
  {
    path: MFA_CHALLENGE_PATH,
    element: (
      <MfaChallengeRoute>
        <MfaChallengePage />
      </MfaChallengeRoute>
    ),
  },
  {
    path: '/hospital/join/:token',
    element: (
      <PublicRoute>
        <JoinPage />
      </PublicRoute>
    ),
  },
  { path: '/quick-access', element: <QuickAccessPage /> },
  {
    path: '/patient-register',
    element: (
      <PublicRoute>
        <PatientRegisterPage />
      </PublicRoute>
    ),
  },
  {
    path: '/patient-login',
    element: (
      <PublicRoute>
        <PatientLoginPage />
      </PublicRoute>
    ),
  },
  { path: '/hospital/profile-setup', element: <Navigate to="/dashboard" replace /> },
  { path: '/hospital/role-setup', element: <Navigate to="/dashboard" replace /> },
  { path: '/hospital/account-setup', element: <AccountSetupPage /> },
  {
    path: '/dashboard',
    element: (
      <ProtectedRoute>
        <Dashboard />
      </ProtectedRoute>
    ),
  },
  {
    path: '/profile',
    element: (
      <ProtectedRoute>
        <UserProfilePage />
      </ProtectedRoute>
    ),
  },
  {
    path: '/notifications',
    element: (
      <ProtectedRoute>
        <NotificationsPage />
      </ProtectedRoute>
    ),
  },
];

export const protectedRoutes: RouteDefinition[] = [
  {
    path: '/patients',
    element: withRoleAccess(<PatientsPage />),
  },
  {
    path: '/patients/:id',
    element: withRoleAccess(<PatientProfilePage />),
  },
  {
    path: '/appointments',
    element: withRoleAccess(<AppointmentsPage />),
  },
  {
    path: '/consultations',
    element: withRoleAccess(<ConsultationsPage />),
  },
  {
    path: '/consultations/:id',
    element: withRoleAccess(<ConsultationWorkflowPage />),
  },
  {
    path: '/pharmacy',
    element: withRoleAccess(<PharmacyPage />),
  },
  {
    path: '/hospital/nurse/medications',
    element: withRoleAccess(<NurseMedicationsPage />),
  },
  {
    path: '/queue',
    element: withRoleAccess(<QueueManagementPage />),
  },
  {
    path: '/laboratory',
    element: withRoleAccess(<LaboratoryPage />),
  },
  {
    path: '/radiology',
    element: withRoleAccess(<RadiologyPage />),
  },
  {
    path: '/billing',
    element: withRoleAccess(<BillingPage />),
  },
  {
    path: '/inventory',
    element: withRoleAccess(<InventoryPage />),
  },
  { path: '/reports', element: withRoleAccess(<ReportsPage />) },
  {
    path: '/patient/appointments',
    element: withRoleAccess(<PatientAppointmentsPage />),
  },
  {
    path: '/patient/prescriptions',
    element: withRoleAccess(<PatientPrescriptionsPage />),
  },
  {
    path: '/patient/lab-results',
    element: withRoleAccess(<PatientLabResultsPage />),
  },
  {
    path: '/patient/medical-history',
    element: withRoleAccess(<PatientMedicalHistoryPage />),
  },
  { path: '/patient/messages', element: withRoleAccess(<PatientMessagesPage />) },
  {
    path: '/messages',
    element: withRoleAccess(<DoctorMessagesPage />),
  },
  {
    path: '/telemedicine',
    element: withRoleAccess(<TelemedicinePage />),
  },
  { path: '/settings', element: withRoleAccess(<HospitalSettingsPage />) },
  {
    path: '/settings/staff',
    element: withRoleAccess(<StaffManagementPage />),
  },
  {
    path: '/settings/health',
    element: withRoleAccess(<SystemHealthDashboard />),
  },
  {
    path: '/settings/audit-logs',
    element: withRoleAccess(<AuditLogViewer />),
  },
  { path: '/suppliers', element: withRoleAccess(<SuppliersPage />) },
  {
    path: '/scheduling',
    element: withRoleAccess(<SchedulingPage />),
  },
  {
    path: '/documents',
    element: withRoleAccess(<DocumentsPage />),
  },
  {
    path: '/integration/workflow',
    element: withRoleAccess(<WorkflowDashboard />),
  },
  {
    path: '/workflow/discharge',
    element: withRoleAccess(<DischargeWorkflowPage />),
  },
];

export const fallbackRoute = <Route path="*" element={<NotFound />} />;

export function renderRoutes(definitions: RouteDefinition[]) {
  return definitions.map((route) => (
    <Route key={route.path} path={route.path} element={route.element} />
  ));
}
