import { useState, memo } from 'react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Plus,
  Search,
  Calendar as CalendarIcon,
  List,
  CheckCircle,
  Clock,
  User,
  XCircle,
  Loader2,
  AlertTriangle,
  MoreVertical,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Calendar } from '@/components/ui/calendar';
import { format, isSameDay, parseISO } from 'date-fns';
import {
  useCheckInAppointment,
  useUpdateAppointment,
  useAppointmentsRealtime,
} from '@/lib/hooks/appointments';
import { usePaginatedQuery } from '@/hooks/usePaginatedQuery';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { APPOINTMENT_COLUMNS } from '@/lib/queryColumns';
import { ScheduleAppointmentModal } from '@/components/appointments/ScheduleAppointmentModal';
import { AuditTimeline } from '@/components/audit/AuditTimeline';
import { useAmendmentAlerts } from '@/hooks/useAmendmentAlerts';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Pagination } from '@/components/ui/pagination';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfirmDestructiveAction } from '@/components/common/ConfirmDestructiveAction';

// Local type for appointment data returned by usePaginatedQuery
type Appointment = {
  id: string;
  scheduled_date: string;
  scheduled_time: string;
  status: string;
  appointment_type: string;
  reason_for_visit?: string;
  notes?: string;
  queue_number?: number;
  patient?: { id: string; first_name: string; last_name: string; mrn: string; phone?: string };
  doctor?: { id: string; first_name: string; last_name: string };
};
const STATUS_CONFIG: Record<
  string,
  {
    label: string;
    variant: 'info' | 'warning' | 'secondary' | 'success' | 'destructive' | 'outline';
    icon: React.FC<{ className?: string }>;
  }
> = {
  scheduled: { label: 'Scheduled', variant: 'info', icon: Clock },
  checked_in: { label: 'Checked In', variant: 'warning', icon: CheckCircle },
  in_progress: { label: 'In Progress', variant: 'secondary', icon: User },
  completed: { label: 'Completed', variant: 'success', icon: CheckCircle },
  cancelled: { label: 'Cancelled', variant: 'destructive', icon: XCircle },
  no_show: { label: 'No Show', variant: 'outline', icon: XCircle },
};

