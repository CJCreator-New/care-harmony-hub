import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { DialogFooter } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Plus, X } from 'lucide-react';
import {
  MedicationReconciliation,
  HomeMedication,
  DiscontinuedMedication,
  NewMedication,
} from '@/types/nursing';

const VERIFICATIONS = [
  { field: 'patient_verified', label: 'Patient verified' },
  { field: 'pharmacy_verified', label: 'Pharmacy verified' },
  { field: 'physician_reviewed', label: 'Physician reviewed' },
] as const;

interface MedicationReconciliationCardProps {
  patientId: string;
  appointmentId?: string;
  onSave: (reconciliation: Partial<MedicationReconciliation>) => void;
  existingReconciliation?: MedicationReconciliation;
}

export const MedicationReconciliationCard: React.FC<MedicationReconciliationCardProps> = ({
  patientId,
  appointmentId,
  onSave,
  existingReconciliation,
}) => {
  const [reconciliation, setReconciliation] = useState<Partial<MedicationReconciliation>>(
    existingReconciliation || {
      patient_id: patientId,
      appointment_id: appointmentId,
      home_medications: [],
      discontinued_medications: [],
      new_medications: [],
      patient_verified: false,
      pharmacy_verified: false,
      physician_reviewed: false,
      discrepancies_found: false,
    }
  );

  const [newHomeMed, setNewHomeMed] = useState<Partial<HomeMedication>>({
    name: '',
    dosage: '',
    frequency: '',
    route: '',
    still_taking: true,
  });

  const addHomeMedication = () => {
    if (newHomeMed.name && newHomeMed.dosage) {
      setReconciliation((prev) => ({
        ...prev,
        home_medications: [...(prev.home_medications || []), newHomeMed as HomeMedication],
      }));
      setNewHomeMed({ name: '', dosage: '', frequency: '', route: '', still_taking: true });
    }
  };

  const removeHomeMedication = (index: number) => {
    setReconciliation((prev) => ({
      ...prev,
      home_medications: prev.home_medications?.filter((_, i) => i !== index),
    }));
  };

  const discontinueMedication = (med: HomeMedication, reason: string) => {
    const discontinued: DiscontinuedMedication = {
      name: med.name,
      dosage: med.dosage,
      reason_discontinued: reason,
      discontinued_date: new Date().toISOString().split('T')[0],
      discontinued_by: 'Current User', // Should be actual user
    };

    setReconciliation((prev) => ({
      ...prev,
      discontinued_medications: [...(prev.discontinued_medications || []), discontinued],
      home_medications: prev.home_medications?.filter((m) => m !== med),
    }));
  };

  const handleVerificationChange = (
    field: 'patient_verified' | 'pharmacy_verified' | 'physician_reviewed'
  ) => {
    setReconciliation((prev) => ({
      ...prev,
      [field]: !prev[field],
    }));
  };

  const handleSave = () => {
    onSave({
      ...reconciliation,
      completed_at: new Date().toISOString(),
    });
  };

  const isComplete =
    reconciliation.patient_verified &&
    reconciliation.pharmacy_verified &&
    reconciliation.physician_reviewed;

  const home = reconciliation.home_medications ?? [];
  const discontinued = reconciliation.discontinued_medications ?? [];
  const added = reconciliation.new_medications ?? [];
  const empty = (text: string) => <p className="py-6 text-sm text-muted-foreground">{text}</p>;

  return (
    <div className="min-w-0 space-y-6">
      <Tabs defaultValue="home">
        <TabsList>
          <TabsTrigger value="home">Home ({home.length})</TabsTrigger>
          <TabsTrigger value="discontinued">Discontinued ({discontinued.length})</TabsTrigger>
          <TabsTrigger value="new">New ({added.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="home" className="space-y-4">
          {home.length === 0 ? (
            empty('No home medications recorded.')
          ) : (
            <ul className="divide-y rounded-xl border">
              {home.map((med, index) => (
                <li
                  key={`${med.name}-${med.dosage}-${med.frequency ?? 'unknown'}`}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 pl-4 pr-2"
                >
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold">
                      {med.name} <span className="identifier">{med.dosage}</span>
                    </p>
                    <p className="break-words text-sm text-muted-foreground">
                      {[
                        med.frequency,
                        med.route,
                        med.prescriber && `prescribed by ${med.prescriber}`,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                    {!med.still_taking && (
                      <p className="text-sm font-medium text-destructive">Not currently taking</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={`Discontinue ${med.name}`}
                      onClick={() => discontinueMedication(med, 'Patient request')}
                    >
                      Discontinue
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => removeHomeMedication(index)}
                      aria-label={`Remove ${med.name}`}
                    >
                      <X />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Add a home medication</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="home-med-name">Medication</Label>
                <Input
                  id="home-med-name"
                  value={newHomeMed.name}
                  onChange={(e) => setNewHomeMed((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Lisinopril"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="home-med-dosage">Dosage</Label>
                <Input
                  id="home-med-dosage"
                  value={newHomeMed.dosage}
                  onChange={(e) => setNewHomeMed((prev) => ({ ...prev, dosage: e.target.value }))}
                  placeholder="10 mg"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="home-med-frequency">Frequency</Label>
                <Input
                  id="home-med-frequency"
                  value={newHomeMed.frequency}
                  onChange={(e) =>
                    setNewHomeMed((prev) => ({ ...prev, frequency: e.target.value }))
                  }
                  placeholder="Once daily"
                />
              </div>
            </div>
            <Button
              variant="outline"
              className="mt-3"
              onClick={addHomeMedication}
              disabled={!newHomeMed.name || !newHomeMed.dosage}
            >
              <Plus aria-hidden="true" />
              Add medication
            </Button>
          </fieldset>
        </TabsContent>

        <TabsContent value="discontinued">
          {discontinued.length === 0 ? (
            empty('No discontinued medications.')
          ) : (
            <ul className="divide-y rounded-xl border">
              {discontinued.map((med) => (
                <li
                  key={`${med.name}-${med.dosage}-${med.discontinued_date}`}
                  className="px-4 py-3 text-sm"
                >
                  <p className="break-words font-semibold">
                    {med.name} <span className="identifier">{med.dosage}</span>
                  </p>
                  <p className="text-muted-foreground">
                    Discontinued {med.discontinued_date} by {med.discontinued_by}. Reason:{' '}
                    {med.reason_discontinued}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="new">
          {added.length === 0 ? (
            empty('No new medications prescribed.')
          ) : (
            <ul className="divide-y rounded-xl border">
              {added.map((med) => (
                <li
                  key={`${med.name}-${med.dosage}-${med.start_date}`}
                  className="px-4 py-3 text-sm"
                >
                  <p className="break-words font-semibold">
                    {med.name} <span className="identifier">{med.dosage}</span>
                  </p>
                  <p className="text-muted-foreground">
                    {med.frequency}, starts {med.start_date}. Indication: {med.indication}.
                    Prescribed by {med.prescriber}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      </Tabs>

      <fieldset>
        <legend className="mb-1 text-sm font-semibold">Verification</legend>
        <div className="grid gap-x-4 sm:grid-cols-3">
          {VERIFICATIONS.map(({ field, label }) => (
            <label
              key={field}
              htmlFor={field}
              className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"
            >
              <Checkbox
                id={field}
                checked={reconciliation[field]}
                onCheckedChange={() => handleVerificationChange(field)}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-4">
        <label
          htmlFor="discrepancies_found"
          className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium"
        >
          <Checkbox
            id="discrepancies_found"
            checked={reconciliation.discrepancies_found}
            onCheckedChange={(checked) =>
              setReconciliation((prev) => ({ ...prev, discrepancies_found: checked as boolean }))
            }
          />
          Discrepancies found
        </label>

        {reconciliation.discrepancies_found && (
          <>
            <div className="space-y-2">
              <Label htmlFor="discrepancy_details">Discrepancy details</Label>
              <Textarea
                id="discrepancy_details"
                value={reconciliation.discrepancy_details || ''}
                onChange={(e) =>
                  setReconciliation((prev) => ({ ...prev, discrepancy_details: e.target.value }))
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="resolution_notes">How it was resolved</Label>
              <Textarea
                id="resolution_notes"
                value={reconciliation.resolution_notes || ''}
                onChange={(e) =>
                  setReconciliation((prev) => ({ ...prev, resolution_notes: e.target.value }))
                }
              />
            </div>
          </>
        )}
      </div>

      <DialogFooter className="sm:items-center">
        {!isComplete && (
          <p className="text-sm text-muted-foreground">Complete all three verifications to save.</p>
        )}
        <Button onClick={handleSave} disabled={!isComplete}>
          Save reconciliation
        </Button>
      </DialogFooter>
    </div>
  );
};
