import { FileText, Mic, MicOff, Monitor, MonitorOff, Phone, Video, VideoOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

import { ageAndSex, formatClock, formatDay, fullName } from '@/components/patients/patientFormat';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { usePermissions } from '@/hooks/usePermissions';
import type { Appointment } from '@/lib/hooks/appointments';
import { CallControl, CallControlBar, CallStage, CallWindow } from './CallControls';
import { useRecordTelemedicineConsent, useTelemedicineConsent } from './telemedicineConsent';
import { CALL_PROBLEMS, useVideoCall } from './videoCall';

interface VideoCallModalProps {
  /** The call is about this visit. The patient's page listens for the same one. */
  appointment: Appointment & { patient: NonNullable<Appointment['patient']> };
  onClose: () => void;
}

/** The hospital's side of a video consultation. */
export function VideoCallModal({ appointment, onClose }: VideoCallModalProps) {
  const { patient } = appointment;
  const name = fullName(patient);
  const { can } = usePermissions();
  const { state, call } = useVideoCall(appointment.id, 'caller');
  const { phase, problem, ended } = state;
  const inCall = phase !== 'idle' && phase !== 'failed';
  const canWriteNote = can('consultations:write');
  const talked = ended === 'hung-up' || ended === 'left';

  const share = async () => {
    try {
      if (state.sharing) await call.current?.stopSharing();
      else await call.current?.shareScreen();
    } catch (error) {
      // Closing the browser's own window picker is a choice, not a fault.
      if (error instanceof Error && error.name === 'NotAllowedError') return;
      toast.error('The screen could not be shared.');
    }
  };

  const phone = patient.phone && (
    <a href={`tel:${patient.phone}`} className="font-medium underline underline-offset-4">
      {patient.phone}
    </a>
  );

  return (
    <CallWindow
      description={
        <>
          {name}, <span className="identifier">{patient.mrn}</span>
        </>
      }
      connectedAt={state.connectedAt}
      keepOpen={inCall}
      onClose={onClose}
    >
      <Consent patientId={patient.id} appointmentId={appointment.id} name={name} />

      {inCall ? (
        <>
          <div className="flex min-h-0 flex-1 border-t p-4">
            <CallStage
              remote={state.remote}
              local={state.local}
              isVideoEnabled={state.cameraOn}
              isConnected={phase === 'connected'}
              waiting={
                <>
                  <p className="text-lg font-medium">
                    {phase === 'starting'
                      ? 'Allow the camera and microphone in your browser'
                      : state.connectedAt
                        ? 'The line dropped. Connecting again…'
                        : phase === 'connecting'
                          ? 'Connecting…'
                          : `Calling ${name}…`}
                  </p>
                  {phase === 'ringing' && (
                    <p className="text-sm text-muted-foreground">
                      {state.otherIsHere
                        ? 'The call is on their screen.'
                        : 'They are not in the patient portal yet. The call reaches them when they open My appointments.'}
                    </p>
                  )}
                </>
              }
            />
          </div>
          <CallControlBar onEndCall={() => call.current?.hangUp()}>
            <CallControl
              icon={state.micOn ? Mic : MicOff}
              label={state.micOn ? 'Mute' : 'Unmute'}
              active={!state.micOn}
              onClick={() => call.current?.setMic(!state.micOn)}
            />
            <CallControl
              icon={state.cameraOn ? Video : VideoOff}
              label={state.cameraOn ? 'Stop video' : 'Start video'}
              active={!state.cameraOn}
              disabled={!state.local?.getVideoTracks().length}
              onClick={() => call.current?.setCamera(!state.cameraOn)}
            />
            {'getDisplayMedia' in (navigator.mediaDevices ?? {}) && (
              <CallControl
                icon={state.sharing ? MonitorOff : Monitor}
                label={state.sharing ? 'Stop sharing' : 'Share screen'}
                active={state.sharing}
                disabled={phase !== 'connected'}
                onClick={() => void share()}
              />
            )}
            {canWriteNote && (
              <Button
                asChild
                variant="outline"
                className="h-14 min-w-0 flex-col gap-1 px-2 text-xs sm:min-w-[4.75rem] [&_svg]:size-5"
              >
                {/* A new tab: leaving this page would end the call. */}
                <Link to={noteFor(patient.id)} target="_blank">
                  <FileText aria-hidden="true" />
                  Visit note
                  <span className="sr-only"> (opens in a new tab)</span>
                </Link>
              </Button>
            )}
          </CallControlBar>
        </>
      ) : (
        <div className="flex-1 space-y-5 border-t p-4">
          {problem && (
            <div
              role="alert"
              className="rounded-xl border border-destructive-border bg-destructive-subtle p-4 text-sm"
            >
              <p>{CALL_PROBLEMS[problem]}</p>
              {phone && <p className="mt-1">Or phone the patient: {phone}</p>}
            </div>
          )}
          {ended && (
            <p role="status" className="text-lg font-semibold">
              {ended === 'missed'
                ? `${name} did not take the call.`
                : ended === 'left'
                  ? `${name} left the call.`
                  : 'The call has ended.'}
            </p>
          )}
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <Fact label="Patient">{ageAndSex(patient.date_of_birth, patient.gender)}</Fact>
            <Fact label="Visit">
              {formatDay(appointment.scheduled_date)}, {formatClock(appointment.scheduled_time)}
            </Fact>
            <Fact label="Reason">{appointment.reason_for_visit || 'Not given'}</Fact>
            <Fact label="Phone">{phone || 'Not on record'}</Fact>
          </dl>
          <p className="text-sm text-muted-foreground" role="status">
            {state.otherIsHere
              ? 'The patient has My appointments open and will see your call.'
              : 'The patient sees your call on My appointments in the patient portal. Ask them to open it.'}
          </p>
          <div className="flex flex-wrap gap-3">
            {talked && canWriteNote && (
              <Button asChild size="xl" className="w-full sm:w-auto">
                <Link to={noteFor(patient.id)}>Write the visit note</Link>
              </Button>
            )}
            <Button
              size="xl"
              variant={talked && canWriteNote ? 'outline' : 'default'}
              className="w-full sm:w-auto"
              onClick={() => void call.current?.start()}
            >
              <Phone aria-hidden="true" />
              {ended || problem ? 'Call again' : 'Call patient'}
            </Button>
          </div>
        </div>
      )}
    </CallWindow>
  );
}

/** Opens the patient's visit, or starts one. */
const noteFor = (patientId: string) => `/consultations?patientId=${patientId}`;

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words font-medium">{children}</dd>
    </div>
  );
}

