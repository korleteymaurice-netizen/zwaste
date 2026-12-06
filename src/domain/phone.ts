/** Ghanaian phone numbers: 0XXXXXXXXX, +233XXXXXXXXX or 233XXXXXXXXX. */
export function isGhanaPhone(input: string): boolean {
  const digits = input.replace(/[\s()-]/g, '');
  return /^(0\d{9}|\+233\d{9}|233\d{9})$/.test(digits);
}

/** Local display format, e.g. "024 123 4567". */
export function formatGhanaPhone(input: string): string {
  const digits = input.replace(/[\s()-]/g, '');
  const local = digits.startsWith('+233') ? `0${digits.slice(4)}` : digits.startsWith('233') ? `0${digits.slice(3)}` : digits;
  return `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
}

/** E.164 form required by Cognito phone attributes, e.g. "+233241234567". */
export function toE164Ghana(input: string): string {
  const digits = input.replace(/[\s()-]/g, '');
  if (digits.startsWith('+233')) return digits;
  if (digits.startsWith('233')) return `+${digits}`;
  return `+233${digits.slice(1)}`;
}
