import { useState } from 'react';
import { format } from 'date-fns';
import { FlaskConical } from 'lucide-react';
import { Link } from 'react-router-dom';

import { DataError } from '@/components/common/DataStatus';
import { fullName } from '@/components/patients/patientFormat';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import {
  resultText,
  REVIEW_DAYS,
  useLatestResults,
  useMarkReviewed,
  useMyResults,
  type LabResult,
} from './labResults';

const FIRST_ROWS = 5;

/** The doctor's own list: tests they ordered, finished, and not looked at yet. */
export function MyResults() {
  const { data, isError, refetch } = useMyResults();
  const review = useMarkReviewed();
  const [isLong, setIsLong] = useState(false);
  const shown = isLong ? data?.results : data?.results.slice(0, FIRST_ROWS);

  return (
    <section aria-labelledby="my-results-heading" className="space-y-3">
      <h2 id="my-results-heading" className="text-base font-semibold">
        My results
        {!isError && !!data?.total && (
          <span className="font-normal text-muted-foreground"> {data.total} to review</span>
        )}
      </h2>
      {isError ? (
        <DataError resource="your results" onRetry={() => void refetch()} />
      ) : !data || !shown ? (
        <Skeleton
          role="status"
          aria-label="Loading your results"
          className="h-24 w-full rounded-xl"
        />
      ) : data.total === 0 ? (
        <EmptyState
          icon={FlaskConical}
          size="sm"
          className="surface"
          title="No results to review"
          description={`Tests you ordered appear here when the laboratory finishes them, for ${REVIEW_DAYS} days.`}
        />
      ) : (
        <div className="surface divide-y">
          <ul aria-label="Results to review" className="divide-y">
            {shown.map((result) => (
              <li
                key={result.id}
                className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-5 py-3"
              >
                <div className="min-w-0 flex-1 basis-64">
                  <Link
                    to={`/patients/${result.patient_id}`}
                    className="text-sm font-medium hover:underline"
                  >
                    {result.patient ? fullName(result.patient) : 'Open the patient'}
                  </Link>
                  <ResultBody result={result} />
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  loading={review.isPending && review.variables?.id === result.id}
                  disabled={review.isPending}
                  onClick={() => review.mutate(result)}
                >
                  Mark reviewed
                  <span className="sr-only">
                    {`: ${result.test_name}${result.patient ? ` for ${fullName(result.patient)}` : ''}`}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
          {data.results.length > FIRST_ROWS && (
            <Button variant="ghost" className="w-full" onClick={() => setIsLong(!isLong)}>
              {isLong
                ? 'Show fewer'
                : `Show ${data.results.length - FIRST_ROWS} more${
                    data.total > data.results.length ? ` of ${data.total - FIRST_ROWS}` : ''
                  }`}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

/** The newest results of one patient, without a heading: the page around it names the list. */
export function LatestResults({ patientId, limit }: { patientId: string; limit?: number }) {
  const { data, isError, refetch } = useLatestResults(patientId, limit);
  if (isError) return <DataError resource="lab results" onRetry={() => void refetch()} />;
  if (!data) {
    return <Skeleton role="status" aria-label="Loading lab results" className="h-10 w-full" />;
  }
  if (data.length === 0) return <p className="text-sm">No lab results yet</p>;
  return (
    <ul aria-label="Latest lab results" className="divide-y">
      {data.map((result) => (
        <li key={result.id} className="py-2 first:pt-0 last:pb-0">
          <ResultBody result={result} />
        </li>
      ))}
    </ul>
  );
}

const LONG_LINES = 5;
const LONG_TEXT = 300;

function ResultBody({ result }: { result: LabResult }) {
  const [isOpen, setIsOpen] = useState(false);
  const text = resultText(result);
  const isLong = text.length > LONG_TEXT || text.split('\n').length > LONG_LINES;
  return (
    <div className="min-w-0 space-y-0.5 text-sm">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium">{result.test_name}</span>
        {result.is_critical && <Badge variant="emergency">Critical</Badge>}
        {result.completed_at && (
          <span className="text-muted-foreground">
            {format(new Date(result.completed_at), 'd MMM, HH:mm')}
          </span>
        )}
      </p>
      <p
        className={
          isLong && !isOpen
            ? 'line-clamp-4 whitespace-pre-line break-words'
            : 'whitespace-pre-line break-words'
        }
      >
        {text || 'No text was written with this result. Open the patient to see the order.'}
      </p>
      {result.normal_range && (
        <p className="text-muted-foreground">Normal: {result.normal_range}</p>
      )}
      {isLong && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="-ml-3"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
        >
          {isOpen ? 'Show less' : 'Show the whole result'}
          <span className="sr-only"> of {result.test_name}</span>
        </Button>
      )}
    </div>
  );
}