/** Whether the patient has agreed to be seen by video, and the way to put it on record. */
function Consent({
  patientId,
  appointmentId,
  name,
}: {
  patientId: string;
  appointmentId: string;
  name: string;
}) {
  const consent = useTelemedicineConsent(patientId);
  const record = useRecordTelemedicineConsent(patientId, appointmentId);

  return (
    <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-4 py-2 text-sm">
      {consent.isPending ? (
        <Skeleton role="status" aria-label="Loading consent" className="h-5 w-56" />
      ) : consent.isError ? (
        <>
          <p role="alert">Could not check whether the patient agreed to video consultations.</p>
          <Button size="sm" variant="outline" onClick={() => void consent.refetch()}>
            Try again
          </Button>
        </>
      ) : consent.data ? (
        <p>Agreed to video consultations on {formatDay(consent.data)}.</p>
      ) : (
        <>
          <p role={record.isError ? 'alert' : undefined}>
            {record.isError
              ? 'The consent was not saved. Try again.'
              : `Ask ${name} whether they agree to a video consultation. It is not on record.`}
          </p>
          <Button
            size="sm"
            variant="outline"
            loading={record.isPending}
            onClick={() => record.mutate()}
          >
            The patient agrees
          </Button>
        </>
      )}
    </div>
  );
}
