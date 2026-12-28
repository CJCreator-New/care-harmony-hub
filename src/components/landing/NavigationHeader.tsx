import { useState } from 'react';
import { Menu } from 'lucide-react';
import { Link } from 'react-router-dom';

import { BrandLink } from '@/components/auth/AuthLayout';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { useAuth } from '@/contexts/AuthContext';

const SECTIONS = [
  { href: '#journey', label: 'Patient journey' },
  { href: '#roles', label: 'Roles' },
  { href: '#critical-results', label: 'Critical results' },
  { href: '#offline', label: 'Offline' },
  { href: '#audit', label: 'Audit trail' },
];

export function NavigationHeader() {
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  const close = () => setOpen(false);

  return (
    <header className="sticky top-0 z-header border-b bg-background">
      <div className="mx-auto flex min-h-16 max-w-page flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:px-6 lg:px-8">
        <BrandLink />

        <nav aria-label="On this page" className="ml-6 hidden xl:block">
          <ul className="flex flex-wrap items-center gap-1">
            {SECTIONS.map(({ href, label }) => (
              <li key={href}>
                <Button asChild variant="ghost" size="sm">
                  <a href={href}>{label}</a>
                </Button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <ThemeToggle />
          {user ? (
            <Button asChild className="hidden sm:inline-flex">
              <Link to="/dashboard">Go to dashboard</Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" className="hidden md:inline-flex">
                <Link to="/patient-login">Patient sign-in</Link>
              </Button>
              <Button asChild variant="outline" className="hidden sm:inline-flex">
                <Link to="/hospital/login">Sign in</Link>
              </Button>
              <Button asChild className="hidden md:inline-flex">
                <Link to="/hospital/signup">Register your hospital</Link>
              </Button>
            </>
          )}

          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="xl:hidden"
                aria-label="Open navigation menu"
              >
                <Menu aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent className="flex w-80 max-w-[85vw] flex-col gap-6 overflow-y-auto">
              <SheetHeader>
                <SheetTitle>Menu</SheetTitle>
                <SheetDescription className="sr-only">
                  Sections of this page and sign-in links
                </SheetDescription>
              </SheetHeader>
              <nav aria-label="On this page">
                <ul className="divide-y border-y">
                  {SECTIONS.map(({ href, label }) => (
                    <li key={href}>
                      <a href={href} onClick={close} className="block py-3 font-medium">
                        {label}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
              <div className="flex flex-col gap-3">
                {user ? (
                  <Button asChild size="lg">
                    <Link to="/dashboard" onClick={close}>
                      Go to dashboard
                    </Link>
                  </Button>
                ) : (
                  <>
                    <Button asChild size="lg">
                      <Link to="/hospital/signup" onClick={close}>
                        Register your hospital
                      </Link>
                    </Button>
                    <Button asChild size="lg" variant="outline">
                      <Link to="/hospital/login" onClick={close}>
                        Sign in
                      </Link>
                    </Button>
                    <Button asChild size="lg" variant="ghost">
                      <Link to="/patient-login" onClick={close}>
                        Patient sign-in
                      </Link>
                    </Button>
                  </>
                )}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
