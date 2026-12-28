/**
 * ItemizedReceiptModal.tsx
 * Official Tax Invoice & Payment Receipt Modal
 *
 * Displays formatted legal hospital receipt with:
 * - Hospital header & GSTIN
 * - Patient details (MRN, Name)
 * - Itemized charges (Tariff, Qty, Line Total)
 * - GST Breakdown (CGST 2.5% + SGST 2.5%)
 * - Tender / Payment breakdown with Transaction IDs
 * - Printable / Downloadable receipt format
 */

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { MoneyLines } from '@/components/billing/MoneySummary';
import { Printer } from 'lucide-react';
import { Invoice, Payment } from '@/hooks/useBilling';
import { formatCurrency } from '@/lib/format';
import { format } from 'date-fns';

interface ItemizedReceiptModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice: Invoice | null;
  latestPayments?: Payment[];
}

export function ItemizedReceiptModal({
  open,
  onOpenChange,
  invoice,
  latestPayments,
}: ItemizedReceiptModalProps) {
  if (!invoice) return null;

  const handlePrint = () => {
    window.print();
  };

  const balance = Math.max(0, invoice.total - invoice.paid_amount);
  const isFullySettled = balance <= 0 || invoice.status === 'paid';

  const subtotal = invoice.subtotal || invoice.total / 1.05;
  const totalTax = invoice.tax || invoice.total - subtotal;
  const cgst = totalTax / 2;
  const sgst = totalTax / 2;

  const paymentsToDisplay =
    latestPayments && latestPayments.length > 0 ? latestPayments : invoice.payments || [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl print:static print:m-0 print:block print:max-h-none print:max-w-none print:overflow-visible print:border-0 print:p-0 print:shadow-none">
        {/* On paper: only this dialog, without its buttons, in black on white in either theme. */}
        <style media="print">{`
          body > *:not([role="dialog"]) { display: none !important; }
          body > [role="dialog"], body > [role="dialog"] * {
            color: #000 !important; background: #fff !important; border-color: #999 !important;
          }
          body > [role="dialog"] > button { display: none !important; }
        `}</style>
        <DialogHeader className="print:hidden">
          <DialogTitle>Tax invoice and receipt</DialogTitle>
          <DialogDescription>
            {isFullySettled ? 'Paid in full.' : `${formatCurrency(balance)} is still due.`}
          </DialogDescription>
        </DialogHeader>

        <article
          aria-label={`Receipt for invoice ${invoice.invoice_number}`}
          className="space-y-5 rounded-xl border p-4 text-sm sm:p-6 print:rounded-none print:border-0 print:p-0"
        >
          <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3 border-b pb-4">
            <div className="min-w-0">
              <h3 className="text-lg font-semibold">CareSync Harmony Hub</h3>
              <p>Multi-Specialty Hospital & Research Institute</p>
              <p className="text-muted-foreground">
                GSTIN: 29AAAAA0000A1Z5 | Reg: HIMS-KA-2026-081
              </p>
              <p className="text-muted-foreground">
                Main Campus, Bengaluru, KA 560001 | Tel: +91 (80) 4123-4567
              </p>
            </div>
            <div>
              <p className="font-semibold">
                {isFullySettled ? 'Original tax receipt (paid)' : 'Partial tax invoice'}
              </p>
              <p className="identifier break-all">{invoice.invoice_number}</p>
              <p className="text-muted-foreground">
                {format(new Date(invoice.created_at || Date.now()), 'd MMM yyyy, HH:mm')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap justify-between gap-x-8 gap-y-3">
            <div className="min-w-0">
              <p className="text-muted-foreground">Billed to</p>
              <p className="break-words font-semibold">
                {invoice.patient?.first_name} {invoice.patient?.last_name}
              </p>
              <p>
                MRN <span className="identifier">{invoice.patient?.mrn}</span>
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Status</p>
              <p className="font-semibold capitalize">{invoice.status}</p>
              {invoice.due_date && <p>Due {format(new Date(invoice.due_date), 'd MMM yyyy')}</p>}
            </div>
          </div>

          <section aria-labelledby="receipt-charges" className="space-y-2">
            <h4 id="receipt-charges" className="font-semibold">
              Charges
            </h4>
            <ul className="divide-y border-y">
              {invoice.items && invoice.items.length > 0 ? (
                invoice.items.map((item, idx) => (
                  <li
                    key={item.id || idx}
                    className="flex flex-wrap justify-between gap-x-4 py-2 print:break-inside-avoid"
                  >
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="break-words font-medium">{item.description}</p>
                      <p className="tabular-nums text-muted-foreground">
                        <span className="capitalize">{item.item_type || 'service'}</span>,{' '}
                        {item.quantity} × {formatCurrency(item.unit_price)}
                      </p>
                    </div>
                    <p className="ml-auto font-medium tabular-nums">
                      {formatCurrency(item.total || item.quantity * item.unit_price)}
                    </p>
                  </li>
                ))
              ) : (
                <li className="flex flex-wrap justify-between gap-x-4 py-2">
                  <p className="font-medium">Clinical Care Services / Comprehensive Encounter</p>
                  <p className="ml-auto font-medium tabular-nums">
                    {formatCurrency(invoice.total)}
                  </p>
                </li>
              )}
            </ul>
          </section>

          <div className="ml-auto max-w-sm space-y-3 print:break-inside-avoid">
            <MoneyLines
              lines={[
                { label: 'Subtotal', value: subtotal },
                ...(invoice.discount > 0
                  ? [{ label: 'Concession or discount', value: -invoice.discount }]
                  : []),
                { label: 'CGST (2.5%)', value: cgst },
                { label: 'SGST (2.5%)', value: sgst },
                { label: 'Grand total', value: invoice.total, isTotal: true },
              ]}
            />
            <MoneyLines
              lines={[
                { label: 'Paid', value: invoice.paid_amount },
                { label: 'Balance due', value: balance, isTotal: true },
              ]}
            />
          </div>

          {paymentsToDisplay.length > 0 && (
            <section
              aria-labelledby="receipt-payments"
              className="space-y-2 print:break-inside-avoid"
            >
              <h4 id="receipt-payments" className="font-semibold">
                Payments received
              </h4>
              <ul className="divide-y border-y">
                {paymentsToDisplay.map((p, idx) => (
                  <li key={p.id || idx} className="flex flex-wrap justify-between gap-x-4 py-2">
                    <div className="min-w-0">
                      <p className="font-medium capitalize">{p.payment_method.replace('_', ' ')}</p>
                      <p className="text-muted-foreground">
                        {p.created_at
                          ? format(new Date(p.created_at), 'd MMM yyyy, HH:mm')
                          : 'Recent'}
                        {p.reference_number && (
                          <>
                            , ref.{' '}
                            <span className="identifier break-all">{p.reference_number}</span>
                          </>
                        )}
                      </p>
                    </div>
                    <p className="ml-auto font-medium tabular-nums">{formatCurrency(p.amount)}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-6 border-t pt-4 print:break-inside-avoid">
            <div className="min-w-0 flex-1 basis-60 text-muted-foreground">
              <p>This is a computer-generated official tax invoice and electronic receipt.</p>
              <p className="break-words">
                For questions or TPA reimbursement queries, contact billing@caresync.org.
              </p>
            </div>
            <div>
              <div className="mb-1 h-8 w-44 border-b border-dashed border-border-strong" />
              <p>Authorized cashier or finance</p>
            </div>
          </div>
        </article>

        <DialogFooter className="print:hidden">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button onClick={handlePrint}>
            <Printer />
            Print or save as PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
