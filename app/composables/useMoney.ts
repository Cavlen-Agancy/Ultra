import { DEFAULT_CURRENCY } from '../../shared/currency'

/**
 * Central money formatting. Ultra sells in Egyptian pounds (EGP).
 * - Arabic shows "ج.م", English shows "EGP".
 * - Digits: Latin (0-9) everywhere.
 */
export function useMoney() {
  const { locale } = useI18n()
  const currency = computed(() => (locale.value === 'ar' ? 'ج.م' : DEFAULT_CURRENCY))

  function format(amount: number | string | null | undefined, decimals = 2): string {
    const n = Number(amount) || 0
    const str = n.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })
    return `${str} ${currency.value}`
  }

  const currencyLabel = computed(() => currency.value)

  return { money: format, currencyLabel }
}
