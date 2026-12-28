import { describe, expect, it } from 'vitest';
import {
  sanitizeLogMessage,
  sanitizeSearchQuery,
  sanitizeUrl,
  toIlikePattern,
} from '@/utils/sanitize';
import { maskPHI } from '@/utils/logger';

describe('search text', () => {
  it.each(["' OR '1'='1", "'; DROP TABLE patients; --", "admin'--", '100%', 'a_b', 'x/**/y'])(
    'loses the characters that mean something to the database: %s',
    (typed) => {
      expect(sanitizeSearchQuery(typed)).not.toMatch(/--|\/\*|\*\/|['";\\%_]/);
      expect(toIlikePattern(typed)).toMatch(/^%[^%_]+%$/);
    }
  );

  it('makes no pattern from nothing, which would match every row', () => {
    expect(toIlikePattern('')).toBe('');
    expect(toIlikePattern('%_%')).toBe('');
  });
});

describe('links', () => {
  it.each(['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', 'vbscript:x'])(
    'refuses %s',
    (url) => expect(sanitizeUrl(url)).toBe('')
  );

  it.each(['/dashboard', '#top', 'https://example.org/a', 'tel:+914428000000'])('keeps %s', (url) =>
    expect(sanitizeUrl(url)).toBe(url)
  );
});

describe('logs', () => {
  it('replace what identifies a patient and keep the rest', () => {
    const line = sanitizeLogMessage(
      'Timeout for john.doe@hospital.com, 555-123-4567, SSN 123-45-6789'
    );
    expect(line).toContain('Timeout for');
    expect(line).not.toMatch(/john|555-123|123-45/);
  });

  it.each(['123-45-6789', '555-123-4567', 'patient@hospital.com', '12345-6789'])(
    'mask the value %s as a whole',
    (value) => expect(maskPHI(value)).toBe('[REDACTED]')
  );
});
