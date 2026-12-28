import { useState, useEffect } from 'react';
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
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { LabOrderSummary } from './LabOrderSummary';
import { toast } from 'sonner';

export interface SpecimenCollectionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: any;
  onCollect: (data: {
    orderId: string;
    specimenType: string;
    containerType: string;
    barcode: string;
    collectionSite: string;
    integrityVerified: boolean;
  }) => void;
  isLoading?: boolean;
}

export function SpecimenCollectionModal({
  open,
  onOpenChange,
  order,
  onCollect,
  isLoading = false,
}: SpecimenCollectionModalProps) {
  const [specimenType, setSpecimenType] = useState('Whole Blood (Venous)');
  const [containerType, setContainerType] = useState('Lavender (K2 EDTA)');
  const [barcode, setBarcode] = useState('');
  const [collectionSite, setCollectionSite] = useState('Left antecubital fossa');
  const [volumeVerified, setVolumeVerified] = useState(false);
  const [integrityVerified, setIntegrityVerified] = useState(false);

  // Auto-generate accession barcode when opened
  useEffect(() => {
    if (order?.id && open) {
      const generated = `ACC-${Date.now().toString(36).toUpperCase()}-${order.id.slice(0, 4).toUpperCase()}`;
      setBarcode(generated);

      // Auto-suggest container based on test name
      const name = (order.test_name || '').toLowerCase();
      if (name.includes('cbc') || name.includes('blood count') || name.includes('hgb')) {
        setContainerType('Lavender (K2 EDTA)');
        setSpecimenType('Whole Blood (Venous)');
      } else if (name.includes('coag') || name.includes('pt') || name.includes('inr')) {
        setContainerType('Light Blue (Sodium Citrate 3.2%)');
        setSpecimenType('Plasma');
      } else if (name.includes('urine')) {
        setContainerType('Sterile Specimen Cup');
        setSpecimenType('Clean Catch Urine');
      } else {
        setContainerType('Gold (SST Gel Separator)');
        setSpecimenType('Serum');
      }

      setVolumeVerified(false);
      setIntegrityVerified(false);
    }
  }, [order, open]);

  const canSubmit = volumeVerified && integrityVerified && barcode.trim().length >= 4;

  const handleSubmit = () => {
    if (!order?.id || !canSubmit) {
      toast.error(
        'Complete all specimen integrity and barcode checks before confirming collection.'
      );
      return;
    }

    onCollect({
      orderId: order.id,
      specimenType,
      containerType,
      barcode: barcode.trim(),
      collectionSite,
      integrityVerified: true,
    });
  };

  if (!order) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Collect sample</DialogTitle>
          <DialogDescription>
            Record the container, the barcode and the integrity checks before the sample goes to
            analysis.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <LabOrderSummary order={order} />

          <div className="space-y-2">
            <Label htmlFor="specimen-barcode">Accession or specimen barcode *</Label>
            <Input
              id="specimen-barcode"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={barcode.trim().length < 4}
              aria-describedby="specimen-barcode-hint"
              className="font-mono"
            />
            <p id="specimen-barcode-hint" className="text-xs text-muted-foreground">
              Generated for this order. Scan over it to use a pre-printed label. At least 4
              characters.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="specimen-type">Specimen type *</Label>
              <Select value={specimenType} onValueChange={setSpecimenType}>
                <SelectTrigger id="specimen-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Whole Blood (Venous)">Whole Blood (Venous)</SelectItem>
                  <SelectItem value="Serum">Serum</SelectItem>
                  <SelectItem value="Plasma">Plasma</SelectItem>
                  <SelectItem value="Clean Catch Urine">Clean Catch Urine</SelectItem>
                  <SelectItem value="24-hr Urine">24-hr Urine</SelectItem>
                  <SelectItem value="Nasopharyngeal Swab">Nasopharyngeal Swab</SelectItem>
                  <SelectItem value="Sputum">Sputum</SelectItem>
                  <SelectItem value="CSF">Cerebrospinal Fluid (CSF)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="container-type">Tube or container colour *</Label>
              <Select value={containerType} onValueChange={setContainerType}>
                <SelectTrigger id="container-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Lavender (K2 EDTA)">Lavender (K2 EDTA)</SelectItem>
                  <SelectItem value="Gold (SST Gel Separator)">Gold (SST Gel Separator)</SelectItem>
                  <SelectItem value="Light Blue (Sodium Citrate 3.2%)">
                    Light Blue (Sodium Citrate)
                  </SelectItem>
                  <SelectItem value="Green (Lithium Heparin)">Green (Lithium Heparin)</SelectItem>
                  <SelectItem value="Red (No additive / plain)">Red (No additive)</SelectItem>
                  <SelectItem value="Grey (Sodium Fluoride)">Grey (Sodium Fluoride)</SelectItem>
                  <SelectItem value="Sterile Specimen Cup">Sterile Specimen Cup</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="collection-site">Collection site on the body</Label>
            <Input
              id="collection-site"
              value={collectionSite}
              onChange={(e) => setCollectionSite(e.target.value)}
              placeholder="Left antecubital fossa, dorsal hand vein, central catheter"
            />
          </div>

          <fieldset className="space-y-3 border-t pt-4">
            <legend className="float-left mb-3 w-full text-sm font-semibold">
              Quality and integrity checks *
            </legend>
            <div className="flex clear-both items-start gap-3">
              <Checkbox
                id="volumeCheck"
                checked={volumeVerified}
                onCheckedChange={(checked) => setVolumeVerified(checked === true)}
                className="mt-0.5"
              />
              <Label htmlFor="volumeCheck" className="font-normal">
                Specimen volume meets minimum analytical filling threshold (No QNS)
              </Label>
            </div>
            <div className="flex items-start gap-3">
              <Checkbox
                id="integrityCheck"
                checked={integrityVerified}
                onCheckedChange={(checked) => setIntegrityVerified(checked === true)}
                className="mt-0.5"
              />
              <Label htmlFor="integrityCheck" className="font-normal">
                Visual inspection confirmed: No visible clotting, excessive hemolysis, or labeling
                discrepancy
              </Label>
            </div>
          </fieldset>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isLoading}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={!canSubmit} loading={isLoading}>
            Confirm collection
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
