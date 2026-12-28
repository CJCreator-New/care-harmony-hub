import { format, parse } from 'date-fns';

import type { UserRole } from '@/types/rbac';

/**
 * Questions and answers about a prescription, kept in `prescriptions.notes`.
 *
 * Each message is one line: `[Pharmacist, 28 Dec 2026 09:40] Is 500 mg right for this weight?`.
 * The column also holds free text that came first, so it is appended to and never overwritten.
 * Code reads and passes the role itself; the word in the stored line is fixed here, so renaming a
 * role on screen cannot make old messages unreadable.
 */
export type ThreadRole = Extract<UserRole, 'pharmacist' | 'doctor'>;

export interface ThreadMessage {
  role: ThreadRole;
  /** `null` when the time in the line cannot be read. */
  at: Date | null;
  text: string;
}

export interface PrescriptionThread {
  /** Whatever was in the notes before, or between, the messages. */
  note: string;
  messages: ThreadMessage[];
  /** The last pharmacist message, when no doctor has answered after it. */
  openQuestion: ThreadMessage | null;
}

const TIME_FORMAT = 'd MMM yyyy HH:mm';
const STORED_AS: Record<ThreadRole, string> = { pharmacist: 'Pharmacist', doctor: 'Doctor' };
const ROLES: readonly ThreadRole[] = ['pharmacist', 'doctor'];
const MESSAGE = /^\[([^,\]]+), ([^\]]+)\] ?(.*)$/;

export function parseThread(notes: string | null | undefined): PrescriptionThread {
  const messages: ThreadMessage[] = [];
  const free: string[] = [];
  for (const line of (notes ?? '').split('\n')) {
    const match = MESSAGE.exec(line.trim());
    const role = match && ROLES.find((known) => STORED_AS[known] === match[1]);
    if (match && role) {
      const at = parse(match[2], TIME_FORMAT, new Date());
      messages.push({
        role,
        at: Number.isNaN(at.getTime()) ? null : at,
        text: match[3].trim(),
      });
    } else {
      free.push(line);
    }
  }
  const last = messages.at(-1) ?? null;
  return {
    note: free.join('\n').trim(),
    messages,
    openQuestion: last?.role === 'pharmacist' ? last : null,
  };
}

/** Adds one message to the end and leaves everything that was there as it is. */
export function appendToThread(
  notes: string | null | undefined,
  role: ThreadRole,
  text: string,
  at: Date = new Date()
): string {
  // One message is one line; a line break inside it would read as free text.
  const message = text.trim().replace(/\s*\n\s*/g, ' ');
  if (!message) return notes ?? '';
  const line = `[${STORED_AS[role]}, ${format(at, TIME_FORMAT)}] ${message}`;
  const before = (notes ?? '').trimEnd();
  return before ? `${before}\n${line}` : line;
}
