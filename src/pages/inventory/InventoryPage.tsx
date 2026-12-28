import { useState } from 'react';
import { Package, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';

import { DataError } from '@/components/common/DataStatus';
import { Field } from '@/components/inventory/Field';
import { MedicationStockList } from '@/components/inventory/MedicationStockList';
import { ReorderSystemCard } from '@/components/inventory/ReorderSystemCard';
import { STOCK_FILTERS, type StockFilter } from '@/components/inventory/stock';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SkeletonTable } from '@/components/ui/skeleton';
import { usePermissions } from '@/hooks/usePermissions';
import {
  useMedications,
  useMedicationStats,
  useCreateMedication,
  useUpdateMedication,
  useMedicationsRealtime,
  Medication,
} from '@/lib/hooks/pharmacy';

export default function InventoryPage() {
  useMedicationsRealtime();
  const permissions = usePermissions();
  const canAddMedication = permissions.can('inventory:write');

  const [searchTerm, setSearchTerm] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [adjustModal, setAdjustModal] = useState<{ open: boolean; medication: Medication | null }>({
    open: false,
    medication: null,
  });

  const { data: medications, isLoading, isError, refetch } = useMedications();
  const { data: stats, isError: statsError } = useMedicationStats();

  const filteredMedications = medications?.filter((med) => {
    const matchesSearch =
      med.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      med.generic_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      med.category?.toLowerCase().includes(searchTerm.toLowerCase());

    return matchesSearch && STOCK_FILTERS[stockFilter](med);
  });

  const count = (filter: StockFilter) => medications?.filter(STOCK_FILTERS[filter]).length;

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Inventory"
          description={
            statsError
              ? 'Stock counts unavailable'
              : stats
                ? `${stats.outOfStock} out of stock, ${stats.lowStock} low, ${stats.expiringSoon} expiring within 30 days`
                : 'Counting stock'
          }
          actions={
            canAddMedication && (
              <Button onClick={() => setIsAddModalOpen(true)}>
                <Plus aria-hidden="true" />
                Add medication
              </Button>
            )
          }
        />

        <section aria-label="Medication stock" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              label="Stock to show"
              value={stockFilter}
              onValueChange={setStockFilter}
              options={[
                { value: 'all', label: 'All', count: count('all') },
                { value: 'low', label: 'Low', count: count('low') },
                { value: 'out', label: 'Out of stock', count: count('out') },
                { value: 'expiring', label: 'Expiring', count: count('expiring') },
              ]}
            />
            <div className="relative w-full min-w-0 sm:w-auto sm:max-w-md sm:flex-1 sm:basis-56">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Search medications"
                placeholder="Name, generic name or category"
                className="pl-9"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>

          {isError ? (
            <DataError resource="inventory" onRetry={() => refetch()} />
          ) : isLoading ? (
            <div role="status" aria-label="Loading inventory">
              <SkeletonTable rows={8} columns={6} />
            </div>
          ) : !filteredMedications?.length ? (
            <div className="surface">
              {medications?.length ? (
                <EmptyState
                  icon={Search}
                  title="No medications match"
                  description={`${medications.length} hidden by the search or filter.`}
                  action={
                    <Button
                      variant="outline"
                      onClick={() => {
                        setSearchTerm('');
                        setStockFilter('all');
                      }}
                    >
                      Clear filters
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={Package}
                  title="No medications yet"
                  description="Add your first medication to start tracking inventory."
                />
              )}
            </div>
          ) : (
            <MedicationStockList
              medications={filteredMedications}
              renderAction={(medication) => (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setAdjustModal({ open: true, medication })}
                  disabled={!canAddMedication}
                >
                  Adjust stock
                  <span className="sr-only">
                    {' '}
                    for {medication.name} {medication.strength}
                  </span>
                </Button>
              )}
            />
          )}
        </section>

        {/* Below a list of unknown length: shown once the list has its height. */}
        <div hidden={isLoading}>
          <ReorderSystemCard />
        </div>
      </div>

      <AddMedicationModal open={isAddModalOpen} onOpenChange={setIsAddModalOpen} />
      <AdjustStockModal
        open={adjustModal.open}
        onOpenChange={(open) => setAdjustModal({ open, medication: adjustModal.medication })}
        medication={adjustModal.medication}
      />
    </DashboardLayout>
  );
}

function AddMedicationModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [errors, setErrors] = useState<{ name?: string }>({});
  const [formData, setFormData] = useState({
    name: '',
    generic_name: '',
    category: '',
    form: '',
    strength: '',
    unit: 'units',
    current_stock: 0,
    minimum_stock: 10,
    expiry_date: '',
    batch_number: '',
    manufacturer: '',
    unit_price: 0,
  });

  const createMedication = useCreateMedication();

  const handleSubmit = () => {
    if (!formData.name.trim()) {
      setErrors({ name: 'Medication name is required' });
      toast.error('Medication name is required');
      return;
    }

    setErrors({});

    createMedication.mutate(
      {
        name: formData.name,
        generic_name: formData.generic_name || null,
        category: formData.category || null,
        form: formData.form || null,
        strength: formData.strength || null,
        unit: formData.unit,
        current_stock: formData.current_stock,
        minimum_stock: formData.minimum_stock,
        expiry_date: formData.expiry_date || null,
        batch_number: formData.batch_number || null,
        manufacturer: formData.manufacturer || null,
        unit_price: formData.unit_price || null,
        is_active: true,
      },
      {
        onSuccess: () => {
          setFormData({
            name: '',
            generic_name: '',
            category: '',
            form: '',
            strength: '',
            unit: 'units',
            current_stock: 0,
            minimum_stock: 10,
            expiry_date: '',
            batch_number: '',
            manufacturer: '',
            unit_price: 0,
          });
          onOpenChange(false);
        },
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add medication</DialogTitle>
          <DialogDescription>
            Only the name is required. The rest can be added later.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="med-name" label="Medication name *" error={errors.name}>
            <Input
              id="med-name"
              value={formData.name}
              onChange={(e) => {
                setFormData({ ...formData, name: e.target.value });
                if (errors.name) setErrors({});
              }}
              aria-required
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'med-name-error' : undefined}
            />
          </Field>
          <Field id="med-generic" label="Generic name">
            <Input
              id="med-generic"

              value={formData.generic_name}
              onChange={(e) => setFormData({ ...formData, generic_name: e.target.value })}
            />
          </Field>
          <Field id="med-category" label="Category">
            <Select
              value={formData.category}
              onValueChange={(value) => setFormData({ ...formData, category: value })}
            >
              <SelectTrigger id="med-category">
                <SelectValue placeholder="Choose a category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="antibiotic">Antibiotic</SelectItem>
                <SelectItem value="analgesic">Analgesic</SelectItem>
                <SelectItem value="antihypertensive">Antihypertensive</SelectItem>
                <SelectItem value="antidiabetic">Antidiabetic</SelectItem>
                <SelectItem value="antihistamine">Antihistamine</SelectItem>
                <SelectItem value="vitamin">Vitamin/Supplement</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field id="med-form" label="Form">
            <Select
              value={formData.form}
              onValueChange={(value) => setFormData({ ...formData, form: value })}
            >
              <SelectTrigger id="med-form">
                <SelectValue placeholder="Choose a form" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="tablet">Tablet</SelectItem>
                <SelectItem value="capsule">Capsule</SelectItem>
                <SelectItem value="syrup">Syrup</SelectItem>
                <SelectItem value="injection">Injection</SelectItem>
                <SelectItem value="cream">Cream/Ointment</SelectItem>
                <SelectItem value="drops">Drops</SelectItem>
                <SelectItem value="inhaler">Inhaler</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field id="med-strength" label="Strength">
            <Input
              id="med-strength"
              placeholder="e.g., 500mg"
              className="font-mono"
              value={formData.strength}
              onChange={(e) => setFormData({ ...formData, strength: e.target.value })}
            />
          </Field>
          <Field id="med-unit" label="Unit">
            <Select
              value={formData.unit}
              onValueChange={(value) => setFormData({ ...formData, unit: value })}
            >
              <SelectTrigger id="med-unit">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="units">Units</SelectItem>
                <SelectItem value="tablets">Tablets</SelectItem>
                <SelectItem value="capsules">Capsules</SelectItem>
                <SelectItem value="ml">Milliliters (ml)</SelectItem>
                <SelectItem value="bottles">Bottles</SelectItem>
                <SelectItem value="vials">Vials</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field id="med-stock" label="Initial stock">
            <Input
              id="med-stock"
              type="number"
              inputMode="numeric"
              min="0"
              value={formData.current_stock}
              onChange={(e) =>
                setFormData({ ...formData, current_stock: parseInt(e.target.value) || 0 })
              }
            />
          </Field>
          <Field id="med-minimum" label="Reorder when stock falls to">
            <Input
              id="med-minimum"
              type="number"
              inputMode="numeric"
              min="1"
              value={formData.minimum_stock}
              onChange={(e) =>
                setFormData({ ...formData, minimum_stock: parseInt(e.target.value) || 10 })
              }
            />
          </Field>
          <Field id="med-expiry" label="Expiry date">
            <Input
              id="med-expiry"
              type="date"
              value={formData.expiry_date}
              onChange={(e) => setFormData({ ...formData, expiry_date: e.target.value })}
            />
          </Field>
          <Field id="med-batch" label="Batch number">
            <Input
              id="med-batch"
              autoComplete="off"
              className="font-mono"
              value={formData.batch_number}
              onChange={(e) => setFormData({ ...formData, batch_number: e.target.value })}
            />
          </Field>
          <Field id="med-manufacturer" label="Manufacturer">
            <Input
              id="med-manufacturer"

              value={formData.manufacturer}
              onChange={(e) => setFormData({ ...formData, manufacturer: e.target.value })}
            />
          </Field>
          <Field id="med-price" label="Unit price (₹)">
            <Input
              id="med-price"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              value={formData.unit_price || ''}
              onChange={(e) =>
                setFormData({ ...formData, unit_price: parseFloat(e.target.value) || 0 })
              }
            />
          </Field>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} loading={createMedication.isPending}>
            Add medication
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AdjustStockModal({
  open,
  onOpenChange,
  medication,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  medication: Medication | null;
}) {
  const [adjustmentType, setAdjustmentType] = useState<'add' | 'remove' | 'set'>('add');
  const [quantity, setQuantity] = useState('');

  const updateMedication = useUpdateMedication();

  const handleSubmit = () => {
    if (!medication || !quantity) return;

    const qty = parseInt(quantity);
    if (isNaN(qty)) return;

    let newStock = medication.current_stock;
    if (adjustmentType === 'add') {
      newStock += qty;
    } else if (adjustmentType === 'remove') {
      newStock = Math.max(0, newStock - qty);
    } else {
      newStock = qty;
    }

    updateMedication.mutate(
      { id: medication.id, current_stock: newStock },
      {
        onSuccess: () => {
          setQuantity('');
          setAdjustmentType('add');
          onOpenChange(false);
        },
      }
    );
  };

  const typed = parseInt(quantity);
  const newLevel =
    !medication || isNaN(typed)
      ? null
      : adjustmentType === 'add'
        ? medication.current_stock + typed
        : adjustmentType === 'remove'
          ? Math.max(0, medication.current_stock - typed)
          : typed;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adjust stock</DialogTitle>
          <DialogDescription>
            {medication && (
              <>
                {medication.name} <span className="identifier">{medication.strength}</span>,{' '}
                {medication.current_stock} {medication.unit} in stock now
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        {medication && (
          <div className="space-y-4">
            <Field id="adjust-type" label="Adjustment">
              <Select
                value={adjustmentType}
                onValueChange={(value) => setAdjustmentType(value as 'add' | 'remove' | 'set')}
              >
                <SelectTrigger id="adjust-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="add">Add stock</SelectItem>
                  <SelectItem value="remove">Remove stock</SelectItem>
                  <SelectItem value="set">Set stock level</SelectItem>
                </SelectContent>
              </Select>
            </Field>

            <Field id="adjust-quantity" label="Quantity">
              <Input
                id="adjust-quantity"
                type="number"
                inputMode="numeric"
                min="0"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder={adjustmentType === 'set' ? 'New stock level' : 'Quantity to adjust'}
                aria-describedby="adjust-result"
              />
            </Field>

            <p id="adjust-result" role="status" className="text-sm">
              {newLevel !== null && (
                <>
                  Stock after this change:{' '}
                  <strong className="tabular-nums">
                    {newLevel} {medication.unit}
                  </strong>
                </>
              )}
            </p>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={!quantity} loading={updateMedication.isPending}>
            Update stock
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
