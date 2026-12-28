// @ts-nocheck
import { useState, useRef } from 'react';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { format } from 'date-fns';

interface ExportedData {
  version: string;
  exportedAt: string;
  data: {
    vitals: any[];
    medications: any[];
    patients: any[];
    offlineActions: any[];
  };
}

export function OfflineDataImportExport() {
  const { cache } = useOfflineSync();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  const handleExport = async () => {
    try {
      setIsExporting(true);

      const exportData: ExportedData = {
        version: '1.0.0',
        exportedAt: new Date().toISOString(),
        data: {
          vitals: cache.vitals || [],
          medications: cache.medications || [],
          patients: cache.patientData || [],
          offlineActions: cache.pendingActions || [],
        },
      };

      const dataStr = JSON.stringify(exportData, null, 2);
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `offline-data-${format(new Date(), 'yyyy-MM-dd-HHmmss')}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      toast({
        title: 'Offline data exported',
        description: `${exportData.data.vitals.length} vitals, ${exportData.data.medications.length} medications`,
        duration: 3000,
      });
    } catch (error) {
      console.error('Export failed:', error);
      toast({
        title: 'Export failed',
        description: 'The file was not created. Try again.',
        variant: 'destructive',
        duration: 3000,
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      setIsImporting(true);

      const text = await file.text();
      const importedData: ExportedData = JSON.parse(text);

      // Validate import data structure
      if (!importedData.data || !Array.isArray(importedData.data.vitals)) {
        throw new Error('Invalid export file format');
      }

      // Merge with existing data
      const mergedVitals = [...(cache.vitals || []), ...importedData.data.vitals];

      const mergedMedications = [...(cache.medications || []), ...importedData.data.medications];

      const mergedPatients = [...(cache.patients || []), ...importedData.data.patients];

      // Store merged data back to cache (simplified - actual implementation would use indexedDB)
      localStorage.setItem('offline_vitals_cache', JSON.stringify(mergedVitals));
      localStorage.setItem('offline_medications_cache', JSON.stringify(mergedMedications));
      localStorage.setItem('offline_patients_cache', JSON.stringify(mergedPatients));

      toast({
        title: 'File imported',
        description: `${importedData.data.vitals.length} vitals, ${importedData.data.medications.length} medications`,
        duration: 3000,
      });

      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch (error) {
      console.error('Import failed:', error);
      toast({
        title: 'Import failed',
        description: error instanceof Error ? error.message : 'Could not import offline data',
        variant: 'destructive',
        duration: 3000,
      });
    } finally {
      setIsImporting(false);
    }
  };

  const handleRestore = async () => {
    if (!confirm('This will reset all offline data. Continue?')) return;

    try {
      localStorage.removeItem('offline_vitals_cache');
      localStorage.removeItem('offline_medications_cache');
      localStorage.removeItem('offline_patients_cache');
      localStorage.removeItem('offline_actions_queue');

      toast({
        title: 'Imported data cleared',
        duration: 3000,
      });
    } catch (error) {
      console.error('Reset failed:', error);
      toast({
        title: 'Imported data not cleared',
        variant: 'destructive',
        duration: 3000,
      });
    }
  };

  const totalRecords =
    (cache.vitals?.length || 0) + (cache.medications?.length || 0) + (cache.patients?.length || 0);

  return (
    <section aria-labelledby="offline-files-title" className="max-w-prose space-y-3">
      <h2 id="offline-files-title" className="text-base font-semibold">
        Offline data files
      </h2>
      <p className="text-sm text-muted-foreground">
        {cache.vitals?.length || 0} vitals, {cache.medications?.length || 0} medications and{' '}
        {cache.patients?.length || 0} patients on this device. An export is a JSON file that holds
        patient data and is not encrypted.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={handleExport}
          loading={isExporting}
          disabled={totalRecords === 0}
        >
          Export to JSON
        </Button>
        <Button variant="outline" onClick={handleImportClick} loading={isImporting}>
          Import from JSON
        </Button>
        <Button variant="ghost" onClick={handleRestore} disabled={totalRecords === 0}>
          Clear imported data
        </Button>
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        onChange={handleFileSelect}
        className="hidden"
        aria-hidden="true"
      />
    </section>
  );
}
