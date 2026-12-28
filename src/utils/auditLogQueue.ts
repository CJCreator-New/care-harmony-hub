import { supabase } from '@/integrations/supabase/client';
import type { TablesInsert } from '@/integrations/supabase/types';
import { sanitizeLogMessage } from '@/utils/sanitize';

/**
 * Writes the activity log (`activity_logs`), the record of who did what.
 *
 * An entry that could not be sent because the connection or the server was down is kept and tried
 * again: when the network returns, every half minute, when the page is hidden and before sign-out.
 * It is kept in memory only, because entries can name patients and the computer can be shared. So
 * an entry is lost when the page is closed before the connection is back.
 */
export type ActivityEntry = TablesInsert<'activity_logs'>;

const RETRY_MS = 30_000;
/** Far more than one shift writes. Beyond it something else is wrong. */
const MAX_WAITING = 500;

let waiting: ActivityEntry[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let sending: Promise<void> | null = null;

type Outcome = 'saved' | 'refused' | 'not sent';

async function insert(entry: ActivityEntry): Promise<Outcome> {
  let answer: { error: { code?: string; message: string } | null; status?: number };
  try {
    answer = await supabase.from('activity_logs').insert(entry);
  } catch {
    return 'not sent';
  }
  const { error, status = 0 } = answer;
  if (!error) return 'saved';
  // A code means that the database answered. 401 is an expired token, which is renewed.
  if (!error.code || status === 401 || status >= 500) return 'not sent';
  console.error(
    `Activity log entry "${entry.action_type}" was refused:`,
    sanitizeLogMessage(error.message)
  );
  return 'refused';
}

function tryAgainLater() {
  if (waiting.length === 0 || timer) return;
  timer = setTimeout(() => {
    timer = undefined;
    void sendWaitingActivity();
  }, RETRY_MS);
}

/** Sends what is waiting, oldest first. It stops at the first entry that cannot be sent. */
export function sendWaitingActivity(): Promise<void> {
  sending ??= (async () => {
    while (waiting.length > 0) {
      if ((await insert(waiting[0])) === 'not sent') break;
      waiting.shift();
    }
  })().finally(() => {
    sending = null;
    tryAgainLater();
  });
  return sending;
}

/** Never rejects: the log must not undo the work it describes. */
export async function recordActivity(entry: ActivityEntry): Promise<Outcome> {
  const stamped = { created_at: new Date().toISOString(), ...entry };
  const outcome = await insert(stamped);
  if (outcome === 'not sent') {
    if (waiting.length >= MAX_WAITING) {
      console.error(`Activity log entry "${entry.action_type}" is lost: too many are waiting.`);
    } else {
      waiting.push(stamped);
      tryAgainLater();
    }
  } else if (outcome === 'saved' && waiting.length > 0) {
    void sendWaitingActivity();
  }
  return outcome;
}

export const waitingActivityCount = () => waiting.length;

/** Entries can name patients: the next person at this computer must not find them in memory. */
export function forgetWaitingActivity() {
  waiting = [];
  clearTimeout(timer);
  timer = undefined;
}

/**
 * Before sign-out, while the session can still write. The database accepts an entry only from the
 * person it is about, so what cannot be sent within `limitMs` is lost, and the console says so.
 */
export async function finishActivityBeforeSignOut(limitMs = 2000): Promise<void> {
  if (waiting.length > 0) {
    let limit: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      sendWaitingActivity(),
      new Promise<void>((resolve) => {
        limit = setTimeout(resolve, limitMs);
      }),
    ]);
    clearTimeout(limit);
  }
  if (waiting.length > 0) {
    console.error(`${waiting.length} activity log entries could not be sent before sign-out.`);
  }
  forgetWaitingActivity();
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => void sendWaitingActivity());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void sendWaitingActivity();
  });
}
