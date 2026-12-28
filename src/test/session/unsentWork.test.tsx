import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SignOutWarning } from '@/components/layout/SignOutWarning';
import { registerUnsentWork, sendUnsentWork, unsentWork } from '@/lib/session/unsentWork';

const work = (items: string[], send: () => Promise<void>) =>
  registerUnsentWork({ list: () => items, send, subscribe: () => () => undefined });

afterEach(() => {
  registerUnsentWork(null);
  vi.useRealTimers();
});

describe('sign-out with readings that are only on this device', () => {
  it('sends them first and reports nothing left', async () => {
    const items = ['Vitals for Ravi Kumar, 28 Dec, 10:42'];
    const send = vi.fn(async () => void items.pop());
    work(items, send);

    expect(await sendUnsentWork()).toEqual([]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('does not try anything when nothing is waiting', async () => {
    const send = vi.fn(async () => undefined);
    work([], send);

    expect(await sendUnsentWork()).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ['fails', () => Promise.reject(new Error('offline'))],
    ['never answers', () => new Promise<void>(() => undefined)],
  ])('says what is left when sending %s, without holding up the sign-out', async (_, send) => {
    vi.useFakeTimers();
    work(['Vitals for Asha'], send);

    const result = sendUnsentWork(4000);
    await act(() => vi.advanceTimersByTimeAsync(4000));

    expect(await result).toEqual(['Vitals for Asha']);
    expect(unsentWork()).toEqual(['Vitals for Asha']);
  });

  it('names each reading, and staying is the easy choice', async () => {
    const onStay = vi.fn();
    const onSignOut = vi.fn();
    render(
      <SignOutWarning
        unsent={['Vitals for Asha, 28 Dec, 10:42']}
        onStay={onStay}
        onSignOut={onSignOut}
      />
    );

    expect(screen.getByRole('alertdialog')).toHaveTextContent('Vitals for Asha, 28 Dec, 10:42');
    expect(screen.getByRole('button', { name: 'Stay signed in' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(onStay).toHaveBeenCalled();
    expect(onSignOut).not.toHaveBeenCalled();
  });

  it('shows no dialog when everything was sent', () => {
    render(<SignOutWarning unsent={[]} onStay={vi.fn()} onSignOut={vi.fn()} />);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
