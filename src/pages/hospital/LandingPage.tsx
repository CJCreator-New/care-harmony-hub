import type { ReactNode } from 'react';
import { Check, Minus, OctagonAlert } from 'lucide-react';
import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';

import { BrandLink } from '@/components/auth/AuthLayout';
import { HeroDashboardMockup } from '@/components/landing/HeroDashboardMockup';
import { NavigationHeader } from '@/components/landing/NavigationHeader';
import { PatientJourney } from '@/components/landing/PatientJourney';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import {
  ED_AFTER_MIN,
  ON_CALL_AFTER_MIN,
  stageInstruction,
  type SafeguardStage,
} from '@/lib/clinical/criticalResultSafeguard';
import { cn } from '@/lib/utils';
import { decideRouteAccess } from '@/modules/rbac';
import { getRoleLabel, type UserRole } from '@/types/rbac';

const TITLE = 'CareHarmony HIMS | Modern Hospital Management System';
const DESCRIPTION =
  'Hospital software for reception, nursing, doctors, laboratory, pharmacy and billing, with a portal for patients.';

const CONTAINER = 'mx-auto max-w-page px-4 sm:px-6 lg:px-8';

const STAFF_ROLES: { role: UserRole; work: string }[] = [
  { role: 'receptionist', work: 'Registers patients, books, checks in and bills' },
  { role: 'nurse', work: 'Triages, records vitals and gives medicines' },
  { role: 'doctor', work: 'Consults, orders tests and prescribes' },
  { role: 'lab_technician', work: 'Processes samples and records results' },
  { role: 'pharmacist', work: 'Approves, dispenses and keeps stock' },
  { role: 'admin', work: 'Manages staff, settings, reports and the audit log' },
];

const AREAS = [
  { label: 'Patients', path: '/patients' },
  { label: 'Queue', path: '/queue' },
  { label: 'Consultations', path: '/consultations' },
  { label: 'Laboratory', path: '/laboratory' },
  { label: 'Pharmacy', path: '/pharmacy' },
  { label: 'Billing', path: '/billing' },
  { label: 'Reports', path: '/reports' },
  { label: 'Audit log', path: '/settings/audit-logs' },
];

const ESCALATION: { stage: SafeguardStage; after: number; label: string; seenBy: string }[] = [
  {
    stage: 'primary',
    after: 0,
    label: 'Notify ordering clinician',
    seenBy: 'The doctor who ordered the test, the laboratory and administrators',
  },
  {
    stage: 'on_call',
    after: ON_CALL_AFTER_MIN,
    label: 'Escalate to on-call (5 min)',
    seenBy: 'Every doctor and nurse in the hospital as well',
  },
  {
    stage: 'ed',
    after: ED_AFTER_MIN,
    label: 'Escalate to ED (10 min)',
    seenBy: 'The same people. The bar now asks for the Emergency Department',
  },
];

const AUDIT_ENTRIES = [
  { time: '10:42', who: 'Doctor', what: 'Opened a patient record', where: 'MRN-2610492' },
  { time: '10:47', who: 'Pharmacist', what: 'Dispensed a prescription', where: 'MRN-2610492' },
  { time: '10:51', who: 'Nurse', what: 'Refused: no permission', where: '/billing' },
  { time: '10:58', who: 'Administrator', what: 'Invited a staff member', where: 'Nurse' },
];

const SETUP_STEPS = [
  { name: 'Hospital', text: 'Address, contact details and licence number' },
  { name: 'Administrator', text: 'Your sign-in, with an authenticator app' },
  { name: 'Staff', text: 'A name and a role for each person. You can skip this' },
  { name: 'Hours', text: 'Departments and opening hours. You can skip this' },
];

function Section({
  id,
  title,
  lead,
  children,
}: {
  id: string;
  title: string;
  lead: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="border-t">
      <div className={cn(CONTAINER, 'py-16 lg:py-24')}>
        <h2 id={`${id}-title`} className="max-w-[24ch] text-balance text-3xl font-semibold">
          {title}
        </h2>
        <p className="lead mt-4">{lead}</p>
        {children}
      </div>
    </section>
  );
}

function AccountButtons({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="mt-8 flex flex-wrap gap-3">
      {signedIn ? (
        <Button asChild size="xl">
          <Link to="/dashboard">Go to dashboard</Link>
        </Button>
      ) : (
        <>
          <Button asChild size="xl">
            <Link to="/hospital/signup">Register your hospital</Link>
          </Button>
          <Button asChild size="xl" variant="outline">
            <Link to="/hospital/login">Sign in</Link>
          </Button>
        </>
      )}
    </div>
  );
}

