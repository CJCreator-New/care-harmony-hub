import { useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';

import { supabase } from '@/integrations/supabase/client';
import { sanitizeForLog } from '@/utils/sanitize';
import { move, type CallPhase } from './videoCallFlow';

/** The hospital calls, the patient is called. */
export type CallSide = 'caller' | 'called';

/** Why a call stopped before the two could talk. */
export type CallProblem = 'blocked' | 'no-device' | 'offline' | 'no-connection';

/** What to tell somebody whose call did not work, and what to do about it. */
export const CALL_PROBLEMS: Record<CallProblem, string> = {
  blocked:
    'The browser is blocking the camera and microphone. Allow them for this site, then try again.',
  'no-device':
    'No camera or microphone could be used. Connect one, or close the program that is using it, then try again.',
  offline: 'The call could not be placed. Check the internet connection, then try again.',
  'no-connection': 'The two sides could not be connected over this network.',
};

export interface CallState {
  phase: CallPhase;
  problem: CallProblem | null;
  /** How the last call ended. `missed`: the other side stopped it before anybody spoke. */
  ended: 'hung-up' | 'left' | 'missed' | null;
  /** The other side has its page open and would see the call. */
  otherIsHere: boolean;
  local: MediaStream | null;
  remote: MediaStream | null;
  connectedAt: number | null;
  micOn: boolean;
  cameraOn: boolean;
  sharing: boolean;
}

const IDLE: CallState = {
  phase: 'idle',
  problem: null,
  ended: null,
  otherIsHere: false,
  local: null,
  remote: null,
  connectedAt: null,
  micOn: true,
  cameraOn: true,
  sharing: false,
};

interface Offer {
  type: 'offer';
  call: string;
  sdp: RTCSessionDescriptionInit;
}

interface Candidate {
  type: 'candidate';
  call: string;
  candidate: RTCIceCandidateInit;
}

/** `call` names one attempt, so a late signal of an earlier attempt is not mixed into this one. */
type Signal =
  | { type: 'hello' | 'here' | 'gone' | 'hang-up' }
  | Offer
  | { type: 'answer'; call: string; sdp: RTCSessionDescriptionInit }
  | Candidate;

/** Both sides meet here, so the name is made in one place, from the appointment. */
export const callChannel = (appointmentId: string) => `telemedicine:${appointmentId}`;

const ICE_SERVERS = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];

const stop = (stream: MediaStream | null) => stream?.getTracks().forEach((track) => track.stop());

/**
 * One side of a video call about one appointment. The two sides find each other on a broadcast
 * channel; sound and picture then go directly between the two browsers.
 */
