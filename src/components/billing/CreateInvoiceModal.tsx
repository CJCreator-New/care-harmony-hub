import { useState, useEffect } from 'react';
import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Form,
  FormControl,
  FormField as RHFFormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Plus, Trash2 } from 'lucide-react';
import { DataError } from '@/components/common/DataStatus';
import { MoneyLines } from '@/components/billing/MoneySummary';
import { PatientCombobox } from '@/components/patients/PatientCombobox';
import { usePatients } from '@/lib/hooks/patients';
import { useCreateInvoice } from '@/hooks/useBilling';
import { useUnbilledCharges } from '@/hooks/useUnbilledCharges';
import { toast } from 'sonner';
import { formatCurrency } from '@/lib/format';
import { FormField } from '@/components/common/FormField';

// ── Zod schema ────────────────────────────────────────────────────────────────

const invoiceItemSchema = z.object({
  id: z.string(),
  description: z.string().min(1, 'Description is required'),
  quantity: z.coerce.number().int().min(1, 'Minimum 1'),
  unit_price: z.coerce.number().min(0.01, 'Price must be greater than 0'),
  item_type: z.string().min(1),
});

const invoiceSchema = z.object({
  patientId: z.string().min(1, 'Patient is required'),
  dueDate: z.string().optional(),
  notes: z.string().optional(),
  discountPercent: z.coerce.number().min(0).max(100).default(0),
  items: z.array(invoiceItemSchema).min(1),
});

type InvoiceFormData = z.infer<typeof invoiceSchema>;

// ── Helpers ───────────────────────────────────────────────────────────────────

