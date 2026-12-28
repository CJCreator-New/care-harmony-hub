import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RealtimeClient } from '@supabase/realtime-js';
import { LiveUpdatesBanner } from '@/components/layout/LiveUpdatesBanner';

const net = vi.hoisted(() => ({ connected: true, channels: 1, connect: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    getChannels: () => Array.from({ length: net.channels }),
    realtime: { isConnected: () => net.connected, connect: net.connect },
  },
}));

const client = new QueryClient();
const seconds = (n: number) => act(() => vi.advanceTimersByTimeAsync(n * 1000));

beforeEach(() => {
  vi.useFakeTimers();
  net.connected = true;
  net.channels = 1;
  render(
    <QueryClientProvider client={client}>
      <LiveUpdatesBanner />
    </QueryClientProvider>
  );
});
afterEach(() => vi.useRealTimers());

describe('live updates banner', () => {
  // The banner before this one watched `realtime.socket`, which the client does not have.
  it('asks the real client something it can answer', () => {
    expect(typeof RealtimeClient.prototype.isConnected).toBe('function');
    expect(typeof RealtimeClient.prototype.connect).toBe('function');
  });

  // The client hangs up between two pages, and does not call again by itself.
  it('opens the connection again within a second', async () => {
    net.connect.mockClear();
    await seconds(5);
    expect(net.connect).not.toHaveBeenCalled();
    net.connected = false;
    await seconds(1);
    expect(net.connect).toHaveBeenCalled();
  });

  it('stays hidden while connected, and for a drop that repairs itself', async () => {
    await seconds(20);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    net.connected = false;
    await seconds(5);
    net.connected = true;
    await seconds(20);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('warns when the connection is gone, and reads the lists again when it is back', async () => {
    const readAgain = vi.spyOn(client, 'invalidateQueries');
    net.connected = false;
    await seconds(20);
    expect(screen.getByRole('status')).toHaveTextContent(/Live updates paused since \d\d:\d\d/);
    expect(readAgain).not.toHaveBeenCalled();

    net.connected = true;
    await seconds(5);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(readAgain).toHaveBeenCalledTimes(1);
  });

  it('says nothing on a screen that has no live lists', async () => {
    net.connected = false;
    net.channels = 0;
    await seconds(30);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
