import { describe, expect, it } from 'vitest';
import { appendToThread, parseThread } from '@/lib/clinical/prescriptionThread';

const at = new Date(2026, 11, 28, 9, 40);

describe('prescription thread', () => {
  it('appends after the text that is there and reads it back', () => {
    const asked = appendToThread(
      'Take with food',
      'pharmacist',
      ' Is 500 mg right?\nWeight 12 kg ',
      at
    );
    expect(asked).toBe(
      'Take with food\n[Pharmacist, 28 Dec 2026 09:40] Is 500 mg right? Weight 12 kg'
    );
    const thread = parseThread(asked);
    expect(thread.note).toBe('Take with food');
    expect(thread.openQuestion).toEqual({
      role: 'pharmacist',
      at,
      text: 'Is 500 mg right? Weight 12 kg',
    });
  });

  it('closes the question once a doctor answers', () => {
    const notes = appendToThread(
      appendToThread(null, 'pharmacist', 'Sure?', at),
      'doctor',
      'Yes',
      at
    );
    expect(parseThread(notes).messages.map((m) => m.role)).toEqual(['pharmacist', 'doctor']);
    expect(parseThread(notes).openQuestion).toBeNull();
  });

  it('keeps a message whose time cannot be read, and ignores an empty one', () => {
    expect(parseThread('[Doctor, yesterday] ok').messages).toEqual([
      { role: 'doctor', at: null, text: 'ok' },
    ]);
    expect(appendToThread('note', 'doctor', '   ')).toBe('note');
    expect(parseThread('[Nurse, 28 Dec 2026 09:40] ok').note).toBe('[Nurse, 28 Dec 2026 09:40] ok');
    expect(parseThread(null)).toEqual({ note: '', messages: [], openQuestion: null });
  });
});
