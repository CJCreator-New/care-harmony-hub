import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RefillRequestModal } from '@/components/prescriptions/RefillRequestModal';

const mutate = vi.fn();
vi.mock('@/hooks/useRefillRequests', () => ({
  useCreateRefillRequest: () => ({ mutate, isPending: false }),
}));

const prescription = {
  id: 'rx-1',
  patient_id: 'p-1',
  hospital_id: 'h-1',
  items: [{ medication_name: 'Metformin', dosage: '500 mg' }],
};

describe('RefillRequestModal', () => {
  beforeEach(() => mutate.mockReset());

  it('sends the prescription under the name the hook reads, and closes only when it worked', async () => {
    const onOpenChange = vi.fn();
    render(<RefillRequestModal open onOpenChange={onOpenChange} prescription={prescription} />);
    await userEvent.type(screen.getByLabelText(/reason/i), 'Three days left');
    await userEvent.click(screen.getByRole('button', { name: /request|send/i }));

    expect(mutate).toHaveBeenCalledWith(
      { prescription_id: 'rx-1', reason: 'Three days left' },
      expect.anything()
    );
    expect(onOpenChange).not.toHaveBeenCalled();
    mutate.mock.calls[0][1].onSuccess();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
