import { useState } from 'react';
import { format } from 'date-fns';
import { Download } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { recordActivity } from '@/utils/auditLogQueue';
import { downloadCsv, readEveryRow, toCsv } from '@/utils/csv';

const RECORDS = {
  patients: 'Patient records',
  appointments: 'Appointments',
  prescriptions: 'Prescriptions',
  lab_orders: 'Lab results',
} as const;
type RecordTable = keyof typeof RECORDS;

/** All rows of one table as a CSV file. No file is made unless the export is in the audit log. */
export function DataExportTool() {
  const { hospital, user } = useAuth();
  const [table, setTable] = useState<RecordTable | ''>('');
  const [isExporting, setIsExporting] = useState(false);
  const [outcome, setOutcome] = useState<{ failed: boolean; text: string } | null>(null);

  const exportRecords = async () => {
    if (!table || !hospital || !user) return;
    setIsExporting(true);
    setOutcome(null);
    try {
      const rows = await readEveryRow<{ id: string }>((from, to) =>
        supabase.from(table).select('*').eq('hospital_id', hospital.id).order('id').range(from, to)
      );
      if (rows.length === 0) {
        setOutcome({ failed: false, text: 'There are no rows to export, so no file was made.' });
        return;
      }

      const recorded = await recordActivity({
        user_id: user.id,
        hospital_id: hospital.id,
        action_type: 'data_export',
        entity_type: table,
        details: { exportType: table, recordCount: rows.length, exportFormat: 'CSV' },
      });
      if (recorded !== 'saved') throw new Error('The export could not be recorded.');

      const columns = Object.keys(rows[0]).filter((column) => column !== 'hospital_id');
      downloadCsv(
        `${table}-${format(new Date(), 'yyyy-MM-dd-HHmm')}.csv`,
        toCsv([
          columns,
          ...rows.map((row) => columns.map((column) => row[column as keyof typeof row])),
        ])
      );
      setOutcome({
        failed: false,
        text: `${rows.length} ${rows.length === 1 ? 'row' : 'rows'} exported`,
      });
    } catch {
      setOutcome({ failed: true, text: 'The export failed and no file was made. Try again.' });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <section className="surface min-w-0 space-y-4 p-4">
      <div>
        <h2 className="text-base font-semibold">Export records</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          The CSV file names patients: keep it safe, and delete it when you no longer need it. Every
          export is recorded in the audit log.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="export-type">Records</Label>
        <Select value={table} onValueChange={(value) => setTable(value as RecordTable)}>
          <SelectTrigger id="export-type">
            <SelectValue placeholder="Choose what to export" />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(RECORDS).map(([key, label]) => (
              <SelectItem key={key} value={key}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Button
        variant="outline"
        onClick={() => void exportRecords()}
        disabled={!table}
        loading={isExporting}
      >
        <Download aria-hidden="true" />
        Export records
      </Button>

      {outcome && (
        <p
          role={outcome.failed ? 'alert' : 'status'}
          className={outcome.failed ? 'text-sm text-destructive' : 'text-sm'}
        >
          {outcome.text}
        </p>
      )}
    </section>
  );
}
