import { useId, useRef, useState } from 'react';
import { CircleAlert, OctagonAlert } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Textarea } from '@/components/ui/textarea';
import { fullName } from '@/components/patients/patientFormat';
import {
  doseProblem,
  useRecordDose,
  type Administration,
  type DoseOrder,
} from '@/hooks/useMedicationAdministration';
import { useNurseColleagues } from '@/hooks/useNurseColleagues';
import {
  areFiveRightsSatisfied,
  getPreconditionsForMedication,
  isHighAlertMedication,
  type FiveRightsChecklist,
} from '@/lib/clinical/medicationAdministrationRules';
import { cn } from '@/lib/utils';
import { allergiesAgainst } from '@/modules/order-safety';
import { DoseSummary } from './DoseSummary';
import { WristbandCheck } from './WristbandCheck';
import {
  administrationBlock,
  givenOnAnotherOrder,
  isSameLocalDay,
  MAX_HOURS_BACK,
  timeInLastHours,
} from './medicationDoseGuard';
import { doseNotes, PRN_OTHER, PRN_REASONS, ROUTES, routeOnOrder } from './doseEntry';
import { useKeptWhileClosing } from './useKeptWhileClosing';

const NO_RIGHTS: FiveRightsChecklist = {
  rightPatient: false,
  rightDrug: false,
  rightDose: false,
  rightRoute: false,
  rightTime: false,
};
/** Choice in the witness list for a person without a nurse account. */
const OTHER_WITNESS = 'other';

const at = (date: Date) => format(date, 'd MMM, HH:mm');

