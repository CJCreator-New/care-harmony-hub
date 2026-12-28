/**
 * Work that exists only on this device, such as vitals taken without a connection.
 * Sign-out deletes it (the device may be shared), so every sign-out tries to send it first.
 *
 * The owner of the queue registers it here. The session code asks without importing the queue,
 * which itself depends on the session.
 */
export interface UnsentWork {
  /** What is waiting, in words a nurse can copy to paper: "Vitals for Ravi Kumar, 10:42". */
  list: () => readonly string[];
  /** Tries to send everything once. Resolves when it has tried. */
  send: () => Promise<void>;
  subscribe: (listener: () => void) => () => void;
}

const NOTHING: readonly string[] = [];
let source: UnsentWork | null = null;

export function registerUnsentWork(work: UnsentWork | null): void {
  source = work;
}

export const unsentWork = (): readonly string[] => source?.list() ?? NOTHING;

export const subscribeUnsentWork = (listener: () => void): (() => void) =>
  source?.subscribe(listener) ?? (() => undefined);

/** Tries to send, but never holds up a sign-out for longer than `limitMs`. Returns what is left. */
export async function sendUnsentWork(limitMs = 4000): Promise<readonly string[]> {
  if (!source || unsentWork().length === 0) return NOTHING;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      source.send(),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, limitMs);
      }),
    ]);
  } catch {
    // Whatever was not sent is still in the list.
  } finally {
    clearTimeout(timer);
  }
  return unsentWork();
}
