import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { Combobox } from '@/components/ui/combobox';
import { PhoneInput } from '@/components/ui/phone-input';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { formatPhone } from '@/lib/format/phone';

// jsdom has no layout, so it does not implement scrolling.
beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

describe('formatPhone', () => {
  it.each([
    ['9840012345', '+91 98400 12345'],
    ['+919840012345', '+91 98400 12345'],
    ['098400-12345', '+91 98400 12345'],
    ['0091 98400 12345', '+91 98400 12345'],
    // Not Indian mobiles, so nothing is guessed.
    ['044-28293333', '044-28293333'],
    ['+44 20 7946 0958', '+44 20 7946 0958'],
    ['98400', '98400'],
    [null, ''],
  ])('%s reads as "%s"', (input, output) => {
    expect(formatPhone(input)).toBe(output);
  });
});

describe('PhoneInput', () => {
  it('groups the number only while it is not being edited, and stores what was typed', () => {
    const onChange = vi.fn();
    const Field = () => {
      const [value, setValue] = useState('9840012345');
      return (
        <PhoneInput
          aria-label="Mobile"
          value={value}
          onChange={(next) => {
            onChange(next);
            setValue(next);
          }}
        />
      );
    };
    render(<Field />);
    const input = screen.getByLabelText('Mobile');
    expect(input).toHaveValue('+91 98400 12345');

    fireEvent.focus(input);
    expect(input).toHaveValue('9840012345');
    fireEvent.change(input, { target: { value: '9840012346 home' } });
    expect(onChange).toHaveBeenLastCalledWith('9840012346 ');
  });
});

describe('Combobox', () => {
  const options = [
    { value: '1', label: 'Fatima Begum', detail: 'MRN-2610492' },
    { value: '2', label: 'Fatima Bee', detail: 'MRN-2610493' },
    { value: '3', label: 'Ravi Kumar', detail: 'MRN-2610001' },
  ];
  const open = (onValueChange = vi.fn()) => {
    render(
      <Combobox
        options={options}
        value=""
        onValueChange={onValueChange}
        placeholder="Choose a patient"
        aria-label="Patient"
      />
    );
    fireEvent.click(screen.getByRole('combobox', { name: 'Patient' }));
    return {
      input: screen.getByRole('combobox', { expanded: true, name: 'Type to filter' }),
      onValueChange,
    };
  };

  it('tells similar names apart by their second line', () => {
    const { input } = open();
    fireEvent.change(input, { target: { value: '493 fatima' } });
    const matches = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(matches).toHaveLength(1);
    expect(matches[0]).toHaveTextContent('Fatima Bee');
  });

  it('can be used from the keyboard alone', () => {
    const { input, onValueChange } = open();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input).toHaveAttribute('aria-activedescendant', screen.getAllByRole('option')[1].id);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onValueChange).toHaveBeenCalledWith('2');
  });

  it('says so when nothing matches, and Enter then chooses nothing', () => {
    const { input, onValueChange } = open();
    fireEvent.change(input, { target: { value: 'zzz' } });
    expect(screen.getByText(/Nothing matches/)).toBeInTheDocument();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onValueChange).not.toHaveBeenCalled();
  });
});

describe('SegmentedControl', () => {
  it('is a named radio group', () => {
    const onValueChange = vi.fn();
    render(
      <SegmentedControl
        label="Priority"
        value="all"
        onValueChange={onValueChange}
        options={[
          { value: 'all', label: 'All', count: 6 },
          { value: 'urgent', label: 'Urgent', count: 2 },
        ]}
      />
    );
    const group = screen.getByRole('radiogroup', { name: 'Priority' });
    expect(within(group).getByRole('radio', { name: /All/ })).toBeChecked();
    fireEvent.click(within(group).getByRole('radio', { name: /Urgent/ }));
    expect(onValueChange).toHaveBeenCalledWith('urgent');
  });
});

describe('Dialog', () => {
  it('gives focus back to its opener even when a field inside takes focus on mount', async () => {
    const Page = () => {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>Search</button>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent aria-describedby={undefined}>
              <DialogTitle>Search</DialogTitle>
              <input aria-label="Query" autoFocus />
            </DialogContent>
          </Dialog>
        </>
      );
    };
    render(<Page />);
    const opener = screen.getByRole('button', { name: 'Search' });
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByLabelText('Query')).toHaveFocus();

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(opener).toHaveFocus());
  });
});
