import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useActivityLog } from '@/hooks/useActivityLog';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useCriticalLabAlerts } from '@/hooks/useCriticalLabAlerts';
import { useTheme } from '@/contexts/ThemeContext';
import { NotificationsSystem } from '@/components/common/NotificationsSystem';
import { Breadcrumb } from '@/components/navigation/Breadcrumb';
import { RoleSwitcher } from '@/components/auth/RoleSwitcher';
import { OfflineBanner } from '@/components/ui/OfflineBanner';
import { CriticalLabAlertBanner } from '@/components/labs/CriticalLabAlertBanner';
import { CriticalResultSafeguardBanner } from '@/components/safety/CriticalResultSafeguardBanner';
import { GlobalSearchDialog } from '@/components/search/GlobalSearchDialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Kbd } from '@/components/ui/kbd';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  Activity,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  UserRound,
  X,
} from 'lucide-react';
import { sendUnsentWork } from '@/lib/session/unsentWork';
import { cn } from '@/lib/utils';
import { supabase } from '@/integrations/supabase/client';
import { UserRole } from '@/types/auth';
import { getRoleLabel } from '@/types/rbac';
import { clearDevTestRole, getDevTestRole, setDevTestRole } from '@/utils/devRoleSwitch';
import { GroupedSidebar } from './GroupedSidebar';
import { LiveUpdatesBanner } from './LiveUpdatesBanner';
import { MobileTabBar } from './MobileTabBar';
import { SignOutWarning } from './SignOutWarning';
import { StatusDock } from './StatusDock';

interface DashboardLayoutProps {
  children: React.ReactNode;
}

// React 18's DOM typings predate the boolean `inert` prop, so the attribute is rendered as a string.
const inertProps = (inert: boolean): Record<string, string> => (inert ? { inert: '' } : {});

// Below Tailwind's `lg` breakpoint the sidebar is an off-canvas drawer (1024px).
/** Below Tailwind's `lg`, in rem for the same reason: large browser text needs the drawer sooner. */
const NARROW_VIEWPORT_QUERY = '(max-width: 63.99rem)';

