import { useState } from 'react';

/** Keeps what a dialog showed while it fades out, so that it does not flash empty. */
export function useKeptWhileClosing<T>(value: T, isOpen: boolean): T {
  const [kept, setKept] = useState(value);
  if (isOpen && kept !== value) setKept(value);
  return isOpen ? value : kept;
}
