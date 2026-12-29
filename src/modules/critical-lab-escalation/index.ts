/**
 * Critical laboratory values: normal and critical ranges for the screen, and the client of the
 * `critical-lab-check` server function.
 *
 * The calls after 0, 5 and 10 minutes (ADR-0005) run on the server, in
 * `supabase/functions/critical-lab-check/`. Nothing in the browser starts or stops them, except a
 * read-back recorded through `acknowledgeCriticalLabAlert`.
 */
export {
  type DemographicRange,
  type LabPatientContext,
  type LabParameterDefinition,
  type LabPanelDefinition,
  type ParameterEvaluationStatus,
  type ParameterEvaluationResult,
  type PanelEvaluationResult,
  STANDARD_LAB_PANELS,
  matchLabPanel,
  ADULT_AGE,
  labPatientContext,
  resolveParameterForPatient,
  evaluateNumericParameter,
  evaluateLabPanel,
} from './core/labPanels';

export {
  CRITICAL_LAB_CHECK_FUNCTION,
  buildCriticalLabCheckPayload,
  shouldRunServerCriticalCheck,
  interpretCriticalLabCheckResponse,
  interpretAcknowledgeResponse,
  runCriticalLabCheck,
  acknowledgeCriticalLabAlert,
  type CriticalLabCheckAnalyte,
  type CriticalLabCheckPayload,
  type CriticalLabCheckOutcome,
  type AcknowledgeOutcome,
  type ReadBackDetails,
} from './criticalLabCheckClient';
