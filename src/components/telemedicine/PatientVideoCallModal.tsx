import { useEffect } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { CallControl, CallControlBar, CallStage, CallWindow } from './CallControls';
import { CALL_PROBLEMS, useVideoCall } from './videoCall';

interface PatientVideoCallModalProps {
  /** While true, a call about this visit appears on whatever page this is on. */
  listening: boolean;
  appointmentId: string;
  doctorName?: string;
}

/** The patient's side of a video consultation: nothing on screen until the hospital calls. */
export function PatientVideoCallModal({
  listening,
  appointmentId,
  doctorName,
}: PatientVideoCallModalProps) {
  const { state, call } = useVideoCall(listening ? appointmentId : undefined, 'called');
  const { phase, problem, ended } = state;
  const caller = doctorName ? `Dr. ${doctorName}` : 'Your hospital';
  const inCall = phase === 'starting' || phase === 'connecting' || phase === 'connected';
  const canTryAgain = problem === 'blocked' || problem === 'no-device';

  useEffect(() => {
    if (ended === 'left') toast.info(`${caller} ended the call.`);
    if (ended === 'missed') toast.info(`${caller} called and has hung up.`);
  }, [ended, caller]);

  if (phase === 'idle') return null;
  return (
    <CallWindow
      description={caller}
      connectedAt={state.connectedAt}
      keepOpen={phase !== 'failed'}
      onClose={() => call.current?.hangUp()}
    >
      {inCall ? (
        <>
          <div className="flex min-h-0 flex-1 border-t p-4">
            <CallStage
              remote={state.remote}
              local={state.local}
              isVideoEnabled={state.cameraOn}
              isConnected={phase === 'connected'}
              waiting={
                <p className="text-lg font-medium">
                  {phase === 'starting'
                    ? 'Choose Allow when your browser asks for the camera and microphone'
                    : state.connectedAt
                      ? 'The line dropped. Connecting again…'
                      : 'Connecting…'}
                </p>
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
          </CallControlBar>
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 border-t px-6 py-16 text-center">
          <p role="alert" className="max-w-[44ch] text-xl font-semibold">
            {problem ? CALL_PROBLEMS[problem] : `${caller} is calling`}
          </p>
          <div className="flex flex-wrap justify-center gap-4">
            {(!problem || canTryAgain) && (
              <Button size="xl" onClick={() => void call.current?.start()}>
                <Phone aria-hidden="true" />
                {problem ? 'Try again' : 'Answer'}
              </Button>
            )}
            <Button
              size="xl"
              variant={problem ? 'outline' : 'destructive'}
              onClick={() => call.current?.hangUp()}
            >
              {!problem && <PhoneOff aria-hidden="true" />}
              {problem ? 'Close' : 'Decline'}
            </Button>
          </div>
          <p className="max-w-[44ch] text-sm text-muted-foreground">
            {problem === 'no-connection'
              ? 'Keep this page open. The hospital can call you again, or phone you.'
              : 'Your browser asks for your camera and microphone. Choose Allow.'}
          </p>
        </div>
      )}
    </CallWindow>
  );
}
