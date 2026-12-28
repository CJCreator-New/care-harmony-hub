import { useState } from 'react';
import { toast } from 'sonner';

import { Field } from '@/components/inventory/Field';
import { SaveProblem } from '@/components/inventory/SaveProblem';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { PhoneInput } from '@/components/ui/phone-input';
import { Textarea } from '@/components/ui/textarea';
import { useSave } from '@/hooks/useStock';
import type { Supplier } from '@/hooks/useSuppliers';

import { saveSupplier, type SupplierFields } from './orders';

const FIELDS = [
  'name',
  'contact_person',
  'email',
  'phone',
  'address',
  'payment_terms',
  'notes',
] as const satisfies readonly (keyof SupplierFields)[];

interface SupplierDialogProps {
  /** `null` is closed, `'new'` adds one, a supplier changes that one. */
  supplier: Supplier | 'new' | null;
  onClose: () => void;
}

export function SupplierDialog({ supplier, onClose }: SupplierDialogProps) {
  return (
    <Dialog open={!!supplier} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {supplier && (
          <SupplierForm supplier={supplier === 'new' ? null : supplier} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SupplierForm({ supplier, onClose }: { supplier: Supplier | null; onClose: () => void }) {
  const [text, setText] = useState(
    () =>
      Object.fromEntries(FIELDS.map((field) => [field, supplier?.[field] ?? ''])) as Record<
        (typeof FIELDS)[number],
        string
      >
  );
  const [isChecked, setIsChecked] = useState(false);
  const { run, isPending, problem } = useSave(saveSupplier);
  const set = (field: keyof typeof text) => (value: string) =>
    setText((previous) => ({ ...previous, [field]: value }));
  const nameProblem = isChecked && !text.name.trim() ? 'Enter the company name' : undefined;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsChecked(true);
    if (!text.name.trim()) return;
    const fields = {
      ...(Object.fromEntries(
        FIELDS.map((field) => [field, text[field].trim() || null])
      ) as SupplierFields),
      name: text.name.trim(),
    };
    if (!(await run(supplier?.id ?? null, fields))) return;
    toast.success(`${fields.name} saved`);
    onClose();
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{supplier ? 'Edit supplier' : 'Add supplier'}</DialogTitle>
        <DialogDescription>Only the company name is required.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="supplier-name"
          label="Company name *"
          error={nameProblem}
          className="sm:col-span-2"
        >
          <Input
            id="supplier-name"
            autoComplete="organization"
            value={text.name}
            onChange={(event) => set('name')(event.target.value)}
            aria-required
            aria-invalid={!!nameProblem}
            aria-describedby={nameProblem && 'supplier-name-error'}
          />
        </Field>
        <Field id="supplier-contact" label="Contact person">
          <Input
            id="supplier-contact"
            autoComplete="off"
            value={text.contact_person}
            onChange={(event) => set('contact_person')(event.target.value)}
          />
        </Field>
        <Field id="supplier-phone" label="Phone">
          <PhoneInput id="supplier-phone" value={text.phone} onChange={set('phone')} />
        </Field>
        <Field id="supplier-email" label="Email">
          <Input
            id="supplier-email"
            type="email"
            inputMode="email"
            autoComplete="off"
            value={text.email}
            onChange={(event) => set('email')(event.target.value)}
          />
        </Field>
        <Field id="supplier-terms" label="Payment terms">
          <Input
            id="supplier-terms"
            placeholder="30 days"
            value={text.payment_terms}
            onChange={(event) => set('payment_terms')(event.target.value)}
          />
        </Field>
        <Field id="supplier-address" label="Address" className="sm:col-span-2">
          <Textarea
            id="supplier-address"
            rows={2}
            value={text.address}
            onChange={(event) => set('address')(event.target.value)}
          />
        </Field>
      </div>
      <SaveProblem problem={problem} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={isPending}>
          {supplier ? 'Save changes' : 'Add supplier'}
        </Button>
      </DialogFooter>
    </form>
  );
}
