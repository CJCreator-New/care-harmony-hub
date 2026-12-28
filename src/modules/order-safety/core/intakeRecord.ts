/**
 * Merges allergies and home medications captured at nurse intake into the
 * patient's structured record (audit CLIN-14).
 *
 * Intake forms collect free text ("Penicillin, sulfa" / "NKDA") that was only
 * written to checklist notes, so the order-safety engine, which reads
 * `patients.allergies` and `patients.current_medications`, never saw it.
 *
 * Merge rules (additive only; intake never erases a documented allergy):
 *  - new allergies are appended, case-insensitively de-duplicated;
 *  - "NKDA"/"none" is recorded only when the record has no allergy entries;
 *  - a real allergy replaces a previous "NKDA" marker;
 *  - new medications are appended as strings, existing entries keep their shape.
 */

import { medicationsFromRecord, normalizeAllergyList } from './orderIntent';

export interface IntakeClinicalText {
  readonly allergies?: string | null;
  readonly currentMedications?: string | null;
}

export interface PatientRecordPatch {
  allergies?: string[];
  current_medications?: unknown[];
}

const NKDA_MARKER = 'NKDA';

export function mergeIntakeIntoPatientRecord(
  existing: { allergies?: unknown; current_medications?: unknown },
  intake: IntakeClinicalText
): PatientRecordPatch | null {
  const patch: PatientRecordPatch = {};

  const incoming = normalizeAllergyList(intake.allergies ?? null);
  if (incoming.recorded) {
    const current = normalizeAllergyList(existing.allergies ?? null);
    const known = new Set(current.allergies.map((a) => a.toLowerCase()));
    const added = incoming.allergies.filter((a) => !known.has(a.toLowerCase()));
    if (added.length > 0) {
      patch.allergies = [...current.allergies, ...added];
    } else if (!current.recorded && incoming.allergies.length === 0) {
      patch.allergies = [NKDA_MARKER];
    }
  }

  const newMeds = medicationsFromRecord(intake.currentMedications ?? null);
  if (newMeds.length > 0) {
    const currentList: unknown[] = Array.isArray(existing.current_medications)
      ? [...existing.current_medications]
      : medicationsFromRecord(existing.current_medications ?? null).map((m) => m.drugName);
    const known = new Set(medicationsFromRecord(currentList).map((m) => m.drugName.toLowerCase()));
    const added = newMeds
      .filter((m) => !known.has(m.drugName.toLowerCase()))
      .map((m) => m.drugName);
    if (added.length > 0) patch.current_medications = [...currentList, ...added];
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

/** What the patient record says, as the prescribing checks read it. */
export interface PatientRecordLists {
  readonly allergies: string[];
  /** False when nobody recorded an answer. "None known" is an answer; an empty record is not. */
  readonly allergiesAsked: boolean;
  readonly medicines: string[];
}

export function readRecordLists(record: {
  allergies?: unknown;
  current_medications?: unknown;
}): PatientRecordLists {
  const { allergies, recorded } = normalizeAllergyList(record.allergies ?? null);
  return {
    allergies,
    allergiesAsked: recorded,
    medicines: medicationsFromRecord(record.current_medications ?? null).map((m) => m.drugName),
  };
}

const lowerCased = (names: readonly string[]) => names.map((name) => name.toLowerCase()).sort();

/** Same entries, in any order and any letter case. */
export function sameRecordLists(a: PatientRecordLists, b: PatientRecordLists): boolean {
  const asText = (lists: PatientRecordLists) =>
    JSON.stringify([
      lists.allergiesAsked,
      lowerCased(lists.allergies),
      lowerCased(lists.medicines),
    ]);
  return asText(a) === asText(b);
}

export interface RecordListsChange extends IntakeClinicalText {
  /** Names to take off, exactly as `readRecordLists` gives them. */
  readonly removeAllergies?: readonly string[];
  readonly removeMedicines?: readonly string[];
}

/**
 * Takes the named entries off and then adds the new ones, by the same rules as intake. When the last
 * allergy goes, the record is empty: "not asked", which the prescribing check does not accept as safe.
 */
export function changeRecordLists(
  existing: { allergies?: unknown; current_medications?: unknown },
  change: RecordListsChange
): PatientRecordPatch | null {
  const isIn = (names: readonly string[] = []) => {
    const listed = new Set(lowerCased(names));
    return (name: string) => listed.has(name.toLowerCase());
  };
  const removed: PatientRecordPatch = {};

  const before = readRecordLists(existing);
  const dropsAllergy = isIn(change.removeAllergies);
  if (before.allergies.some(dropsAllergy))
    removed.allergies = before.allergies.filter((name) => !dropsAllergy(name));

  const dropsMedicine = isIn(change.removeMedicines);
  if (before.medicines.some(dropsMedicine)) {
    const { current_medications: raw } = existing;
    // An entry that loses nothing keeps its shape, and with it the dosage.
    removed.current_medications = (Array.isArray(raw) ? raw : [raw]).flatMap((entry: unknown) => {
      const names = medicationsFromRecord([entry]).map((m) => m.drugName);
      return names.some(dropsMedicine) ? names.filter((name) => !dropsMedicine(name)) : [entry];
    });
  }

  const patch = {
    ...removed,
    ...mergeIntakeIntoPatientRecord({ ...existing, ...removed }, change),
  };
  return Object.keys(patch).length > 0 ? patch : null;
}
