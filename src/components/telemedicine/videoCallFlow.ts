/**
 * The phases of a video call and the moves between them. Pure: no React, Supabase or WebRTC.
 *
 * Signals from the other side can arrive at any time, so a move that makes no sense is refused
 * here instead of being checked in every handler.
 */
export type CallPhase =
  | 'idle'
  /** Asking for the camera and microphone. */
  | 'starting'
  /** The caller waits for an answer; the person called sees an incoming call. */
  | 'ringing'
  /** Answered, or dropped and coming back. */
  | 'connecting'
  | 'connected'
  | 'failed';

export const CALL_TRANSITIONS: Readonly<Record<CallPhase, readonly CallPhase[]>> = {
  idle: ['starting', 'ringing'],
  starting: ['ringing', 'connecting', 'failed', 'idle'],
  ringing: ['starting', 'connecting', 'connected', 'failed', 'idle'],
  connecting: ['connected', 'ringing', 'failed', 'idle'],
  connected: ['connecting', 'ringing', 'idle'],
  failed: ['starting', 'ringing', 'idle'],
};

/** Returns `to` when the move is legal or changes nothing, otherwise keeps `from`. */
export const move = (from: CallPhase, to: CallPhase): CallPhase =>
  from === to || CALL_TRANSITIONS[from].includes(to) ? to : from;
