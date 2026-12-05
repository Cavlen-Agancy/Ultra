// SIM types sold in Egypt, offered as a one-click preset on the admin options step.
//
// Grounding: all four Egyptian carriers sell eSIM next to physical SIMs (Vodafone,
// Orange, WE and e& all publish eSIM pages), and phones sold in Egypt come in these
// configurations: single nano-SIM, dual nano-SIM (e.g. Redmi Note 14 on 2B), nano-SIM
// + eSIM (e.g. Galaxy S25, iPhone 17 Pro Max on 2B), dual eSIM, and eSIM-only imports
// (US models). The store owner removes whatever a given model does not come in.

export interface SimTypeValue { valueAr: string, valueEn: string }

export const SIM_TYPE_OPTION: { nameAr: string, nameEn: string, values: SimTypeValue[] } = {
  nameAr: 'نوع الشريحة',
  nameEn: 'SIM type',
  values: [
    { valueAr: 'شريحة واحدة', valueEn: 'Single SIM' },
    { valueAr: 'شريحتين', valueEn: 'Dual SIM' },
    { valueAr: 'نانو + eSIM', valueEn: 'Nano-SIM + eSIM' },
    { valueAr: 'شريحتين eSIM', valueEn: 'Dual eSIM' },
    { valueAr: 'eSIM فقط', valueEn: 'eSIM only' },
  ],
}

// "شريحة" is often typed with ه instead of ة, and hamza shapes vary, so compare
// on a normalized copy: no diacritics, alef variants unified, ة -> ه.
function normalizeName(value?: string | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
}

const SIM_WORD = /(شريح|شرائ|\bsims?\b|e-?sim)/

/** True when an option already is the SIM-type option (either language). */
export function isSimTypeOption(option: { nameAr?: string | null, nameEn?: string | null }): boolean {
  return SIM_WORD.test(normalizeName(option.nameEn)) || SIM_WORD.test(normalizeName(option.nameAr))
}
