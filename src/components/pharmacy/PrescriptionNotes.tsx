import { format } from 'date-fns';

import { parseThread } from '@/lib/clinical/prescriptionThread';
import { getRoleLabel } from '@/types/rbac';

/** The doctor's note, then every message between pharmacy and prescriber, oldest first. */
export function PrescriptionNotes({ notes }: { notes: string | null }) {
  const { note, messages } = parseThread(notes);
  if (!note && messages.length === 0) return null;
  return (
    <section
      aria-label="Notes and messages"
      className="space-y-2 rounded-lg bg-muted p-3 text-sm [&_p]:break-words"
    >
      {note && <p className="whitespace-pre-line">{note}</p>}
      {messages.length > 0 && (
        <ul className="space-y-2">
          {messages.map(({ role, at, text }, index) => (
            <li key={index}>
              <p className="text-muted-foreground">
                {getRoleLabel(role)}
                {at && `, ${format(at, 'd MMM, HH:mm')}`}
              </p>
              <p>{text}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
