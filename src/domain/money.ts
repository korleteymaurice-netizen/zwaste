/** Formats a Ghana cedi amount, e.g. "GH₵ 120.00". */
export function formatGHS(amount: number): string {
  return `GH₵ ${amount.toLocaleString('en-GH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Parses a user-entered GH₵ amount. Returns null when not a valid non-negative number. */
export function parseGHS(input: string): number | null {
  const cleaned = input.replace(/[,\sGH₵]/g, '');
  if (cleaned === '') return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100) / 100;
}
