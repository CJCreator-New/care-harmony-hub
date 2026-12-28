import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DataError } from '@/components/common/DataStatus';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SkeletonList } from '@/components/ui/skeleton';

import { SearchX, TriangleAlert, Users } from 'lucide-react';
import { useDoctorQueue } from '@/hooks/useDoctorStats';
import { useTodayAppointments } from '@/lib/hooks/appointments';
import { useGetOrCreateConsultation } from '@/hooks/useConsultations';
import { usePatients, usePatientsReadyForDoctor } from '@/lib/hooks/patients';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

import { differenceInYears, differenceInMinutes } from 'date-fns';
import { QuickConsultationModal } from './QuickConsultationModal';

const getErrorMessage = (error: unknown) => {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string') return message;
  }
  return 'Unknown error';
};

// File-level helper so PatientCard (also file-level) can access it
const getAge = (dob: string) => differenceInYears(new Date(), new Date(dob));

interface StartConsultationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function StartConsultationModal({ open, onOpenChange }: StartConsultationModalProps) {
  const navigate = useNavigate();
  const { profile, hospital } = useAuth();
  const queueQuery = useDoctorQueue();
  const { data: queuePatients } = queueQuery;
  const appointmentsQuery = useTodayAppointments();
  const { data: appointments, isLoading: appointmentsLoading } = appointmentsQuery;
  const patientsQuery = usePatients();
  const { data: patientsData, isLoading: patientsLoading } = patientsQuery;
  const patientsList = patientsData?.patients || [];
  const readyQuery = usePatientsReadyForDoctor();
  const { data: patientsReady = [], isLoading: readyLoading } = readyQuery;
  const getOrCreateConsultation = useGetOrCreateConsultation();
  const [startingId, setStartingId] = useState<string | null>(null);

