/**
 * The rules of a discharge (ADR-0014), tested on the file the server runs. They used to be tested on a
 * second copy in src/modules/discharge-pipeline that no screen and no server used.
 */
import { describe, expect, it } from 'vitest';
import {
  canCancel,
  canStart,
  clearanceFor,
  noticesFor,
  openClearances,
  refusalFor,
  returnDecision,
  type DischargeState,
} from '../../supabase/functions/discharge-workflow/rules';

const staging: DischargeState = {
  status: 'staging',
  current_step: 'pharmacist',
  pharmacy_cleared: false,
  billing_cleared: false,
  initiated_by: 'profile-doctor',
};
const atBilling: DischargeState = { ...staging, current_step: 'billing', pharmacy_cleared: true };
const atNurse: DischargeState = {
  ...staging,
  status: 'in_progress',
  current_step: 'nurse',
  pharmacy_cleared: true,
  billing_cleared: true,
};
const returned: DischargeState = { ...staging, status: 'in_progress', current_step: 'doctor' };
const finished: DischargeState = { ...atNurse, status: 'completed', current_step: 'completed' };

describe('Workflow 5: discharge rules (ADR-0014)', () => {
  describe('who may start', () => {
    it.each([
      ['doctor', true],
      ['admin', true],
      ['nurse', false],
      ['pharmacist', false],
      ['receptionist', false],
    ])('%s: %s', (role, allowed) => expect(canStart([role])).toBe(allowed));
  });

  describe('clearing', () => {
    it('waits for pharmacy and billing at the same time once the doctor has signed', () => {
      expect(openClearances(staging)).toEqual(['pharmacy', 'billing']);
    });

    it('takes the clearance from the role, so billing may clear while the row stands at pharmacy', () => {
      expect(clearanceFor(staging, ['receptionist'])).toEqual({ ok: true, value: 'billing' });
      expect(clearanceFor(staging, ['admin'])).toEqual({ ok: true, value: 'billing' });
      expect(clearanceFor(staging, ['pharmacist'])).toEqual({ ok: true, value: 'pharmacy' });
    });

    it('lets pharmacy clear while the row stands at billing', () => {
      const billingStep: DischargeState = { ...staging, current_step: 'billing' };
      expect(clearanceFor(billingStep, ['pharmacist'])).toEqual({ ok: true, value: 'pharmacy' });
    });

    it('does not let one discipline clear for another', () => {
      expect(clearanceFor(staging, ['receptionist'], 'pharmacy')).toMatchObject({ status: 403 });
      expect(clearanceFor(staging, ['pharmacist'], 'billing')).toMatchObject({ status: 403 });
      expect(clearanceFor(staging, ['doctor'])).toMatchObject({ status: 409 });
      expect(clearanceFor(staging, ['lab_technician'])).toMatchObject({ status: 403 });
    });

    it('uses the queue someone worked from when they hold two of the roles', () => {
      const both = ['pharmacist', 'admin'];
      expect(clearanceFor(staging, both, 'billing')).toEqual({ ok: true, value: 'billing' });
      expect(clearanceFor(staging, both, 'pharmacy')).toEqual({ ok: true, value: 'pharmacy' });
    });

    it('refuses a second clearance by the same discipline', () => {
      expect(clearanceFor(atBilling, ['pharmacist'])).toMatchObject({ ok: false, status: 409 });
    });

    it('lets the doctor sign again after it was sent back', () => {
      expect(clearanceFor(returned, ['doctor'])).toEqual({ ok: true, value: 'doctor' });
    });

    it('keeps the nurse from releasing until both have cleared', () => {
      expect(clearanceFor(staging, ['nurse'])).toMatchObject({ ok: false, status: 409 });
      expect(clearanceFor(atBilling, ['nurse'])).toMatchObject({
        error: expect.stringContaining('Discharge release locked'),
      });
      expect(clearanceFor(atNurse, ['nurse'])).toEqual({ ok: true, value: 'nurse' });
    });

    it('changes nothing on a finished discharge', () => {
      expect(clearanceFor(finished, ['nurse'])).toMatchObject({ status: 409 });
      expect(returnDecision(finished, ['nurse'], 'doctor')).toMatchObject({ status: 409 });
    });
  });

  describe('sending back', () => {
    it('lets every discipline return it to the doctor', () => {
      expect(returnDecision(staging, ['pharmacist'], 'doctor').ok).toBe(true);
      expect(returnDecision(staging, ['receptionist'], 'doctor').ok).toBe(true);
      expect(returnDecision(atNurse, ['nurse'], 'doctor').ok).toBe(true);
    });

    it('lets billing return it to pharmacy only after pharmacy has cleared', () => {
      expect(returnDecision(atBilling, ['receptionist'], 'pharmacist').ok).toBe(true);
      expect(returnDecision(staging, ['receptionist'], 'pharmacist')).toMatchObject({
        status: 409,
      });
    });

    it('refuses other roles', () => {
      expect(returnDecision(atNurse, ['pharmacist'], 'doctor')).toMatchObject({ status: 403 });
      expect(returnDecision(atBilling, ['pharmacist'], 'pharmacist')).toMatchObject({
        status: 403,
      });
      expect(returnDecision(staging, ['nurse'], 'doctor')).toMatchObject({ status: 403 });
    });
  });

  describe('cancelling', () => {
    it('is for the doctor who started it and for administrators', () => {
      expect(canCancel(staging, ['doctor'], 'profile-doctor')).toBe(true);
      expect(canCancel(staging, ['doctor'], 'profile-other')).toBe(false);
      expect(canCancel(staging, ['admin'], 'profile-other')).toBe(true);
      expect(canCancel(staging, ['nurse'], 'profile-doctor')).toBe(false);
    });
  });

  describe('what a database refusal means', () => {
    it('reads the amount that is still owed', () => {
      expect(refusalFor({ code: '23514', message: 'BALANCE_DUE: 1200.00' })).toMatchObject({
        status: 409,
        code: 'BALANCE_DUE',
        due: 1200,
      });
    });

    it.each(['PGRST202', 'PGRST204', '42703', '42804', '22P02'])(
      'says that the database update is missing on %s',
      (code) => {
        expect(refusalFor({ code, message: 'x' })).toMatchObject({
          status: 503,
          code: 'SETUP_MISSING',
          error: expect.stringContaining('20261228_discharge.sql'),
        });
      }
    );

    it('calls a lost race a conflict, and an open discharge what it is', () => {
      expect(refusalFor({ code: '23514', message: 'STEP_MISMATCH: x' }).status).toBe(409);
      expect(
        refusalFor({
          code: '23505',
          message:
            'duplicate key value violates unique constraint "discharge_workflows_one_open_per_patient"',
        }).error
      ).toBe('This patient already has a discharge in progress.');
    });
  });

  describe('who hears about it', () => {
    const roles = (...args: Parameters<typeof noticesFor>) =>
      noticesFor(...args).map((n) => n.role);

    it('tells pharmacy and billing together when the doctor signs', () => {
      expect(roles('started', staging, 'Meena Rao', null)).toEqual(['pharmacist', 'receptionist']);
    });

    it('tells the nurse only when both have cleared', () => {
      expect(roles('cleared', atBilling, 'Meena Rao', null, staging)).toEqual([]);
      expect(roles('cleared', atNurse, 'Meena Rao', null, atBilling)).toEqual(['nurse']);
    });

    it('tells the person it goes back to, with the reason', () => {
      const [notice] = noticesFor('sent_back', returned, 'Meena Rao', 'BP 85/50', atNurse);
      expect(notice).toMatchObject({
        role: 'doctor',
        message: expect.stringContaining('BP 85/50'),
      });
      expect(roles('sent_back', staging, 'Meena Rao', 'Not covered', atBilling)).toEqual([
        'pharmacist',
      ]);
    });

    it('tells those who were preparing it that it is cancelled', () => {
      const cancelled: DischargeState = {
        ...staging,
        status: 'cancelled',
        current_step: 'cancelled',
      };
      expect(roles('cancelled', cancelled, 'Meena Rao', 'Staying', staging)).toEqual([
        'pharmacist',
        'receptionist',
      ]);
    });
  });
});
