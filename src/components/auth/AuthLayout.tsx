import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { Activity, Eye, EyeOff } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Stepper } from '@/components/ui/stepper';
import { cn } from '@/lib/utils';

/** Mark and name, linking to the public home page. */
export function BrandLink({ className }: { className?: string }) {
  return (
    <Link
      to="/hospital"
      className={cn('flex min-w-0 items-center gap-2.5 rounded-lg font-semibold', className)}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <Activity className="size-[1.125rem]" aria-hidden="true" />
      </span>
      <span className="truncate">CareHarmony HIMS</span>
    </Link>
  );
}

interface AuthLayoutProps {
  /** Says what the page does: "Sign in to your hospital". */
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Top-right link, usually to the other sign-in. */
  topLink?: React.ReactNode;
  /** Above the title: the `Stepper` of a multi-step flow. */
  progress?: React.ReactNode;
  /** Below the form, after a hairline: where to go when this is the wrong page. */
  footer?: React.ReactNode;
  /** Quiet panel on wide screens. Only facts that help with this task. */
  aside?: React.ReactNode;
  children: React.ReactNode;
}

/** The one layout of every page that has no app shell around it: sign-in, registration, setup. */
export function AuthLayout({
  title,
  description,
  topLink,
  progress,
  footer,
  aside,
  children,
}: AuthLayoutProps) {
  const mainRef = React.useRef<HTMLElement>(null);
  const shownTitle = React.useRef(title);

  // A new title means the next step replaced this one. If that removed the focused button, start
  // the new step at its top instead of leaving focus on <body> halfway down the page.
  React.useEffect(() => {
    if (shownTitle.current === title) return;
    shownTitle.current = title;
    const main = mainRef.current;
    if (!main || document.activeElement !== document.body) return;
    main.focus({ preventScroll: true });
    main.scrollIntoView?.({ block: 'start' });
  }, [title]);

  return (
    <div
      className={cn(
        'min-h-dvh bg-background',
        aside && 'lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(20rem,28rem)]'
      )}
    >
      <div className="flex min-h-dvh min-w-0 flex-col px-4 sm:px-8">
        <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-4 text-sm">
          <BrandLink className="text-base" />
          {topLink}
        </header>
        <main
          ref={mainRef}
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[26rem] pb-16 pt-8 focus:outline-none sm:my-auto sm:pt-10"
        >
          {progress && <div className="mb-8">{progress}</div>}
          <PageHeader title={title} description={description} />
          <div className="mt-6">{children}</div>
          {footer && (
            <div className="mt-8 space-y-2 border-t pt-6 text-sm text-muted-foreground">
              {footer}
            </div>
          )}
        </main>
      </div>
      {aside && (
        <aside className="hidden border-l bg-sidebar px-10 py-16 text-sidebar-foreground lg:flex lg:flex-col lg:justify-center">
          {aside}
        </aside>
      )}
    </div>
  );
}

interface AuthAsideProps {
  title: string;
  items: { term: string; detail: React.ReactNode }[];
}

/** The content every side panel shares: a heading and a short list of facts. */
export function AuthAside({ title, items }: AuthAsideProps) {
  return (
    <>
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      <dl className="mt-4 divide-y divide-sidebar-border border-y border-sidebar-border text-sm">
        {items.map(({ term, detail }) => (
          <div key={term} className="py-4">
            <dt className="font-medium text-foreground">{term}</dt>
            <dd className="mt-1 text-muted-foreground">{detail}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

const REGISTRATION_STEPS = [
  { id: 'hospital', label: 'Hospital' },
  { id: 'admin', label: 'Admin' },
  { id: 'staff', label: 'Staff' },
  { id: 'hours', label: 'Hours' },
];

/** Hospital registration runs over three pages: sign-up (steps 1 and 2), staff, opening hours. */
export function RegistrationStepper({
  current,
  onStepSelect,
}: {
  current: 0 | 1 | 2 | 3;
  onStepSelect?: (index: number) => void;
}) {
  return (
    <Stepper
      label="Hospital registration"
      steps={REGISTRATION_STEPS}
      current={current}
      onStepSelect={onStepSelect}
      className="[&_li]:flex-auto"
    />
  );
}

/** Inline link for sentences on these pages. */
export function AuthLink({ className, ...props }: React.ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        'rounded-sm font-medium text-primary underline-offset-4 hover:underline',
        className
      )}
      {...props}
    />
  );
}

/** Password field with a show/hide button. Takes the same props as `Input`. */
export const PasswordInput = React.forwardRef<
  HTMLInputElement,
  Omit<React.ComponentProps<typeof Input>, 'type'>
>(({ className, ...props }, ref) => {
  const [visible, setVisible] = React.useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <div className="relative">
      <Input
        ref={ref}
        type={visible ? 'text' : 'password'}
        className={cn('pr-11', className)}
        {...props}
      />
      <button
        type="button"
        aria-label={visible ? 'Hide password' : 'Show password'}
        onClick={() => setVisible((v) => !v)}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-muted-foreground hover:text-foreground"
      >
        <Icon className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
});
PasswordInput.displayName = 'PasswordInput';

interface AuthFieldProps {
  id: string;
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: string | null;
  className?: string;
  /** One input. It receives the id and the links to the hint and the error. */
  children: React.ReactNode;
}

/** Label, input, hint and error for the pages that do not use react-hook-form. */
export function AuthField({ id, label, hint, error, className, children }: AuthFieldProps) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className={cn('min-w-0 space-y-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      <Slot
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
      >
        {children}
      </Slot>
      {hint && (
        <div id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </div>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
