import { describe, expect, it } from 'vitest';
import { CALL_TRANSITIONS, move, type CallPhase } from './videoCallFlow';

describe('video call phases', () => {
  it('goes through a call, a drop and the end', () => {
    const path: CallPhase[] = ['starting', 'ringing', 'connecting', 'connected', 'connecting'];
    let phase: CallPhase = 'idle';
    for (const next of path) {
      phase = move(phase, next);
      expect(phase).toBe(next);
    }
    expect(move(phase, 'idle')).toBe('idle');
  });

  it('refuses a late signal: nothing connects after the end, and a call cannot fail once it runs', () => {
    expect(move('idle', 'connected')).toBe('idle');
    expect(move('idle', 'connecting')).toBe('idle');
    expect(move('failed', 'connected')).toBe('failed');
    expect(move('connected', 'failed')).toBe('connected');
  });

  it('can always be ended', () => {
    for (const phase of Object.keys(CALL_TRANSITIONS) as CallPhase[]) {
      expect(move(phase, 'idle')).toBe('idle');
    }
  });
});