export default function AppointmentsPage() {
  const { profile } = useAuth();

  // Enable realtime updates
  useAppointmentsRealtime();

  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);
  const [showAuditDialog, setShowAuditDialog] = useState(false);
  const { alerts: amendmentAlerts } = useAmendmentAlerts(null);

  // Check if appointment has recent amendments
  const getRecentAmendment = (aptId: string) => {
    return amendmentAlerts.find(
      (a) => a.recordId === aptId && a.recordType === 'appointment' && a.unread
    );
  };

  // Debounce search term for server-side filtering
  const debouncedSearch = useDebouncedValue(searchTerm, 300);

  const dateString = format(selectedDate, 'yyyy-MM-dd');

  // Build filters for the query
  const filters = {
    hospital_id: profile?.hospital_id,
    ...(viewMode === 'list' && dateString && { scheduled_date: dateString }),
    ...(statusFilter !== 'all' && { status: statusFilter }),
  };

  const {
    data: rawAppointments,
    isLoading,
    isSearching,
    currentPage,
    totalPages,
    count: totalCount,
    nextPage,
    prevPage,
    goToPage,
  } = usePaginatedQuery({
    table: 'appointments',
    select: `${APPOINTMENT_COLUMNS.list},patient:patients(id, first_name, last_name, mrn, phone),doctor:profiles!appointments_doctor_id_fkey(id, first_name, last_name)`,
    filters,
    searchQuery: debouncedSearch,
    searchColumn: 'patient.first_name,patient.last_name,patient.mrn',
    orderBy: { column: 'scheduled_time', ascending: true },
    pageSize: viewMode === 'calendar' ? 100 : 50, // Load more for calendar view
  });

  // Cast to proper type
  const appointments = (rawAppointments || []) as unknown as Appointment[];

  const checkIn = useCheckInAppointment();
  const updateAppointment = useUpdateAppointment();

  const handleCheckIn = (appointmentId: string) => {
    checkIn.mutate(appointmentId);
  };

  // Rejects (keeping the confirmation open) when the update fails, so the reason is not lost.
  const handleCancel = async (appointmentId: string, reason: string) => {
    await updateAppointment.mutateAsync({
      id: appointmentId,
      status: 'cancelled',
      cancellationReason: reason,
    });
  };

  const handleMarkNoShow = (appointmentId: string) => {
    updateAppointment.mutate({ id: appointmentId, status: 'no_show' });
  };

  const todayStats = {
    total: appointments?.length || 0,
    scheduled: appointments?.filter((a) => a.status === 'scheduled').length || 0,
    checkedIn: appointments?.filter((a) => a.status === 'checked_in').length || 0,
    completed: appointments?.filter((a) => a.status === 'completed').length || 0,
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Appointments</h1>
            <p className="text-muted-foreground">
              Schedule, manage, and track patient appointments
            </p>
          </div>
          <Button onClick={() => setIsScheduleModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Schedule Appointment
          </Button>
        </div>

        {/* Stats Cards */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Today</CardTitle>
              <CalendarIcon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{todayStats.total}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Scheduled</CardTitle>
              <Clock className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{todayStats.scheduled}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Checked In</CardTitle>
              <CheckCircle className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{todayStats.checkedIn}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Completed</CardTitle>
              <CheckCircle className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{todayStats.completed}</div>
            </CardContent>
          </Card>
        </div>

        {/* View Toggle, Filters and Content */}
        <Tabs
          value={viewMode}
          onValueChange={(v) => setViewMode(v as 'list' | 'calendar')}
          className="space-y-4"
        >
          {/* Tab headers + search/filter row */}
          <div className="flex flex-col sm:flex-row gap-4">
            <TabsList>
              <TabsTrigger value="list" className="gap-2">
                <List className="h-4 w-4" />
                List
              </TabsTrigger>
              <TabsTrigger value="calendar" className="gap-2">
                <CalendarIcon className="h-4 w-4" />
                Calendar
              </TabsTrigger>
            </TabsList>

            <div className="flex flex-1 gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search by patient name or MRN..."
                  className="pl-9"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[180px]" aria-label="Filter by appointment status">
                  <SelectValue placeholder="Filter by status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  {Object.entries(STATUS_CONFIG).map(([key, config]) => (
                    <SelectItem key={key} value={key}>
                      {config.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* List View */}
          <TabsContent value="list" className="m-0">
            <Card className="flex-1">
              <CardHeader className="pb-3">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">List view</p>
                    <CardTitle className="text-lg">
                      {format(selectedDate, 'EEEE, MMMM d, yyyy')}
                    </CardTitle>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() =>
                          setSelectedDate(
                            (current) =>
                              new Date(
                                current.getFullYear(),
                                current.getMonth(),
                                current.getDate() - 1
                              )
                          )
                        }
                        aria-label="Previous day"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() =>
                          setSelectedDate(
                            (current) =>
                              new Date(
                                current.getFullYear(),
                                current.getMonth(),
                                current.getDate() + 1
                              )
                          )
                        }
                        aria-label="Next day"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                    <Input
                      type="date"
                      className="w-full sm:w-[180px]"
                      value={dateString}
                      onChange={(event) => {
                        if (event.target.value) {
                          setSelectedDate(parseISO(event.target.value));
                        }
                      }}
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead scope="col">Time</TableHead>
                        <TableHead scope="col">Patient</TableHead>
                        <TableHead scope="col" className="hidden md:table-cell">
                          Type
                        </TableHead>
                        <TableHead scope="col" className="hidden md:table-cell">
                          Doctor
                        </TableHead>
                        <TableHead scope="col">Status</TableHead>
                        <TableHead scope="col" className="hidden sm:table-cell">
                          Queue #
                        </TableHead>
                        <TableHead scope="col" className="text-right">
                          Actions
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {isLoading || isSearching ? (
                        <TableRow>
                          <TableCell colSpan={7} className="text-center py-8">
                            <div className="space-y-3">
                              <div className="flex justify-center items-center gap-2">
                                <Loader2 className="h-4 w-4 animate-spin" />
                                <span>
                                  {isSearching ? 'Searching...' : 'Loading appointments...'}
                                </span>
                              </div>
                              <div className="space-y-2">
                                <Skeleton className="h-10 w-full" />
                                <Skeleton className="h-10 w-full" />
                                <Skeleton className="h-10 w-full" />
                              </div>
                            </div>
                          </TableCell>
                        </TableRow>
                      ) : appointments?.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                            {searchTerm
                              ? 'No appointments match your search'
                              : 'No appointments for this date'}
                          </TableCell>
                        </TableRow>
                      ) : (
                        appointments?.map((appointment) => (
                          <AppointmentRow
                            key={appointment.id}
                            appointment={appointment}
                            onCheckIn={handleCheckIn}
                            onCancel={handleCancel}
                            onMarkNoShow={handleMarkNoShow}
                            isCheckingIn={checkIn.isPending}
                            onViewAudit={(apt) => {
                              setSelectedAppointment(apt);
                              setShowAuditDialog(true);
                            }}
                          />
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>

                {totalPages > 1 && (
                  <div className="mt-4">
                    <Pagination
                      currentPage={currentPage}
                      totalPages={totalPages}
                      onPageChange={goToPage}
                      onPrevious={prevPage}
                      onNext={nextPage}
                      pageSize={viewMode === 'calendar' ? 100 : 50}
                      totalCount={totalCount}
                    />
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Calendar View */}
          <TabsContent value="calendar" className="m-0">
            <CalendarView
              selectedDate={selectedDate}
              onDateSelect={setSelectedDate}
              appointments={appointments || []}
            />
          </TabsContent>
        </Tabs>
      </div>

      <ScheduleAppointmentModal
        open={isScheduleModalOpen}
        onOpenChange={setIsScheduleModalOpen}
        selectedDate={selectedDate}
      />

      {/* Appointment Audit Dialog */}
      <Dialog open={showAuditDialog} onOpenChange={setShowAuditDialog}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Appointment Audit History</DialogTitle>
          </DialogHeader>
          {selectedAppointment && (
            <div className="space-y-4 py-4">
              <div className="p-3 bg-muted rounded-lg space-y-2">
                <h4 className="font-semibold">
                  {selectedAppointment.patient?.first_name} {selectedAppointment.patient?.last_name}
                </h4>
                <p className="text-sm text-muted-foreground">
                  {format(parseISO(selectedAppointment.scheduled_date), 'MMM d, yyyy')} at{' '}
                  {selectedAppointment.scheduled_time.slice(0, 5)}
                </p>
              </div>

              {getRecentAmendment(selectedAppointment.id) && (
                <div className="p-3 bg-warning-subtle border border-warning-border rounded-lg flex gap-2">
                  <AlertTriangle className="w-4 h-4 text-warning flex-shrink-0 mt-0.5" />
                  <p className="text-sm text-warning">
                    Appointment was recently rescheduled or cancelled
                  </p>
                </div>
              )}

              <AuditTimeline recordId={selectedAppointment.id} recordType="appointment" />

              <DialogFooter>
                <Button variant="outline" onClick={() => setShowAuditDialog(false)}>
                  Close
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}

interface AppointmentRowProps {
  appointment: Appointment;
  onCheckIn: (id: string) => void;
  onCancel: (id: string, reason: string) => Promise<void>;
  onMarkNoShow: (id: string) => void;
  isCheckingIn: boolean;
  onViewAudit?: (appointment: Appointment) => void;
}

const AppointmentRow = memo(function AppointmentRow({
  appointment,
  onCheckIn,
  onCancel,
  onMarkNoShow,
  isCheckingIn,
  onViewAudit,
}: AppointmentRowProps) {
  const status = STATUS_CONFIG[appointment.status] || STATUS_CONFIG.scheduled;
  // One dialog per row, opened from both the desktop button and the mobile menu item.
  const [cancelOpen, setCancelOpen] = useState(false);
  const patientName =
    `${appointment.patient?.first_name ?? ''} ${appointment.patient?.last_name ?? ''}`.trim();

  return (
    <TableRow>
      <TableCell className="font-medium">{appointment.scheduled_time.slice(0, 5)}</TableCell>
      <TableCell>
        <div>
          <p className="font-medium">
            {appointment.patient?.first_name} {appointment.patient?.last_name}
          </p>
          <p className="text-sm text-muted-foreground">{appointment.patient?.mrn}</p>
        </div>
      </TableCell>
      <TableCell className="hidden md:table-cell capitalize">
        {appointment.appointment_type}
      </TableCell>
      <TableCell className="hidden md:table-cell">
        {appointment.doctor ? (
          `Dr. ${appointment.doctor.first_name} ${appointment.doctor.last_name}`
        ) : (
          <span className="text-muted-foreground">Unassigned</span>
        )}
      </TableCell>
      <TableCell>
        <Badge variant={status.variant} className="gap-1">
          <status.icon className="h-3 w-3" aria-hidden="true" />
          <span>{status.label}</span>
        </Badge>
      </TableCell>
      <TableCell className="hidden sm:table-cell">
        {appointment.queue_number ? (
          <Badge variant="outline">#{appointment.queue_number}</Badge>
        ) : (
          '-'
        )}
      </TableCell>
      <TableCell className="text-right">
        {/* Desktop: Individual buttons */}
        <div className="hidden sm:flex justify-end gap-2">
          {appointment.status === 'scheduled' && (
            <>
              <Button
                size="sm"
                variant="default"
                onClick={() => onCheckIn(appointment.id)}
                disabled={isCheckingIn}
              >
                Check In
              </Button>
              <Button size="sm" variant="outline" onClick={() => setCancelOpen(true)}>
                Cancel
              </Button>
            </>
          )}
          {appointment.status === 'checked_in' && (
            <Button size="sm" variant="outline" onClick={() => onMarkNoShow(appointment.id)}>
              No Show
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onViewAudit?.(appointment)}
            title="View appointment history and amendments"
          >
            History
          </Button>
        </div>

        {/* Mobile: Dropdown menu */}
        <div className="flex sm:hidden justify-end">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="ghost">
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {appointment.status === 'scheduled' && (
                <>
                  <DropdownMenuItem
                    onClick={() => onCheckIn(appointment.id)}
                    disabled={isCheckingIn}
                  >
                    Check In
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setCancelOpen(true)}>Cancel</DropdownMenuItem>
                </>
              )}
              {appointment.status === 'checked_in' && (
                <DropdownMenuItem onClick={() => onMarkNoShow(appointment.id)}>
                  No Show
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => onViewAudit?.(appointment)}>
                View History
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <ConfirmDestructiveAction
          open={cancelOpen}
          onOpenChange={setCancelOpen}
          title="Cancel this appointment?"
          description={
            <>
              <p>
                {patientName || 'This patient'}'s appointment at{' '}
                {appointment.scheduled_time.slice(0, 5)} will be marked as cancelled and removed
                from the queue.
              </p>
              <p>The reason is saved in the audit history.</p>
            </>
          }
          confirmLabel="Cancel appointment"
          onConfirm={(reason) => onCancel(appointment.id, reason)}
        />
      </TableCell>
    </TableRow>
  );
});

AppointmentRow.displayName = 'AppointmentRow';

interface CalendarViewProps {
  selectedDate: Date;
  onDateSelect: (date: Date) => void;
  appointments: Appointment[];
}

function CalendarView({ selectedDate, onDateSelect, appointments }: CalendarViewProps) {
  const getAppointmentsForDate = (date: Date) => {
    return appointments.filter((apt) => isSameDay(parseISO(apt.scheduled_date), date));
  };

  const dateAppointments = getAppointmentsForDate(selectedDate);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardContent className="p-4">
          <Calendar
            mode="single"
            selected={selectedDate}
            onSelect={(date) => date && onDateSelect(date)}
            className={cn('p-0 pointer-events-auto w-full')}
            modifiers={{
              hasAppointments: (date) => getAppointmentsForDate(date).length > 0,
            }}
            modifiersStyles={{
              hasAppointments: {
                fontWeight: 'bold',
                backgroundColor: 'hsl(var(--primary) / 0.1)',
              },
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{format(selectedDate, 'MMMM d, yyyy')}</CardTitle>
        </CardHeader>
        <CardContent>
          {dateAppointments.length === 0 ? (
            <p className="text-muted-foreground text-center py-8">No appointments scheduled</p>
          ) : (
            <div className="space-y-3">
              {dateAppointments
                .sort((a, b) => a.scheduled_time.localeCompare(b.scheduled_time))
                .map((apt) => {
                  const status = STATUS_CONFIG[apt.status];
                  return (
                    <div
                      key={apt.id}
                      className="flex items-center justify-between p-3 rounded-lg bg-muted/50"
                    >
                      <div className="flex items-center gap-3">
                        <div className="text-sm font-medium w-14">
                          {apt.scheduled_time.slice(0, 5)}
                        </div>
                        <div>
                          <p className="font-medium">
                            {apt.patient?.first_name} {apt.patient?.last_name}
                          </p>
                          <p className="text-sm text-muted-foreground capitalize">
                            {apt.appointment_type}
                          </p>
                        </div>
                      </div>
                      <Badge variant={status?.variant ?? 'outline'}>{status?.label}</Badge>
                    </div>
                  );
                })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