function RoleMatrix() {
  return (
    <div className="cq mt-10">
      <table className="block w-full border-b text-left cq-lg:table">
        <caption className="sr-only">Areas of the app that each role can open</caption>
        <thead className="hidden cq-lg:table-header-group">
          <tr className="text-sm text-muted-foreground">
            <th scope="col" className="py-3 pr-4 font-medium">
              Role
            </th>
            {AREAS.map(({ label }) => (
              <th key={label} scope="col" className="px-2 py-3 text-center font-medium">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="block cq-lg:table-row-group">
          {STAFF_ROLES.map(({ role, work }) => (
            <tr key={role} className="block border-t py-4 cq-lg:table-row cq-lg:py-0">
              <th scope="row" className="block font-normal cq-lg:table-cell cq-lg:py-4 cq-lg:pr-4">
                <span className="block font-semibold">{getRoleLabel(role)}</span>
                <span className="block text-sm text-muted-foreground">{work}</span>
              </th>
              {AREAS.map(({ label, path }) => {
                const { allowed } = decideRouteAccess(path, role);
                return (
                  <td
                    key={path}
                    className={cn(
                      'cq-lg:table-cell cq-lg:px-2 cq-lg:text-center cq-lg:align-middle',
                      allowed ? 'mr-4 mt-2 inline-flex items-center gap-1.5 text-sm' : 'hidden'
                    )}
                  >
                    {allowed ? (
                      <Check className="size-4 text-success cq-lg:mx-auto" aria-hidden="true" />
                    ) : (
                      <Minus className="mx-auto size-4 text-muted-foreground" aria-hidden="true" />
                    )}
                    <span className="cq-lg:hidden">{label}</span>
                    <span className="sr-only">{allowed ? 'Yes' : 'No'}</span>
                  </td>
                );
              })}
            </tr>
          ))}
          <tr className="block border-t py-4 cq-lg:table-row cq-lg:py-0">
            <th scope="row" className="block font-normal cq-lg:table-cell cq-lg:py-4 cq-lg:pr-4">
              <span className="block font-semibold">{getRoleLabel('patient')}</span>
              <span className="block text-sm text-muted-foreground">Signs in separately</span>
            </th>
            <td
              colSpan={AREAS.length}
              className="mt-2 block text-sm text-muted-foreground cq-lg:table-cell cq-lg:px-2 cq-lg:align-middle"
            >
              The patient portal only: own appointments, prescriptions, lab results, medical history
              and messages.
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export default function LandingPage() {
  const signedIn = !!useAuth().user;

  return (
    <div className="min-h-dvh bg-background">
      <Helmet>
        <title>{TITLE}</title>
        <meta name="description" content={DESCRIPTION} />
        <link rel="canonical" href="/hospital" />
        <meta property="og:url" content="/hospital" />
        <meta property="og:title" content={TITLE} />
        <meta property="og:description" content={DESCRIPTION} />
      </Helmet>

      <NavigationHeader />

      <main id="main-content" tabIndex={-1} className="focus:outline-none">
        <div
          className={cn(
            CONTAINER,
            'grid gap-12 py-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-16 lg:py-20'
          )}
        >
          <div>
            <h1 className="text-balance text-4xl font-semibold sm:text-5xl">
              One record from <span className="whitespace-nowrap">check-in</span> to discharge
            </h1>
            <p className="lead mt-6">
              CareHarmony HIMS is hospital software for reception, nursing, doctors, laboratory,
              pharmacy and billing. Each role has its own dashboard.
            </p>
            <AccountButtons signedIn={signedIn} />
            <p className="mt-6 text-sm text-muted-foreground">
              Are you a patient?{' '}
              <Link
                to="/patient-login"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                Sign in to the patient portal
              </Link>
            </p>
          </div>
          <HeroDashboardMockup />
        </div>

        <Section
          id="journey"
          title="What happens at each step of a visit"
          lead="One made-up patient, seven steps, and an example of what each one records."
        >
          <PatientJourney />
        </Section>

        <Section
          id="roles"
          title="Each role has its own set of pages"
          lead="Shown here straight from the permission rules that the app enforces. A page that is closed to a role stays closed, even with a direct link."
        >
          <RoleMatrix />
        </Section>

        <Section
          id="critical-results"
          title="An unanswered critical result reaches more people"
          lead="When the laboratory marks a result as critical, a bar appears at the bottom of the screen. A doctor or nurse who marks it as reviewed hides it only for themselves. It clears for everyone when the laboratory records that a clinician has read the result back. It covers the last 72 hours."
        >
          <ol className="mt-10 border-b">
            {ESCALATION.map(({ stage, after, label, seenBy }) => (
              <li
                key={stage}
                className="grid gap-x-8 gap-y-4 border-t py-6 lg:grid-cols-[7rem_minmax(0,1fr)_minmax(0,1.6fr)] lg:items-center"
              >
                <h3 className="text-2xl font-semibold tabular-nums">{after} min</h3>
                <p>
                  <span className="block text-sm text-muted-foreground">Who sees it</span>
                  {seenBy}
                </p>
                <div
                  className={cn(
                    'flex items-start gap-3 border-t-2 border-critical px-4 py-3 text-sm',
                    stage === 'primary'
                      ? 'bg-destructive-subtle text-foreground'
                      : 'bg-critical text-critical-foreground'
                  )}
                >
                  <OctagonAlert
                    aria-hidden="true"
                    className={cn(
                      'mt-0.5 size-5 shrink-0',
                      stage === 'primary' && 'text-destructive'
                    )}
                  />
                  <p>
                    <strong className="font-semibold">{label}.</strong>{' '}
                    {stageInstruction(stage, false)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-6 max-w-measure">
            <strong className="font-semibold">The bar does not replace the phone.</strong> Only
            people who are signed in see it, and paging is off until a hospital connects a provider.
            The laboratory still calls.
          </p>
        </Section>

        <div className="border-t">
          <div className={cn(CONTAINER, 'grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]')}>
            <section
              id="offline"
              aria-labelledby="offline-title"
              className="py-16 lg:border-r lg:py-24 lg:pr-16"
            >
              <h2 id="offline-title" className="text-balance text-3xl font-semibold">
                When the network drops
              </h2>
              <p className="lead mt-4">
                Some entries are kept on the device and sent later. Some steps are refused until the
                connection is back.
              </p>
              <h3 className="mt-10 text-base font-semibold">Saved on the device, sent later</h3>
              <ul className="mt-3 divide-y border-y">
                <li className="py-3">Vital signs entered in the Record vitals form</li>
                <li className="py-3">Notes entered on the mobile consultation page</li>
              </ul>
              <h3 className="mt-8 text-base font-semibold">Blocked until the connection returns</h3>
              <ul className="mt-3 divide-y border-y">
                <li className="py-3">The nurse's release at discharge</li>
                <li className="py-3">Creating an invoice</li>
              </ul>
              <p className="mt-6 text-sm text-muted-foreground">
                A bar tells staff that they are offline and how many changes are waiting on the
                device. Waiting changes are stored encrypted, and signing out deletes them.
              </p>
            </section>

            <section
              id="audit"
              aria-labelledby="audit-title"
              className="border-t py-16 lg:border-t-0 lg:py-24 lg:pl-16"
            >
              <h2 id="audit-title" className="text-balance text-3xl font-semibold">
                Every entry in the audit trail stays
              </h2>
              <p className="lead mt-4">
                The database refuses to change or delete an entry once it is written, and only
                administrators can open the full log.
              </p>
              <figure className="mt-10">
                <ol className="cq surface divide-y">
                  {AUDIT_ENTRIES.map((entry) => (
                    <li
                      key={entry.time}
                      className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-4 px-4 py-3 text-sm cq-md:grid-cols-[3.5rem_8rem_minmax(0,1fr)_auto]"
                    >
                      <span className="identifier text-muted-foreground">{entry.time}</span>
                      <span className="font-medium">{entry.who}</span>
                      <span className="col-start-2 cq-md:col-start-auto">{entry.what}</span>
                      <span className="identifier col-start-2 break-words text-muted-foreground cq-md:col-start-auto">
                        {entry.where}
                      </span>
                    </li>
                  ))}
                </ol>
                <figcaption className="mt-3 text-sm text-muted-foreground">
                  Made-up examples of what is logged.
                </figcaption>
              </figure>
              <dl className="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-2">
                <div>
                  <dt className="font-semibold">Second step at sign-in</dt>
                  <dd className="mt-1 text-muted-foreground">
                    Doctors and administrators confirm with a code from an authenticator app.
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold">Shared computers</dt>
                  <dd className="mt-1 text-muted-foreground">
                    Everyone is signed out after 30 minutes without activity.
                  </dd>
                </div>
              </dl>
            </section>
          </div>
        </div>

        <section aria-labelledby="start-title" className="border-t bg-sidebar">
          <div
            className={cn(
              CONTAINER,
              'grid gap-x-16 gap-y-10 py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:py-24'
            )}
          >
            <div>
              <h2 id="start-title" className="text-balance text-3xl font-semibold">
                Set up your hospital
              </h2>
              <p className="lead mt-4">
                Registration has four steps. Keep your phone and the hospital licence number at
                hand.
              </p>
              <AccountButtons signedIn={signedIn} />
            </div>
            <ol className="divide-y border-y">
              {SETUP_STEPS.map(({ name, text }, index) => (
                <li key={name} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-4 py-4">
                  <span aria-hidden="true" className="tabular-nums text-muted-foreground">
                    {index + 1}
                  </span>
                  <p>
                    <span className="font-semibold">{name}</span>
                    <span className="block text-muted-foreground">{text}</span>
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>

      <footer className="border-t bg-sidebar">
        <div
          className={cn(
            CONTAINER,
            'flex flex-col gap-x-10 gap-y-6 py-8 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:justify-between'
          )}
        >
          <BrandLink />
          <nav aria-label="Accounts">
            <ul className="flex flex-col gap-x-6 gap-y-3 sm:flex-row sm:flex-wrap">
              {[
                { to: '/hospital/login', label: 'Hospital staff sign-in' },
                { to: '/hospital/signup', label: 'Register a hospital' },
                { to: '/patient-login', label: 'Patient sign-in' },
                { to: '/patient-register', label: 'Register for the patient portal' },
              ].map(({ to, label }) => (
                <li key={to}>
                  <Link to={to} className="underline-offset-4 hover:underline">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </footer>
    </div>
  );
}
