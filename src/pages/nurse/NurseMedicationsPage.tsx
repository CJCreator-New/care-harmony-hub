import { useState, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCard,
  TableCardList,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DataError, StatValue } from '@/components/common/DataStatus';
import { ClipboardList, Pill, Scan, Search } from 'lucide-react';
import { usePrescriptions } from '@/lib/hooks/pharmacy/usePrescriptions';
import { usePatient, usePatients } from '@/lib/hooks/patients';
import { supabase } from '@/integrations/supabase/client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'sonner';

import { BarcodeVerificationModal } from '@/components/nurse/BarcodeVerificationModal';
import { MedicationAdministrationModal } from '@/components/nurse/MedicationAdministrationModal';
import { DoseWithholdingModal } from '@/components/nurse/DoseWithholdingModal';
import { PRNAdministrationModal } from '@/components/nurse/PRNAdministrationModal';
import { PRNEffectivenessModal } from '@/components/nurse/PRNEffectivenessModal';
import { isHighAlertMedication } from '@/lib/clinical/medicationAdministrationRules';
import { administrationBlock, isSameLocalDay } from './medicationDoseGuard';

export default function NurseMedicationsPage() {
  const { user, profile, hospital } = useAuth();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState('scheduled');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPatientFilter, setSelectedPatientFilter] = useState<string>('all');

  // Modals state
  const [bcmaModalOpen, setBcmaModalOpen] = useState(false);
  const [administerModalOpen, setAdministerModalOpen] = useState(false);
  const [withholdingModalOpen, setWithholdingModalOpen] = useState(false);
  const [prnAdminModalOpen, setPrnAdminModalOpen] = useState(false);
  const [prnOutcomeModalOpen, setPrnOutcomeModalOpen] = useState(false);

  // Selected item targets
  const [targetItem, setTargetItem] = useState<any>(null);
  const [targetPatient, setTargetPatient] = useState<any>(null);
  const [selectedAdminRecord, setSelectedAdminRecord] = useState<any>(null);

  // Data fetching
  const {
    data: prescriptions,
    isLoading: isLoadingPrescriptions,
    isError: prescriptionsError,
    refetch: refetchPrescriptions,
  } = usePrescriptions();
  const { data: patientsData } = usePatients();
  // usePatients returns a paginated result ({ patients, total, ... }), not an array.
  const patientsList = patientsData?.patients ?? [];

  // Fetch real medication administrations log
  const {
    data: administrations,
    isLoading: isLoadingAdmins,
    isError: administrationsError,
    refetch: refetchAdministrations,
  } = useQuery({
    queryKey: ['medication-administrations', hospital?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('medication_administrations')
        .select('*')
        .order('administered_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      return data || [];
    },
    enabled: !!hospital?.id,
  });

  // Flat scheduled prescription items
  const scheduledItems = useMemo(() => {
    if (!prescriptions) return [];
    const flat: any[] = [];
    for (const rx of prescriptions) {
      if (
        rx.status === 'approved' ||
        rx.status === 'dispensed' ||
        rx.status === 'partially_dispensed'
      ) {
        const items =
          rx.items && rx.items.length > 0
            ? rx.items
            : [
                {
                  id: `${rx.id}-default`,
                  prescription_id: rx.id,
                  medication_name: (rx as any).medication_name || 'Standard Medication',
                  dosage: (rx as any).dosage || 'Standard Dose',
                  frequency: (rx as any).frequency || 'Daily',
                  instructions: rx.notes || '',
                },
              ];

        for (const item of items) {
          const isPRN =
            (item.frequency || '').toLowerCase().includes('prn') ||
            (item.instructions || '').toLowerCase().includes('prn') ||
            (item.instructions || '').toLowerCase().includes('as needed');
          flat.push({
            ...item,
            prescription_id: rx.id,
            patient_id: rx.patient_id,
            patient: rx.patient,
            isPRN,
            status: rx.status,
          });
        }
      }
    }
    return flat;
  }, [prescriptions]);

  // Filter items by search and tab
  const filteredScheduled = useMemo(() => {
    return scheduledItems.filter((item) => {
      if (item.isPRN) return false;
      if (selectedPatientFilter !== 'all' && item.patient_id !== selectedPatientFilter)
        return false;
      if (!searchTerm.trim()) return true;
      const term = searchTerm.toLowerCase();
      const medName = (item.medication_name || '').toLowerCase();
      const patName = item.patient
        ? `${item.patient.first_name} ${item.patient.last_name}`.toLowerCase()
        : '';
      return medName.includes(term) || patName.includes(term);
    });
  }, [scheduledItems, selectedPatientFilter, searchTerm]);

  const filteredPRN = useMemo(() => {
    return scheduledItems.filter((item) => {
      if (!item.isPRN) return false;
      if (selectedPatientFilter !== 'all' && item.patient_id !== selectedPatientFilter)
        return false;
      if (!searchTerm.trim()) return true;
      const term = searchTerm.toLowerCase();
      const medName = (item.medication_name || '').toLowerCase();
      const patName = item.patient
        ? `${item.patient.first_name} ${item.patient.last_name}`.toLowerCase()
        : '';
      return medName.includes(term) || patName.includes(term);
    });
  }, [scheduledItems, selectedPatientFilter, searchTerm]);

  // Record Administration Mutation
  const recordAdminMutation = useMutation({
    mutationFn: async (payload: any) => {
      const { data, error } = await supabase
        .from('medication_administrations')
        .insert({
          hospital_id: hospital?.id,
          patient_id: payload.patientId,
          prescription_id: payload.prescriptionId,
          medication_name: payload.medicationName,
          dosage: payload.dosage,
          route: payload.route,
          administered_by: profile?.id || user?.id,
          administered_at: new Date().toISOString(),
          witness_id: payload.witnessId || null,
          status: payload.status || 'administered',
          notes: payload.notes || null,
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['medication-administrations'] });
    },
    onError: (error) => toast.error(`Nothing was recorded. ${error.message}`),
  });

  // Update Administration Outcome Mutation
  const updateOutcomeMutation = useMutation({
    mutationFn: async (payload: any) => {
      const existing = (administrations || []).find((a) => a.id === payload.administrationId);
      const updatedNotes = `${existing?.notes ? existing.notes + ' | ' : ''}Reassessment: ${payload.postDoseScore} (${payload.outcomeResponse})${payload.outcomeNotes ? ' - ' + payload.outcomeNotes : ''}`;

      const { data, error } = await supabase
        .from('medication_administrations')
        .update({
          notes: updatedNotes,
        })
        .eq('id', payload.administrationId)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['medication-administrations'] });
      toast.success('PRN outcome reassessment recorded');
      setPrnOutcomeModalOpen(false);
    },
    onError: (error) => toast.error(`Reassessment not saved. ${error.message}`),
  });

  // CLIN-13: whether a scheduled line may be given now, from the administration log.
  const doseBlockFor = (item: any) =>
    administrationBlock({
      administrations: administrations ?? [],
      prescriptionId: item.prescription_id,
      medicationName: item.medication_name || '',
      frequency: item.frequency,
      now: new Date(),
    });

  // Action handlers
  const handleStartAdministrationFlow = (item: any) => {
    // CLIN-13: a dose inside its interval cannot be given again.
    const block = doseBlockFor(item);
    if (block.blocked) {
      toast.error(
        `${item.medication_name} was already given. Next dose due ${format(block.nextDueAt!, 'HH:mm')}.`
      );
      return;
    }
    setTargetItem(item);
    setTargetPatient(
      item.patient ||
        patientsList.find((p) => p.id === item.patient_id) || {
          id: item.patient_id,
          first_name: 'Patient',
          last_name: item.patient_id.slice(0, 6),
        }
    );
    setBcmaModalOpen(true);
  };

  const handleBcmaVerified = () => {
    setBcmaModalOpen(false);
    setAdministerModalOpen(true);
  };

  const handleConfirmAdministration = async (data: any) => {
    await recordAdminMutation.mutateAsync({
      ...data,
      status: 'administered',
      notes:
        `${data.site ? `Site: ${data.site}. ` : ''}${data.preconditionValue !== undefined ? `Pre-vital: ${data.preconditionValue}. ` : ''}${data.witnessName ? `Witness: ${data.witnessName}. ` : ''}${data.notes || ''}`.trim(),
    });
    setAdministerModalOpen(false);
    setTargetItem(null);
    toast.success(`Medication administered: ${data.medicationName}`);
  };

  const handleOpenWithholdingModal = (item: any) => {
    setTargetItem(item);
    setTargetPatient(
      item.patient ||
        patientsList.find((p) => p.id === item.patient_id) || {
          id: item.patient_id,
          first_name: 'Patient',
          last_name: item.patient_id.slice(0, 6),
        }
    );
    setWithholdingModalOpen(true);
  };

  const handleConfirmWithhold = async (data: any) => {
    await recordAdminMutation.mutateAsync({
      ...data,
      route: 'N/A',
      notes: `${data.reasonLabel}. Context: ${data.clinicalNotes}`,
    });
    setWithholdingModalOpen(false);
    setTargetItem(null);
    toast.info(`Dose marked as ${data.status}: ${data.medicationName}`);
  };

  const handleOpenPRNModal = (item: any) => {
    setTargetItem(item);
    setTargetPatient(
      item.patient ||
        patientsList.find((p) => p.id === item.patient_id) || {
          id: item.patient_id,
          first_name: 'Patient',
          last_name: item.patient_id.slice(0, 6),
        }
    );
    setPrnAdminModalOpen(true);
  };

  const handleConfirmPRNAdmin = async (data: any) => {
    await recordAdminMutation.mutateAsync({
      ...data,
      status: 'administered',
      notes:
        `PRN for ${data.indication}. Pre-score: ${data.baselineScore}. ${data.notes || ''}`.trim(),
    });
    setPrnAdminModalOpen(false);
    setTargetItem(null);
    toast.success(`PRN dose administered: ${data.medicationName}. Reassessment scheduled.`);
  };

  const handleOpenOutcomeModal = (adminRecord: any) => {
    setSelectedAdminRecord(adminRecord);
    setTargetPatient(
      patientsList.find((p) => p.id === adminRecord.patient_id) || {
        id: adminRecord.patient_id,
        first_name: 'Patient',
        last_name: adminRecord.patient_id.slice(0, 6),
      }
    );
    setPrnOutcomeModalOpen(true);
  };

  // "Today" is the local calendar day, not the UTC date (CLIN-13).
  const today = new Date();
  const administeredTodayCount = (administrations || []).filter(
    (a) =>
      a.status === 'administered' &&
      !!a.administered_at &&
      isSameLocalDay(new Date(a.administered_at), today)
  ).length;
  const withheldCount = (administrations || []).filter(
    (a) => a.status === 'withheld' || a.status === 'refused'
  ).length;
  const highAlertCount = scheduledItems.filter((i) =>
    isHighAlertMedication(i.medication_name)
  ).length;

  const dueItems = filteredScheduled.filter((item) => !doseBlockFor(item).blocked);
  const givenItems = filteredScheduled.filter((item) => doseBlockFor(item).blocked);
  const isLoadingOrders = isLoadingPrescriptions || isLoadingAdmins;
  const isFiltered = searchTerm.trim() !== '' || selectedPatientFilter !== 'all';
  const nameOf = (patient: any) =>
    patient ? `${patient.first_name} ${patient.last_name}` : 'Inpatient';

  /** One list per patient, in the order the orders came in, so a round goes bed by bed. */
  const renderByPatient = (items: any[], renderActions: (item: any) => React.ReactNode) => {
    const byPatient = new Map<string, any[]>();
    for (const item of items) {
      byPatient.set(item.patient_id, [...(byPatient.get(item.patient_id) ?? []), item]);
    }
    return [...byPatient].map(([patientId, patientItems]) => (
      <article key={patientId} className="surface">
        <header className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b px-4 py-3">
          <h3 className="min-w-0 break-words text-base font-semibold">
            {nameOf(patientItems[0].patient)}
          </h3>
          <p className="text-sm text-muted-foreground">
            MRN{' '}
            <span className="identifier text-foreground">
              {patientItems[0].patient?.mrn || 'N/A'}
            </span>
          </p>
        </header>
        <ul className="divide-y">
          {patientItems.map((item) => {
            const block = doseBlockFor(item);
            return (
              <li
                key={item.id}
                className="grid gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="min-w-0 break-words text-base font-semibold">
                      {item.medication_name}
                    </span>
                    {isHighAlertMedication(item.medication_name) && (
                      <Badge variant="emergency">High Alert</Badge>
                    )}
                  </p>
                  <p className="break-words">
                    <span className="identifier text-lg font-semibold">{item.dosage}</span>
                    <span className="ml-3 text-sm text-muted-foreground">{item.frequency}</span>
                  </p>
                  {item.instructions && <p className="break-words text-sm">{item.instructions}</p>}
                  {block.lastGivenAt && (
                    <p className="text-sm font-medium tabular-nums">
                      Given {format(block.lastGivenAt, 'd MMM, HH:mm')}
                      {block.blocked &&
                        block.nextDueAt &&
                        `; next dose due ${format(block.nextDueAt, 'd MMM, HH:mm')}`}
                    </p>
                  )}
                </div>
                <div className="flex gap-2">{renderActions(item)}</div>
              </li>
            );
          })}
        </ul>
      </article>
    ));
  };

  const renderHold = (item: any) => (
    <Button
      variant="ghost"
      aria-label={`Hold ${item.medication_name} for ${nameOf(item.patient)}`}
      onClick={() => handleOpenWithholdingModal(item)}
    >
      Hold
    </Button>
  );

  const renderScheduledActions = (item: any) => (
    <>
      <Button
        variant="outline"
        className="flex-1 sm:flex-none"
        aria-label={`Scan and give ${item.medication_name} to ${nameOf(item.patient)}`}
        onClick={() => handleStartAdministrationFlow(item)}
      >
        <Scan aria-hidden="true" />
        Scan and give
      </Button>
      {renderHold(item)}
    </>
  );

  /** Shared by the scheduled and as-needed tabs: loading, failed, filtered-empty and empty. */
  const logError = (
    <DataError
      resource="the administration log, so doses already given are not marked. Check the chart before you give a dose"
      onRetry={() => void refetchAdministrations()}
    />
  );

  const renderOrders = (count: number, emptyTitle: string, list: React.ReactNode) => {
    if (prescriptionsError) {
      return (
        <DataError resource="the medication orders" onRetry={() => void refetchPrescriptions()} />
      );
    }
    if (isLoadingOrders) {
      return (
        <div role="status" aria-label="Loading medication orders" className="space-y-4">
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
    }
    // Arrives together with the orders, never before or after them.
    if (administrationsError)
      return (
        <>
          {logError}
          {count > 0 && list}
        </>
      );
    if (count > 0) return list;
    return (
      <div className="surface">
        {isFiltered ? (
          <EmptyState
            icon={Search}
            title="No order matches this search"
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setSearchTerm('');
                  setSelectedPatientFilter('all');
                }}
              >
                Clear search
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={Pill}
            title={emptyTitle}
            description="Orders appear here once the pharmacist approves or dispenses them."
          />
        )}
      </div>
    );
  };

  const historyRows = (administrations || []).map((admin) => {
    const isPRN = (admin.notes || '').toLowerCase().includes('prn');
    const hasOutcome = (admin.notes || '').toLowerCase().includes('reassessment:');
    const patient = patientsList.find((p) => p.id === admin.patient_id);
    return {
      id: admin.id,
      time: format(new Date(admin.administered_at), 'd MMM yyyy, HH:mm'),
      patient: patient ? nameOf(patient) : 'Name not loaded',
      medication: admin.medication_name,
      dose: admin.dosage || 'Dose not recorded',
      route: admin.route || 'Route not recorded',
      notes: admin.notes || 'None',
      status: (
        <Badge
          variant={admin.status === 'administered' ? 'outline' : 'warning'}
          className="capitalize"
        >
          {admin.status}
        </Badge>
      ),
      followUp: isPRN ? (
        hasOutcome ? (
          <span className="text-sm text-muted-foreground">Reassessed</span>
        ) : (
          <Button
            size="sm"
            variant="outline"
            aria-label={`Reassess ${admin.medication_name}`}
            onClick={() => handleOpenOutcomeModal(admin)}
          >
            Reassess
          </Button>
        )
      ) : null,
    };
  });

  const filters = (
    <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="space-y-2">
        <Label htmlFor="emar-search">Search</Label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="emar-search"
            type="search"
            placeholder="Medication or patient"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="emar-patient">Patient</Label>
        <select
          id="emar-patient"
          value={selectedPatientFilter}
          onChange={(e) => setSelectedPatientFilter(e.target.value)}
          className="h-9 w-full rounded-lg border border-input bg-card px-3 text-sm touch:h-11 touch:text-base"
        >
          <option value="all">All inpatients</option>
          {patientsList.map((p) => (
            <option key={p.id} value={p.id}>
              {p.first_name} {p.last_name} ({p.mrn || 'N/A'})
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  return (
    <DashboardLayout>
      <div className="load-in-order space-y-6">
        <PageHeader
          title="Medication administration"
          description={
            prescriptionsError
              ? 'Orders unavailable'
              : isLoadingOrders
                ? 'Loading medication orders'
                : `${dueItems.length} scheduled ${dueItems.length === 1 ? 'dose' : 'doses'} to give, ${givenItems.length} given and not due yet`
          }
        />

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList>
            <TabsTrigger value="scheduled">
              Scheduled
              <span className="min-w-[1ch] text-xs tabular-nums text-muted-foreground">
                {!isLoadingOrders && !prescriptionsError && filteredScheduled.length}
              </span>
            </TabsTrigger>
            <TabsTrigger value="prn">
              PRN
              <span className="min-w-[1ch] text-xs tabular-nums text-muted-foreground">
                {!isLoadingOrders && !prescriptionsError && filteredPRN.length}
              </span>
            </TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>

          <TabsContent value="scheduled" className="space-y-6">
            {filters}
            {renderOrders(
              filteredScheduled.length,
              'No scheduled medications to give',
              <>
                {dueItems.length > 0 && (
                  <section aria-labelledby="emar-due" className="space-y-3">
                    <h2 id="emar-due" className="text-base font-semibold">
                      To give
                    </h2>
                    {renderByPatient(dueItems, renderScheduledActions)}
                  </section>
                )}
                {givenItems.length > 0 && (
                  <section aria-labelledby="emar-given" className="space-y-3">
                    <h2 id="emar-given" className="text-base font-semibold">
                      Given, not due yet
                    </h2>
                    {renderByPatient(givenItems, renderHold)}
                  </section>
                )}
              </>
            )}
          </TabsContent>

          <TabsContent value="prn" className="space-y-6">
            {filters}
            {renderOrders(
              filteredPRN.length,
              'No PRN (as-needed) orders',
              <div className="space-y-3">
                {renderByPatient(filteredPRN, (item) => (
                  <Button
                    variant="outline"
                    className="flex-1 sm:flex-none"
                    aria-label={`Give PRN dose of ${item.medication_name} to ${nameOf(item.patient)}`}
                    onClick={() => handleOpenPRNModal(item)}
                  >
                    Give PRN dose
                  </Button>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="history">
            {administrationsError ? (
              logError
            ) : isLoadingAdmins ? (
              <Skeleton className="h-64 rounded-xl" />
            ) : historyRows.length === 0 ? (
              <div className="surface">
                <EmptyState
                  icon={ClipboardList}
                  title="No doses recorded yet"
                  description="Given, held and refused doses are listed here, newest first."
                />
              </div>
            ) : (
              <>
                <div className="hidden md:block">
                  <Table scrollLabel="Administration history">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Time</TableHead>
                        <TableHead>Patient</TableHead>
                        <TableHead>Medication and dose</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Notes and outcome</TableHead>
                        <TableHead>
                          <span className="sr-only">PRN follow-up</span>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {historyRows.map((row) => (
                        <TableRow key={row.id}>
                          <TableCell className="whitespace-nowrap align-top tabular-nums">
                            {row.time}
                          </TableCell>
                          <TableCell className="align-top">{row.patient}</TableCell>
                          <TableCell className="align-top">
                            <span className="block font-medium">{row.medication}</span>
                            <span className="identifier">{row.dose}</span>, {row.route}
                          </TableCell>
                          <TableCell className="align-top">{row.status}</TableCell>
                          <TableCell className="min-w-64 whitespace-normal align-top">
                            {row.notes}
                          </TableCell>
                          <TableCell className="text-right align-top">{row.followUp}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <TableCardList>
                  {historyRows.map((row) => (
                    <TableCard
                      key={row.id}
                      title={
                        <span className="flex flex-wrap items-center gap-2">
                          {row.medication}
                          {row.status}
                        </span>
                      }
                      fields={[
                        {
                          label: 'Dose',
                          value: <span className="identifier">{row.dose}</span>,
                        },
                        { label: 'Route', value: row.route },
                        { label: 'Patient', value: row.patient },
                        { label: 'Time', value: row.time },
                        { label: 'Notes', value: row.notes },
                      ]}
                      actions={row.followUp}
                    />
                  ))}
                </TableCardList>
              </>
            )}
          </TabsContent>
        </Tabs>

        <StatGroup aria-label="Medication figures">
          <Stat
            label="Given today"
            value={
              <StatValue
                isLoading={isLoadingAdmins}
                isError={administrationsError}
                value={administeredTodayCount}
              />
            }
          />
          <Stat
            label="Held or refused"
            hint="In the last 100 records"
            value={
              <StatValue
                isLoading={isLoadingAdmins}
                isError={administrationsError}
                value={withheldCount}
              />
            }
          />
          <Stat
            label="High-alert orders"
            hint="Need a witness"
            value={
              <StatValue
                isLoading={isLoadingPrescriptions}
                isError={prescriptionsError}
                value={highAlertCount}
              />
            }
          />
        </StatGroup>
      </div>

      <BarcodeVerificationModal
        open={bcmaModalOpen}
        onOpenChange={setBcmaModalOpen}
        patient={targetPatient}
        onVerified={handleBcmaVerified}
      />

      <MedicationAdministrationModal
        open={administerModalOpen}
        onOpenChange={setAdministerModalOpen}
        prescription={targetItem}
        patient={targetPatient}
        onAdminister={handleConfirmAdministration}
        isLoading={recordAdminMutation.isPending}
      />

      <DoseWithholdingModal
        open={withholdingModalOpen}
        onOpenChange={setWithholdingModalOpen}
        prescription={targetItem}
        patient={targetPatient}
        onWithhold={handleConfirmWithhold}
        isLoading={recordAdminMutation.isPending}
      />

      <PRNAdministrationModal
        open={prnAdminModalOpen}
        onOpenChange={setPrnAdminModalOpen}
        prescription={targetItem}
        patient={targetPatient}
        onAdministerPRN={handleConfirmPRNAdmin}
        isLoading={recordAdminMutation.isPending}
      />

      <PRNEffectivenessModal
        open={prnOutcomeModalOpen}
        onOpenChange={setPrnOutcomeModalOpen}
        administrationRecord={selectedAdminRecord}
        patient={targetPatient}
        onRecordOutcome={async (data) => {
          await updateOutcomeMutation.mutateAsync(data);
        }}
        isLoading={updateOutcomeMutation.isPending}
      />
    </DashboardLayout>
  );
}
