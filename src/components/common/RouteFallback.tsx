import { useLocation } from 'react-router-dom';
import { Activity } from 'lucide-react';

import { PageSkeleton } from '@/components/common/PageSkeleton';
import { Skeleton } from '@/components/ui/skeleton';
import { findRoutePolicy } from '@/modules/rbac';

function isSidebarCollapsed() {
  try {
    return localStorage.getItem('sidebar-collapsed') === 'true';
  } catch {
    return false;
  }
}

/**
 * Shown while the session is checked and while a route's code loads. Signed-in routes get the
 * shell's own outline, so nothing moves when the real page takes over.
 */
export function RouteFallback() {
  const { pathname } = useLocation();

  if (!findRoutePolicy(pathname)) {
    return (
      <div
        role="status"
        aria-label="Loading page"
        className="flex min-h-dvh items-center justify-center"
      >
        <Activity className="size-8 text-primary motion-safe:animate-pulse" aria-hidden="true" />
      </div>
    );
  }

  const sidebar = isSidebarCollapsed()
    ? 'lg:w-[--sidebar-width-collapsed]'
    : 'lg:w-[--sidebar-width]';
  return (
    <div className="flex min-h-dvh">
      <div
        className={`hidden shrink-0 border-r border-sidebar-border bg-sidebar lg:block ${sidebar}`}
      />
      <div className="min-w-0 flex-1">
        <div className="flex h-[--header-height] items-center justify-between border-b px-4 lg:px-6">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="size-8 rounded-full" />
        </div>
        <div className="mx-auto w-full max-w-page px-4 pt-5 sm:px-6 lg:pt-6">
          <PageSkeleton />
        </div>
      </div>
    </div>
  );
}
