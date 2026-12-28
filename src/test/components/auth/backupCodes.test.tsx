import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TwoFactorSetup } from '@/components/auth/TwoFactorSetup';
import { TwoFactorSetupModal } from '@/components/auth/TwoFactorSetupModal';
import { isShowingBackupCodes } from '@/components/auth/backupCodes';

const mfa = vi.hoisted(() => ({
  startTotpEnrollment: vi.fn(async () => ({ factorId: 'f1', qrCode: 'data:,', secret: 'S' })),
  confirmTotpEnrollment: vi.fn(async (_factor: string, _code: string) => undefined),
  cancelTotpEnrollment: vi.fn(async () => undefined),
}));
vi.mock('@/lib/auth/mfa', () => mfa);
const invoke = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke } } }));

const CODES = ['ABCDE-FGHIJ', 'KLMNO-PQRST'];
const enrol = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Set up authenticator' }));
  fireEvent.change(await screen.findByLabelText('6-digit code'), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify and enable' }));
};

describe('backup codes after two-factor setup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mfa.confirmTotpEnrollment.mockResolvedValue(undefined);
    invoke.mockResolvedValue({ data: { success: true, codes: CODES }, error: null });
  });

  it('asks for the codes once, shows them, and goes on only when the person says so', async () => {
    const onEnabled = vi.fn();
    render(<TwoFactorSetup onEnabled={onEnabled} />);
    await enrol();

    const list = await screen.findByRole('list', { name: 'Backup codes' });
    expect(list).toHaveTextContent(CODES[0]);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith('generate-backup-codes', { body: {} });
    expect(onEnabled).not.toHaveBeenCalled();
    expect(isShowingBackupCodes()).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'I have saved them' }));
    expect(onEnabled).toHaveBeenCalledTimes(1);
    expect(isShowingBackupCodes()).toBe(false);
  });

  it('copies one code on each line, and prints', async () => {
    const writeText = vi.fn(async (_text: string) => undefined);
    vi.stubGlobal('navigator', Object.assign(navigator, { clipboard: { writeText } }));
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    render(<TwoFactorSetup />);
    await enrol();
    fireEvent.click(await screen.findByRole('button', { name: 'Copy codes' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(CODES.join('\n')));
    fireEvent.click(screen.getByRole('button', { name: 'Print codes' }));
    expect(print).toHaveBeenCalled();
    expect(document.querySelector('[data-print-sheet]')).toHaveTextContent(CODES[1]);
  });

  it('says that two-factor is on when the codes could not be made, and tries again', async () => {
    invoke.mockResolvedValueOnce({ data: null, error: new Error('500') });
    render(<TwoFactorSetup />);
    await enrol();
    expect(await screen.findByText(/Two-factor authentication is on\. You can/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'I have saved them' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('list', { name: 'Backup codes' })).toBeInTheDocument();
  });

  it('makes no codes for a wrong code, and does not hold up the route guard', async () => {
    mfa.confirmTotpEnrollment.mockRejectedValue(new Error('Invalid code'));
    render(<TwoFactorSetup />);
    await enrol();
    expect(await screen.findByText('Invalid code')).toBeInTheDocument();
    expect(invoke).not.toHaveBeenCalled();
    expect(isShowingBackupCodes()).toBe(false);
  });

  it('is not closed by Escape while the codes are on screen', async () => {
    const onOpenChange = vi.fn();
    const onSuccess = vi.fn();
    render(<TwoFactorSetupModal open onOpenChange={onOpenChange} onSuccess={onSuccess} />);
    await enrol();
    await screen.findByRole('list', { name: 'Backup codes' });
    expect(onSuccess).toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onOpenChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'I have saved them' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
