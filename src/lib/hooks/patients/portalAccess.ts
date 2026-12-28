/** The sign-in works, but no patient record carries it. */
export const NO_PATIENT_RECORD = 'Failed to find patient record';
/** The sign-in itself is over. The person may well have a record, and must sign in to see it. */
export const SIGN_IN_ENDED = 'Your sign-in has ended';

/** True for the two errors that trying again cannot fix. */
export const hasNoAccess = (error: string | null | undefined) =>
  error === NO_PATIENT_RECORD || error === SIGN_IN_ENDED;
