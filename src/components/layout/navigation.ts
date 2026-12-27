import { flatRouteManifest, routeManifest } from '@/config/routeManifest';
import { decideRouteAccess } from '@/modules/rbac';
import type { UserRole } from '@/types/auth';

const allHrefs = flatRouteManifest.map((item) => item.href);

/** The sidebar, the command palette and the tab bar all list pages through this, so they always agree. */
export function visibleNavigation(role: UserRole | null, isFlagEnabled: (flag: string) => boolean) {
  return routeManifest
    .map((group) => ({
      ...group,
      // Visibility is the route guard's own decision, so a visible item always opens.
      items: group.items.filter(
        (item) =>
          decideRouteAccess(item.href, role).allowed &&
          (!item.featureFlag || isFlagEnabled(item.featureFlag))
      ),
    }))
    .filter((group) => group.items.length > 0);
}

/** True when `href` is the best match for the current path. A more specific sibling page wins over its parent. */
export function isActiveHref(href: string, pathname: string) {
  if (pathname === href) return true;
  if (!pathname.startsWith(`${href}/`)) return false;
  return !allHrefs.some(
    (other) => other !== href && other.startsWith(`${href}/`) && pathname === other
  );
}