/** The one form for giving a dose, scheduled or as needed. */
export function MedicationAdministrationModal({
  order,
  administrations,
  onClose,
}: {
  order: DoseOrder | null;
  administrations: readonly Administration[];
  onClose: () => void;
}) {
  const shown = useKeptWhileClosing(order, !!order);
  const hasInput = useRef(false);

  return (
    <Dialog open={!!order} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-2xl"
        // A stray tap beside the form must not throw away the checks.
        onInteractOutside={(event) => hasInput.current && event.preventDefault()}
      >
        {shown && (
          <GiveDoseForm
            key={shown.itemId}
            order={shown}
            administrations={administrations}
            onInput={(typed) => {
              hasInput.current = typed;
            }}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function GiveDoseForm({
  order,
  administrations,
  onInput,
  onClose,
}: {
  order: DoseOrder;
  administrations: readonly Administration[];
  onInput: (typed: boolean) => void;
  onClose: () => void;
}) {
  const recordDose = useRecordDose();
  const colleagues = useNurseColleagues();
  const stillNeededId = useId();

  /** One id for each opening: trying again after a failure cannot record the dose twice. */
  const [doseId] = useState(() => crypto.randomUUID());
  const [rights, setRights] = useState(NO_RIGHTS);
  /** Null for a dose given now. Otherwise the clock time that the nurse typed, "08:10". */
  const [earlierTime, setEarlierTime] = useState<string | null>(null);
  const [witness, setWitness] = useState('');
  const [witnessTyped, setWitnessTyped] = useState('');
  const [witnessConfirmed, setWitnessConfirmed] = useState(false);
  const [allergyConfirmedBy, setAllergyConfirmedBy] = useState('');
  const [checkValue, setCheckValue] = useState('');
  const [isOverridden, setIsOverridden] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [prnReason, setPrnReason] = useState('');
  const [prnScore, setPrnScore] = useState('');
  const [route, setRoute] = useState(() => routeOnOrder(order));
  const [site, setSite] = useState('');
  const [remarks, setRemarks] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const { medicationName, patient } = order;
  const name = fullName(patient);
  // Looked at again here: an allergy can be written down after the medicine was prescribed.
  const clashes = allergiesAgainst(medicationName, patient.allergies).join(', ');
  const isHighAlert = isHighAlertMedication(medicationName);
  const rule = getPreconditionsForMedication(medicationName);

  const now = new Date();
  const isEarlier = earlierTime !== null;
  const givenAt = isEarlier ? timeInLastHours(earlierTime, now) : now;
  const givenClock = isEarlier && givenAt ? format(givenAt, 'HH:mm') : undefined;
  // Every rule about time looks at the moment the patient had the dose.
  const line = {
    ...order,
    prescriptionItemId: order.itemId,
    administrations,
    now: givenAt ?? now,
  };
  const { lastGivenAt, tooCloseTo } = administrationBlock(line);
  const otherOrderAt = givenOnAnotherOrder(line);

  // The list of nurses can be empty or unavailable. A typed name is the way that always works.
  const nurses = colleagues.data ?? [];
  const typesWitness = witness === OTHER_WITNESS || (!colleagues.isLoading && nurses.length === 0);
  const witnessName = typesWitness
    ? witnessTyped.trim()
    : (nurses.find((nurse) => nurse.id === witness)?.name ?? '');

  const measured = checkValue.trim() === '' ? NaN : Number(checkValue);
  const isMissing = !!rule && !Number.isFinite(measured);
  const isBreached = !!rule && rule.minAllowed !== undefined && measured < rule.minAllowed;
  const hasOverride = isOverridden && overrideReason.trim().length >= 5;

  const rightsLeft = Object.values(rights).filter((ticked) => !ticked).length;
  // A disabled button always says what it is waiting for.
  const stillNeeded = [
    !givenAt && 'the time it was given',
    !rights.rightPatient && 'the wristband code',
    clashes && allergyConfirmedBy.trim().length < 3 && 'who confirmed it despite the allergy',
    isHighAlert && witnessName.length < 3 && 'the witness name',
    isHighAlert && !witnessConfirmed && 'the witness confirmation',
    order.asNeeded && !prnReason && 'why the dose is needed',
    order.asNeeded && !prnScore.trim() && 'the symptom score',
    prnReason === PRN_OTHER && !remarks.trim() && 'the reason, in the remarks',
    isMissing && rule?.parameterName,
    isBreached && !hasOverride && "the doctor's override and the reason",
    !route && 'the route',
    rightsLeft - (rights.rightPatient ? 0 : 1) > 0 &&
      `${rightsLeft - (rights.rightPatient ? 0 : 1)} of the 5 Rights`,
  ].filter(Boolean);
  const canSave = areFiveRightsSatisfied(rights) && stillNeeded.length === 0 && !tooCloseTo;

  const typed =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setProblem(null);
      onInput(true);
    };

  /** What was checked for one time says nothing about another. */
  const changeTime = (clock: string | null) => {
    typed(setEarlierTime)(clock);
    setRights((current) => ({ ...current, rightTime: false }));
    setWitnessConfirmed(false);
  };

  const save = async () => {
    if (!canSave || !givenAt) return;
    setProblem(null);
    try {
      await recordDose.mutateAsync({
        id: doseId,
        order,
        status: 'given',
        givenAt: isEarlier ? givenAt : undefined,
        route,
        witnessId: isHighAlert && !typesWitness ? witness : null,
        notes: doseNotes({
          allergy: clashes ? { to: clashes, confirmedBy: allergyConfirmedBy } : undefined,
          prn: order.asNeeded ? { reason: prnReason, score: prnScore } : undefined,
          site,
          check: rule
            ? {
                name: rule.parameterName,
                value: measured,
                unit: rule.unit,
                override: isBreached ? overrideReason : undefined,
              }
            : undefined,
          witness: isHighAlert ? witnessName : undefined,
          givenAt: givenClock,
          remarks,
        }),
      });
    } catch (error) {
      setProblem(doseProblem(error));
      return;
    }
    toast.success(
      `Given and recorded: ${medicationName} for ${name}${givenClock ? `, at ${givenClock}` : ''}`
    );
    onInput(false);
    onClose();
  };

  const rows: { key: keyof FiveRightsChecklist; name: string; detail: string }[] = [
    {
      key: 'rightPatient',
      name: 'Right Patient',
      detail: rights.rightPatient ? name : 'Ticked when the wristband code matches',
    },
    { key: 'rightDrug', name: 'Right Drug', detail: medicationName },
    { key: 'rightDose', name: 'Right Dose', detail: order.dosage },
    { key: 'rightRoute', name: 'Right Route', detail: route || 'Choose the route above' },
    {
      key: 'rightTime',
      name: 'Right Time',
      detail: `${givenClock ? `Given at ${givenClock}; ` : ''}${order.frequency}; ${lastGivenAt ? `last given ${at(lastGivenAt)}` : 'no earlier dose recorded in the last month'}`,
    },
  ];

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {order.asNeeded ? 'Give an as-needed (PRN) dose' : 'Give medication'}
        </DialogTitle>
        <DialogDescription>
          Check the patient and the 5 Rights, then record the dose as given.
        </DialogDescription>
      </DialogHeader>

      <DoseSummary
        patient={patient}
        medicationName={medicationName}
        dosage={order.dosage}
        frequency={order.frequency}
        instructions={order.instructions}
        badge={
          <>
            {isHighAlert && <Badge variant="emergency">High alert</Badge>}
            {order.asNeeded && <Badge variant="secondary">PRN</Badge>}
          </>
        }
      />

      {clashes && (
        <Alert variant="destructive">
          <OctagonAlert />
          <AlertDescription className="mb-0.5 font-semibold">
            Do not give this yet. The record has an allergy to {clashes}.
          </AlertDescription>
          <AlertDescription className="space-y-3">
            <p>{medicationName} can cause a reaction. Call the doctor or the pharmacist first.</p>
            <div className="space-y-2">
              <Label htmlFor="allergy-confirmed-by">Who confirmed that it can be given *</Label>
              <Input
                id="allergy-confirmed-by"
                value={allergyConfirmedBy}
                onChange={(event) => typed(setAllergyConfirmedBy)(event.target.value)}
                autoComplete="off"
                aria-required="true"
              />
            </div>
          </AlertDescription>
        </Alert>
      )}

      {otherOrderAt && (
        <Alert variant="warning">
          <CircleAlert />
          <AlertDescription>
            {name} had {medicationName} at {at(otherOrderAt)} from another order. Check with the
            doctor that both are meant.
          </AlertDescription>
        </Alert>
      )}

      <WristbandCheck
        patient={patient}
        isMatched={rights.rightPatient}
        onResult={(isMatched) => {
          setRights((current) => ({ ...current, rightPatient: isMatched }));
          onInput(true);
        }}
      />

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium">Time given</p>
          <SegmentedControl
            label="Time given"
            value={isEarlier ? 'earlier' : 'now'}
            onValueChange={(value) => changeTime(value === 'now' ? null : '')}
            options={[
              { value: 'now', label: 'Now' },
              { value: 'earlier', label: 'Earlier' },
            ]}
          />
        </div>
        {isEarlier && (
          <div className="space-y-2">
            <Label htmlFor="dose-time">Time it was given *</Label>
            <Input
              id="dose-time"
              type="time"
              value={earlierTime}
              onChange={(event) => changeTime(event.target.value)}
              aria-required="true"
              aria-invalid={(earlierTime !== '' && !givenAt) || undefined}
              aria-describedby="dose-time-note"
              className="max-w-40 tabular-nums"
            />
            <p
              id="dose-time-note"
              className={cn(
                'text-sm',
                earlierTime && !givenAt ? 'text-destructive' : 'text-muted-foreground'
              )}
            >
              {earlierTime && givenAt
                ? `${isSameLocalDay(givenAt, now) ? 'Today' : 'Yesterday'}, ${givenClock}`
                : `It must be in the last ${MAX_HOURS_BACK} hours, and not later than now.`}
            </p>
          </div>
        )}
        {tooCloseTo && (
          <Alert variant="destructive">
            <OctagonAlert />
            <AlertDescription className="mb-0.5 font-semibold">
              A dose of this order is already on the record for {at(tooCloseTo)}
            </AlertDescription>
            <AlertDescription>
              That is too close to {isEarlier ? 'the time you gave' : 'now'}, so this one cannot be
              recorded. If it is the same dose, nothing more is needed. If {name} had both, call the
              doctor now.
            </AlertDescription>
          </Alert>
        )}
      </div>

      {isHighAlert && (
        <section
          aria-labelledby="witness-title"
          className="space-y-4 rounded-xl border-2 border-destructive bg-destructive-subtle p-4"
        >
          <div className="flex items-start gap-3">
            <OctagonAlert className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
            <div className="space-y-1">
              <h3 id="witness-title" className="text-sm font-semibold text-destructive">
                Mandatory Dual-Nurse Independent Witness Verification
              </h3>
              <p className="text-sm">
                High-alert medication protocol requires a secondary licensed nurse to independently
                verify the patient, vial/bag label, dosage calculation, and pump settings.
              </p>
            </div>
          </div>
          {(colleagues.isLoading || nurses.length > 0) && (
            <div className="space-y-2">
              <Label htmlFor="witness">Witnessing nurse *</Label>
              <Select value={witness} onValueChange={typed(setWitness)}>
                <SelectTrigger
                  id="witness"
                  aria-required="true"
                  aria-busy={colleagues.isLoading}
                  disabled={colleagues.isLoading}
                >
                  <SelectValue
                    placeholder={colleagues.isLoading ? 'Loading the nurses' : 'Choose the nurse'}
                  />
                </SelectTrigger>
                <SelectContent>
                  {nurses.map((nurse) => (
                    <SelectItem key={nurse.id} value={nurse.id}>
                      {nurse.name}
                    </SelectItem>
                  ))}
                  <SelectItem value={OTHER_WITNESS}>Not on this list</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          {typesWitness && (
            <div className="space-y-2">
              <Label htmlFor="witness-name">Witnessing nurse name or staff ID *</Label>
              <Input
                id="witness-name"
                value={witnessTyped}
                onChange={(event) => typed(setWitnessTyped)(event.target.value)}
                autoComplete="off"
                aria-required="true"
              />
            </div>
          )}
          <label
            htmlFor="witness-confirm"
            className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium"
          >
            <Checkbox
              id="witness-confirm"
              checked={witnessConfirmed}
              onCheckedChange={(checked) => typed(setWitnessConfirmed)(checked === true)}
            />
            {givenClock
              ? `The witness verified the 5 Rights & syringe/pump calibration at ${givenClock}, when the dose was given`
              : 'Witness verifies 5 Rights & syringe/pump calibration'}
          </label>
        </section>
      )}

      {rule && (
        <section aria-labelledby="precondition-title" className="space-y-3">
          <h3 id="precondition-title" className="text-base font-semibold">
            Check before this medicine
          </h3>
          <div className="space-y-2">
            <Label htmlFor="precondition-value">{rule.parameterName} *</Label>
            <div className="relative max-w-60">
              <Input
                id="precondition-value"
                type="number"
                inputMode="decimal"
                step="any"
                value={checkValue}
                onChange={(event) => typed(setCheckValue)(event.target.value)}
                aria-required="true"
                aria-invalid={isBreached || undefined}
                aria-describedby="precondition-note"
                className={cn(
                  'h-12 pr-16 text-lg font-medium tabular-nums [appearance:textfield] touch:h-12 [&::-webkit-inner-spin-button]:appearance-none',
                  isBreached && 'border-destructive bg-destructive-subtle'
                )}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground"
              >
                {rule.unit}
              </span>
            </div>
            <p id="precondition-note" className="text-sm text-muted-foreground">
              Safe Minimum: &gt;= {rule.minAllowed} {rule.unit}
              {givenClock &&
                `. Use the reading from before the dose at ${givenClock}, not one from now.`}
            </p>
          </div>

          {isBreached && (
            <Alert variant="destructive">
              <OctagonAlert />
              <AlertDescription className="mb-0.5 font-semibold">
                {rule.warningMessage}
              </AlertDescription>
              <AlertDescription className="space-y-3">
                <label
                  htmlFor="override-precondition"
                  className="flex min-h-11 cursor-pointer items-center gap-3"
                >
                  <Checkbox
                    id="override-precondition"
                    checked={isOverridden}
                    onCheckedChange={(checked) => typed(setIsOverridden)(checked === true)}
                  />
                  Physician verbal override obtained to administer despite low parameter
                </label>
                {isOverridden && (
                  <div className="space-y-2">
                    <Label htmlFor="override-reason">
                      Override rationale and ordering doctor's name *
                    </Label>
                    <Input
                      id="override-reason"
                      value={overrideReason}
                      onChange={(event) => typed(setOverrideReason)(event.target.value)}
                      aria-required="true"
                    />
                  </div>
                )}
              </AlertDescription>
            </Alert>
          )}
        </section>
      )}

      {order.asNeeded && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="prn-reason">Why it is needed now *</Label>
            <Select value={prnReason} onValueChange={typed(setPrnReason)}>
              <SelectTrigger id="prn-reason" aria-required="true">
                <SelectValue placeholder="Choose the reason" />
              </SelectTrigger>
              <SelectContent>
                {PRN_REASONS.map((reason) => (
                  <SelectItem key={reason} value={reason}>
                    {reason}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="prn-score">Symptom score before the dose *</Label>
            <Input
              id="prn-score"
              value={prnScore}
              onChange={(event) => typed(setPrnScore)(event.target.value)}
              placeholder="Pain 8/10, or 38.5 °C"
              aria-required="true"
            />
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="dose-route">Route *</Label>
          <Select
            value={route}
            onValueChange={(next) => {
              typed(setRoute)(next);
              setRights((current) => ({ ...current, rightRoute: false }));
            }}
          >
            <SelectTrigger id="dose-route" aria-required="true">
              <SelectValue placeholder="Choose the route" />
            </SelectTrigger>
            <SelectContent>
              {ROUTES.map((one) => (
                <SelectItem key={one} value={one}>
                  {one}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="dose-site">Site or line (optional)</Label>
          <Input
            id="dose-site"
            value={site}
            onChange={(event) => typed(setSite)(event.target.value)}
            placeholder="Left forearm cannula"
          />
        </div>
      </div>

      <fieldset>
        <legend className="mb-2 text-base font-semibold">
          The 5 Rights of Medication Administration
        </legend>
        <div className="divide-y rounded-xl border">
          {rows.map(({ key, name: right, detail }, index) => {
            const isLocked = key === 'rightPatient' || (key === 'rightRoute' && !route);
            return (
              <label
                key={key}
                htmlFor={`right-${key}`}
                className={cn(
                  'flex min-h-14 items-center gap-4 px-4 py-2.5',
                  !isLocked && 'cursor-pointer'
                )}
              >
                <Checkbox
                  id={`right-${key}`}
                  checked={rights[key]}
                  disabled={isLocked}
                  onCheckedChange={(checked) => {
                    setRights((current) => ({ ...current, [key]: checked === true }));
                    onInput(true);
                  }}
                />
                <span className="min-w-0">
                  <span className="block text-sm text-muted-foreground">
                    {index + 1}. {right}
                  </span>
                  <span
                    className={cn(
                      'block break-words text-base font-medium',
                      key === 'rightDose' && 'identifier'
                    )}
                  >
                    {detail}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="space-y-2">
        <Label htmlFor="dose-remarks">Remarks (optional)</Label>
        <Textarea
          id="dose-remarks"
          value={remarks}
          onChange={(event) => typed(setRemarks)(event.target.value)}
          rows={2}
          maxLength={1000}
        />
      </div>

      {problem && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      )}
      {(tooCloseTo || stillNeeded.length > 0) && (
        <p id={stillNeededId} className="text-sm font-medium">
          {tooCloseTo
            ? 'This dose cannot be recorded: it is too close to one on the record. See “Time given”.'
            : `Still needed: ${stillNeeded.join(', ')}.`}
        </p>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={recordDose.isPending}>
          Cancel
        </Button>
        <Button
          onClick={() => void save()}
          loading={recordDose.isPending}
          disabled={!canSave}
          aria-describedby={tooCloseTo || stillNeeded.length > 0 ? stillNeededId : undefined}
        >
          Record as given
        </Button>
      </DialogFooter>
    </>
  );
}
