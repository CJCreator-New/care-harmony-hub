import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CircleAlert, Pill, Search } from 'lucide-react';
import { format } from 'date-fns';
import { DataError, StatValue } from '@/components/common/DataStatus';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { AllergyLine } from '@/components/nurse/AllergyLine';
import { DoseHistory } from '@/components/nurse/DoseHistory';
import { DoseWithholdingModal } from '@/components/nurse/DoseWithholdingModal';
import { MedicationAdministrationModal } from '@/components/nurse/MedicationAdministrationModal';
import {
  PRNEffectivenessModal,
  type DoseToReassess,
} from '@/components/nurse/PRNEffectivenessModal';
import {
  administrationBlock,
  givenOnAnotherOrder,
  isForLine,
  isGivenStatus,
  isNotGivenStatus,
  isSameLocalDay,
  type DoseBlock,
} from '@/components/nurse/medicationDoseGuard';
import { fullName } from '@/components/patients/patientFormat';
import { useEveryMinute } from '@/components/queue/useEveryMinute';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  doseToReassess,
  useAdministrations,
  useDoseOrders,
  type Administration,
  type DoseOrder,
} from '@/hooks/useMedicationAdministration';
import { isHighAlertMedication } from '@/lib/clinical/medicationAdministrationRules';
import { usePatient } from '@/lib/hooks/patients';

const at = (date: Date | string) => format(new Date(date), 'd MMM, HH:mm');

interface DoseRow {
  order: DoseOrder;
  block: DoseBlock;
  otherOrderAt: Date | null;
  /** The last time it was held or refused, when nothing was given since. */
  notGiven: Administration | null;
  reassess: Administration | null;
}

function describe(order: DoseOrder, administrations: Administration[], now: Date): DoseRow {
  const line = { ...order, prescriptionItemId: order.itemId, administrations, now };
  const block = administrationBlock(line);
  const lastNotGiven = administrations.find(
    (record) => isNotGivenStatus(record.status) && isForLine(record, line)
  );
  return {
    order,
    block,
    otherOrderAt: givenOnAnotherOrder(line),
    notGiven:
      lastNotGiven &&
      isSameLocalDay(new Date(lastNotGiven.administered_at), now) &&
      (!block.lastGivenAt || new Date(lastNotGiven.administered_at) > block.lastGivenAt)
        ? lastNotGiven
        : null,
    reassess: order.asNeeded ? doseToReassess(administrations, order, now) : null,
  };
}