function createInvoiceItem() {
  return {
    id:
      globalThis.crypto?.randomUUID?.() ??
      `item-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    description: '',
    quantity: 1,
    unit_price: 0 as number,
    item_type: 'service',
  };
}

// ── Component ─────────────────────────────────────────────────────────────────

interface CreateInvoiceModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreateInvoiceModal({ open, onOpenChange }: CreateInvoiceModalProps) {
  const patients = usePatients();
  const createInvoice = useCreateInvoice();

  const form = useForm<z.input<typeof invoiceSchema>, unknown, InvoiceFormData>({
    resolver: zodResolver(invoiceSchema),
    defaultValues: {
      patientId: '',
      dueDate: '',
      notes: '',
      discountPercent: 0,
      items: [createInvoiceItem()],
    },
  });

  const { fields, append, remove, replace } = useFieldArray({
    control: form.control,
    name: 'items',
  });

  const watchedPatientId = form.watch('patientId');
  const {
    data: unbilledCharges,
    isLoading: unbilledLoading,
    isError: unbilledError,
    refetch: refetchUnbilled,
  } = useUnbilledCharges(watchedPatientId || undefined);
  const [selectedUnbilledIds, setSelectedUnbilledIds] = useState<string[]>([]);

  // Automatically select all unbilled charges when new unbilled charges load
  useEffect(() => {
    if (unbilledCharges && unbilledCharges.length > 0) {
      setSelectedUnbilledIds(unbilledCharges.map((c) => c.id));
    } else {
      setSelectedUnbilledIds([]);
    }
  }, [unbilledCharges, watchedPatientId]);

  // Live totals computed from watched form values
  const watchedItems = form.watch('items');
  const watchedDiscount = form.watch('discountPercent');
  const subtotal = watchedItems.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unit_price) || 0),
    0
  );
  const TAX_RATE = 0.05; // 5% GST
  const discountAmount = subtotal * ((Number(watchedDiscount) || 0) / 100);
  const taxAmount = (subtotal - discountAmount) * TAX_RATE;
  const total = subtotal - discountAmount + taxAmount;

  const handleOpenChange = (value: boolean) => {
    if (!value) {
      form.reset();
      setSelectedUnbilledIds([]);
    }
    onOpenChange(value);
  };

  const handleToggleUnbilledItem = (id: string) => {
    setSelectedUnbilledIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleImportUnbilledCharges = () => {
    if (!unbilledCharges || unbilledCharges.length === 0) return;

    const itemsToImport = unbilledCharges.filter((c) => selectedUnbilledIds.includes(c.id));
    if (itemsToImport.length === 0) {
      toast.warning('Tick at least one charge to add.');
      return;
    }

    const newFormItems = itemsToImport.map((item) => ({
      id:
        globalThis.crypto?.randomUUID?.() ??
        `item-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      description: item.description,
      quantity: item.quantity,
      unit_price: item.unitPrice,
      item_type:
        item.sourceType === 'lab'
          ? 'lab'
          : item.sourceType === 'medication'
            ? 'medication'
            : item.sourceType === 'bed'
              ? 'procedure'
              : 'service',
    }));

    // If existing items list contains only one empty item, replace it
    if (fields.length === 1 && !fields[0].description && fields[0].unit_price === 0) {
      replace(newFormItems);
    } else {
      newFormItems.forEach((item) => append(item));
    }

    toast.success(
      `Added ${itemsToImport.length} ${itemsToImport.length === 1 ? 'charge' : 'charges'}`
    );
  };

  const onSubmit = (data: InvoiceFormData) => {
    createInvoice.mutate(
      {
        patientId: data.patientId,
        items: data.items.map((item) => ({
          description: item.description,
          quantity: item.quantity,
          unit_price: item.unit_price,
          item_type: item.item_type,
        })),
        notes: data.notes || undefined,
        dueDate: data.dueDate || undefined,
      },
      {
        onSuccess: () => {
          form.reset();
          setSelectedUnbilledIds([]);
          onOpenChange(false);
          toast.success('Invoice created');
        },
        onError: (err) => {
          toast.error('Invoice not created', { description: err.message });
        },
      }
    );
  };

  const renderUnbilledCharges = () => {
    if (!watchedPatientId) return null;
    if (unbilledError)
      return <DataError resource="unbilled charges" onRetry={() => void refetchUnbilled()} />;
    if (unbilledLoading)
      return (
        <div role="status" aria-label="Looking for unbilled charges" className="space-y-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-12" />
        </div>
      );
    if (!unbilledCharges || unbilledCharges.length === 0)
      return (
        <p className="text-sm text-muted-foreground">
          No unbilled charges found. Add the items by hand.
        </p>
      );
    return (
      <section aria-labelledby="unbilled-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="unbilled-heading" className="text-sm font-medium">
            Unbilled charges ({unbilledCharges.length})
          </h3>
          <Button type="button" size="sm" variant="outline" onClick={handleImportUnbilledCharges}>
            Add {selectedUnbilledIds.length} to the invoice
          </Button>
        </div>
        <ul className="max-h-60 divide-y overflow-y-auto rounded-xl border">
          {unbilledCharges.map((charge) => (
            <li key={charge.id}>
              <Label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 font-normal">
                <Checkbox
                  className="mt-0.5"
                  checked={selectedUnbilledIds.includes(charge.id)}
                  onCheckedChange={() => handleToggleUnbilledItem(charge.id)}
                />
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium">{charge.description}</span>
                  <span className="text-muted-foreground">
                    {charge.quantity} × {formatCurrency(charge.unitPrice)}, {charge.statusBadge}
                  </span>
                </span>
                <span className="tabular-nums">{formatCurrency(charge.total)}</span>
              </Label>
            </li>
          ))}
        </ul>
      </section>
    );
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Create an invoice</DialogTitle>
          <DialogDescription>
            Choose the patient, add what they are charged for, then check the total.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            <FormField control={form.control} name="patientId" label="Patient" required>
              {(field, controlProps) => (
                <PatientCombobox
                  {...controlProps}
                  patients={patients}
                  value={field.value}
                  onValueChange={field.onChange}
                />
              )}
            </FormField>

            {renderUnbilledCharges()}

            <section aria-labelledby="items-heading" className="space-y-3">
              <h3 id="items-heading" className="text-sm font-medium">
                Items
              </h3>
              <ol className="divide-y border-y">
                {fields.map((field, index) => (
                  <li key={field.id} className="space-y-3 py-4">
                    <div className="flex items-end gap-2">
                      <RHFFormField
                        control={form.control}
                        name={`items.${index}.description`}
                        render={({ field: f }) => (
                          <FormItem className="min-w-0 flex-1">
                            <FormLabel>
                              Description<span className="sr-only"> of item {index + 1}</span>
                            </FormLabel>
                            <FormControl>
                              <Input aria-required="true" autoComplete="off" {...f} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      {fields.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => remove(index)}
                          aria-label={`Remove item ${index + 1}`}
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-[minmax(0,1fr)_5rem_8rem_8rem]">
                      <RHFFormField
                        control={form.control}
                        name={`items.${index}.item_type`}
                        render={({ field: f }) => (
                          <FormItem>
                            <FormLabel>
                              Type<span className="sr-only"> of item {index + 1}</span>
                            </FormLabel>
                            <Select onValueChange={f.onChange} value={f.value}>
                              <FormControl>
                                <SelectTrigger>
                                  <SelectValue />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="service">Service</SelectItem>
                                <SelectItem value="medication">Medication</SelectItem>
                                <SelectItem value="lab">Lab test</SelectItem>
                                <SelectItem value="procedure">Procedure</SelectItem>
                                <SelectItem value="other">Other</SelectItem>
                              </SelectContent>
                            </Select>
                          </FormItem>
                        )}
                      />
                      <RHFFormField
                        control={form.control}
                        name={`items.${index}.quantity`}
                        render={({ field: f }) => (
                          <FormItem>
                            <FormLabel>
                              Quantity<span className="sr-only"> of item {index + 1}</span>
                            </FormLabel>
                            <FormControl>
                              <Input
                                type="number"
                                inputMode="numeric"
                                min="1"
                                className="tabular-nums"
                                {...f}
                                value={f.value == null ? '' : String(f.value)}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <RHFFormField
                        control={form.control}
                        name={`items.${index}.unit_price`}
                        render={({ field: f }) => (
                          <FormItem>
                            <FormLabel>
                              Unit price (₹)<span className="sr-only"> of item {index + 1}</span>
                            </FormLabel>
                            <FormControl>
                              <Input
                                type="number"
                                inputMode="decimal"
                                step="0.01"
                                min="0"
                                className="tabular-nums"
                                {...f}
                                value={f.value == null ? '' : String(f.value)}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <div className="space-y-2 text-right text-sm">
                        <p className="text-muted-foreground">Line total</p>
                        <p className="break-words pt-1 font-medium tabular-nums">
                          {formatCurrency(
                            (Number(watchedItems[index]?.quantity) || 0) *
                              (Number(watchedItems[index]?.unit_price) || 0)
                          )}
                        </p>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => append(createInvoiceItem())}
              >
                <Plus />
                Add an item
              </Button>
            </section>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="discountPercent" label="Discount (%)">
                {(field, controlProps) => (
                  <Input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max="100"
                    step="0.5"
                    className="tabular-nums"
                    {...field}
                    {...controlProps}
                    value={field.value == null ? '' : String(field.value)}
                  />
                )}
              </FormField>
              <FormField control={form.control} name="dueDate" label="Due date (optional)">
                {(field, controlProps) => <Input type="date" {...field} {...controlProps} />}
              </FormField>
            </div>
            <FormField control={form.control} name="notes" label="Notes (optional)">
              {(field, controlProps) => <Input autoComplete="off" {...field} {...controlProps} />}
            </FormField>

            <div aria-live="polite" className="rounded-xl bg-muted px-4 py-3">
              <MoneyLines
                lines={[
                  { label: 'Subtotal', value: subtotal },
                  ...(discountAmount > 0
                    ? [
                        {
                          label: `Discount (${Number(watchedDiscount) || 0}%)`,
                          value: -discountAmount,
                        },
                      ]
                    : []),
                  { label: 'GST (5%)', value: taxAmount },
                  { label: 'Total due', value: total, isTotal: true },
                ]}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={createInvoice.isPending}>
                Create invoice
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
