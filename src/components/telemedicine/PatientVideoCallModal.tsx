import { useState, useRef, useEffect, useCallback } from 'react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { CallControl, CallControlBar, CallHeader, CallStage } from './CallControls';

interface PatientVideoCallModalProps {
  /** Set to true to keep the component mounted and listening for incoming calls */
  listening: boolean;
  appointmentId: string;
  doctorName?: string;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }],
};

export function PatientVideoCallModal({
  listening,
  appointmentId,
  doctorName,
}: PatientVideoCallModalProps) {
  const [open, setOpen] = useState(false);
  const [incomingCall, setIncomingCall] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [isVideoEnabled, setIsVideoEnabled] = useState(true);
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [remoteConnected, setRemoteConnected] = useState(false);
  const [callDuration, setCallDuration] = useState(0);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const signalingChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);
  const callTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const cleanup = useCallback(() => {
    signalingChannelRef.current?.send({ type: 'broadcast', event: 'hang-up', payload: {} });
    peerConnectionRef.current?.close();
    peerConnectionRef.current = null;
    if (signalingChannelRef.current) {
      supabase.removeChannel(signalingChannelRef.current);
      signalingChannelRef.current = null;
    }
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    if (callTimerRef.current) {
      clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }
    pendingCandidatesRef.current = [];
    pendingOfferRef.current = null;
    setIsConnected(false);
    setRemoteConnected(false);
    setCallDuration(0);
    setIncomingCall(false);
    setOpen(false);
  }, []);

  // Subscribe to signaling channel and wait for incoming offer
  useEffect(() => {
    if (!listening || !appointmentId) return;

    const channel = supabase.channel(`telemedicine:${appointmentId}`, {
      config: { broadcast: { self: false } },
    });
    signalingChannelRef.current = channel;

    channel
      .on('broadcast', { event: 'offer' }, ({ payload }) => {
        if (payload.sdp) {
          pendingOfferRef.current = payload.sdp as RTCSessionDescriptionInit;
          setIncomingCall(true);
          setOpen(true);
        }
      })
      .on('broadcast', { event: 'ice-candidate' }, async ({ payload }) => {
        if (!payload.candidate) return;
        const pc = peerConnectionRef.current;
        if (pc?.remoteDescription) {
          await pc.addIceCandidate(new RTCIceCandidate(payload.candidate as RTCIceCandidateInit));
        } else {
          pendingCandidatesRef.current.push(payload.candidate as RTCIceCandidateInit);
        }
      })
      .on('broadcast', { event: 'hang-up' }, () => {
        toast.info('Doctor ended the call');
        cleanup();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listening, appointmentId]);

  const handleAnswerCall = async () => {
    if (!pendingOfferRef.current || !signalingChannelRef.current) return;

    try {
      // Get local media
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peerConnectionRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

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

      await pc.setRemoteDescription(new RTCSessionDescription(pendingOfferRef.current));

      // Drain any ICE candidates that arrived before remote description was set
      for (const c of pendingCandidatesRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(c));
      }
      pendingCandidatesRef.current = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      signalingChannelRef.current.send({
        type: 'broadcast',
        event: 'answer',
        payload: { sdp: answer },
      });

      setIncomingCall(false);
      setIsConnected(true);

      callTimerRef.current = setInterval(() => {
        setCallDuration((prev) => prev + 1);
      }, 1000);

      toast.success('Call connected');
    } catch (error) {
      console.error('Failed to answer call:', error);
      toast.error('Could not join the call. Check camera/microphone permissions.');
    }
  };

  const handleDeclineCall = () => {
    signalingChannelRef.current?.send({ type: 'broadcast', event: 'hang-up', payload: {} });
    setIncomingCall(false);
    setOpen(false);
  };

  const toggleVideo = () => {
    const track = localStreamRef.current?.getVideoTracks()[0];
    if (track) {
      track.enabled = !track.enabled;
      setIsVideoEnabled(track.enabled);
    }
  };

  const toggleAudio = () => {
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (track) {
      track.enabled = !track.enabled;
      setIsAudioEnabled(track.enabled);
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      peerConnectionRef.current?.close();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      if (signalingChannelRef.current) supabase.removeChannel(signalingChannelRef.current);
      if (callTimerRef.current) clearInterval(callTimerRef.current);
    };
  }, []);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) cleanup();
      }}
    >
      <DialogContent
        className={`dark flex flex-col gap-0 bg-card p-0 text-foreground sm:pb-0 ${
          isFullscreen
            ? 'h-full sm:h-[calc(100dvh-2rem)] sm:max-w-[calc(100vw-2rem)]'
            : 'sm:max-w-3xl'
        }`}
      >
        <CallHeader
          description={doctorName ? `Dr. ${doctorName}` : 'Video call with your doctor'}
          duration={isConnected ? formatDuration(callDuration) : undefined}
          isFullscreen={isFullscreen}
          onToggleFullscreen={() => setIsFullscreen(!isFullscreen)}
        />

        {incomingCall && !isConnected && (
          <div className="flex flex-1 flex-col items-center justify-center gap-6 border-t px-6 py-16 text-center">
            <div role="alert">
              <h3 className="text-xl font-semibold">Incoming Video Call</h3>
              <p className="mt-1 text-muted-foreground">
                {doctorName ? `Dr. ${doctorName}` : 'Your doctor'} is calling
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-6">
              <Button size="xl" onClick={handleAnswerCall} data-primary-action="true">
                <Phone aria-hidden="true" />
                Answer
              </Button>
              <Button size="xl" variant="destructive" onClick={handleDeclineCall}>
                <PhoneOff aria-hidden="true" />
                Decline
              </Button>
            </div>
            <p className="max-w-[44ch] text-sm text-muted-foreground">
              Your browser asks for your camera and microphone when you answer. Choose Allow.
            </p>
          </div>
        )}

        {isConnected && (
          <>
            <div className="flex min-h-0 flex-1 border-t p-4">
              <CallStage
                remoteVideoRef={remoteVideoRef}
                localVideoRef={localVideoRef}
                remoteConnected={remoteConnected}
                isVideoEnabled={isVideoEnabled}
                waiting={<p className="text-lg font-medium">Connecting to doctor…</p>}
              />
            </div>
            <CallControlBar onEndCall={cleanup}>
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
            </CallControlBar>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
