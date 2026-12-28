import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { schemaProblems } from '../support/schema';

/* A broadcast service that joins everybody who opened the same channel name. */
const net = vi.hoisted(() => ({
  open: [] as { name: string; hear: (payload: unknown) => void }[],
  status: 'SUBSCRIBED',
  writes: [] as { table: string; row: Record<string, unknown> }[],
  refuse: null as string | null,
  consent: null as { telemedicine_consent: boolean; consent_date: string } | null,
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    channel: (name: string) => {
      const self = { name, hear: (_: unknown) => {} };
      const channel = {
        on: (_: string, __: unknown, hear: (message: { payload: unknown }) => void) => {
          self.hear = (payload) => hear({ payload });
          return channel;
        },
        subscribe: (tell: (status: string) => void) => {
          net.open.push(self);
          queueMicrotask(() => tell(net.status));
          return channel;
        },
        send: async ({ payload }: { payload: unknown }) => {
          // A page that is gone says nothing.
          if (!net.open.includes(self)) return;
          // Over the wire a signal is JSON, and nobody hears their own.
          const copy = JSON.stringify(payload);
          for (const other of [...net.open]) {
            if (other !== self && other.name === name) other.hear(JSON.parse(copy));
          }
        },
        leave: () => (net.open = net.open.filter((one) => one !== self)),
      };
      return channel;
    },
    removeChannel: async (channel: { leave: () => void }) => channel.leave(),
    from: (table: string) => {
      const reading = Promise.resolve({ data: net.consent, error: null });
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        limit: () => query,
        maybeSingle: () => reading,
        insert: (row: Record<string, unknown>) => {
          net.writes.push({ table, row });
          const error = net.refuse === table ? { message: 'refused' } : null;
          const result = Promise.resolve({ data: error ? null : { id: 'consent-1' }, error });
          return Object.assign(result, { select: () => ({ single: () => result }) });
        },
      };
      return query;
    },
  },
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1' },
    profile: { id: 'profile-1' },
    hospital: { id: 'hospital-1' },
    primaryRole: 'doctor',
    roles: ['doctor'],
  }),
}));

import { PatientVideoCallModal } from '@/components/telemedicine/PatientVideoCallModal';
import { VideoCallModal } from '@/components/telemedicine/VideoCallModal';

/* Two browsers' worth of WebRTC: a pair connects once both descriptions are in place. */
class FakePeer {
  static all: FakePeer[] = [];
  static network: 'works' | 'blocked' = 'works';
  signalingState = 'stable';
  connectionState = 'new';
  remoteDescription: { sdp: string } | null = null;
  id = `peer-${FakePeer.all.length}`;
  onconnectionstatechange: (() => void) | null = null;
  ontrack: ((event: unknown) => void) | null = null;
  onicecandidate: ((event: unknown) => void) | null = null;
  candidates: unknown[] = [];
  constructor() {
    FakePeer.all.push(this);
  }
  addTrack() {}
  addTransceiver() {}
  getTransceivers() {
    return [];
  }
  async createOffer() {
    return { type: 'offer', sdp: this.id };
  }
  async createAnswer() {
    return { type: 'answer', sdp: this.id };
  }
  async setLocalDescription({ type }: { type: string }) {
    this.signalingState = type === 'offer' ? 'have-local-offer' : 'stable';
    queueMicrotask(() =>
      this.onicecandidate?.({ candidate: { toJSON: () => ({ candidate: this.id }) } })
    );
  }
  async setRemoteDescription(description: { type: string; sdp: string }) {
    if (this.signalingState === 'closed') throw new Error('closed');
    this.remoteDescription = description;
    const other = FakePeer.all.find(({ id }) => id === description.sdp);
    if (description.type !== 'answer' || !other) return;
    this.signalingState = 'stable';
    for (const side of [this, other]) {
      if (FakePeer.network === 'works') {
        side.ontrack?.({ streams: [stream()], track: {} });
        side.go('connected');
      } else side.go('failed');
    }
  }
  async addIceCandidate(candidate: unknown) {
    if (!this.remoteDescription) throw new Error('no remote description');
    this.candidates.push(candidate);
  }
  go(state: string) {
    this.connectionState = state;
    this.onconnectionstatechange?.();
  }
  close() {
    this.signalingState = 'closed';
    this.connectionState = 'closed';
  }
}

const stopped = vi.fn();
const track = (kind: string) => ({ kind, enabled: true, stop: stopped });
const stream = () => {
  const audio = [track('audio')];
  const video = [track('video')];
  return {
    getTracks: () => [...audio, ...video],
    getAudioTracks: () => audio,
    getVideoTracks: () => video,
  };
};

const visit = {
  id: 'visit-1',
  scheduled_date: '2026-12-28',
  scheduled_time: '10:30:00',
  reason_for_visit: 'Cough',
  patient: {
    id: 'patient-1',
    first_name: 'Asha',
    last_name: 'Rao',
    mrn: 'MRN-1',
    phone: '+91 98840 20226',
    date_of_birth: '1980-01-01',
    gender: 'female',
  },
} as never;

const openDoctor = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <VideoCallModal appointment={visit} onClose={() => {}} />
      </MemoryRouter>
    </QueryClientProvider>
  );
