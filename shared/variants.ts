export const MAX_OPTIONS = 6
export const MAX_VALUES_PER_OPTION = 40
export const MAX_VARIANTS = 500

export function makeComboKey(valueIds: string[]): string {
  return [...valueIds].sort().join('|')
}

export interface VariantLabelOption { id: string, nameAr: string, nameEn: string, values: { id: string, valueAr: string, valueEn: string }[] }

/** "256GB / Black / eSIM" in the given language, following option order. */
export function variantLabel(options: VariantLabelOption[], valueIds: string[], lang: 'ar' | 'en'): string {
  const parts: string[] = []
  for (const o of options) {
    const v = o.values.find(val => valueIds.includes(val.id))
    if (v) parts.push(lang === 'ar' ? v.valueAr : v.valueEn)
  }
  return parts.join(' / ')
}
