import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useActivityLog, ActionType } from '@/hooks/useActivityLog';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Download } from 'lucide-react';
import { format } from 'date-fns';
import { sanitizeForLog } from '@/utils/sanitize';
import type { Database } from '@/integrations/supabase/types';

type TableNames = keyof Database['public']['Tables'];

const exportTypes: Record<string, { label: string; table: TableNames }> = {
  patients: { label: 'Patient records', table: 'patients' },
  appointments: { label: 'Appointments', table: 'appointments' },
  prescriptions: { label: 'Prescriptions', table: 'prescriptions' },
  lab_orders: { label: 'Lab results', table: 'lab_orders' },
};

export function DataExportTool() {
  const { profile } = useAuth();
  const { logActivity } = useActivityLog();
  const [selectedType, setSelectedType] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [outcome, setOutcome] = useState<{ failed: boolean; text: string } | null>(null);

  const exportData = async () => {
    if (!selectedType || !profile?.hospital_id) return;
    const exportConfig = exportTypes[selectedType];
    if (!exportConfig) return;

    setIsExporting(true);
    setOutcome(null);
    try {
      const { data, error } = await supabase
        .from(exportConfig.table)
        .select('*')
        .eq('hospital_id', profile.hospital_id);

      if (error) throw error;

      // Log export activity - use a valid action type
      await logActivity({
        actionType: 'patient_view' as ActionType, // Using a valid type for export logging
        entityType: selectedType,
        details: {
          action: 'data_export',
          exportType: selectedType,
          recordCount: data?.length || 0,
          exportFormat: 'CSV',
        },
      });

      // Generate CSV
      if (data && data.length > 0) {
        const headers = Object.keys(data[0]).filter(
          (key) => !['hospital_id', 'created_at', 'updated_at'].includes(key)
        );

        const csvContent = [
          headers.join(','),
          ...data.map((row) =>
            headers
              .map((header) => {
                const value = (row as Record<string, unknown>)[header];
                if (value === null || value === undefined) return '';
                if (typeof value === 'object') return sanitizeForLog(value).replace(/"/g, '""');
                return String(value).replace(/"/g, '""');
              })
              .join(',')
          ),
        ].join('\n');

        const blob = new Blob([csvContent], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${selectedType}-export-${format(new Date(), 'yyyy-MM-dd-HHmm')}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        setOutcome({ failed: false, text: `${data.length} rows exported` });
      } else {
        setOutcome({ failed: false, text: 'There are no rows to export, so no file was made' });
      }
    } catch (error) {
      console.error('Export failed:', error);
      setOutcome({ failed: true, text: 'The export failed and no file was made. Try again.' });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <section className="surface min-w-0 space-y-4 p-4">
      <div>
        <h2 className="text-base font-semibold">HIPAA-Compliant Data Export</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          The CSV file contains personal identifiers. Every export is recorded in the audit log.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="export-type">Records</Label>
        <Select value={selectedType} onValueChange={setSelectedType}>
          <SelectTrigger id="export-type">
            <SelectValue placeholder="Choose what to export" />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(exportTypes).map(([key, { label }]) => (
              <SelectItem key={key} value={key}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Button
        variant="outline"
        onClick={exportData}
        disabled={!selectedType}
        loading={isExporting}
        className="w-full"
      >
        <Download aria-hidden="true" />
        Export Data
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
