import { describe, expect, it } from 'vitest';

import { temperatureLabel } from '@/lib/temperatureLabel';

describe('temperatureLabel', () => {
  it('labels what staff enter as °C and older Fahrenheit rows as °F', () => {
    expect(temperatureLabel(37)).toBe('°C');
    expect(temperatureLabel('41.5')).toBe('°C');
    expect(temperatureLabel(98.6)).toBe('°F');
  });
});
