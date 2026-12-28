/**
 * useClinicalMetrics Hook
 *
 * Typed helpers for recording clinical workflow spans, metrics and events
 * (prescription, lab, appointment, vital signs) through `@/utils/telemetry`,
 * which writes to the PHI-redacting client logger.
 */

import { useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { createClinicalSpan, recordClinicalMetric } from '@/utils/telemetry';
import { getCorrelationId, logClinicalEvent } from '@/utils/correlationId';
import { captureException } from '@/lib/monitoring/sentry';

interface ClinicalMetricsOptions {
  workflowType?: 'prescription' | 'lab' | 'appointment' | 'vital' | 'consultation' | 'billing';
  operationName: string;
  attributes?: Record<string, string | number | boolean>;
}

export function useClinicalMetrics() {
  const { hospital, profile, primaryRole } = useAuth();

  /**
   * Create a span for a clinical operation (prescription, lab order, etc.)
   * Automatically injects correlation ID and trace context
   */
  const recordOperation = useCallback(
    async <T>(options: ClinicalMetricsOptions, operation: () => Promise<T>): Promise<T> => {
      const startTime = performance.now();
      const correlationId = getCorrelationId(hospital?.id);

      createClinicalSpan(options.operationName, {
        'workflow.type': options.workflowType || 'unknown',
        'hospital.id': hospital?.id || 'unknown',
        'user.role': primaryRole || 'unknown',
        'user.id': profile?.id || 'unknown',
        'correlation.id': correlationId,
        ...options.attributes,
      });

      try {
        const result = await operation();
        const duration = performance.now() - startTime;

        // Record latency metric
        recordClinicalMetric(`${options.operationName}_latency`, duration, {
          'workflow.type': options.workflowType || 'unknown',
          'hospital.id': hospital?.id || 'unknown',
          status: 'success',
          ...options.attributes,
        });

        // Log clinical event
        logClinicalEvent(
          `${options.workflowType || 'operation'}.completed`,
          {
            operation: options.operationName,
            duration,
            attributes: options.attributes,
          },
          'info'
        );

        return result;
      } catch (error) {
        const duration = performance.now() - startTime;

        // Record error metric
        recordClinicalMetric(`${options.operationName}_latency`, duration, {
          'workflow.type': options.workflowType || 'unknown',
          'hospital.id': hospital?.id || 'unknown',
          status: 'error',
          ...options.attributes,
        });

        // Log error event and capture to error tracking
        logClinicalEvent(
          `${options.workflowType || 'operation'}.failed`,
          {
            operation: options.operationName,
            error: error instanceof Error ? error.message : String(error),
            duration,
          },
          'error'
        );

        captureException(error instanceof Error ? error : new Error(String(error)), {
          context: options.operationName,
          severity: 'error',
          attributes: {
            workflowType: options.workflowType,
            operationName: options.operationName,
            correlationId,
            hospitalId: hospital?.id,
            ...options.attributes,
          },
        });

        throw error;
      }
    },
    [hospital?.id, profile?.id, primaryRole]
  );

  return { recordOperation };
}
