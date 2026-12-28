import { describe, expect, it } from 'vitest';
import { courseDays, missingDirections, plainDirections } from '@/lib/clinical/plainDirections';

const say = (dosage = '', frequency = '', duration = '', instructions = '') =>
  plainDirections({ dosage, frequency, duration, instructions });

describe('plainDirections', () => {
  it('says the whole direction in the order a patient needs it', () => {
    expect(say('1 tab', 'BD', '5 days', 'after food')).toBe(
      '1 tablet, twice a day, after food, for 5 days'
    );
  });

  it.each([
    ['OD', 'Once a day'],
    ['BD', 'Twice a day'],
    ['b.d.', 'Twice a day'],
    ['bid', 'Twice a day'],
    ['TDS', 'Three times a day'],
    ['T.D.S.', 'Three times a day'],
    ['TID', 'Three times a day'],
    ['QID', 'Four times a day'],
    ['QDS', 'Four times a day'],
    ['HS', 'At bedtime'],
    ['OD HS', 'Once a day, at bedtime'],
    ['SOS', 'Only when needed'],
    ['PRN', 'Only when needed'],
    ['TDS PC', 'Three times a day, after food'],
    ['BD AC', 'Twice a day, before food'],
    ['twice daily', 'Twice a day'],
    ['twice_daily', 'Twice a day'],
    ['three_times_daily', 'Three times a day'],
    ['2 times a day', 'Twice a day'],
    ['2x/day', 'Twice a day'],
    ['thrice daily', 'Three times a day'],
    ['5 times a day', '5 times a day'],
    ['once a week', 'Once a week'],
    ['weekly', 'Once a week'],
    ['twice weekly', 'Twice a week'],
    ['alternate days', 'Every other day'],
    ['q6h', 'Every 6 hours'],
    ['every 8 hours', 'Every 8 hours'],
    ['8 hourly', 'Every 8 hours'],
    ['every 4-6 hours as needed', 'Every 4 to 6 hours, only when needed'],
    ['once in 3 days', 'Once every 3 days'],
    ['morning and night', 'In the morning, at night'],
    ['STAT', 'One dose straight away'],
    ['BD x 5 days', 'Twice a day, for 5 days'],
  ])('frequency %s', (written, plain) => {
    expect(say('', written)).toBe(plain);
  });

  it.each([
    ['1 tab', '1 tablet'],
    ['2 tabs', '2 tablets'],
    ['1/2 tab', 'Half a tablet'],
    ['0.5 tablet', 'Half a tablet'],
    ['1-2 tablets', '1 to 2 tablets'],
    ['500mg', '500 mg'],
    ['.5 mg', '0.5 mg'],
    ['1.0 mg', '1 mg'],
    ['5ml', '5 ml'],
    ['10 U', '10 units'],
    ['1 cap BD', '1 capsule, twice a day'],
    ['1 BD', '1, twice a day'],
  ])('dosage %s', (written, plain) => {
    expect(say(written)).toBe(plain);
  });

  it.each([
    ['1 tablet', '1-0-1', '1 tablet, in the morning and at night'],
    ['1 tab', '1-1-1', '1 tablet, in the morning, in the afternoon and at night'],
    ['500 mg', '1-0-1', '500 mg, 1 in the morning and 1 at night'],
    ['', '0-0-1', '1 at night'],
    ['', '½-0-½', 'Half in the morning and half at night'],
    ['', '1-1-1-1', '1 in the morning, 1 in the afternoon, 1 in the evening and 1 at night'],
    ['units', '10-0-8', 'Units, 10 in the morning and 8 at night'],
    ['5 ml', '1-0-1', '5 ml, in the morning and at night'],
    ['10 units', '0-0-1', '10 units, at night'],
    ['10 units', '1-0-2', '10 units, 1-0-2 (morning, afternoon, night)'],
    // The two amounts disagree, so the figures stay for the pharmacist to explain.
    ['2 tablets', '1-0-1', '2 tablets, 1-0-1 (morning, afternoon, night)'],
    ['1 tablet', '2-0-1', '1 tablet, 2-0-1 (morning, afternoon, night)'],
  ])('dosage "%s" with %s', (dosage, frequency, plain) => {
    expect(say(dosage, frequency)).toBe(plain);
  });

  it.each([
    ['5 days', 'For 5 days'],
    ['5d', 'For 5 days'],
    ['x 5 days', 'For 5 days'],
    ['for 1 week', 'For 1 week'],
    ['2 wks', 'For 2 weeks'],
    ['1 months', 'For 1 month'],
    ['5-7 days', 'For 5 to 7 days'],
    ['ongoing', 'Ongoing'],
    ['until review', 'Until review'],
    ['10', 'For 10 (days or weeks not written)'],
  ])('duration %s', (written, plain) => {
    expect(say('', '', written)).toBe(plain);
  });

  it.each([
    'EOD',
    'biweekly',
    'BF',
    'as per chart',
    'Use a BD syringe',
    '1 drop OD in the right eye',
    '5 days a week',
    '3 days',
    '12-12-26',
    'IV',
  ])('keeps "%s" as written instead of guessing', (written) => {
    expect(say('', written)).toBe(written.charAt(0).toUpperCase() + written.slice(1));
  });

  it('puts the notes of the doctor after the direction, word for word', () => {
    expect(say('1 tab', 'BD', '5 days', 'Avoid alcohol')).toBe(
      '1 tablet, twice a day, for 5 days. Avoid alcohol.'
    );
    expect(say('1 tab', 'BD', '5 days', 'After food. Do not crush, do not chew.')).toBe(
      '1 tablet, twice a day, after food, for 5 days. Do not crush. Do not chew.'
    );
  });

  it('never merges a changing dose into one sentence', () => {
    expect(say('', '1 tab BD x 5 days then 1 tab OD x 5 days')).toBe(
      '1 tablet, twice a day, for 5 days, then 1 tablet, once a day, for 5 days'
    );
    expect(say('', '1 tab BD x 5 days then see chart')).toBe('1 tab BD x 5 days then see chart');
    expect(say('', 'BD x 5 days, OD x 3 days')).toBe('BD x 5 days, OD x 3 days');
  });

  it('does not repeat itself when two fields say the same', () => {
    expect(say('1 tab BD', 'twice daily', '5 days', 'Take twice a day after meals')).toBe(
      '1 tablet, twice a day, after food, for 5 days'
    );
  });

  // The figure is the dose. Every one of these was, or could be, shown as another figure.
  it.each([
    ['.5 mg', '0.5 mg'],
    ['.25mg', '0.25 mg'],
    ['0.125 mg', '0.125 mg'],
    ['2.5 mg', '2.5 mg'],
    ['60,000 IU', '60,000 IU'],
    ['1,00,000 units', '1,00,000 units'],
    ['1,000 mg', '1,000 mg'],
    ['1,5 mg', '1,5 mg'],
    ['500/125 mg', '500/125 mg'],
    ['250mg/5ml', '250mg/5ml'],
    ['5 mg/kg', '5 mg/kg'],
    ['1-0', '1-0'],
    ['1 half tablet', '1 half tablet'],
  ])('never changes the figure in "%s"', (dosage, plain) => {
    expect(say(dosage)).toBe(plain);
    expect(say(dosage, 'BD', '5 days')).toBe(`${plain}, twice a day, for 5 days`);
  });

  it.each([
    ['1 tab BD, 2 tab HS'],
    ['1 tab morning 2 tab night'],
    ['BD/TDS'],
    ['TDS weekly'],
    ['BD x 5 days, OD x 3 days'],
  ])('keeps two directions in one field as written: %s', (frequency) => {
    expect(say('', frequency)).toBe(frequency);
  });

  it('keeps a direction that disagrees with the rest apart from it', () => {
    expect(say('1 tablet', 'BD', '', '2 tablets at night')).toBe(
      '1 tablet, twice a day. 2 tablets at night.'
    );
    expect(say('1 drop OD', 'BD')).toBe('1 drop OD, twice a day');
    expect(say('1 drop', 'BD', '', 'OD')).toBe('1 drop, twice a day. OD.');
    expect(say('1 tab', 'BD x 5 days', '3 days')).toBe(
      '1 tablet, twice a day, for 5 days. Also written: for 3 days.'
    );
  });

  it('says what the medicine is needed for', () => {
    expect(say('500 mg', 'SOS for fever')).toBe('500 mg, only when needed for fever');
    expect(say('one tablet', 'q6h prn pain')).toBe(
      '1 tablet, every 6 hours, only when needed for pain'
    );
  });

  it('returns nothing when nothing was written', () => {
    expect(plainDirections({})).toBe('');
    expect(plainDirections({ dosage: ' ', frequency: null, duration: '-' })).toBe('');
  });
});

describe('missingDirections', () => {
  it('names what is not written', () => {
    expect(missingDirections({ dosage: '1 tab', frequency: 'BD' })).toBeNull();
    expect(missingDirections({ dosage: '1 tab', frequency: '' })).toBe(
      'Not written: how often to take. Ask the pharmacist.'
    );
    expect(missingDirections({ dosage: '', frequency: '1 tab BD' })).toBeNull();
    expect(missingDirections({ frequency: '1 tab BD x 5 days then 1 tab OD' })).toBeNull();
    expect(missingDirections({})).toBe(
      'Not written: how much and how often to take. Ask the pharmacist.'
    );
  });
});

describe('courseDays', () => {
  it.each([
    ['5 days', 5],
    ['x5d', 5],
    ['5-7 days', 7],
    ['2 weeks', 14],
    ['1 month', 31],
    ['ongoing', null],
    ['10', null],
    ['until review', null],
    ['½ month', null],
    [null, null],
  ])('%s lasts %s days', (duration, days) => {
    expect(courseDays(duration)).toBe(days);
  });
});
