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

// ---- Storefront filter -------------------------------------------------------
// Storefront filters are built from product specs (ProductAttribute), not from
// variant options. A product that carries the SIM type option therefore also gets
// one spec row per SIM type it sells, always spelled like the preset so every
// product groups under the same filter values. The product page shows those rows
// as a single "SIM type" line (see mergeSimSpecs).

export interface SpecRow { keyAr: string, keyEn: string, valueAr: string, valueEn: string }

/** True for a spec row whose key is the SIM type key (either language). */
export function isSimTypeKey(attr: { keyAr?: string | null, keyEn?: string | null }): boolean {
  return normalizeName(attr.keyEn) === normalizeName(SIM_TYPE_OPTION.nameEn)
    || normalizeName(attr.keyAr) === normalizeName(SIM_TYPE_OPTION.nameAr)
}

/** Spec rows for the sold SIM values, using the preset spelling when a value matches it. */
export function simSpecRows(values: SimTypeValue[]): SpecRow[] {
  const rows: SpecRow[] = []
  const seen = new Set<string>()
  const preset = (v: SimTypeValue) => SIM_TYPE_OPTION.values.find(p =>
    normalizeName(p.valueEn) === normalizeName(v.valueEn) || normalizeName(p.valueAr) === normalizeName(v.valueAr))
  for (const v of values) {
    const p = preset(v)
    const valueEn = (p ? p.valueEn : v.valueEn || v.valueAr).trim()
    const valueAr = (p ? p.valueAr : v.valueAr || v.valueEn).trim()
    if (!valueEn || seen.has(valueEn.toLowerCase())) continue
    seen.add(valueEn.toLowerCase())
    rows.push({ keyAr: SIM_TYPE_OPTION.nameAr, keyEn: SIM_TYPE_OPTION.nameEn, valueAr, valueEn })
  }
  const order = (r: SpecRow) => {
    const i = SIM_TYPE_OPTION.values.findIndex(p => p.valueEn === r.valueEn)
    return i === -1 ? 99 : i
  }
  return rows.sort((a, b) => order(a) - order(b))
}

/** Product page: show all SIM type rows as one line, leave every other spec untouched. */
export function mergeSimSpecs<T extends SpecRow>(attrs: T[]): SpecRow[] {
  const sim = attrs.filter(a => isSimTypeKey(a))
  if (sim.length < 2) return attrs
  const merged: SpecRow = {
    keyAr: sim[0]!.keyAr,
    keyEn: sim[0]!.keyEn,
    valueAr: sim.map(a => a.valueAr).join(' · '),
    valueEn: sim.map(a => a.valueEn).join(' · '),
  }
  const out: SpecRow[] = []
  let placed = false
  for (const a of attrs) {
    if (!isSimTypeKey(a)) out.push(a)
    else if (!placed) { out.push(merged); placed = true }
  }
  return out
}
