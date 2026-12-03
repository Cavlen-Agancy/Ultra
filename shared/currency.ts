// One place for the store currency. Ultra sells in Egyptian pounds.
// "XXX" (the old placeholder) and empty values are treated as the default.
export const DEFAULT_CURRENCY = 'EGP'

export function normalizeCurrency(value: unknown): string {
  const v = String(value ?? '').trim().toUpperCase()
  return v && v !== 'XXX' ? v : DEFAULT_CURRENCY
}
