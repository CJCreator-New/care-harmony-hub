import { useEffect, useState } from 'react';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import {
  Table,
  TableBody,
  TableCard,
  TableCardList,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { CloudOff, SlidersHorizontal } from 'lucide-react';
import { format, isWithinInterval, startOfDay, endOfDay } from 'date-fns';

interface OfflineVital {
  id: string;
  patient_id: string;
  systolic_bp: number;
  diastolic_bp: number;
  temperature: number;
  respiratory_rate: number;
  spo2: number;
  weight: number;
  height: number;
  pain_level: number;
  chief_complaint?: string;
  captured_at: string;
  synced?: boolean;
}

const ITEMS_PER_PAGE = 10;

export function OfflineVitalsHistory() {
  const { cache } = useOfflineSync();
  const [currentPage, setCurrentPage] = useState(1);
  const [vitals, setVitals] = useState<OfflineVital[]>([]);
  const [filteredVitals, setFilteredVitals] = useState<OfflineVital[]>([]);
  const [loading, setLoading] = useState(true);
  const [patientFilter, setPatientFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Load offline vitals from cache
  useEffect(() => {
    const loadVitals = () => {
      try {
        // Reconstruct vitals from cache
        const offlineVitals: OfflineVital[] = cache.vitals.map((v: any, idx: number) => ({
          id: `offline-${Date.now()}-${idx}`,
          ...v,
          synced: false,
        }));

        setVitals(offlineVitals);
      } catch (error) {
        console.error('Failed to load offline vitals:', error);
      } finally {
        setLoading(false);
      }
    };

    loadVitals();
  }, [cache.vitals]);

  // Apply filters whenever vitals or filters change
  useEffect(() => {
    let filtered = [...vitals];

    // Filter by patient ID
    if (patientFilter.trim()) {
      filtered = filtered.filter((v) =>
        v.patient_id.toLowerCase().includes(patientFilter.toLowerCase())
      );
    }

    // Filter by date range
    if (startDate || endDate) {
      filtered = filtered.filter((v) => {
        const vitalDate = new Date(v.captured_at);

        if (startDate && endDate) {
          return isWithinInterval(vitalDate, {
            start: startOfDay(new Date(startDate)),
            end: endOfDay(new Date(endDate)),
          });
        } else if (startDate) {
          return vitalDate >= startOfDay(new Date(startDate));
        } else if (endDate) {
          return vitalDate <= endOfDay(new Date(endDate));
        }

        return true;
      });
    }

    setFilteredVitals(filtered);
    setCurrentPage(1); // Reset to first page when filters change
  }, [vitals, patientFilter, startDate, endDate]);

  const totalPages = Math.ceil(filteredVitals.length / ITEMS_PER_PAGE);
  const paginatedVitals = filteredVitals.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  const clearFilters = () => {
    setPatientFilter('');
    setStartDate('');
    setEndDate('');
  };

  const isFilterActive = patientFilter || startDate || endDate;

  const syncBadge = (vital: OfflineVital) => (
    <Badge variant={vital.synced ? 'outline' : 'warning'}>
      {vital.synced ? 'Synced' : 'Waiting to sync'}
    </Badge>
  );
  const recordedAt = (vital: OfflineVital) =>
    format(new Date(vital.captured_at), 'd MMM yyyy, HH:mm');

  return (
    <section aria-labelledby="offline-vitals-title">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="offline-vitals-title" className="text-base font-semibold">
          Vitals recorded offline
        </h2>
        {vitals.length > 0 && (
          <Button
            variant="outline"
            aria-expanded={showFilters}
            aria-controls="offline-vitals-filters"
            onClick={() => setShowFilters(!showFilters)}
          >
            <SlidersHorizontal aria-hidden="true" />
            Filter
          </Button>
        )}
      </div>

      {showFilters && (
        <div id="offline-vitals-filters" className="mb-3 grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="patient-filter">Patient ID</Label>
            <Input
              id="patient-filter"
              type="search"
              value={patientFilter}
              onChange={(e) => setPatientFilter(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="start-date">From</Label>
            <Input
              id="start-date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="end-date">To</Label>
            <Input
              id="end-date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
        </div>
      )}

      {loading ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : filteredVitals.length === 0 ? (
        <div className="surface">
          {isFilterActive && vitals.length > 0 ? (
            <EmptyState
              icon={CloudOff}
              size="sm"
              title="No offline vitals match these filters"
              action={
                <Button variant="outline" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={CloudOff}
              size="sm"
              title="No vitals recorded offline"
              description="Vitals you record without a connection stay here until they sync."
            />
          )}
        </div>
      ) : (
        <>
          <div className="hidden md:block">
            <Table scrollLabel="Vitals recorded offline">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Patient ID</TableHead>
                  <TableHead scope="col">BP (mmHg)</TableHead>
                  <TableHead scope="col">Temp (°C)</TableHead>
                  <TableHead scope="col">Resp. rate (/min)</TableHead>
                  <TableHead scope="col">SpO2 (%)</TableHead>
                  <TableHead scope="col">Pain (0-10)</TableHead>
                  <TableHead scope="col">Recorded</TableHead>
                  <TableHead scope="col">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedVitals.map((vital) => (
                  <TableRow key={vital.id}>
                    <TableCell className="identifier">{vital.patient_id}</TableCell>
                    <TableCell className="tabular-nums">
                      {vital.systolic_bp}/{vital.diastolic_bp}
                    </TableCell>
                    <TableCell className="tabular-nums">{vital.temperature.toFixed(1)}</TableCell>
                    <TableCell className="tabular-nums">{vital.respiratory_rate}</TableCell>
                    <TableCell className="tabular-nums">{vital.spo2}</TableCell>
                    <TableCell className="tabular-nums">{vital.pain_level}</TableCell>
                    <TableCell className="tabular-nums">{recordedAt(vital)}</TableCell>
                    <TableCell>{syncBadge(vital)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <TableCardList>
            {paginatedVitals.map((vital) => (
              <TableCard
                key={vital.id}
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="identifier break-all">{vital.patient_id}</span>
                    {syncBadge(vital)}
                  </span>
                }
                fields={[
                  { label: 'BP', value: `${vital.systolic_bp}/${vital.diastolic_bp} mmHg` },
                  { label: 'Temperature', value: `${vital.temperature.toFixed(1)} °C` },
                  { label: 'Resp. rate', value: `${vital.respiratory_rate} /min` },
                  { label: 'SpO2', value: `${vital.spo2}%` },
                  { label: 'Pain', value: `${vital.pain_level} of 10` },
                  { label: 'Recorded', value: recordedAt(vital) },
                ]}
              />
            ))}
          </TableCardList>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <p className="tabular-nums">
              {(currentPage - 1) * ITEMS_PER_PAGE + 1} to{' '}
              {Math.min(currentPage * ITEMS_PER_PAGE, filteredVitals.length)} of{' '}
              {filteredVitals.length}
              {isFilterActive && ` (filtered from ${vitals.length})`}
            </p>
            {totalPages > 1 && (
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                >
                  Next
                </Button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