const openPatient = (appointmentId = 'visit-1') =>
  render(<PatientVideoCallModal listening appointmentId={appointmentId} doctorName="Meera Iyer" />);

/* Both dialogs are in one document here and each hides the other from assistive technology. */
const press = async (name: string | RegExp) =>
  userEvent
    .setup({ pointerEventsCheck: 0 })
    .click(await screen.findByRole('button', { name, hidden: true }));

const getUserMedia = vi.fn();

beforeEach(() => {
  Object.assign(net, {
    open: [],
    status: 'SUBSCRIBED',
    writes: [],
    refuse: null,
    consent: { telemedicine_consent: true, consent_date: '2026-12-01T05:00:00Z' },
  });
  FakePeer.all = [];
  FakePeer.network = 'works';
  stopped.mockClear();
  getUserMedia.mockReset().mockImplementation(async () => stream());
  vi.stubGlobal('RTCPeerConnection', FakePeer);
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia },
    configurable: true,
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a video consultation', () => {
  it('rings on the page of the patient of that visit, and connects both sides', async () => {
    openPatient();
    openPatient('another-visit');
    openDoctor();
    await screen.findByText(/has My appointments open/);
    await press('Call patient');
    expect(await screen.findAllByText('Dr. Meera Iyer is calling')).toHaveLength(1);
    await press('Answer');
    await waitFor(() => expect(screen.getAllByText('Call time')).toHaveLength(2));
    // The picture of the other side is on both screens, next to the own one.
    const shown = [...document.querySelectorAll('video')];
    expect(shown).toHaveLength(4);
    expect(shown.every((video) => video.srcObject)).toBe(true);
    // No candidate was lost on the way.
    expect(FakePeer.all.map(({ candidates }) => candidates.length)).toEqual([1, 1]);
  });

  it('reaches a patient who opens the page after the call went out', async () => {
    openDoctor();
    await press('Call patient');
    await screen.findByText(/reaches them when they open My appointments/);
    openPatient();
    await press('Answer');
    await waitFor(() => expect(screen.getAllByText('Call time')).toHaveLength(2));
  });

  it('can be called again after it ended', async () => {
    openPatient();
    openDoctor();
    await press('Call patient');
    await press('Decline');
    expect(await screen.findByText('Asha Rao did not take the call.')).toBeTruthy();
    await press('Call again');
    await press('Answer');
    await waitFor(() => expect(screen.getAllByText('Call time')).toHaveLength(2));
    expect(stopped).toHaveBeenCalled();
  });

  it('goes on after the patient loads the page again', async () => {
    const patient = openPatient();
    openDoctor();
    await press('Call patient');
    await press('Answer');
    await waitFor(() => expect(screen.getAllByText('Call time')).toHaveLength(2));
    // A reload does not say goodbye: the line drops, and the page listens again.
    net.open = net.open.slice(1);
    patient.unmount();
    openPatient();
    const caller = FakePeer.all[0];
    act(() => caller.go('disconnected'));
    await press('Answer');
    await waitFor(() => expect(screen.getAllByText('Call time')).toHaveLength(2));
  });

  it('says what is wrong when the camera is blocked, and the patient can still answer', async () => {
    openPatient();
    openDoctor();
    await press('Call patient');
    getUserMedia.mockRejectedValueOnce(Object.assign(new Error('no'), { name: 'NotAllowedError' }));
    await press('Answer');
    await screen.findByText(/blocking the camera and microphone/);
    await press('Try again');
    await waitFor(() => expect(screen.getAllByText('Call time')).toHaveLength(2));
  });

  it('does not say "connected" when the network lets nothing through, and offers the phone', async () => {
    FakePeer.network = 'blocked';
    openPatient();
    openDoctor();
    await press('Call patient');
    await press('Answer');
    expect(await screen.findByText(/Or phone the patient/)).toBeTruthy();
    expect(screen.queryByText('Call time')).toBeNull();
    expect(
      screen.getAllByText('The two sides could not be connected over this network.')
    ).toHaveLength(2);
  });

  it('says so when the call cannot be placed at all', async () => {
    net.status = 'CHANNEL_ERROR';
    openDoctor();
    await press('Call patient');
    expect(await screen.findByText(/could not be placed/)).toBeTruthy();
  });
});

describe('consent to a video consultation', () => {
  it('is saved with live columns, and who recorded it goes to the activity log', async () => {
    net.consent = null;
    openDoctor();
    await press('The patient agrees');
    await waitFor(() => expect(net.writes).toHaveLength(2));
    expect(net.writes.map(({ table }) => table)).toEqual(['patient_consents', 'activity_logs']);
    for (const { table, row } of net.writes)
      expect(schemaProblems(table, row, 'insert')).toEqual([]);
    expect(net.writes[0].row).toMatchObject({
      patient_id: 'patient-1',
      telemedicine_consent: true,
    });
  });

  it('is not claimed when saving fails', async () => {
    net.consent = null;
    net.refuse = 'patient_consents';
    openDoctor();
    await press('The patient agrees');
    expect(await screen.findByText('The consent was not saved. Try again.')).toBeTruthy();
    expect(net.writes).toHaveLength(1);
  });
});
