import { format } from 'date-fns';

import { Button } from '@/components/ui/button';
import type { VisitDraft } from './useVisitDraft';
import { soapNote } from './visitRules';

interface SoapNoteProps {
  draft: VisitDraft;
  vitals: { label: string; value: string }[];
  /** Opens the step where a part was written. Left out for a note that cannot be changed. */
  onOpenStep?: (step: number) => void;
}

/** The visit as a SOAP note, from what was entered in the steps. */
export function SoapNote({ draft, vitals, onOpenStep }: SoapNoteProps) {
  return (
    <dl aria-label="SOAP note" className="divide-y border-y text-sm">
      {soapNote(draft, vitals).map(({ title, step, lines }) => (
        <NotePart
          key={title}
          title={title}
          lines={lines}
          onOpen={onOpenStep && (() => onOpenStep(step))}
        />
      ))}
    </dl>
  );
}

/** A completed visit, to read. */
export function VisitRecord({ draft, vitals }: SoapNoteProps) {
  const extra = [
    { title: 'Notes', lines: [draft.clinical_notes] },
    {
      title: 'Follow-up',
      lines: [
        draft.follow_up_date && format(new Date(`${draft.follow_up_date}T00:00`), 'd MMM yyyy'),
        draft.follow_up_notes,
      ],
    },
    { title: 'Handoff', lines: [draft.handoff_notes] },
  ]
    .map((part) => ({ ...part, lines: part.lines.filter(Boolean) }))
    .filter((part) => part.lines.length > 0);

  return (
    <section aria-label="Visit note" className="surface space-y-4 p-4 sm:p-6">
      <h2 className="text-lg font-semibold">Visit note</h2>
      <SoapNote draft={draft} vitals={vitals} />
      {extra.length > 0 && (
        <dl className="divide-y border-b text-sm">
          {extra.map((part) => (
            <NotePart key={part.title} {...part} />
          ))}
        </dl>
      )}
    </section>
  );
}

function NotePart({
  title,
  lines,
  onOpen,
}: {
  title: string;
  lines: string[];
  onOpen?: () => void;
}) {
  return (
    <div className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[7rem_minmax(0,1fr)_auto] sm:items-start">
      <dt className="font-medium">{title}</dt>
      <dd className="min-w-0 space-y-1 whitespace-pre-line break-words">
        {lines.length > 0 ? (
          lines.map((line, index) => <p key={index}>{line}</p>)
        ) : (
          <p className="text-muted-foreground">Nothing written</p>
        )}
      </dd>
      {onOpen && (
        <dd>
          <Button type="button" size="sm" variant="ghost" className="max-sm:-ml-3" onClick={onOpen}>
            Open
            <span className="sr-only"> {title}</span>
          </Button>
        </dd>
      )}
    </div>
  );
}
