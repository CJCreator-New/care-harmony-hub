import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Badge } from '@/components/ui/badge';
import { routeManifest } from '@/config/routeManifest';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/hooks/useFeatureFlags';
import { cn } from '@/lib/utils';
import { resolveActingRole } from '@/modules/rbac';
import type { UserRole } from '@/types/auth';
import { isActiveHref, visibleNavigation } from './navigation';

interface GroupedSidebarProps {
  userRole: UserRole | null;
  testRole?: UserRole | null;
  collapsed?: boolean;
  className?: string;
}

const groupOf = (pathname: string) =>
  routeManifest.find((group) => group.items.some((item) => isActiveHref(item.href, pathname)))
    ?.label;

// The current page is marked by a bar, weight and a raised fill, so it does not rely on colour.
const ITEM =
  'relative flex items-center rounded-lg text-sm text-sidebar-foreground transition-colors duration-press hover:bg-accent hover:text-foreground focus-visible:-outline-offset-2';
const ITEM_ACTIVE =
  'bg-sidebar-active font-semibold text-sidebar-active-foreground shadow-sm hover:bg-sidebar-active before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-primary';

export function GroupedSidebar({ testRole, collapsed = false, className }: GroupedSidebarProps) {
  const { pathname } = useLocation();
  const { primaryRole } = useAuth();
  const { isEnabled, isLoading: flagsLoading } = useFeatureFlags();
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      routeManifest.map((group) => [
        group.label,
        Boolean(group.defaultExpanded) || group.label === groupOf(pathname),
      ])
    )
  );

  // Arriving on a page always reveals it in the menu.
  useEffect(() => {
    const active = groupOf(pathname);
    if (active)
      setExpanded((previous) => (previous[active] ? previous : { ...previous, [active]: true }));
  }, [pathname]);

  // On a long menu the current page can sit below the fold. Moves the menu's own scroll only.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const link = navRef.current?.querySelector('[aria-current="page"]');
    const scroller = navRef.current?.parentElement;
    if (!link || !scroller) return;
    const below = link.getBoundingClientRect().bottom - scroller.getBoundingClientRect().bottom;
    if (below > 0) scroller.scrollTop += below + 12;
  }, [pathname, flagsLoading]);

  // Same acting role as the route guard: test role, else primary role (see @/modules/rbac).
  const actingRole = resolveActingRole({ primaryRole, testRole: testRole ?? null });
  const groups = visibleNavigation(actingRole, (flag) => !flagsLoading && isEnabled(flag as never));

  if (groups.length === 0) {
    return (
      <div className="px-3 py-6 text-sm">
        <p className="font-medium text-foreground">No pages for this role yet</p>
        <p className="mt-1 text-muted-foreground">
          Ask your administrator to check your role and permissions.
        </p>
      </div>
    );
  }

  if (collapsed) {
    return (
      <TooltipProvider delayDuration={150}>
        <nav
          className={cn('flex flex-col items-center gap-1', className)}
          aria-label="Main navigation"
        >
          {groups.map((group) => {
            const single = group.items.length === 1 ? group.items[0] : null;
            const active = group.items.some((item) => isActiveHref(item.href, pathname));
            const Icon = single?.icon ?? group.icon;
            const styles = cn(ITEM, 'size-10 justify-center', active && ITEM_ACTIVE);

            if (single) {
              return (
                <Tooltip key={group.label}>
                  <TooltipTrigger asChild>
                    <Link
                      to={single.href}
                      aria-label={single.label}
                      aria-current={active ? 'page' : undefined}
                      className={styles}
                    >
                      <Icon className="size-[1.125rem]" aria-hidden="true" />
                    </Link>
                  </TooltipTrigger>
                  <TooltipContent side="right">{single.label}</TooltipContent>
                </Tooltip>
              );
            }

            return (
              <DropdownMenu key={group.label}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                      <button type="button" aria-label={`${group.label} menu`} className={styles}>
                        <Icon className="size-[1.125rem]" aria-hidden="true" />
                      </button>
                    </DropdownMenuTrigger>
                  </TooltipTrigger>
                  <TooltipContent side="right">{group.label}</TooltipContent>
                </Tooltip>
                <DropdownMenuContent side="right" align="start" className="w-60">
                  <DropdownMenuLabel>{group.label}</DropdownMenuLabel>
                  {group.items.map((item) => (
                    <DropdownMenuItem key={item.href} asChild>
                      <Link
                        to={item.href}
                        aria-current={isActiveHref(item.href, pathname) ? 'page' : undefined}
                      >
                        <item.icon aria-hidden="true" />
                        {item.label}
                      </Link>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            );
          })}
        </nav>
      </TooltipProvider>
    );
  }

  return (
    <nav ref={navRef} className={cn('space-y-4', className)} aria-label="Main navigation">
      {groups.map((group) => (
        <Collapsible
          key={group.label}
          open={expanded[group.label]}
          onOpenChange={(open) => setExpanded((previous) => ({ ...previous, [group.label]: open }))}
        >
          <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left text-xs font-semibold text-muted-foreground transition-colors duration-press hover:text-foreground focus-visible:-outline-offset-2">
            {group.label}
            <ChevronDown
              className="size-3.5 -rotate-90 transition-transform duration-press group-data-[state=open]:rotate-0"
              aria-hidden="true"
            />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="mt-0.5 space-y-0.5">
              {group.items.map((item) => {
                const active = isActiveHref(item.href, pathname);
                return (
                  <li key={item.href}>
                    <Link
                      to={item.href}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        ITEM,
                        'min-h-9 gap-3 px-3 py-1.5 touch:min-h-11',
                        active && ITEM_ACTIVE
                      )}
                    >
                      <item.icon className="size-4 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1 break-words">{item.label}</span>
                      {item.badge && <Badge variant="secondary">{item.badge}</Badge>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      ))}
    </nav>
  );
}