function useIsNarrowViewport(): boolean {
  const [isNarrow, setIsNarrow] = useState(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia(NARROW_VIEWPORT_QUERY).matches
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(NARROW_VIEWPORT_QUERY);
    const onChange = () => setIsNarrow(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  return isNarrow;
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const isNarrow = useIsNarrowViewport();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const wasSidebarOpenRef = useRef(false);
  // On narrow screens a closed drawer is inert (out of the tab order and the accessibility tree),
  // and an open drawer makes the page behind it inert so focus stays in the drawer.
  const drawerInert = isNarrow && !sidebarOpen;
  const backgroundInert = isNarrow && sidebarOpen;
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('sidebar-collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [searchOpen, setSearchOpen] = useState(false);
  const { theme, setTheme } = useTheme();
  const { profile, hospital, primaryRole, roles, user, logout } = useAuth();
  const { logActivity } = useActivityLog();
  // Dynamic page title from route map; each page can override by calling
  // usePageTitle('Custom Title') directly in the page component.
  usePageTitle();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    alerts: criticalLabAlerts,
    isLoading: criticalLabsLoading,
    acknowledgeAlert,
    resolveAlert,
  } = useCriticalLabAlerts();

  const persistedTestRole = getDevTestRole(roles);

  // Session timeout is handled centrally in AuthContext — no duplicate here.

  const toggleSidebar = () => {
    setSidebarCollapsed((collapsed) => {
      try {
        localStorage.setItem('sidebar-collapsed', String(!collapsed));
      } catch {
        // Private browsing: the choice lasts for this page only.
      }
      return !collapsed;
    });
  };

  // Shortcuts always use a modifier: a bare letter would fire while someone dictates or scans a barcode.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const mod = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((open) => !open);
      }
      if (mod && e.key.toLowerCase() === 'b' && !(e.target as HTMLElement).isContentEditable) {
        e.preventDefault();
        toggleSidebar();
      }
      // Escape closes the mobile sidebar
      if (e.key === 'Escape' && sidebarOpen) {
        setSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [sidebarOpen]);

  // Use test role for navigation if provided, otherwise use actual role
  const activeRole = persistedTestRole || primaryRole;

  useEffect(() => {
    // Reset modal states on route change (BUG-002)
    setSidebarOpen(false);
    setSearchOpen(false);
  }, [location.pathname]);

  // A11Y-04: move focus into the drawer when it opens and back to its trigger when it closes.
  useEffect(() => {
    if (sidebarOpen) {
      drawerCloseRef.current?.focus();
    } else if (wasSidebarOpenRef.current) {
      menuButtonRef.current?.focus();
    }
    wasSidebarOpenRef.current = sidebarOpen;
  }, [sidebarOpen]);

  const [unsentAtSignOut, setUnsentAtSignOut] = useState<readonly string[]>([]);

  const signOut = async () => {
    logActivity({ actionType: 'logout' });
    await logout();
    navigate('/hospital');
  };

  /** Signing out deletes what is only on this device, so ask when something could not be sent. */
  const handleLogout = async () => {
    const unsent = await sendUnsentWork();
    if (unsent.length > 0) setUnsentAtSignOut(unsent);
    else await signOut();
  };

  const handleDevRoleSwitch = async (role: UserRole) => {
    // In dev mode, allow switching to ANY role for testing purposes without being constrained.
    try {
      setDevTestRole(role);
      if (user) {
        await supabase.rpc('log_security_event', {
          p_user_id: user.id,
          p_event_type: 'role_switch',
          p_user_agent: navigator.userAgent,
          p_details: {
            from: activeRole,
            to: role,
            dev_override: true,
            source: 'dev_role_switcher',
          },
          p_severity: 'info',
        });
      }
      window.location.reload();
      return { error: null };
    } catch (error) {
      console.error('Error switching dev role:', error);
      return { error: error as Error };
    }
  };

  const handleDevRoleReset = async () => {
    const fromRole = activeRole;
    const toRole = primaryRole;

    clearDevTestRole();
    if (user) {
      try {
        await supabase.rpc('log_security_event', {
          p_user_id: user.id,
          p_event_type: 'role_switch',
          p_user_agent: navigator.userAgent,
          p_details: {
            from: fromRole,
            to: toRole,
            dev_override: true,
            action: 'reset',
            source: 'dev_role_switcher',
          },
          p_severity: 'info',
        });
      } catch (error) {
        console.error('Error logging dev role reset:', error);
      }
    }

    window.location.reload();
  };

  const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ');
  const initials = [profile?.first_name, profile?.last_name]
    .map((name) => name?.charAt(0) ?? '')
    .join('');
  const shellInset = isNarrow
    ? '0rem'
    : `var(${sidebarCollapsed ? '--sidebar-width-collapsed' : '--sidebar-width'})`;

  return (
    <div
      className="min-h-dvh bg-background"
      style={{ '--shell-inset': shellInset } as React.CSSProperties}
    >
      {/* Pointer-only. Escape and the close button are the keyboard routes. */}
      {sidebarOpen && (
        <button
          type="button"
          tabIndex={-1}
          className="fixed inset-0 z-sidebar animate-fade-in cursor-default bg-overlay/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-label="Dismiss navigation menu"
        />
      )}

      {/* Off-canvas on narrow screens: inert while closed so its links are not reachable. */}
      <aside
        id="app-sidebar"
        className={cn(
          'fixed inset-y-0 left-0 z-sidebar flex flex-col border-r border-sidebar-border bg-sidebar transition-[transform,width] duration-enter motion-reduce:transition-none lg:translate-x-0',
          sidebarCollapsed && !isNarrow
            ? 'w-[--sidebar-width-collapsed]'
            : 'w-[min(18rem,85vw)] lg:w-[--sidebar-width]',
          sidebarOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full'
        )}
        aria-label="Application sidebar"
        {...inertProps(drawerInert)}
      >
        <div className="flex h-[--header-height] shrink-0 items-center gap-2 px-3">
          <Link
            to="/dashboard"
            aria-label="CareHarmony HIMS, go to dashboard"
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1 focus-visible:-outline-offset-2"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Activity className="size-[1.125rem]" aria-hidden="true" />
            </span>
            {(!sidebarCollapsed || isNarrow) && (
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-sm font-semibold text-foreground">
                  CareHarmony
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {hospital?.name ?? 'HIMS'}
                </span>
              </span>
            )}
          </Link>
          <Button
            ref={drawerCloseRef}
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation menu"
          >
            <X />
          </Button>
        </div>

        {/* GroupedSidebar renders the navigation landmark itself, so this wrapper is a plain scroll container. */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-2 py-3">
          <GroupedSidebar
            userRole={activeRole}
            testRole={persistedTestRole}
            collapsed={sidebarCollapsed && !isNarrow}
          />
        </div>

        <div className="hidden shrink-0 border-t border-sidebar-border p-2 lg:block">
          <Button
            variant="ghost"
            onClick={toggleSidebar}
            className={cn(
              'w-full text-muted-foreground',
              sidebarCollapsed ? 'px-0' : 'justify-start px-3'
            )}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            {!sidebarCollapsed && (
              <>
                <span className="flex-1 text-left">Collapse</span>
                <Kbd keys={['mod', 'B']} />
              </>
            )}
          </Button>
        </div>
      </aside>

      {/* Padding, not transform: a transformed parent would trap position:fixed overlays inside it (BUG-37). */}
      <div className="shell-content" {...inertProps(backgroundInert)}>
        <header className="shell-header flex h-[--header-height] items-center gap-2 border-b bg-background px-3 sm:px-4 lg:px-6">
          <Button
            ref={menuButtonRef}
            variant="ghost"
            size="icon"
            className="shrink-0 lg:hidden"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={sidebarOpen}
            aria-controls="app-sidebar"
          >
            <Menu className="!size-5" />
          </Button>

          <Breadcrumb className="min-w-0 flex-1" />

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Search patients, orders and pages"
            aria-keyshortcuts="Control+K Meta+K"
            className="flex h-9 min-w-9 shrink items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground transition-colors duration-press hover:bg-accent touch:min-w-11 touch:justify-center md:w-56 md:border md:border-input md:bg-card md:px-3 md:hover:border-foreground/60 md:hover:bg-card xl:w-72"
          >
            <Search className="size-5 shrink-0 md:size-4" aria-hidden="true" />
            <span className="hidden flex-1 truncate text-left md:inline">Search or jump to</span>
            <Kbd keys={['mod', 'K']} className="hidden lg:inline-flex" />
          </button>

          <NotificationsSystem />

          {/* One click, always visible on shared ward computers. On phones it is in the account menu. */}
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleLogout}
                  className="hidden shrink-0 sm:inline-flex"
                  aria-label="Logout from application"
                >
                  <LogOut />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Sign out</TooltipContent>
            </Tooltip>
          </TooltipProvider>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="shrink-0 rounded-full"
                aria-label={`Account menu, ${fullName || 'signed in'}`}
              >
                <Avatar className="size-8">
                  <AvatarImage src={profile?.avatar_url || undefined} alt="" />
                  <AvatarFallback>{initials || <UserRound className="size-4" />}</AvatarFallback>
                </Avatar>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel className="font-normal">
                <p className="truncate font-semibold">{fullName}</p>
                <p className="truncate text-xs text-muted-foreground">{profile?.email}</p>
                {activeRole && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Signed in as {getRoleLabel(activeRole)}
                  </p>
                )}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link to="/profile">
                  <UserRound aria-hidden="true" />
                  My profile
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs text-muted-foreground">
                Appearance
              </DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={theme}
                onValueChange={(value) => setTheme(value as typeof theme)}
              >
                <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="system">Match this device</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleLogout}>
                <LogOut aria-hidden="true" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        {/* Before the page in reading order, so a critical result is reached first. */}
        <StatusDock>
          {/* S0-08 interim safeguard: unacknowledged critical results, independent of the escalation tables */}
          <CriticalResultSafeguardBanner />
          {/* CLIN-002: escalation-tracked critical results for clinical roles */}
          {!criticalLabsLoading &&
            criticalLabAlerts.map((alert) => (
              <CriticalLabAlertBanner
                key={alert.id}
                alert={alert}
                onAcknowledge={(notes) => acknowledgeAlert(alert.id, notes)}
                onResolve={(notes) => resolveAlert(alert.id, notes)}
              />
            ))}
          <OfflineBanner />
          <LiveUpdatesBanner />
        </StatusDock>

        {/* tabIndex -1 lets the skip link move keyboard focus here, not just scroll to it. */}
        <main
          id="main-content"
          tabIndex={-1}
          className="shell-main px-4 pt-5 focus:outline-none sm:px-6 lg:pt-6"
        >
          <div className="mx-auto w-full max-w-page">{children}</div>
        </main>

        <MobileTabBar role={activeRole} />
      </div>

      <SignOutWarning
        unsent={unsentAtSignOut}
        onStay={() => setUnsentAtSignOut([])}
        onSignOut={() => {
          setUnsentAtSignOut([]);
          void signOut();
        }}
      />

      <GlobalSearchDialog open={searchOpen} onOpenChange={setSearchOpen} role={activeRole} />

      {import.meta.env.DEV && import.meta.env.MODE !== 'test' && (
        <div className="fixed bottom-[calc(var(--dock-height)+var(--tabbar-height)+1rem)] right-4 z-dock">
          <RoleSwitcher
            variant="dev"
            roles={roles}
            currentRole={activeRole}
            onSwitchRole={handleDevRoleSwitch}
            onReset={handleDevRoleReset}
            align="end"
          />
        </div>
      )}
    </div>
  );
}
