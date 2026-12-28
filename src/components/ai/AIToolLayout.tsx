import type { ReactNode } from 'react';
import { ChevronDown, CircleAlert, FlaskConical, Info, Sparkles } from 'lucide-react';

import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';

interface AIToolPageProps {
  title: string;
  /** What the tool does, in one sentence. */
  description: string;
  /** The disclaimer. It stays above the form on every visit. Defaults to `NOT_CONNECTED`. */
  notice?: { title: string; variant?: 'info' | 'warning'; body: ReactNode };
  /** Background on the tool, folded away under the form. */
  about: { title: string; items: ReactNode[] }[];
  children: ReactNode;
}

/** `useAI` refuses every request until a server-side AI service exists. Say so before any work is done. */
const NOT_CONNECTED: NonNullable<AIToolPageProps['notice']> = {
  title: 'AI is not connected yet',
  variant: 'warning',
  body: (
    <p>
      This installation has no AI service, so the tool cannot analyse a patient. Figures marked as
      sample data are made up. Once it is connected, treat every answer as a suggestion to check.
    </p>
  ),
};

/** The shape every AI tool page shares: disclaimer, then the tool, then how it works. */
export function AIToolPage({
  title,
  description,
  notice = NOT_CONNECTED,
  about,
  children,
}: AIToolPageProps) {
  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader title={title} description={description} />

        <Alert role="note" variant={notice.variant ?? 'info'}>
          <Info aria-hidden="true" />
          <AlertTitle>{notice.title}</AlertTitle>
          <AlertDescription className="max-w-measure space-y-1">{notice.body}</AlertDescription>
        </Alert>

        {children}

        <details className="surface group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-xl px-5 py-4 text-sm font-medium [&::-webkit-details-marker]:hidden">
            About this tool
            <ChevronDown
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground transition-transform duration-press group-open:rotate-180"
            />
          </summary>
          <div className="grid gap-6 border-t p-5 sm:grid-cols-2 lg:grid-cols-3">
            {about.map((group) => (
              <AIList key={group.title} title={group.title} items={group.items} />
            ))}
          </div>
        </details>
      </div>
    </DashboardLayout>
  );
}

interface AIWorkspaceProps {
  inputTitle: string;
  inputDescription?: string;
  /** The form fields and the button that runs the tool. */
  input: ReactNode;
  resultTitle: string;
  /** What appears here after a run, shown until there is a result. */
  emptyDescription: string;
  isLoading: boolean;
  error?: string | null;
  onDismissError?: () => void;
  /** Falsy until the first successful run. */
  result?: ReactNode;
  /** Who must check the result, shown with it. */
  disclaimer?: ReactNode;
}

/** Input on the left, result beside it. Without room for both, the result follows the form. */
export function AIWorkspace({
  inputTitle,
  inputDescription,
  input,
  resultTitle,
  emptyDescription,
  isLoading,
  error,
  onDismissError,
  result,
  disclaimer,
}: AIWorkspaceProps) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,26rem),1fr))] items-start gap-6">
      <section aria-labelledby="ai-input-heading" className="surface min-w-0 space-y-5 p-5">
        <div>
          <h2 id="ai-input-heading" className="text-base font-semibold">
            {inputTitle}
          </h2>
          {inputDescription && <p className="text-sm text-muted-foreground">{inputDescription}</p>}
        </div>
        {input}
      </section>

      <section
        aria-labelledby="ai-result-heading"
        aria-busy={isLoading}
        className="surface min-w-0 space-y-5 p-5"
      >
        <div>
          <h2 id="ai-result-heading" className="text-base font-semibold">
            {resultTitle}
          </h2>
          {result && (
            <p className="text-sm text-muted-foreground">
              A suggestion to check, based on what was entered when you ran it.
            </p>
          )}
        </div>

        {error && (
          <Alert variant="destructive">
            <CircleAlert aria-hidden="true" />
            <AlertTitle>No new result</AlertTitle>
            <AlertDescription className="space-y-2">
              <p>{error}</p>
              {result && <p>What you see below is from an earlier run.</p>}
              {onDismissError && (
                <Button type="button" variant="outline" size="sm" onClick={onDismissError}>
                  Dismiss
                </Button>
              )}
            </AlertDescription>
          </Alert>
        )}

        {isLoading ? (
          <div role="status" aria-label="Working on the result" className="space-y-3">
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : result ? (
          result
        ) : (
          !error && (
            <EmptyState icon={Sparkles} title="No result yet" description={emptyDescription} />
          )
        )}

        {disclaimer && (
          <div className="max-w-measure border-t pt-4 text-sm text-muted-foreground">
            {disclaimer}
          </div>
        )}
      </section>
    </div>
  );
}

/** A titled list inside a result or the "About" panel. Renders nothing when empty. */
export function AIList({ title, items }: { title: string; items: ReactNode[] }) {
  if (items.length === 0) return null;
  return (
    <div className="text-sm">
      <h3 className="text-sm font-medium">{title}</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
        {items.map((item, index) => (
          <li key={typeof item === 'string' ? item : index} className="break-words">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Label and value on one line, for figures inside a result. */
export function FigureList({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <dl className="mt-2 divide-y border-y text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 py-2">
          <dt className="min-w-0 text-muted-foreground">{label}</dt>
          <dd className="shrink-0 font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Marks figures that are written into the code, so nobody acts on them as real ones. */
export function SampleDataNotice({ children }: { children: ReactNode }) {
  return (
    <Alert role="note" variant="warning">
      <FlaskConical aria-hidden="true" />
      <AlertTitle>Sample data</AlertTitle>
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

interface ListFieldProps {
  id: string;
  label: string;
  /** Entries the field starts with. It keeps its own text after that. */
  initial?: string[];
  onChange: (entries: string[]) => void;
  separator?: '\n' | ',';
  rows?: number;
  required?: boolean;
}

/**
 * A text area that holds a list. It leaves the text alone while you type, so Enter, commas and
 * spaces all work, and hands back only the entries that have something in them.
 */
export function ListField({
  id,
  label,
  initial = [],
  onChange,
  separator = '\n',
  rows = 3,
  required,
}: ListFieldProps) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        rows={rows}
        required={required}
        aria-describedby={`${id}-hint`}
        defaultValue={initial.join(separator === ',' ? ', ' : separator)}
        onChange={(event) =>
          onChange(
            event.target.value
              .split(separator)
              .map((entry) => entry.trim())
              .filter(Boolean)
          )
        }
      />
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {separator === ',' ? 'Separate entries with commas.' : 'One per line.'}
      </p>
    </div>
  );
}
