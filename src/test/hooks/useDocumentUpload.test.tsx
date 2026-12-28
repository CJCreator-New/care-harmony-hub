import { act, renderHook } from '@testing-library/react';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDocumentUpload } from '@/hooks/useDocumentUpload';
import { schemaProblems } from '../../../tests/support/schema';
import { createMockAuthContext } from '../mocks/auth';

const db = await vi.hoisted(async () =>
  (await import('../frontdesk/recordingSupabase')).recordingSupabase()
);
const storage = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { ...db.client, storage: { from: () => storage } },
}));
const auth = createMockAuthContext({ primaryRole: 'receptionist', roles: ['receptionist'] });
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const upload = async () => {
  const { result } = renderHook(() => useDocumentUpload());
  let saved: unknown;
  await act(async () => {
    saved = await result.current.uploadDocument(new File(['x'], 'consent.pdf'), {
      patientId: 'p1',
      documentType: 'consent_form',
      title: 'Consent',
    });
  });
  return saved;
};

beforeEach(() => {
  vi.clearAllMocks();
  db.reset();
  storage.upload.mockImplementation(async (path: string) => ({ data: { path }, error: null }));
  storage.remove.mockResolvedValue({ error: null });
});

describe('uploading at the front desk', () => {
  it('keeps the file, although the desk may add a document but not read one', async () => {
    // The database saves the row and refuses to hand it back, so asking for it fails.
    db.respond((call) =>
      call.columns !== undefined || call.filters.length > 0
        ? { error: { message: 'new row violates row-level security policy' } }
        : undefined
    );
    expect(await upload()).toBe(true);
    expect(schemaProblems('documents', db.find('documents', 'insert')[0].payload!)).toEqual([]);
    expect(storage.remove).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('takes the file away again when its record was not saved', async () => {
    db.respond(() => ({ error: { message: 'offline' } }));
    expect(await upload()).toBe(false);
    expect(storage.remove).toHaveBeenCalledWith([storage.upload.mock.calls[0][0]]);
    expect(toast.error).toHaveBeenCalled();
  });
});
