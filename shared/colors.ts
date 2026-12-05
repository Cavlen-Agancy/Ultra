// Colour detection shared by the admin panel and the storefront.
// A product's colours are the values of its colour options. An option counts as
// a colour option when its name says so (AR/EN) or when any of its values has a
// swatch colour picked.

export interface ColorValueLike {
  id: string
  valueAr: string
  valueEn: string
  colorHex?: string | null
}

export interface ColorOptionLike {
  id: string
  nameAr: string
  nameEn: string
  values: ColorValueLike[]
}

/** Shown whenever the owner adds a colour that is already on the product. */
export const COLOR_DUPLICATE_MESSAGE = 'اللون ده موجود قبل كده'

const COLOR_WORD = /(ألوان|الوان|لون|colou?rs?)/i

export function isColorOption(option: ColorOptionLike): boolean {
  if (COLOR_WORD.test(option.nameEn || '') || COLOR_WORD.test(option.nameAr || '')) return true
  return option.values.some(v => Boolean(v.colorHex))
}

export function colorOptions(options?: ColorOptionLike[] | null): ColorOptionLike[] {
  return (options || []).filter(isColorOption)
}

/** Loose comparison key: case, spaces, Arabic diacritics and letter shapes. */
export function normalizeColorName(name: string): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
}

/** True when the name is already used by a colour of this product. */
export function colorNameTaken(options: ColorOptionLike[] | null | undefined, nameAr: string, nameEn?: string | null): boolean {
  const taken = new Set<string>()
  for (const option of colorOptions(options)) {
    for (const value of option.values) {
      if (value.valueAr) taken.add(normalizeColorName(value.valueAr))
      if (value.valueEn) taken.add(normalizeColorName(value.valueEn))
    }
  }
  return [nameAr, nameEn || '']
    .filter(Boolean)
    .some(name => taken.has(normalizeColorName(String(name))))
}

/** How many times each colour name appears, for duplicate-growth checks. */
export function colorNameCounts(options: ColorOptionLike[] | null | undefined): Map<string, number> {
  const counts = new Map<string, number>()
  for (const option of colorOptions(options)) {
    for (const value of option.values) {
      const key = normalizeColorName(value.valueAr || value.valueEn || '')
      if (!key) continue
      counts.set(key, (counts.get(key) || 0) + 1)
    }
  }
  return counts
}
