/**
 * Correlation ID & Trace Context Management for CareSync
 *
 * Manages request-scoped correlation IDs across:
 * - React components
 * - API calls (fetch/XHR)
 * - Span headers and attributes
 * - Server logs (for request tracing)
 *
 * Correlation ID format: HOSP-{hospitalId}-{timestamp}-{randomId}
 * Enables end-to-end request tracing across frontend → backend layers
 */

import { createLogger, redactForLog } from '@/utils/logger';

const log = createLogger('correlation');

export interface TraceContext {
  traceId: string;
  spanId: string;
  traceFlags: string;
  traceState?: string;
}

// Store for correlation ID and trace context (works in both browser and Node.js)
const correlationIdStorage = new Map<string, string>();
const traceContextStorage = new Map<string, TraceContext>();

let currentCorrelationId = '';
let currentTraceContext: TraceContext | null = null;

/**
 * Generate a unique correlation ID for request tracing
 *
 * Format: hosp_{hospitalId}_{timestamp}_{random}
 */
export function generateCorrelationId(hospitalId?: string): string {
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

/**
 * Set trace context (W3C Trace Context format)
 */
export function setTraceContext(context: Partial<TraceContext>): void {
  currentTraceContext = context as TraceContext;

  if (typeof window !== 'undefined') {
    sessionStorage.setItem('traceContext', JSON.stringify(context));
  }
}

/**
 * Get current trace context
 */
export function getTraceContext(): Partial<TraceContext> | null {
  if (currentTraceContext) {
    return currentTraceContext;
  }

  if (typeof window !== 'undefined') {
    const stored = sessionStorage.getItem('traceContext');
    if (stored) {
      try {
        currentTraceContext = JSON.parse(stored);
        return currentTraceContext;
      } catch (e) {
        console.warn('[CorrelationID] Failed to parse stored trace context');
      }
    }
  }

  return null;
}

/**
 * True when the request goes to the page's own origin. Correlation headers are
 * not CORS-safelisted, so adding them to a cross-origin request forces a
 * preflight that most third parties (and, until their allow-list is updated
 * and redeployed, the Supabase Edge Functions) reject (PERF-01).
 */
function isSameOriginRequest(url: string | URL | Request): boolean {
  if (typeof window === 'undefined' || !window.location) return false;
  try {
    const raw = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
    return new URL(raw, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
}

/**
 * Add correlation ID to Fetch API before sending requests
 * Wrap a fetch explicitly (no global install; S0-02)
 *
 * Only same-origin requests are tagged; cross-origin requests (Supabase REST,
 * Auth, Edge Functions, RxNorm, ...) pass through untouched.
 */
export function injectCorrelationIdIntoFetch(originalFetch: typeof fetch): typeof fetch {
  const wrapped = function (url: string | URL | Request, init?: RequestInit) {
    if (!isSameOriginRequest(url)) {
      return originalFetch(url, init);
    }

    const correlationId = getCorrelationId();
    const traceContext = getTraceContext();

    // Start from the Request's own headers when no init headers are given, so
    // fetch(new Request(...)) does not lose them.
    const baseHeaders =
      init?.headers ??
      (typeof Request !== 'undefined' && url instanceof Request ? url.headers : undefined);
    const headers = new Headers(baseHeaders || {});
    headers.set('x-correlation-id', correlationId);

    if (traceContext) {
      headers.set('x-trace-context', JSON.stringify(traceContext));
    }

    return originalFetch(url, {
      ...init,
      headers,
    });
  };
  (wrapped as any).__correlationIdInterceptor = true;
  return wrapped as typeof fetch;
}

// S0-02 / PERF-01: there is deliberately no global `window.fetch` patch.
// Replacing fetch app-wide added non-safelisted headers to cross-origin
// Supabase calls and broke Edge Function preflights. Use `correlatedFetch` or
// `injectCorrelationIdIntoFetch(fetch)` explicitly for first-party requests.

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
  const traceContext = getTraceContext();

  // Details are redacted before they are sent or logged (no names, MRN, DOB, notes, contact data).
  const logEntry = {
    timestamp: new Date().toISOString(),
    eventType,
    correlationId,
    traceContext,
    ...(redactForLog(details) as Record<string, any>),
  };

  log[level](`clinical event: ${eventType}`, logEntry);
}
