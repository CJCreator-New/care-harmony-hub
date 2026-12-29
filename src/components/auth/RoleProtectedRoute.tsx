import { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { PageSkeleton } from '@/components/common/PageSkeleton';
import { RouteFallback } from '@/components/common/RouteFallback';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { getDevTestRole } from '@/utils/devRoleSwitch';
import { usePermissionAudit } from '@/lib/hooks/auth/usePermissionAudit';
import { checkRouteAccess } from '@/middleware/routeGuard';
import { resolveActingRole, findRoutePolicy } from '@/modules/rbac';

interface RoleProtectedRouteProps {
  children: ReactNode;
  redirectTo?: string;
  showUnauthorized?: boolean;
}

/** Shown inside the app shell, so every page the person may open is one click away. */
export function AccessDenied({ children }: { children: ReactNode }) {
  return (
    <div className="max-w-measure space-y-6">
      <PageHeader title="Access Denied" description={children} />
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link to="/dashboard">Open dashboard</Link>
        </Button>
        <Button variant="outline" onClick={() => window.history.back()}>
          Go back
        </Button>
      </div>
    </div>
  );
}

/**
 * Guards a route with the access policy in `@/modules/rbac`. The policy is
 * looked up by pathname, so the guard, the sidebar and the manifest read the
 * same entry. The acting role is the dev test role or the primary role.
 */
export function RoleProtectedRoute({
  children,
  redirectTo = '/dashboard',
  showUnauthorized = true,
}: RoleProtectedRouteProps) {
  const { isAuthenticated, isLoading, roles, primaryRole, user } = useAuth();
  const location = useLocation();
  const { logPermissionDenial } = usePermissionAudit();
  const persistedTestRole = getDevTestRole();

  if (isLoading || (isAuthenticated && roles.length === 0 && !persistedTestRole)) {
    if (!isAuthenticated) return <RouteFallback />;
    return (
      <DashboardLayout>
        <PageSkeleton />
      </DashboardLayout>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/hospital/login" state={{ from: location }} replace />;
  }

  const actingRole = resolveActingRole({ primaryRole, testRole: persistedTestRole });
  const decision = checkRouteAccess(location.pathname, actingRole);

  if (import.meta.env.DEV && !decision.allowed) {
    console.warn('[RBAC] Access Denied:', {
      path: location.pathname,
      actingRole,
      reason: decision.denyReason,
    });
  }

  if (!decision.allowed) {
    logPermissionDenial({
      path: location.pathname,
      attemptedBy: user?.email || user?.id || null,
      userRole: primaryRole,
      allowedRoles: [...(findRoutePolicy(location.pathname)?.roles ?? [])],
      severity: 'critical',
      detail: decision.denyReason,
    }).catch(() => {
      // Audit logging must not block the denial UI.
    });

    if (showUnauthorized) {
      return (
        <DashboardLayout>
          <AccessDenied>
            You do not have permission to open this page. If you need it for your work, ask your
            administrator.
          </AccessDenied>
        </DashboardLayout>
      );
    }
    return <Navigate to={redirectTo} replace />;
  }

  return <>{children}</>;
}