export function createVideoCall(
  appointmentId: string,
  side: CallSide,
  onChange: (state: CallState) => void
) {
  let state = IDLE;
  let closed = false;
  let line: 'joining' | 'open' | 'down' = 'joining';
  let peer: RTCPeerConnection | null = null;
  let callId = '';
  let offered: Offer | null = null;
  let early: Candidate[] = [];
  let screen: MediaStreamTrack | null = null;
  let otherCameBack = false;
  /** Goes up when a call ends, so a camera that opens after that is switched off again. */
  let attempt = 0;
  let work: Promise<void> = Promise.resolve();

  const set = (next: Partial<CallState>) => {
    state = { ...state, ...next, phase: move(state.phase, next.phase ?? state.phase) };
    if (!closed) onChange(state);
  };

  const send = (signal: Signal) =>
    void channel.send({ type: 'broadcast', event: 'signal', payload: signal });

  /** One signal at a time: a candidate must not overtake the offer it belongs to. */
  const inOrder = (job: () => Promise<void>) => {
    work = work.then(job).catch((error) => {
      console.error('Video call step failed:', sanitizeForLog(error));
      if (state.phase !== 'idle' && state.phase !== 'connected') end({ problem: 'no-connection' });
    });
  };

  function end(how: Pick<Partial<CallState>, 'ended' | 'problem'>) {
    attempt += 1;
    peer?.close();
    peer = null;
    callId = '';
    early = [];
    otherCameBack = false;
    stop(state.local);
    screen?.stop();
    screen = null;
    // A blocked camera can be allowed and the same call answered; any other end is final.
    if (how.problem !== 'blocked' && how.problem !== 'no-device') offered = null;
    set({
      ...IDLE,
      otherIsHere: state.otherIsHere,
      ...how,
      phase: how.problem ? 'failed' : 'idle',
    });
  }

  async function openDevices(): Promise<boolean> {
    const mine = attempt;
    try {
      const devices = navigator.mediaDevices;
      const local = await devices
        .getUserMedia({ video: true, audio: true })
        // A computer without a camera can still be used to talk.
        .catch((error: DOMException) =>
          error.name === 'NotFoundError'
            ? devices.getUserMedia({ audio: true })
            : Promise.reject(error)
        );
      if (mine !== attempt || closed) {
        stop(local);
        return false;
      }
      set({ local, cameraOn: local.getVideoTracks().length > 0 });
      return true;
    } catch (error) {
      if (mine === attempt) {
        const blocked = error instanceof Error && error.name === 'NotAllowedError';
        end({ problem: blocked ? 'blocked' : 'no-device' });
      }
      return false;
    }
  }

  function newPeer(local: MediaStream, id: string) {
    peer?.close();
    callId = id;
    otherCameBack = false;
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    peer = pc;
    const picture = screen ?? local.getVideoTracks()[0];
    for (const track of local.getAudioTracks()) pc.addTrack(track, local);
    if (picture) pc.addTrack(picture, local);
    // Without a camera the caller still sees the patient, and can share the screen later.
    else if (side === 'caller') pc.addTransceiver('video', { direction: 'sendrecv' });

    pc.ontrack = ({ streams, track }) => {
      if (pc === peer) set({ remote: streams[0] ?? new MediaStream([track]) });
    };
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) send({ type: 'candidate', call: id, candidate: candidate.toJSON() });
    };
    let wasConnected = false;
    pc.onconnectionstatechange = () => {
      if (pc !== peer) return;
      if (pc.connectionState === 'connected') {
        wasConnected = true;
        set({ phase: 'connected', connectedAt: state.connectedAt ?? Date.now() });
      } else if (pc.connectionState === 'disconnected') {
        set({ phase: 'connecting' });
        if (otherCameBack) inOrder(offer);
      } else if (pc.connectionState === 'failed') {
        // A line that worked is tried once more, by the caller. One that never did is not.
        if (!wasConnected) end({ problem: 'no-connection' });
        else if (side === 'caller') inOrder(offer);
        else set({ phase: 'connecting' });
      }
    };
    return pc;
  }

  async function addEarlyCandidates(pc: RTCPeerConnection) {
    for (const { call, candidate } of early.splice(0)) {
      if (call === callId) await pc.addIceCandidate(candidate);
    }
  }

  async function offer() {
    if (!state.local) return;
    const id = crypto.randomUUID();
    const pc = newPeer(state.local, id);
    const { type, sdp } = await pc.createOffer();
    await pc.setLocalDescription({ type, sdp });
    if (pc !== peer) return;
    send({ type: 'offer', call: id, sdp: { type, sdp } });
    set({ phase: 'ringing', remote: null });
  }

  async function accept() {
    if (!offered || !state.local) return;
    const { call, sdp } = offered;
    const pc = newPeer(state.local, call);
    await pc.setRemoteDescription(sdp);
    await addEarlyCandidates(pc);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    if (pc !== peer) return;
    send({ type: 'answer', call, sdp: { type: answer.type, sdp: answer.sdp } });
    set({ phase: 'connecting' });
  }

  async function receive(signal: Signal) {
    switch (signal.type) {
      case 'hello':
        if (side === 'called') send({ type: 'here' });
        return;
      case 'here':
        if (side === 'called') return;
        set({ otherIsHere: true });
        // The page was opened, or opened again, after the call went out: call it again.
        if (state.phase === 'connected') otherCameBack = true;
        else if (state.phase === 'ringing' || state.phase === 'connecting') await offer();
        return;
      case 'gone':
        set({ otherIsHere: false });
        return;
      case 'offer':
        if (side === 'caller') return;
        offered = signal;
        if (state.local) await accept();
        else if (state.phase !== 'starting') set({ phase: 'ringing', problem: null, ended: null });
        return;
      case 'answer':
        if (side === 'called') {
          // Answered on another screen of the same patient.
          if (state.phase === 'ringing' && signal.call === offered?.call) end({ ended: null });
          return;
        }
        if (!peer || signal.call !== callId || peer.signalingState !== 'have-local-offer') return;
        await peer.setRemoteDescription(signal.sdp);
        await addEarlyCandidates(peer);
        if (state.phase === 'ringing') set({ phase: 'connecting' });
        return;
      case 'candidate':
        if (peer?.remoteDescription && signal.call === callId) {
          await peer.addIceCandidate(signal.candidate);
        } else {
          early.push(signal);
        }
        return;
      case 'hang-up':
        if (state.phase !== 'idle') end({ ended: state.connectedAt ? 'left' : 'missed' });
    }
  }

  const channel: RealtimeChannel = supabase.channel(callChannel(appointmentId), {
    config: { broadcast: { self: false } },
  });
  channel
    .on('broadcast', { event: 'signal' }, ({ payload }) => inOrder(() => receive(payload)))
    .subscribe((status) => {
      if (closed) return;
      if (status === 'SUBSCRIBED') {
        line = 'open';
        send({ type: side === 'caller' ? 'hello' : 'here' });
        if (side === 'caller' && state.phase === 'starting') inOrder(offer);
      } else {
        line = 'down';
        if (side === 'caller' && state.phase === 'starting' && state.local) {
          end({ problem: 'offline' });
        }
      }
    });

  return {
    /** The caller starts a call; the person called answers one. */
    async start() {
      if (state.phase !== 'idle' && state.phase !== 'ringing' && state.phase !== 'failed') return;
      set({ phase: 'starting', problem: null, ended: null });
      if (!(await openDevices())) return;
      if (side === 'called') inOrder(accept);
      else if (line === 'open') inOrder(offer);
      else if (line === 'down') end({ problem: 'offline' });
    },
    /** Ends, cancels or declines the call. Ready for the next one. */
    hangUp() {
      if ((state.phase !== 'idle' && state.phase !== 'failed') || offered) {
        send({ type: 'hang-up' });
      }
      offered = null;
      end({ ended: state.connectedAt ? 'hung-up' : null });
    },
    setMic(on: boolean) {
      state.local?.getAudioTracks().forEach((track) => (track.enabled = on));
      set({ micOn: on });
    },
    setCamera(on: boolean) {
      state.local?.getVideoTracks().forEach((track) => (track.enabled = on));
      set({ cameraOn: on });
    },
    async shareScreen() {
      const shown = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = shown.getVideoTracks()[0];
      const sender = pictureSender(peer);
      if (!sender) {
        stop(shown);
        return;
      }
      screen = track;
      track.onended = () => void this.stopSharing();
      await sender.replaceTrack(track);
      set({ sharing: true });
    },
    async stopSharing() {
      const camera = state.local?.getVideoTracks()[0] ?? null;
      screen?.stop();
      screen = null;
      set({ sharing: false });
      await pictureSender(peer)?.replaceTrack(camera);
    },
    /** The page goes away. A call that only rings stays open for another screen. */
    close() {
      if (closed) return;
      if (state.local) send({ type: 'hang-up' });
      if (side === 'called') send({ type: 'gone' });
      closed = true;
      end({ ended: null });
      void supabase.removeChannel(channel);
    },
  };
}

const pictureSender = (peer: RTCPeerConnection | null) =>
  peer?.getTransceivers().find(({ receiver }) => receiver.track.kind === 'video')?.sender;

export type VideoCall = ReturnType<typeof createVideoCall>;

/** The call about one appointment, for as long as the component is on screen. */
export function useVideoCall(appointmentId: string | undefined, side: CallSide) {
  const [state, setState] = useState(IDLE);
  const call = useRef<VideoCall | null>(null);

  useEffect(() => {
    if (!appointmentId) return;
    const current = createVideoCall(appointmentId, side, setState);
    call.current = current;
    return () => {
      current.close();
      call.current = null;
      setState(IDLE);
    };
  }, [appointmentId, side]);

  return { state, call };
}
