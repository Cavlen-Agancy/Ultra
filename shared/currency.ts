/** Store currency. The store sells in Egyptian Pounds. */
export const DEFAULT_CURRENCY = 'EGP'

/** Map empty / placeholder ("XXX") currency values to EGP. */
export function normalizeCurrency(value?: string | null): string {
  const v = String(value ?? '').trim().toUpperCase()
  if (!v || v === 'XXX') return DEFAULT_CURRENCY
  return v
}
