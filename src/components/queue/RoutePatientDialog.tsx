import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DataError } from '@/components/common/DataStatus';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAvailableDoctors, useRouteQueuePatient, type QueueEntry } from '@/hooks/useQueue';

type Acuity = 'red' | 'amber' | 'green';

interface RoutePatientDialogProps {
  entry: QueueEntry | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * ADR-0012: triage nurse push. Routes a waiting patient to a specific doctor and
 * room, optionally recording triage acuity and an audited emergency bypass.
 */
export function RoutePatientDialog({ entry, open, onOpenChange }: RoutePatientDialogProps) {
  const {
    data: doctors = [],
    isLoading: isLoadingDoctors,
    isError: doctorsError,
    refetch: refetchDoctors,
  } = useAvailableDoctors();
  const routePatient = useRouteQueuePatient();

  const [doctorId, setDoctorId] = useState('');
  const [room, setRoom] = useState('');
  const [acuity, setAcuity] = useState<Acuity | ''>('');
  const [emergencyBypass, setEmergencyBypass] = useState(false);
  const [rationale, setRationale] = useState('');

  useEffect(() => {
    if (!open) {
      setDoctorId('');
      setRoom('');
      setAcuity('');
      setEmergencyBypass(false);
      setRationale('');
    }
  }, [open]);

  const rationaleMissing = emergencyBypass && rationale.trim().length < 5;

  const patientName = [entry?.patient?.first_name, entry?.patient?.last_name]
    .filter(Boolean)
    .join(' ');

  const handleSubmit = async () => {
    if (!entry || !doctorId || rationaleMissing) return;

    try {
      await routePatient.mutateAsync({
        queueEntryId: entry.id,
        doctorId,
        patientId: entry.patient_id,
        queueNumber: entry.queue_number,
        notes: entry.notes,
        room: room.trim() || undefined,
        acuity: acuity || undefined,
        emergencyBypass,
        bypassRationale: emergencyBypass ? rationale.trim() : undefined,
      });
      onOpenChange(false);
    } catch {
      // The hook has said why. What was typed stays here.
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Send {patientName || 'patient'} to a doctor</DialogTitle>
          <DialogDescription>
            The doctor gets a notice, and the patient waits for that doctor only.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {doctorsError ? (
            <DataError resource="doctors" onRetry={() => void refetchDoctors()} />
          ) : (
            <div className="space-y-2">
              <Label htmlFor="route-doctor">Doctor</Label>
              <Combobox
                id="route-doctor"
                value={doctorId}
                onValueChange={setDoctorId}
                disabled={isLoadingDoctors}
                aria-busy={isLoadingDoctors}
                aria-required
                options={doctors.map((doctor) => ({
                  value: doctor.id,
                  label: `Dr. ${doctor.first_name} ${doctor.last_name}`,
                }))}
                placeholder={isLoadingDoctors ? 'Loading doctors' : 'Choose a doctor'}
                searchPlaceholder="Type a doctor's name"
                emptyMessage={
                  doctors.length === 0 ? 'No active doctors found' : 'No doctor matches that name'
                }
              />
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="route-room">Room or bay (optional)</Label>
              <Input
                id="route-room"
                value={room}
                onChange={(event) => setRoom(event.target.value)}
                placeholder="e.g. OPD-3"
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="route-acuity">Triage colour (optional)</Label>
              <Select value={acuity} onValueChange={(value) => setAcuity(value as Acuity)}>
                <SelectTrigger id="route-acuity">
                  <SelectValue placeholder="Choose a colour" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="red">Red: immediate</SelectItem>
                  <SelectItem value="amber">Amber: urgent</SelectItem>
                  <SelectItem value="green">Green: routine</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-destructive-border bg-destructive-subtle p-4">
            <div className="flex items-start gap-3">
              <Checkbox
                id="route-bypass"
                className="mt-0.5"
                checked={emergencyBypass}
                onCheckedChange={(checked) => setEmergencyBypass(checked === true)}
                aria-describedby="route-bypass-help"
              />
              <div className="space-y-1">
                <Label htmlFor="route-bypass" className="font-semibold">
                  Emergency triage bypass
                </Label>
                <p id="route-bypass-help" className="text-sm">
                  The doctor sees the patient now, without preparation first. Your reason is kept in
                  the audit log.
                </p>
              </div>
            </div>
            {emergencyBypass && (
              <div className="space-y-2">
                <Label htmlFor="route-rationale">Reason</Label>
                <Textarea
                  id="route-rationale"
                  value={rationale}
                  onChange={(event) => setRationale(event.target.value)}
                  rows={3}
                  aria-required
                  aria-invalid={rationaleMissing}
                  aria-describedby={rationaleMissing ? 'route-rationale-error' : undefined}
                />
                {rationaleMissing && (
                  <p id="route-rationale-error" className="text-sm text-destructive">
                    Write the reason, at least 5 characters.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={!doctorId || rationaleMissing}
            loading={routePatient.isPending}
          >
            Send to doctor
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
