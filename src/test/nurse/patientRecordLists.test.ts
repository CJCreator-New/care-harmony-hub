import { beforeEach, describe, expect, it, vi } from 'vitest';
import { recordingSupabase, type Call, type Reply } from './recordingSupabase';

const db = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/integrations/supabase/client', () => ({
  get supabase() {
    return db.client;
  },
}));

import {
  changeRecordLists,
  readRecordLists,
  savePatientRecordLists,
  writeIntakeToPatientRecord,
} from '@/modules/order-safety';

describe('readRecordLists', () => {
  it('tells "none known" from "nobody asked"', () => {
    expect(readRecordLists({ allergies: ['NKDA'] })).toMatchObject({
      allergies: [],
      allergiesAsked: true,
    });
    expect(readRecordLists({ allergies: [] })).toMatchObject({
      allergies: [],
      allergiesAsked: false,
    });
    expect(readRecordLists({ allergies: null, current_medications: null })).toEqual({
      allergies: [],
      allergiesAsked: false,
      medicines: [],
    });
  });

  it('reads medicines in every shape the record has', () => {
    const lists = readRecordLists({
      current_medications: ['Metformin 500 mg, Aspirin', { name: 'Warfarin', dosage: '5 mg' }],
    });
    expect(lists.medicines).toEqual(['Metformin 500 mg', 'Aspirin', 'Warfarin']);
  });
});

describe('changeRecordLists', () => {
  it('removes only what was named and keeps the rest', () => {
    expect(
      changeRecordLists(
        { allergies: ['Penicillin, Latex', 'Sulfa'] },
        { removeAllergies: ['latex'], allergies: 'Codeine' }
      )
    ).toEqual({ allergies: ['Penicillin', 'Sulfa', 'Codeine'] });
  });

  it('with the last allergy removed, the status is "not asked", never "none known"', () => {
    const patch = changeRecordLists({ allergies: ['Latex'] }, { removeAllergies: ['Latex'] });
    expect(patch).toEqual({ allergies: [] });
    expect(readRecordLists(patch!).allergiesAsked).toBe(false);
  });

  it('records "none known" when the nurse says so after removing the last one', () => {
    expect(
      changeRecordLists({ allergies: ['Latex'] }, { removeAllergies: ['Latex'], allergies: 'nkda' })
    ).toEqual({ allergies: ['NKDA'] });
  });

  it('keeps the shape of the medicines that stay', () => {
    expect(
      changeRecordLists(
        { current_medications: [{ name: 'Warfarin', dosage: '5 mg' }, 'Metformin, Aspirin'] },
        { removeMedicines: ['Aspirin'] }
      )
    ).toEqual({ current_medications: [{ name: 'Warfarin', dosage: '5 mg' }, 'Metformin'] });
  });

  it('is nothing to write when nothing changes', () => {
    expect(changeRecordLists({ allergies: ['Latex'] }, { allergies: 'latex' })).toBeNull();
    expect(changeRecordLists({ allergies: ['Latex'] }, { removeAllergies: ['Dust'] })).toBeNull();
  });
});

/** One patient row that behaves like the database: a write with an old version changes nothing. */
const row = {
  allergies: ['Penicillin'] as string[],
  current_medications: [] as unknown[],
  updated_at: 'v1',
};
let isRefused = false;
/** Another person's write, run just before ours. */
let race: (() => void) | null = null;
let fake: ReturnType<typeof recordingSupabase>;
const answer = (call: Call): Reply => {
  if (call.operation === 'select') return { data: { ...row } };
  race?.();
  race = null;
  const version = call.filters.find(([, column]) => column === 'updated_at')?.[2];
  if (isRefused || version !== row.updated_at) return { data: [] };
  Object.assign(row, call.payload, { updated_at: 'v-saved' });
  return { data: [{ id: 'p-1', updated_at: row.updated_at }] };
};

beforeEach(() => {
  Object.assign(row, { allergies: ['Penicillin'], current_medications: [], updated_at: 'v1' });
  isRefused = false;
  race = null;
  fake = recordingSupabase(answer);
  db.client = fake.client;
});

const seen = { allergies: ['Penicillin'], allergiesAsked: true, medicines: [] };

describe('savePatientRecordLists', () => {
  it('saves, returns the lists as they are now, and writes only live columns', async () => {
    const result = await savePatientRecordLists('p-1', { allergies: 'Latex' }, seen);
    expect(result).toEqual({
      status: 'saved',
      before: 'v1',
      version: 'v-saved',
      lists: { allergies: ['Penicillin', 'Latex'], allergiesAsked: true, medicines: [] },
    });
    expect(row.allergies).toEqual(['Penicillin', 'Latex']);
    expect(fake.refusedWrites()).toEqual([]);
  });

  it('writes nothing and shows the list when somebody changed it after it was read', async () => {
    row.allergies = ['Penicillin', 'Sulfa'];
    const change = { removeAllergies: ['Penicillin'] };
    const result = await savePatientRecordLists('p-1', change, seen);
    expect(result).toEqual({
      status: 'changed',
      lists: { allergies: ['Penicillin', 'Sulfa'], allergiesAsked: true, medicines: [] },
    });
    expect(fake.written('patients', 'update')).toEqual([]);
  });

  it('never drops an allergy that arrives between the check and the write', async () => {
    race = () => Object.assign(row, { allergies: ['Penicillin', 'Sulfa'], updated_at: 'v2' });
    const result = await savePatientRecordLists('p-1', { allergies: 'Latex' }, seen);
    expect(result.status).toBe('changed');
    expect(row.allergies).toEqual(['Penicillin', 'Sulfa']);
  });

  it('goes on when only something else on the record changed, a phone number for example', async () => {
    race = () => Object.assign(row, { updated_at: 'v2' });
    const result = await savePatientRecordLists('p-1', { allergies: 'Latex' }, seen);
    expect(result).toMatchObject({ status: 'saved', before: 'v2' });
    expect(row.allergies).toEqual(['Penicillin', 'Latex']);
  });

  it('says that nothing was saved when the database changes no row', async () => {
    isRefused = true;
    const result = await savePatientRecordLists('p-1', { allergies: 'Latex' }, seen);
    expect(result).toMatchObject({ status: 'not-saved' });
    expect(row.allergies).toEqual(['Penicillin']);
  });

  it('says that nothing was saved when the record cannot be read', async () => {
    fake.setReply(() => ({ error: { message: 'offline' } }));
    expect(await savePatientRecordLists('p-1', { allergies: 'Latex' }, seen)).toMatchObject({
      status: 'not-saved',
    });
    expect(fake.written('patients', 'update')).toEqual([]);
  });
});

describe('writeIntakeToPatientRecord, from the prep dialog', () => {
  it('adds to a list that another person changed a moment ago', async () => {
    race = () => Object.assign(row, { allergies: ['Penicillin', 'Sulfa'], updated_at: 'v2' });
    expect(await writeIntakeToPatientRecord('p-1', { allergies: 'Latex' })).toEqual({
      ok: true,
      changed: true,
    });
    expect(row.allergies).toEqual(['Penicillin', 'Sulfa', 'Latex']);
    expect(fake.refusedWrites()).toEqual([]);
  });
});