  // Keyboard shortcut for opening modal (Ctrl+Shift+N)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key === 'N' && !open) {
        event.preventDefault();
        onOpenChange(true);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onOpenChange]);
  const [searchTerm, setSearchTerm] = useState('');
  const [quickConsultation, setQuickConsultation] = useState<any>(null);

  const handleStartConsultation = async (patientId: string) => {
    if (!profile?.id || !hospital?.id) return;

    setStartingId(patientId);
    try {
      const result = await getOrCreateConsultation.mutateAsync(patientId);
      onOpenChange(false);
      navigate(`/consultations/${result.id}`);
    } catch (error) {
      const message = getErrorMessage(error);
      console.error('Failed to start consultation:', message, error);
      toast.error(`Failed to start consultation: ${message}`);
    } finally {
      setStartingId(null);
    }
  };

  // Filter appointments for this doctor that are checked in but not yet in consultation
  const readyAppointments =
    appointments?.filter((apt) => apt.doctor_id === profile?.id && apt.status === 'checked_in') ||
    [];

  // Create unified patient list with intelligent ranking
  const unifiedPatients = React.useMemo(() => {
    const patientMap = new Map();

    // Add patients ready for doctor (highest priority)
    patientsReady.forEach((entry) => {
      if (entry.patient) {
        const priority =
          entry.queue_entry?.priority === 'emergency'
            ? 100
            : entry.queue_entry?.priority === 'urgent'
              ? 90
              : 80;
        const waitTime = entry.queue_entry
          ? differenceInMinutes(new Date(), new Date(entry.queue_entry.check_in_time))
          : 0;
        const score = priority + Math.min(waitTime / 10, 10); // Cap wait time bonus at 10 points

        patientMap.set(entry.patient.id, {
          ...entry.patient,
          source: 'ready',
          priority: entry.queue_entry?.priority || 'normal',
          queueNumber: entry.queue_entry?.queue_number,
          waitTime,
          score,
          prepComplete: true,
          allergies: entry.patient.allergies || [],
        });
      }
    });

    // Add queue patients
    queuePatients?.forEach((entry) => {
      if (entry.patient && !patientMap.has(entry.patient.id)) {
        const priority =
          entry.priority === 'emergency' ? 70 : entry.priority === 'urgent' ? 60 : 50;
        const waitTime = differenceInMinutes(new Date(), new Date(entry.created_at));
        const score = priority + Math.min(waitTime / 10, 10);

        patientMap.set(entry.patient.id, {
          ...entry.patient,
          source: 'queue',
          priority: entry.priority || 'normal',
          queueNumber: entry.queue_number,
          waitTime,
          score,
          prepComplete: false,
          allergies: [],
        });
      }
    });

    // Add checked-in appointments
    readyAppointments.forEach((apt) => {
      if (apt.patient && !patientMap.has(apt.patient.id)) {
        const waitTime = differenceInMinutes(new Date(), new Date(apt.created_at));
        const score = 40 + Math.min(waitTime / 10, 10);

        patientMap.set(apt.patient.id, {
          ...apt.patient,
          source: 'appointment',
          priority: 'normal',
          waitTime,
          score,
          prepComplete: false,
          allergies: [],
        });
      }
    });

    // Add remaining patients (lowest priority)
    patientsList?.forEach((patient) => {
      if (!patientMap.has(patient.id)) {
        patientMap.set(patient.id, {
          ...patient,
          source: 'search',
          priority: 'normal',
          waitTime: 0,
          score: 10,
          prepComplete: false,
          allergies: patient.allergies || [],
        });
      }
    });

    // Convert to array and sort by score (descending)
    return Array.from(patientMap.values()).sort((a, b) => b.score - a.score);
  }, [patientsReady, queuePatients, readyAppointments, patientsList]);

  // Filter unified patients by search term
  const filteredUnifiedPatients = React.useMemo(() => {
    if (!searchTerm) return unifiedPatients.slice(0, 20); // Show top 20 when no search

    return unifiedPatients
      .filter(
        (patient) =>
          patient.first_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          patient.last_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          patient.mrn.toLowerCase().includes(searchTerm.toLowerCase())
      )
      .slice(0, 20); // Limit to 20 results
  }, [unifiedPatients, searchTerm]);

  const failedQueries = [readyQuery, queueQuery, appointmentsQuery, patientsQuery].filter(
    (query) => query.isError
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl" onEscapeKeyDown={() => onOpenChange(false)}>
        <DialogHeader>
          <DialogTitle>Start Consultation</DialogTitle>
          <DialogDescription>
            Select a patient to begin a new consultation or resume an active one.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label htmlFor="consultation-patient-search">Search by name or MRN</Label>
          <Input
            id="consultation-patient-search"
            type="search"
            autoComplete="off"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            autoFocus
          />
        </div>

        {failedQueries.length > 0 && (
          <DataError
            resource="all patients, so this list may be incomplete"
            onRetry={() => failedQueries.forEach((query) => query.refetch())}
          />
        )}

        {readyLoading || appointmentsLoading || patientsLoading ? (
          <SkeletonList items={5} />
        ) : filteredUnifiedPatients.length > 0 ? (
          <ul aria-label="Patients" className="divide-y border-t">
            {filteredUnifiedPatients.map((patient) => (
              <PatientRow
                key={patient.id}
                patient={patient}
                onStartConsultation={handleStartConsultation}
                startingId={startingId}
              />
            ))}
          </ul>
        ) : searchTerm ? (
          <EmptyState
            size="sm"
            icon={SearchX}
            title={`No patients match "${searchTerm}"`}
            description="Check the spelling, or search by MRN."
            action={
              <Button variant="outline" size="sm" onClick={() => setSearchTerm('')}>
                Clear search
              </Button>
            }
          />
        ) : (
          failedQueries.length === 0 && (
            <EmptyState size="sm" icon={Users} title="No patients available for consultation" />
          )
        )}

        {quickConsultation && (
          <QuickConsultationModal
            open={!!quickConsultation}
            onOpenChange={(open) => {
              if (!open) {
                setQuickConsultation(null);
                onOpenChange(false);
              }
            }}
            consultation={quickConsultation}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

const SOURCE_LABELS: Record<string, string> = {
  ready: 'ready, prep complete',
  queue: 'in the queue',
  appointment: 'checked in for an appointment',
};

interface PatientRowProps {
  patient: any;
  onStartConsultation: (patientId: string) => void;
  startingId: string | null;
}

function PatientRow({ patient, onStartConsultation, startingId }: PatientRowProps) {
  const details = [
    patient.queueNumber && `#${patient.queueNumber}`,
    patient.date_of_birth && `${getAge(patient.date_of_birth)} y`,
    patient.gender,
    SOURCE_LABELS[patient.source],
    patient.waitTime > 0 &&
      `waiting ${patient.waitTime >= 60 ? `${Math.floor(patient.waitTime / 60)} h ` : ''}${patient.waitTime % 60} min`,
  ].filter(Boolean);

  return (
    <li className="flex items-center justify-between gap-4 py-3 text-sm">
      <div className="min-w-0 space-y-1">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          <span className="min-w-0 break-words">
            {patient.first_name} {patient.last_name}
          </span>
          {patient.priority === 'emergency' && <Badge variant="emergency">Emergency</Badge>}
          {patient.priority === 'urgent' && <Badge variant="destructive">Urgent</Badge>}
        </p>
        <p className="text-muted-foreground">
          <span className="identifier">{patient.mrn}</span>
          {details.map((detail) => ` · ${detail}`)}
        </p>
        {patient.allergies && patient.allergies.length > 0 && (
          <p className="flex items-start gap-1.5 font-medium text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Allergies: {patient.allergies.join(', ')}
          </p>
        )}
      </div>
      <Button
        size="sm"
        variant="outline"
        onClick={() => onStartConsultation(patient.id)}
        loading={startingId === patient.id}
      >
        Start
        <span className="sr-only">
          {' '}
          for {patient.first_name} {patient.last_name}
        </span>
      </Button>
    </li>
  );
}
