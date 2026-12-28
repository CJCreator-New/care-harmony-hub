/**
 * Groups an Indian mobile number for reading: "9840012345" becomes "+91 98400 12345".
 * Anything that is not a ten-digit Indian mobile comes back trimmed and otherwise unchanged.
 */
export function formatPhone(value: string | null | undefined): string {
  const text = (value ?? '').trim();
  const digits = text.replace(/\D/g, '').replace(/^(?:0091|91|0)(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(digits) ? `+91 ${digits.slice(0, 5)} ${digits.slice(5)}` : text;
}

/** Digits of a number without the country code or leading zero, for matching and "ends in". */
export function phoneDigits(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '').replace(/^(?:0091|91|0)(?=\d{10}$)/, '');
}
