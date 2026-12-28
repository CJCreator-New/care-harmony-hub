import type { ReactNode } from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import HospitalSettingsPage from '@/pages/settings/HospitalSettingsPage';
import { render } from '@/test/test-utils';
import { schemaProblems } from '../../../../tests/support/schema';

const db = vi.hoisted(() => ({ update: vi.fn(), changed: [] as object[] }));
const toast = vi.hoisted(() => vi.fn());
const reloadProfile = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({
      update: (payload: object) => {
        db.update(payload);
        return { eq: () => ({ select: async () => ({ data: db.changed, error: null }) }) };
      },
    }),
  },
}));
vi.mock('@/contexts/AuthContext', () => {
  const auth = {
    hospital: { id: 'h1', name: 'City Hospital', city: 'Chennai', phone: null },
    reloadProfile,
  };
  return { useAuth: () => auth };
});
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }), toast }));
vi.mock('@/hooks/useActivityLog', () => ({ useActivityLog: () => ({ logActivity: vi.fn() }) }));
vi.mock('@/components/admin/AIAssistanceSetting', () => ({ AIAssistanceSetting: () => null }));
vi.mock('@/components/auth/ProtectedPage', () => ({
  SettingsProtectedPage: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@/components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: ReactNode }) => children,
}));

const saveName = () => {
  render(<HospitalSettingsPage />);
  fireEvent.change(screen.getByLabelText('Hospital name'), { target: { value: 'City Clinic' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
};

describe('HospitalSettingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.changed = [{ id: 'h1' }];
  });

  it('saves only the details, and shows them everywhere at once', async () => {
    saveName();
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: 'Settings saved' }));
    const [payload] = db.update.mock.calls[0];
    expect(payload).toMatchObject({ name: 'City Clinic', city: 'Chennai' });
    expect(payload).not.toHaveProperty('settings');
    expect(schemaProblems('hospitals', payload, 'update')).toEqual([]);
    expect(reloadProfile).toHaveBeenCalled();
  });

  it('says so and keeps the text when the change was refused without an error', async () => {
    db.changed = [];
    saveName();
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Could not save the settings' })
      )
    );
    expect(screen.getByLabelText('Hospital name')).toHaveValue('City Clinic');
    expect(reloadProfile).not.toHaveBeenCalled();
  });
});
