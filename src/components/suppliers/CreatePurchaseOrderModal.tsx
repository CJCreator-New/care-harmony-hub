import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';

import { Field } from '@/components/inventory/Field';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useSuppliers, useCreatePurchaseOrder } from '@/hooks/useSuppliers';
import { formatCurrency } from '@/lib/currency';
import { useMedications } from '@/lib/hooks/pharmacy';

interface OrderItem {
  medication_id: string | null;
  item_name: string;
  quantity: number;
  unit_price: number;
  total: number;
}

interface CreatePurchaseOrderModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreatePurchaseOrderModal({ open, onOpenChange }: CreatePurchaseOrderModalProps) {
  const [supplierId, setSupplierId] = useState('');
  const [notes, setNotes] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [items, setItems] = useState<OrderItem[]>([
    { medication_id: null, item_name: '', quantity: 1, unit_price: 0, total: 0 },
  ]);

  const [itemsError, setItemsError] = useState<string>();

  const { data: suppliers, isError: suppliersError } = useSuppliers();
  const { data: medications } = useMedications();
  const createOrder = useCreatePurchaseOrder();

  const updateItem = (index: number, field: keyof OrderItem, value: string | number | null) => {
    const updated = [...items];
    updated[index] = { ...updated[index], [field]: value };

    // Recalculate total
    if (field === 'quantity' || field === 'unit_price') {
      updated[index].total = updated[index].quantity * updated[index].unit_price;
    }

    // If selecting medication, auto-fill name and price
    if (field === 'medication_id' && value) {
      const med = medications?.find((m) => m.id === value);
      if (med) {
        updated[index].item_name = med.name;
        updated[index].unit_price = med.unit_price || 0;
        updated[index].total = updated[index].quantity * updated[index].unit_price;
      }
    }

    setItems(updated);
  };

  const addItem = () => {
    setItems([
      ...items,
      { medication_id: null, item_name: '', quantity: 1, unit_price: 0, total: 0 },
    ]);
  };

  const removeItem = (index: number) => {
    if (items.length > 1) {
      setItems(items.filter((_, i) => i !== index));
    }
  };

  const totalAmount = items.reduce((sum, item) => sum + item.total, 0);

  const handleSubmit = () => {
    if (!supplierId) return;
    if (items.every((i) => !i.item_name)) {
      setItemsError('Choose a medication or type an item name');
      return;
    }
    setItemsError(undefined);

    createOrder.mutate(
      {
        supplier_id: supplierId,
        items: items.filter((i) => i.item_name),
        notes,
        expected_delivery_date: expectedDate || undefined,
      },
      {
        onSuccess: () => {
          onOpenChange(false);
          setSupplierId('');
          setNotes('');
          setExpectedDate('');
          setItems([{ medication_id: null, item_name: '', quantity: 1, unit_price: 0, total: 0 }]);
        },
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Create purchase order</DialogTitle>
          <DialogDescription>
            The order starts as pending until you mark it ordered.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="po-supplier"
              label="Supplier *"
              error={
                suppliersError
                  ? 'Suppliers could not be loaded. Close this and try again.'
                  : undefined
              }
            >
              <Combobox
                id="po-supplier"
                value={supplierId}
                onValueChange={setSupplierId}
                options={(suppliers ?? []).map((supplier) => ({
                  value: supplier.id,
                  label: supplier.name,
                  detail: supplier.contact_person ?? undefined,
                }))}
                placeholder="Choose a supplier"
                searchPlaceholder="Supplier name"
                aria-required
                aria-invalid={suppliersError}
                aria-describedby={suppliersError ? 'po-supplier-error' : undefined}
              />
            </Field>
            <Field id="po-expected" label="Expected delivery">
              <Input
                id="po-expected"
                type="date"
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
              />
            </Field>
          </div>

          <fieldset aria-describedby={itemsError ? 'po-items-error' : undefined}>
            <legend className="mb-2 text-base font-semibold">Items</legend>
            <ul className="divide-y rounded-lg border">
              {items.map((item, index) => (
                <li key={index} className="space-y-3 p-4">
                  <div className="flex items-end gap-2">
                    <Field
                      id={`po-item-${index}`}
                      label={`Medication, item ${index + 1}`}
                      className="flex-1"
                    >
                      <Combobox
                        id={`po-item-${index}`}
                        value={item.medication_id || ''}
                        onValueChange={(v) => updateItem(index, 'medication_id', v || null)}
                        options={(medications ?? []).map((med) => ({
                          value: med.id,
                          label: med.name,
                          detail: med.strength ?? undefined,
                        }))}
                        placeholder="Choose a medication"
                        searchPlaceholder="Medication name"
                      />
                    </Field>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeItem(index)}
                      disabled={items.length === 1}
                      aria-label={`Remove item ${index + 1}`}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                  {!item.medication_id && (
                    <Field id={`po-name-${index}`} label="Or type another item">
                      <Input
                        id={`po-name-${index}`}
                        value={item.item_name}
                        onChange={(e) => {
                          updateItem(index, 'item_name', e.target.value);
                          setItemsError(undefined);
                        }}
                      />
                    </Field>
                  )}
                  <div className="grid grid-cols-2 items-end gap-4 sm:grid-cols-3">
                    <Field id={`po-quantity-${index}`} label="Quantity">
                      <Input
                        id={`po-quantity-${index}`}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={item.quantity}
                        onChange={(e) =>
                          updateItem(index, 'quantity', parseInt(e.target.value) || 1)
                        }
                      />
                    </Field>
                    <Field id={`po-price-${index}`} label="Unit price (₹)">
                      <Input
                        id={`po-price-${index}`}
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min={0}
                        value={item.unit_price}
                        onChange={(e) =>
                          updateItem(index, 'unit_price', parseFloat(e.target.value) || 0)
                        }
                      />
                    </Field>
                    <p className="col-span-2 text-sm sm:col-span-1 sm:pb-2 sm:text-right">
                      Item total{' '}
                      <span className="font-medium tabular-nums">{formatCurrency(item.total)}</span>
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            {itemsError && (
              <p id="po-items-error" role="alert" className="mt-2 text-sm text-destructive">
                {itemsError}
              </p>
            )}
            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={addItem}>
              <Plus aria-hidden="true" />
              Add item
            </Button>
          </fieldset>

          <Field id="po-notes" label="Notes">
            <Textarea
              id="po-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
            />
          </Field>
        </div>

        <p className="text-base font-semibold" aria-live="polite">
          Total <span className="tabular-nums">{formatCurrency(totalAmount)}</span>
        </p>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={!supplierId} loading={createOrder.isPending}>
            Create order
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
