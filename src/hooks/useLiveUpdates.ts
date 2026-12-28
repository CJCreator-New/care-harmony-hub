import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

const CHECK_EVERY_MS = 1_000;
/** A drop shorter than this repairs itself (the client reconnects) and is not worth a warning. */
const PAUSED_AFTER_MS = 10_000;

/** Screens subscribe to channels; without one there is nothing that could go stale. */
const isListening = () => supabase.getChannels().length > 0;

/**
 * Since when live updates have been missing, or null while they arrive. What changed in between is
 * not sent again, so the lists on screen are read once more.
 */
export function useLiveUpdates(): { pausedSince: Date | null } {
  const queryClient = useQueryClient();
  const [pausedSince, setPausedSince] = useState<Date | null>(null);

  useEffect(() => {
    let missingSince: number | null = null;
    let paused = false;

    const check = () => {
      if (!isListening() || supabase.realtime.isConnected()) {
        missingSince = null;
        if (paused) {
          paused = false;
          setPausedSince(null);
          void queryClient.invalidateQueries({ refetchType: 'active' });
        }
        return;
      }
      // The client reconnects after a lost connection, but not after it hung up itself. It does that
      // between two pages, when the old one has left its channels and the new one has none yet.
      supabase.realtime.connect();
      missingSince ??= Date.now();
      if (!paused && Date.now() - missingSince >= PAUSED_AFTER_MS) {
        paused = true;
        setPausedSince(new Date(missingSince));
      }
    };

    check();
    const timer = setInterval(check, CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [queryClient]);

  return { pausedSince };
}
