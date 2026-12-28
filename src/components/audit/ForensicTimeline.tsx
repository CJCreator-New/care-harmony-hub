import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';

import { DataError } from '@/components/common/DataStatus';
import { supabase } from '@/integrations/supabase/client';
import { parseThread } from '@/lib/clinical/prescriptionThread';
import { getRoleLabel } from '@/types/rbac';

export interface ForensicTimelineProps {
  prescriptionId: string;
  /** Leaves out what the pharmacist asked: for the patient, who needs only what changed. */
  showOwnOnly?: boolean;
}

/**
 * What the doctor changed or answered on a prescription, read from the prescription itself.
 */
export function ForensicTimeline({ prescriptionId, showOwnOnly = false }: ForensicTimelineProps) {
  const { data, isError, refetch } = useQuery({
    queryKey: ['prescriptions', 'thread', prescriptionId],
    enabled: !!prescriptionId,
    queryFn: async () => {
      const { data: row, error } = await supabase
        .from('prescriptions')
        .select('notes')
        .eq('id', prescriptionId)
        .maybeSingle();
      if (error) throw error;
      return row && parseThread(row.notes).messages;
    },
  });

  if (isError) {
    return <DataError resource="changes to this prescription" onRetry={() => void refetch()} />;
  }
  if (!data) return null;
  const messages = data.filter(({ role }) => !showOwnOnly || role === 'doctor');
  if (messages.length === 0) {
    return <p className="text-sm text-muted-foreground">The doctor has not changed this.</p>;
  }
  return (
    <ul aria-label="Changes to this prescription" className="space-y-2 text-sm">
      {messages.map((message, index) => (
        <li key={index}>
          <p className="text-muted-foreground">
            {getRoleLabel(message.role)}
            {message.at && `, ${format(message.at, 'd MMM yyyy, HH:mm')}`}
          </p>
          <p className="break-words">{message.text}</p>
        </li>
      ))}
    </ul>
  );
}
