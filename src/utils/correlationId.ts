/**
 * One id per browser session, so that the log lines of one visit can be found together.
 * Format: hosp_{hospitalId}_{timestamp}_{random}
 */

import { createLogger, redactForLog } from '@/utils/logger';

const log = createLogger('correlation');

let currentCorrelationId = '';

function generateCorrelationId(hospitalId?: string): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 8);
  const prefix = hospitalId ? `hosp_${hospitalId}` : 'trace';

  return `${prefix}_${timestamp}_${random}`;
}

/**
 * Set correlation ID for this context
 * Should be called at request entry point
 */
export function setCorrelationId(id: string, hospitalId?: string): string {
  currentCorrelationId = id || generateCorrelationId(hospitalId);

  // Also store in sessionStorage for browser persistence
  if (typeof window !== 'undefined') {
    sessionStorage.setItem('correlationId', currentCorrelationId);
  }

  return currentCorrelationId;
}

/**
 * Get the current correlation ID
 * Creates new one if none exists
 */
export function getCorrelationId(hospitalId?: string): string {
  if (currentCorrelationId) {
    return currentCorrelationId;
  }

  // Try to retrieve from sessionStorage
  if (typeof window !== 'undefined') {
    const stored = sessionStorage.getItem('correlationId');
    if (stored) {
      currentCorrelationId = stored;
      return stored;
    }
  }

  // Generate new
  return setCorrelationId('', hospitalId);
}

// S0-02 / PERF-01: `window.fetch` is not patched. Headers added to every request made the browser
// ask the Edge Functions for permission first, which they refused.

/**
 * Log a clinical event with correlation ID context
 * Use for audit trail and observability
 */
export function logClinicalEvent(
  eventType: string,
  details: Record<string, any>,
  level: 'info' | 'warn' | 'error' = 'info'
): void {
  const correlationId = getCorrelationId();

  // Details are redacted before they are sent or logged (no names, MRN, DOB, notes, contact data).
  const logEntry = {
    timestamp: new Date().toISOString(),
    eventType,
    correlationId,
    ...(redactForLog(details) as Record<string, any>),
  };

  log[level](`clinical event: ${eventType}`, logEntry);
}
