import { readFileSync } from 'node:fs';
import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import JoinPage from '@/pages/hospital/JoinPage';
import ResetPasswordPage from '@/pages/hospital/ResetPasswordPage';
import SignupPage from '@/pages/hospital/SignupPage';
import PatientRegisterPage from '@/pages/patient/PatientRegisterPage';
import { render } from '@/test/test-utils';
import { MIN_PASSWORD_LENGTH, passwordProblems } from '@/utils/passwordPolicy';
import { PASSWORD_MIN_LENGTH } from '../../../supabase/functions/_shared/onboarding.ts';

const send = vi.hoisted(() => vi.fn());
vi.mock('react-router-dom', async (original) => ({
  ...(await original<typeof import('react-router-dom')>()),
  useNavigate: () => vi.fn(),
  useParams: () => ({ token: 'token-123' }),
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ signup: send, createHospitalAndProfile: send }),
}));
vi.mock('@/hooks/useStaffInvitations', () => ({
  useStaffInvitations: () => ({
    getInvitationByToken: async () => ({
      data: { id: 'i1', email: 'a@b.org', role: 'nurse', hospital: { name: 'City Hospital' } },
      error: null,
    }),
  }),
}));
vi.mock('@/integrations/supabase/client', () => {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: null, error: null }),
  };
  return {
    supabase: {
      from: () => query,
      functions: { invoke: send },
      auth: { getSession: async () => ({ data: { session: {} } }), updateUser: send },
    },
  };
});

/** Everything but the length: 11 characters. */
const SHORT = 'StrongP@ss1';
const user = userEvent.setup();
const fill = async (values: Record<string, string>) => {
  for (const [label, value] of Object.entries(values)) {
    await user.type(screen.getByLabelText(label), value);
  }
};
const press = (name: string) => user.click(screen.getByRole('button', { name }));

beforeEach(() => send.mockReset());

describe('a password that is one character too short', () => {
  it('breaks only the length rule', () => {
    expect(passwordProblems(SHORT)).toEqual([expect.stringContaining('at least 12 characters')]);
  });

  it('is refused when a staff member joins', async () => {
    render(<JoinPage />);
    await screen.findByLabelText('Password');
    await fill({ 'First Name': 'Asha', 'Last Name': 'Rao' });
    await fill({ Password: SHORT, 'Confirm Password': SHORT });
    await press('Join team');
    expect(await screen.findByText(/must be at least 12 characters/)).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
  });

  it('is refused when a password is reset', async () => {
    render(<ResetPasswordPage />);
    await screen.findByLabelText('New password');
    await fill({ 'New password': SHORT, 'Confirm new password': SHORT });
    await press('Save new password');
    expect(await screen.findByText(/must be at least 12 characters/)).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
  });

  it('is refused when a hospital signs up', async () => {
    render(<SignupPage />);
    await fill({
      'Hospital Name *': 'City Hospital',
      'Address *': '1 Main Road',
      'City *': 'Chennai',
      'State *': 'Tamil Nadu',
      'ZIP Code *': '600004',
      'Phone *': '9884020000',
      'Hospital Email *': 'desk@city.org',
      'License Number *': 'LIC-1',
    });
    await press('Continue');
    await fill({
      'First Name *': 'Asha',
      'Last Name *': 'Rao',
      'Admin Email *': 'asha@city.org',
      'Password *': SHORT,
      'Confirm Password *': SHORT,
    });
    await press('Create Account');
    expect(await screen.findByText('Password does not meet requirements')).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
  });

  it('is refused when a patient registers', async () => {
    render(<PatientRegisterPage />);
    await fill({
      'Hospital Code *': 'LIC-1',
      'Medical Record Number (MRN) *': 'MRN00000001',
      'Last Name *': 'Rao',
      'Date of Birth *': '1980-01-02',
    });
    await press('Next');
    await fill({ 'Email *': 'asha@example.org' });
    await fill({ 'Password *': SHORT, 'Confirm Password *': SHORT });
    await press('Next');
    expect(await screen.findByText('Password does not meet requirements')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Complete registration' })).toBeNull();
  });

  it('is refused by the server functions that create accounts', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(MIN_PASSWORD_LENGTH);
    const join = readFileSync('supabase/functions/accept-invitation-signup/index.ts', 'utf8');
    expect(join).toContain(`password: z.string().min(${MIN_PASSWORD_LENGTH})`);
  });
});
