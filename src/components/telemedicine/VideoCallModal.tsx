import { useState, useRef, useEffect } from 'react';
import {
  CALL_TRANSITIONS,
  CONSENT_TRANSITIONS,
  UPLOAD_TRANSITIONS,
  move,
  type CallPhase,
  type ConsentPhase,
  type UploadPhase,
} from './videoCallFlow';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Check,
  Circle,
  FileText,
  Info,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Phone,
  Play,
  Square,
  Video,
  VideoOff,
} from 'lucide-react';
import { toast } from 'sonner';
import { CallControl, CallControlBar, CallHeader, CallStage } from './CallControls';
import { TelemedicineChat } from './TelemedicineChat';
import { SessionNotes } from './SessionNotes';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

interface VideoCallModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patient: {
    id: string;
    first_name: string;
    last_name: string;
    mrn: string;
  } | null;
  appointmentId?: string;
}

export function VideoCallModal({
  open,
  onOpenChange,
  patient,
  appointmentId,
}: VideoCallModalProps) {
  const { profile, hospital } = useAuth();
  // Call, consent, and upload are explicit state machines (see videoCallFlow.ts).
  const [callPhase, setCallPhase] = useState<CallPhase>('idle');
  const isConnecting = callPhase === 'connecting';
  const isConnected = callPhase === 'connected';
  const goCall = (next: CallPhase) => setCallPhase((c) => move(CALL_TRANSITIONS, c, next));
  const [isVideoEnabled, setIsVideoEnabled] = useState(true);
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);
  const [recordedChunks, setRecordedChunks] = useState<Blob[]>([]);
  const [consentPhase, setConsentPhase] = useState<ConsentPhase>('not_granted');
  const hasTelemedicineConsent = consentPhase === 'granted';
  const isSavingConsent = consentPhase === 'saving';
  const goConsent = (next: ConsentPhase) =>
    setConsentPhase((c) => move(CONSENT_TRANSITIONS, c, next));
  const [consentDialogOpen, setConsentDialogOpen] = useState(false);
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [uploadPhase, setUploadPhase] = useState<UploadPhase>('idle');
  const recordingUploadState = uploadPhase;
  const goUpload = (next: UploadPhase) => setUploadPhase((c) => move(UPLOAD_TRANSITIONS, c, next));
  const [recordingPath, setRecordingPath] = useState<string | null>(null);
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const [showPlayback, setShowPlayback] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [remoteConnected, setRemoteConnected] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const callTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const signalingChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);

  // Format call duration
  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const fetchTelemedicineConsent = async () => {
    if (!patient?.id || !hospital?.id) return false;

    const { data, error } = await supabase
      .from('patient_consents')
      .select('telemedicine_consent, consent_date')
      .eq('patient_id', patient.id)
      .eq('hospital_id', hospital.id)
      .order('consent_date', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error('Failed to fetch telemedicine consent:', error);
      return false;
    }

    return Boolean(data?.telemedicine_consent);
  };

  const logRecordingEvent = async (actionType: string, details: Record<string, unknown>) => {
    if (!profile?.user_id || !hospital?.id) return;
    await supabase.from('activity_logs').insert({
      user_id: profile.user_id,
      hospital_id: hospital.id,
      action_type: actionType,
      entity_type: 'telemedicine_recording',
      entity_id: appointmentId || null,
      details,
    });
  };

  const getTelemedicineSession = async () => {
    if (!appointmentId) return null;
    const { data, error } = await supabase
      .from('telemedicine_sessions')
      .select('id, recording_url')
      .eq('appointment_id', appointmentId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error('Failed to fetch telemedicine session:', error);
      return null;
    }

    return data;
  };

  const createPlaybackUrl = async (path: string) => {
    const { data, error } = await supabase.storage
      .from('telemedicine-recordings')
      .createSignedUrl(path, 60 * 60);

    if (error) {
      console.error('Failed to create signed URL:', error);
      return null;
    }

    return data?.signedUrl || null;
  };

  const saveConsent = async () => {
    if (!patient?.id || !hospital?.id || !profile?.id) return false;

    goConsent('saving');
    try {
      const { error } = await supabase.from('patient_consents').insert({
        patient_id: patient.id,
        hospital_id: hospital.id,
        telemedicine_consent: true,
        consented_by: profile.id,
        consent_date: new Date().toISOString(),
        notes: 'Telemedicine recording consent obtained in-session.',
      });

      if (error) throw error;

      goConsent('granted');
      await logRecordingEvent('telemedicine_consent_obtained', {
        patient_id: patient.id,
        appointment_id: appointmentId,
      });
      toast.success('Consent saved');
      return true;
    } catch (error) {
      console.error('Failed to save consent:', error);
      goConsent('not_granted');
      toast.error('Failed to save consent');
      return false;
    }
  };

  // Start local video stream
  const startLocalStream = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });

      localStreamRef.current = stream;

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      return stream;
    } catch (error) {
      console.error('Error accessing media devices:', error);
      toast.error('Could not access camera/microphone. Check permissions.');
      throw error;
    }
  };

  const handleRecordingStop = async () => {
    const blob = new Blob(recordedChunks, { type: 'video/webm' });
    setRecordedChunks([]);

    if (!patient?.id) {
      toast.error('Missing patient context for recording upload');
      return;
    }

    goUpload('uploading');

    try {
      const session = await getTelemedicineSession();
      const sessionId = session?.id || appointmentId || patient.id;
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const storagePath = `telemedicine/${sessionId}/recording-${timestamp}.webm`;

      const { error: uploadError } = await supabase.storage
        .from('telemedicine-recordings')
        .upload(storagePath, blob, { contentType: 'video/webm', upsert: true });

      if (uploadError) throw uploadError;

      if (session?.id) {
        await supabase
          .from('telemedicine_sessions')
          .update({ recording_url: storagePath })
          .eq('id', session.id);
      }

      const signedUrl = await createPlaybackUrl(storagePath);
      setPlaybackUrl(signedUrl);
      setRecordingPath(storagePath);
      goUpload('success');

      await logRecordingEvent('telemedicine_recording_saved', {
        patient_id: patient.id,
        appointment_id: appointmentId,
        recording_path: storagePath,
      });

      toast.success('Recording uploaded');
    } catch (error) {
      console.error('Error uploading recording:', error);
      goUpload('error');
      toast.error('Failed to upload recording');
    }
  };

  // Start recording
  const startRecording = () => {
    if (!localStreamRef.current) return;

    if (!hasTelemedicineConsent) {
      setConsentDialogOpen(true);
      return;
    }

    try {
      const recorder = new MediaRecorder(localStreamRef.current, {
        mimeType: 'video/webm;codecs=vp9',
      });

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          setRecordedChunks((prev) => [...prev, event.data]);
        }
      };

      recorder.onstop = () => {
        void handleRecordingStop();
      };

      recorder.start();
      setMediaRecorder(recorder);
      setIsRecording(true);
      void logRecordingEvent('telemedicine_recording_started', {
        patient_id: patient?.id,
        appointment_id: appointmentId,
      });
      toast.success('Recording started');
    } catch (error) {
      console.error('Error starting recording:', error);
      toast.error('Failed to start recording');
    }
  };

  // Stop recording
  const stopRecording = () => {
    if (mediaRecorder && isRecording) {
      mediaRecorder.stop();
      setIsRecording(false);
      setMediaRecorder(null);
    }
  };

  // Toggle recording
  const toggleRecording = () => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  };

  // Toggle screen share
  const toggleScreenShare = async () => {
    try {
      if (isScreenSharing) {
        // Stop screen sharing — swap back to camera
        if (localStreamRef.current) {
          const screenTrack = localStreamRef.current
            .getVideoTracks()
            .find((track) => track.label.toLowerCase().includes('screen'));
          if (screenTrack) {
            screenTrack.stop();
            const cameraStream = await navigator.mediaDevices.getUserMedia({ video: true });
            const cameraTrack = cameraStream.getVideoTracks()[0];

            localStreamRef.current.removeTrack(screenTrack);
            localStreamRef.current.addTrack(cameraTrack);

            if (localVideoRef.current) {
              localVideoRef.current.srcObject = localStreamRef.current;
            }

            // Notify the remote peer via the peer connection sender
            const videoSender = peerConnectionRef.current
              ?.getSenders()
              .find((s) => s.track?.kind === 'video');
            if (videoSender) await videoSender.replaceTrack(cameraTrack);
          }
        }
        setIsScreenSharing(false);
        toast.success('Screen sharing stopped');
      } else {
        // Start screen sharing
        const screenStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: false,
        });

        const screenTrack = screenStream.getVideoTracks()[0];

        if (localStreamRef.current) {
          const videoTrack = localStreamRef.current.getVideoTracks()[0];
          if (videoTrack) {
            localStreamRef.current.removeTrack(videoTrack);
            videoTrack.stop();
          }

          localStreamRef.current.addTrack(screenTrack);

          if (localVideoRef.current) {
            localVideoRef.current.srcObject = localStreamRef.current;
          }

          // Notify the remote peer via the peer connection sender
          const videoSender = peerConnectionRef.current
            ?.getSenders()
            .find((s) => s.track?.kind === 'video');
          if (videoSender) await videoSender.replaceTrack(screenTrack);

          // Handle when user stops sharing via browser UI
          screenTrack.onended = () => {
            setIsScreenSharing(false);
            toast.info('Screen sharing ended');
          };
        }

        setIsScreenSharing(true);
        toast.success('Screen sharing started');
      }
    } catch (error) {
      console.error('Error toggling screen share:', error);
      toast.error('Failed to toggle screen sharing');
    }
  };

  // Initialise WebRTC peer connection and wire up ICE / track events
  const initPeerConnection = (sessionId: string): RTCPeerConnection => {
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
      ],
    });

    localStreamRef.current!.getTracks().forEach((track) => {
      pc.addTrack(track, localStreamRef.current!);
    });

    pc.ontrack = (event) => {
      if (remoteVideoRef.current && event.streams[0]) {
        remoteVideoRef.current.srcObject = event.streams[0];
        setRemoteConnected(true);
      }
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        signalingChannelRef.current?.send({
          type: 'broadcast',
          event: 'ice-candidate',
          payload: { candidate: event.candidate.toJSON() },
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (['disconnected', 'failed', 'closed'].includes(pc.connectionState)) {
        setRemoteConnected(false);
      }
    };

    peerConnectionRef.current = pc;
    return pc;
  };

  // Handle call start — real WebRTC offer/answer via Supabase Realtime broadcast
  const handleStartCall = async () => {
    goCall('connecting');

    try {
      await startLocalStream();

      const sessionId = appointmentId ?? `patient-${patient?.id}`;
      const channel = supabase.channel(`telemedicine:${sessionId}`, {
        config: { broadcast: { self: false } },
      });
      signalingChannelRef.current = channel;

      const pc = initPeerConnection(sessionId);

      channel
        .on('broadcast', { event: 'answer' }, async ({ payload }) => {
          if (payload.sdp && pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription(
              new RTCSessionDescription(payload.sdp as RTCSessionDescriptionInit)
            );
            for (const c of pendingCandidatesRef.current) {
              await pc.addIceCandidate(new RTCIceCandidate(c));
            }
            pendingCandidatesRef.current = [];
          }
        })
        .on('broadcast', { event: 'ice-candidate' }, async ({ payload }) => {
          if (!payload.candidate) return;
          if (pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(payload.candidate as RTCIceCandidateInit));
          } else {
            pendingCandidatesRef.current.push(payload.candidate as RTCIceCandidateInit);
          }
        })
        .on('broadcast', { event: 'hang-up' }, () => {
          handleEndCall();
        })
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            channel.send({
              type: 'broadcast',
              event: 'offer',
              payload: { sdp: offer },
            });

            goCall('connected');

            callTimerRef.current = setInterval(() => {
              setCallDuration((prev) => prev + 1);
            }, 1000);
          }
        });
    } catch (error) {
      goCall('idle');
      toast.error('Failed to start call');
    }
  };

  // Handle call end
  const handleEndCall = () => {
    // Stop recording if active
    if (isRecording) {
      stopRecording();
    }

    // Stop screen sharing
    if (isScreenSharing) {
      setIsScreenSharing(false);
    }

    // Signal remote peer before tearing down
    signalingChannelRef.current?.send({ type: 'broadcast', event: 'hang-up', payload: {} });

    // Close WebRTC peer connection
    peerConnectionRef.current?.close();
    peerConnectionRef.current = null;

    // Remove Supabase signaling channel
    if (signalingChannelRef.current) {
      supabase.removeChannel(signalingChannelRef.current);
      signalingChannelRef.current = null;
    }

    // Stop all local tracks
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }

    // Clear timer
    if (callTimerRef.current) {
      clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }

    setRemoteConnected(false);
    pendingCandidatesRef.current = [];
    goCall('idle');
    setCallDuration(0);
    onOpenChange(false);

    toast.info('Call ended');
  };

  // Toggle video
  const toggleVideo = () => {
    if (localStreamRef.current) {
      const videoTrack = localStreamRef.current.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setIsVideoEnabled(videoTrack.enabled);
      }
    }
  };

  // Toggle audio
  const toggleAudio = () => {
    if (localStreamRef.current) {
      const audioTrack = localStreamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsAudioEnabled(audioTrack.enabled);
      }
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (callTimerRef.current) {
        clearInterval(callTimerRef.current);
      }
      peerConnectionRef.current?.close();
      if (signalingChannelRef.current) {
        supabase.removeChannel(signalingChannelRef.current);
      }
    };
  }, []);

  // Cleanup when modal closes
  useEffect(() => {
    if (!open && localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
      goCall('idle');
      setCallDuration(0);
      setRemoteConnected(false);
      pendingCandidatesRef.current = [];
      if (callTimerRef.current) {
        clearInterval(callTimerRef.current);
        callTimerRef.current = null;
      }
      peerConnectionRef.current?.close();
      peerConnectionRef.current = null;
      if (signalingChannelRef.current) {
        supabase.removeChannel(signalingChannelRef.current);
        signalingChannelRef.current = null;
      }
    }
  }, [open]);

  useEffect(() => {
    if (!open || !patient?.id) return;

    const hydrateRecordingState = async () => {
      const consent = await fetchTelemedicineConsent();
      goConsent(consent ? 'granted' : 'not_granted');

      const session = await getTelemedicineSession();
      if (session?.recording_url) {
        setRecordingPath(session.recording_url);
        const signedUrl = await createPlaybackUrl(session.recording_url);
        setPlaybackUrl(signedUrl);
      }
    };

    void hydrateRecordingState();
  }, [open, patient?.id, appointmentId]);

  const patientName = patient ? `${patient.first_name} ${patient.last_name}` : '';
  const checks = [
    {
      ready: Boolean(patient),
      label: 'Patient',
      detail: patient
        ? `${patientName}, ${patient.mrn}`
        : 'Select a patient from the appointments list first.',
    },
    {
      ready: false,
      label: 'Camera and microphone',
      detail: 'Your browser asks for access when the call starts. Choose Allow.',
    },
    {
      ready: hasTelemedicineConsent,
      label: 'Recording consent',
      detail: hasTelemedicineConsent
        ? 'On record for this patient.'
        : 'Not on record. You are asked to confirm it before a recording starts.',
    },
  ];

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className={`dark flex flex-col gap-0 bg-card p-0 text-foreground sm:pb-0 ${
            isFullscreen
              ? 'h-full sm:h-[calc(100dvh-2rem)] sm:max-w-[calc(100vw-2rem)]'
              : 'sm:max-w-4xl'
          }`}
        >
          <CallHeader
            description={patient ? `${patientName} (${patient.mrn})` : 'No patient selected'}
            duration={isConnected ? formatDuration(callDuration) : undefined}
            status={
              <>
                {isRecording && <Badge variant="emergency">Recording</Badge>}
                {recordingUploadState === 'uploading' && (
                  <span role="status">Uploading recording…</span>
                )}
                {recordingUploadState === 'error' && (
                  <Badge variant="destructive">Recording not uploaded</Badge>
                )}
              </>
            }
            isFullscreen={isFullscreen}
            onToggleFullscreen={() => setIsFullscreen(!isFullscreen)}
          />

          {!isConnected ? (
            <div className="flex-1 space-y-5 border-t p-4 sm:p-6">
              <h3 className="text-lg font-semibold">Ready to Start Consultation</h3>
              <ul className="divide-y rounded-xl border">
                {checks.map((check) => (
                  <li key={check.label} className="flex items-start gap-3 p-4 text-sm">
                    {check.ready ? (
                      <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
                    ) : (
                      <Info
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                    <span className="min-w-0">
                      <span className="block font-medium">{check.label}</span>
                      <span className="text-muted-foreground">{check.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <Button
                size="xl"
                onClick={handleStartCall}
                disabled={isConnecting}
                data-primary-action="true"
                className="w-full sm:w-auto"
              >
                {isConnecting ? (
                  <>
                    <Loader2 className="animate-spin" aria-hidden="true" />
                    Connecting…
                  </>
                ) : (
                  <>
                    <Phone aria-hidden="true" />
                    Start Video Call
                  </>
                )}
              </Button>
            </div>
          ) : (
            <>
              <div className="flex flex-1 flex-col gap-4 border-t p-4 lg:min-h-0 lg:flex-row">
                <CallStage
                  remoteVideoRef={remoteVideoRef}
                  localVideoRef={localVideoRef}
                  remoteConnected={remoteConnected}
                  isVideoEnabled={isVideoEnabled}
                  compact={showChat || showNotes}
                  waiting={
                    <>
                      <p className="text-lg font-medium">Waiting for {patientName} to connect</p>
                      <p className="text-sm text-muted-foreground">
                        Offer sent. The patient needs to join the same session.
                      </p>
                    </>
                  }
                />

                {(showChat || showNotes) && (
                  <aside
                    aria-label={showChat ? 'Chat' : 'Session notes'}
                    className="min-w-0 overflow-y-auto rounded-xl border lg:max-h-[60dvh] lg:w-80"
                  >
                    {showChat && <TelemedicineChat patientName={patientName} />}
                    {showNotes && (
                      <SessionNotes appointmentId={appointmentId} patientId={patient?.id || ''} />
                    )}
                  </aside>
                )}
              </div>

              <CallControlBar onEndCall={handleEndCall}>
                <CallControl
                  icon={isAudioEnabled ? Mic : MicOff}
                  label={isAudioEnabled ? 'Mute' : 'Unmute'}
                  active={!isAudioEnabled}
                  onClick={toggleAudio}
                />
                <CallControl
                  icon={isVideoEnabled ? Video : VideoOff}
                  label={isVideoEnabled ? 'Stop video' : 'Start video'}
                  active={!isVideoEnabled}
                  onClick={toggleVideo}
                />
                <CallControl
                  icon={isScreenSharing ? MonitorOff : Monitor}
                  label={isScreenSharing ? 'Stop sharing' : 'Share screen'}
                  active={isScreenSharing}
                  onClick={toggleScreenShare}
                />
                <CallControl
                  icon={isRecording ? Square : Circle}
                  label={isRecording ? 'Stop recording' : 'Record'}
                  active={isRecording}
                  onClick={toggleRecording}
                />
                {recordingPath && (
                  <CallControl
                    icon={Play}
                    label="Play recording"
                    onClick={() => setShowPlayback(true)}
                  />
                )}
                <CallControl
                  icon={MessageSquare}
                  label="Chat"
                  active={showChat}
                  aria-expanded={showChat}
                  onClick={() => {
                    setShowChat(!showChat);
                    if (showNotes) setShowNotes(false);
                  }}
                />
                <CallControl
                  icon={FileText}
                  label="Notes"
                  active={showNotes}
                  aria-expanded={showNotes}
                  onClick={() => {
                    setShowNotes(!showNotes);
                    if (showChat) setShowChat(false);
                  }}
                />
              </CallControlBar>
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={consentDialogOpen} onOpenChange={setConsentDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Recording Consent Required</DialogTitle>
            <DialogDescription>
              Confirm that telemedicine recording consent has been obtained from the patient before
              starting recording.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <Checkbox
                id="telemedicine-consent"
                checked={consentConfirmed}
                onCheckedChange={(checked) => setConsentConfirmed(Boolean(checked))}
              />
              <label htmlFor="telemedicine-consent" className="text-sm">
                I confirm the patient has provided consent for telemedicine recording.
              </label>
            </div>
            <p className="text-sm text-muted-foreground">
              Consent records are stored in patient consents and logged for audit purposes.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConsentDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={async () => {
                if (!consentConfirmed) {
                  toast.error('Confirm consent before proceeding.');
                  return;
                }
                const saved = await saveConsent();
                if (saved) {
                  setConsentDialogOpen(false);
                  setConsentConfirmed(false);
                  startRecording();
                }
              }}
              disabled={!consentConfirmed}
              loading={isSavingConsent}
              data-primary-action="true"
            >
              Confirm & Record
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={showPlayback} onOpenChange={setShowPlayback}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Recording Playback</DialogTitle>
            <DialogDescription>Secure playback of the recorded session.</DialogDescription>
          </DialogHeader>
          {playbackUrl ? (
            <video controls className="w-full rounded-lg border">
              <source src={playbackUrl} type="video/webm" />
              Your browser does not support the video tag.
            </video>
          ) : (
            <p className="text-sm text-muted-foreground">Recording not available yet.</p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