export default function NurseMedicationsPage() {
  useEveryMinute();
  const [params, setParams] = useSearchParams();
  const patientId = params.get('patient');
  const [searchTerm, setSearchTerm] = useState('');
  const [toGive, setToGive] = useState<DoseOrder | null>(null);
  const [toHold, setToHold] = useState<DoseOrder | null>(null);
  const [toReassess, setToReassess] = useState<DoseToReassess | null>(null);

  const orders = useDoseOrders(patientId);
  const log = useAdministrations(patientId);
  const { data: patient } = usePatient(patientId ?? undefined);

  const now = new Date();
  const administrations = log.data ?? [];
  const isLoading = orders.isLoading || log.isLoading;
  // Without the log nobody can see that a dose was given already, so nothing can be given.
  const canGive = !!log.data;

  const words = searchTerm.toLowerCase().split(/\s+/).filter(Boolean);
  const allRows = (orders.data?.orders ?? []).map((order) => describe(order, administrations, now));
  const rows = allRows.filter(({ order }) => {
    const text =
      `${order.medicationName} ${fullName(order.patient)} ${order.patient.mrn}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const scheduled = rows.filter((row) => !row.order.asNeeded);
  const asNeeded = rows.filter((row) => row.order.asNeeded);
  const due = scheduled.filter((row) => !row.block.blocked);
  const notDue = scheduled.filter((row) => row.block.blocked);
  const waitingForCheck = allRows.filter((row) => row.reassess).length;

  const patientName = patient
    ? fullName(patient)
    : orders.data?.orders[0] && patientId
      ? fullName(orders.data.orders[0].patient)
      : '';
  const doses = `${due.length} scheduled ${due.length === 1 ? 'dose' : 'doses'} to give`;

  const renderRow = ({ order, block, otherOrderAt, notGiven, reassess }: DoseRow) => {
    const { medicationName } = order;
    const name = fullName(order.patient);
    return (
      <li
        key={order.itemId}
        className="grid gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
      >
        <div className="min-w-0 space-y-1">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="min-w-0 break-words text-base font-semibold">{medicationName}</span>
            {isHighAlertMedication(medicationName) && <Badge variant="emergency">High alert</Badge>}
          </p>
          <p className="break-words">
            <span className="identifier text-lg font-semibold">{order.dosage}</span>
            <span className="ml-3 text-sm text-muted-foreground">{order.frequency}</span>
          </p>
          {order.instructions && <p className="break-words text-sm">{order.instructions}</p>}
          {block.lastGivenAt && (
            <p className="text-sm font-medium tabular-nums">
              Given {at(block.lastGivenAt)}
              {block.blocked &&
                (block.nextDueAt
                  ? `; next dose due ${at(block.nextDueAt)}`
                  : '; the order is for one dose')}
            </p>
          )}
          {notGiven && (
            <p className="break-words text-sm font-medium">
              {notGiven.status === 'refused' ? 'Refused' : 'Held'} {at(notGiven.administered_at)}
              {notGiven.notes && `: ${notGiven.notes}`}
            </p>
          )}
          {otherOrderAt && (
            <p className="text-sm font-medium">Also given {at(otherOrderAt)} from another order</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {canGive && reassess && (
            <Button
              variant="outline"
              className="flex-1 sm:flex-none"
              aria-label={`Reassess ${medicationName} for ${name}`}
              onClick={() => setToReassess({ order, dose: reassess })}
            >
              Reassess
            </Button>
          )}
          {canGive && !block.blocked && (
            <Button
              variant="outline"
              className="flex-1 sm:flex-none"
              aria-label={`${order.asNeeded ? 'Give PRN dose' : 'Give'}: ${medicationName} for ${name}`}
              onClick={() => setToGive(order)}
            >
              {order.asNeeded ? 'Give PRN dose' : 'Give'}
            </Button>
          )}
          {!order.asNeeded && (
            <Button
              variant="ghost"
              aria-label={`Not given: ${medicationName} for ${name}`}
              onClick={() => setToHold(order)}
            >
              Not given
            </Button>
          )}
        </div>
      </li>
    );
  };

  /** One list per patient, so that a round goes bed by bed. */
  const renderByPatient = (list: DoseRow[]) => {
    const byPatient = new Map<string, DoseRow[]>();
    for (const row of list) {
      const { id } = row.order.patient;
      byPatient.set(id, [...(byPatient.get(id) ?? []), row]);
    }
    return [...byPatient].map(([id, patientRows]) => {
      const one = patientRows[0].order.patient;
      return (
        <article key={id} className="surface">
          <header className="space-y-1 border-b px-4 py-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <h3 className="min-w-0 break-words text-base font-semibold">
                {patientId ? (
                  fullName(one)
                ) : (
                  <Link to={{ search: `?patient=${id}` }} className="hover:underline">
                    {fullName(one)}
                  </Link>
                )}
              </h3>
              <p className="identifier text-sm">{one.mrn}</p>
            </div>
            <AllergyLine allergies={one.allergies} sayWhenNone />
          </header>
          <ul className="divide-y">{patientRows.map(renderRow)}</ul>
        </article>
      );
    });
  };

  const logProblem = log.isError && (
    <DataError
      resource={
        canGive
          ? 'the latest doses, so this list can be out of date'
          : 'the doses already given, so no dose can be given here until they load. Check the chart'
      }
      onRetry={() => void log.refetch()}
    />
  );

  /** Shared by both order tabs: failed, loading, nothing found, nothing ordered, loaded. */
  const renderOrders = (count: number, emptyTitle: string, list: ReactNode) => {
    if (orders.isError && !orders.data)
      return <DataError resource="the medicine orders" onRetry={() => void orders.refetch()} />;
    if (isLoading)
      return (
        <div role="status" aria-label="Loading medicine orders" className="space-y-4">
          {[0, 1, 2].map((row) => (
            <div key={row} className="surface space-y-3 p-4">
              <Skeleton className="h-5 w-48 max-w-full" />
              <Skeleton className="h-5 w-40 max-w-full" />
              <Skeleton className="h-6 w-28" />
              <Skeleton className="h-9 w-full sm:w-36" />
            </div>
          ))}
        </div>
      );
    return (
      <>
        {logProblem}
        {orders.isError && (
          <DataError
            resource="the latest orders, so this list can be out of date"
            onRetry={() => void orders.refetch()}
          />
        )}
        {!!orders.data?.withoutMedicines && (
          <p className="flex items-start gap-2 text-sm font-medium">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
            {orders.data.withoutMedicines === 1
              ? '1 prescription came without its medicines, so it is not shown here. Ask the pharmacist.'
              : `${orders.data.withoutMedicines} prescriptions came without their medicines, so they are not shown here. Ask the pharmacist.`}
          </p>
        )}
        {count > 0 ? (
          list
        ) : (
          <div className="surface">
            {words.length > 0 ? (
              <EmptyState
                icon={Search}
                title="No order matches this search"
                action={
                  <Button variant="outline" onClick={() => setSearchTerm('')}>
                    Clear search
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={Pill}
                title={patientName ? `${emptyTitle} for ${patientName}` : emptyTitle}
                description="Orders appear here once the pharmacist has checked them."
              />
            )}
          </div>
        )}
      </>
    );
  };

  const search = (
    <div className="max-w-xl space-y-2">
      <Label htmlFor="emar-search">Search</Label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          id="emar-search"
          type="search"
          placeholder={patientId ? 'Medicine' : 'Patient, MRN or medicine'}
          value={searchTerm}
          onChange={(event) => setSearchTerm(event.target.value)}
          className="pl-9"
        />
      </div>
    </div>
  );

  const count = (value: number) => (
    <span className="min-w-[1ch] text-xs tabular-nums text-muted-foreground">
      {!isLoading && orders.data && value}
    </span>
  );

  return (
    <DashboardLayout>
      <div className="load-in-order space-y-6">
        <PageHeader
          title="Medication administration"
          descriptionPending={isLoading}
          description={
            !orders.data
              ? 'Orders are not available'
              : patientId
                ? `${patientName || 'One patient'} only: ${doses}`
                : notDue.length > 0
                  ? `${doses}, ${notDue.length} given and not due yet`
                  : doses
          }
          actions={
            patientId && (
              <Button variant="outline" onClick={() => setParams({}, { replace: true })}>
                Show all patients
              </Button>
            )
          }
        />

        <Tabs defaultValue="scheduled" className="space-y-4">
          <TabsList>
            <TabsTrigger value="scheduled">Scheduled {count(scheduled.length)}</TabsTrigger>
            <TabsTrigger value="prn">PRN {count(asNeeded.length)}</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>

          <TabsContent value="scheduled" className="space-y-6">
            {search}
            {renderOrders(
              scheduled.length,
              'No scheduled medicines',
              <>
                {due.length > 0 && (
                  <section aria-labelledby="emar-due" className="space-y-3">
                    <h2 id="emar-due" className="text-base font-semibold">
                      To give
                    </h2>
                    {renderByPatient(due)}
                  </section>
                )}
                {notDue.length > 0 && (
                  <section aria-labelledby="emar-given" className="space-y-3">
                    <h2 id="emar-given" className="text-base font-semibold">
                      Given, not due yet
                    </h2>
                    {renderByPatient(notDue)}
                  </section>
                )}
              </>
            )}
          </TabsContent>

          <TabsContent value="prn" className="space-y-6">
            {search}
            {renderOrders(
              asNeeded.length,
              'No as-needed (PRN) medicines',
              <section aria-labelledby="emar-prn" className="space-y-3">
                <h2 id="emar-prn" className="text-base font-semibold">
                  When needed
                </h2>
                {renderByPatient(asNeeded)}
              </section>
            )}
          </TabsContent>

          <TabsContent value="history" className="space-y-4">
            {logProblem}
            {(log.isLoading || log.data) && (
              <DoseHistory administrations={administrations} isLoading={log.isLoading} />
            )}
          </TabsContent>
        </Tabs>

        <StatGroup aria-label="Doses today">
          {[
            {
              label: 'Given today',
              value: administrations.filter(
                (record) =>
                  isGivenStatus(record.status) &&
                  isSameLocalDay(new Date(record.administered_at), now)
              ).length,
            },
            {
              label: 'Held or refused today',
              value: administrations.filter(
                (record) =>
                  isNotGivenStatus(record.status) &&
                  isSameLocalDay(new Date(record.administered_at), now)
              ).length,
            },
            { label: 'PRN doses to reassess', value: waitingForCheck },
          ].map(({ label, value }) => (
            <Stat
              key={label}
              label={label}
              value={
                <StatValue
                  isLoading={isLoading}
                  isError={!log.data || !orders.data}
                  value={value}
                />
              }
            />
          ))}
        </StatGroup>
      </div>

      <MedicationAdministrationModal
        order={toGive}
        administrations={administrations}
        onClose={() => setToGive(null)}
      />
      <DoseWithholdingModal order={toHold} onClose={() => setToHold(null)} />
      <PRNEffectivenessModal target={toReassess} onClose={() => setToReassess(null)} />
    </DashboardLayout>
  );
}
