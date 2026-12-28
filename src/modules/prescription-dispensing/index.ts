/**
 * Pharmacist-gated dispensing (ADR-0004): which prescriptions can be given out, how many of each
 * medicine were given, which stock item it comes from, and the order in which it is saved.
 */
export {
  ASKABLE_STATUSES,
  FINISHED_STATUSES,
  OPEN_STATUSES,
  canAsk,
  canDispense,
  isOpen,
  statusInWords,
} from './lib/status';
export { asFreeText, isGivenRecord, itemProgress, type ItemProgress } from './lib/given';
export {
  changeStock,
  isExpired,
  matchDoubt,
  needsSecondCheck,
  productKey,
  substitutesFor,
  suggestStock,
  type MatchDoubt,
  type StockChange,
  type StockItem,
} from './lib/stock';
export {
  DispenseRefused,
  dispensePrescription,
  sourceInWords,
  type DispenseLine,
  type DispenseRequest,
  type DispenseResult,
  type LineOutcome,
  type Source,
} from './lib/dispense';
