<script setup lang="ts">
import { Plus, Trash2, Wand2 } from 'lucide-vue-next'
import { makeComboKey } from '~~/shared/variants'

interface Val { id: string, valueAr: string, valueEn: string, colorHex?: string | null }
interface Opt { id: string, nameAr: string, nameEn: string, values: Val[] }
interface Row {
  id: string
  valueIds: string[]
  sku: string
  price: string
  compareAtPrice: string
  costPrice: string
  stock: number
  isActive: boolean
  priceOnRequest: boolean
}

const props = defineProps<{
  productId: string
  initialOptions: Opt[]
  initialVariants: Array<{ id: string, optionValueIds: string[], sku: string | null, price: string | number | null, compareAtPrice: string | number | null, costPrice: string | number | null, stock: number, isActive: boolean, priceOnRequest: boolean }>
}>()
const emit = defineEmits<{ saved: [] }>()

const { locale } = useI18n()
const toast = useAdminToast()
const ar = computed(() => locale.value === 'ar')
const tr = (a: string, e: string) => (ar.value ? a : e)

const newId = () => `n${crypto.randomUUID().replace(/-/g, '').slice(0, 22)}`
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))

const options = ref<Opt[]>(props.initialOptions.map(o => ({ ...o, values: o.values.map(v => ({ ...v })) })))
const rows = ref<Row[]>(props.initialVariants.map(v => ({
  id: v.id,
  valueIds: [...v.optionValueIds],
  sku: v.sku || '',
  price: str(v.price),
  compareAtPrice: str(v.compareAtPrice),
  costPrice: str(v.costPrice),
  stock: v.stock,
  isActive: v.isActive,
  priceOnRequest: v.priceOnRequest,
})))
const draftValues = reactive<Record<string, { ar: string, en: string }>>({})
const saving = ref(false)
const dirty = ref(false)
watch([options, rows], () => { dirty.value = true }, { deep: true })

function addOption() {
  options.value.push({ id: newId(), nameAr: '', nameEn: '', values: [] })
}
function removeOption(id: string) {
  const o = options.value.find(x => x.id === id)
  options.value = options.value.filter(x => x.id !== id)
  // Existing rows lose that axis: they must be regenerated.
  if (o) rows.value = []
}
function addValue(o: Opt) {
  const d = draftValues[o.id] || { ar: '', en: '' }
  const en = d.en.trim() || d.ar.trim()
  const arv = d.ar.trim() || d.en.trim()
  if (!en) return
  if (o.values.some(v => v.valueEn.toLowerCase() === en.toLowerCase())) return
  o.values.push({ id: newId(), valueAr: arv, valueEn: en, colorHex: null })
  draftValues[o.id] = { ar: '', en: '' }
}
function removeValue(o: Opt, id: string) {
  o.values = o.values.filter(v => v.id !== id)
  rows.value = rows.value.filter(r => !r.valueIds.includes(id))
}

const valueName = (id: string) => {
  for (const o of options.value) {
    const v = o.values.find(x => x.id === id)
    if (v) return ar.value ? v.valueAr : v.valueEn
  }
  return ''
}
function rowLabel(r: Row) {
  return options.value.map(o => valueName(r.valueIds.find(id => o.values.some(v => v.id === id)) || '')).filter(Boolean).join(' / ')
}

const comboCount = computed(() => options.value.reduce((n, o) => n * Math.max(o.values.length, 0), options.value.length ? 1 : 0))

function generate() {
  const opts = options.value.filter(o => o.values.length)
  if (!opts.length || opts.length !== options.value.length) {
    toast.error(tr('أكمل الخيارات', 'Complete the options'), tr('كل خيار يحتاج قيمة واحدة على الأقل.', 'Every option needs at least one value.'))
    return
  }
  let combos: string[][] = [[]]
  for (const o of opts) combos = combos.flatMap(c => o.values.map(v => [...c, v.id]))
  if (combos.length > 500) {
    toast.error(tr('عدد التركيبات كبير', 'Too many combinations'), tr('الحد الأقصى 500 تركيبة.', 'Maximum is 500 combinations.'))
    return
  }
  const existing = new Map(rows.value.map(r => [makeComboKey(r.valueIds), r]))
  rows.value = combos.map(c => existing.get(makeComboKey(c)) || {
    id: newId(), valueIds: c, sku: '', price: '', compareAtPrice: '', costPrice: '', stock: 0, isActive: true, priceOnRequest: false,
  })
}

// Bulk apply to rows (all rows, or only rows that contain one chosen value).
const bulk = reactive({ valueId: '', field: 'price' as 'price' | 'costPrice' | 'compareAtPrice' | 'stock', amount: '' })
function applyBulk() {
  if (bulk.amount === '' || Number(bulk.amount) < 0 || !Number.isFinite(Number(bulk.amount))) return
  for (const r of rows.value) {
    if (bulk.valueId && !r.valueIds.includes(bulk.valueId)) continue
    if (bulk.field === 'stock') r.stock = Math.floor(Number(bulk.amount))
    else { r[bulk.field] = bulk.amount; if (bulk.field === 'price') r.priceOnRequest = false }
  }
}
function setOnRequest(on: boolean) {
  for (const r of rows.value) {
    if (bulk.valueId && !r.valueIds.includes(bulk.valueId)) continue
    r.priceOnRequest = on
  }
}
const allValues = computed(() => options.value.flatMap(o => o.values.map(v => ({ id: v.id, label: `${ar.value ? o.nameAr || o.nameEn : o.nameEn || o.nameAr}: ${ar.value ? v.valueAr : v.valueEn}` }))))

function rowError(r: Row): string {
  if (r.isActive && !r.priceOnRequest && (r.price === '' || Number(r.price) < 0)) return tr('السعر مطلوب', 'Price required')
  if (r.price !== '' && r.compareAtPrice !== '' && Number(r.compareAtPrice) <= Number(r.price)) return tr('سعر المقارنة أكبر من السعر', 'Compare-at must exceed price')
  return ''
}

async function save() {
  for (const o of options.value) {
    if (!o.nameEn.trim() && !o.nameAr.trim()) { toast.error(tr('اسم الخيار مطلوب', 'Option name required')); return }
    if (!o.values.length) { toast.error(tr('كل خيار يحتاج قيمة', 'Every option needs a value')); return }
  }
  if (options.value.length && !rows.value.length) { toast.error(tr('ولّد التركيبات أولاً', 'Generate combinations first')); return }
  const bad = rows.value.find(r => rowError(r))
  if (bad) { toast.error(tr('راجع الأسعار', 'Check prices'), `${rowLabel(bad)}: ${rowError(bad)}`); return }
  saving.value = true
  try {
    await $fetch(`/api/admin/products/${props.productId}/variants`, {
      method: 'PUT',
      body: {
        options: options.value.map(o => ({
          id: o.id,
          nameAr: o.nameAr.trim() || o.nameEn.trim(),
          nameEn: o.nameEn.trim() || o.nameAr.trim(),
          values: o.values.map(v => ({ id: v.id, valueAr: v.valueAr, valueEn: v.valueEn, colorHex: v.colorHex || null })),
        })),
        variants: rows.value.map(r => ({
          id: r.id,
          valueIds: r.valueIds,
          sku: r.sku || null,
          price: r.priceOnRequest || r.price === '' ? null : Number(r.price),
          compareAtPrice: r.priceOnRequest || r.compareAtPrice === '' ? null : Number(r.compareAtPrice),
          costPrice: r.costPrice === '' ? null : Number(r.costPrice),
          stock: r.stock,
          isActive: r.isActive,
          priceOnRequest: r.priceOnRequest,
        })),
      },
    })
    dirty.value = false
    toast.success(tr('تم حفظ التركيبات', 'Variants saved'))
    emit('saved')
  }
  catch (e: any) {
    toast.error(tr('تعذر الحفظ', 'Could not save'), e?.data?.statusMessage || e?.statusMessage || '')
  }
  finally {
    saving.value = false
  }
}

const inputCls = 'h-9 w-full rounded-md border bg-surface px-2 text-xs text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20'
const bd = { borderColor: 'var(--color-border)' }
</script>

<template>
  <div class="mt-8 rounded-md border bg-surface p-5 shadow-xs" :style="bd">
    <div class="mb-1 flex flex-wrap items-center justify-between gap-3">
      <h3 class="font-heading text-base font-bold text-text">{{ tr('الخيارات والتركيبات (Variants)', 'Options & variants') }}</h3>
      <button type="button" class="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-xs font-bold text-white disabled:opacity-50" :disabled="saving || !dirty" @click="save">
        {{ saving ? tr('جاري الحفظ…', 'Saving…') : tr('حفظ التركيبات', 'Save variants') }}
      </button>
    </div>
    <p class="mb-4 text-xs text-muted">
      {{ tr('أضف خيارات (مساحة، لون، رامات، Version...) ثم ولّد التركيبات وحدد سعر ومخزون كل تركيبة. عند وجود تركيبات، تُستخدم أسعارها بدل سعر المنتج أعلاه.', 'Add options (storage, color, RAM, version...), generate the combinations, then set each combination\'s price and stock. When variants exist their prices replace the product price above.') }}
    </p>

    <div class="space-y-3">
      <div v-for="o in options" :key="o.id" class="rounded-md border p-3" :style="bd">
        <div class="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <input v-model="o.nameEn" :class="inputCls" :style="bd" :placeholder="tr('اسم الخيار (إنجليزي) مثل Storage', 'Option name (EN) e.g. Storage')" dir="ltr">
          <input v-model="o.nameAr" :class="inputCls" :style="bd" :placeholder="tr('اسم الخيار (عربي) مثل السعة', 'Option name (AR) e.g. السعة')" dir="rtl">
          <button type="button" class="inline-flex h-9 items-center justify-center rounded-md px-3 text-error hover:bg-error/10" :aria-label="tr('حذف الخيار', 'Remove option')" @click="removeOption(o.id)">
            <Trash2 class="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div class="mt-2 flex flex-wrap gap-2">
          <span v-for="v in o.values" :key="v.id" class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs" :style="bd">
            <input v-model="v.colorHex" type="color" class="h-4 w-4 cursor-pointer border-0 bg-transparent p-0" :aria-label="tr('لون', 'Color')">
            {{ ar ? v.valueAr : v.valueEn }}
            <button type="button" class="text-error" :aria-label="tr('حذف القيمة', 'Remove value')" @click="removeValue(o, v.id)">×</button>
          </span>
        </div>
        <div class="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <input v-model="(draftValues[o.id] ||= { ar: '', en: '' }).en" :class="inputCls" :style="bd" :placeholder="tr('قيمة (إنجليزي) مثل 256GB', 'Value (EN) e.g. 256GB')" dir="ltr" @keydown.enter.prevent="addValue(o)">
          <input v-model="(draftValues[o.id] ||= { ar: '', en: '' }).ar" :class="inputCls" :style="bd" :placeholder="tr('قيمة (عربي) مثل 256 جيجا', 'Value (AR) e.g. 256 جيجا')" dir="rtl" @keydown.enter.prevent="addValue(o)">
          <button type="button" class="inline-flex h-9 items-center gap-1 rounded-md border px-3 text-xs font-semibold" :style="bd" @click="addValue(o)">
            <Plus class="h-3.5 w-3.5" aria-hidden="true" /> {{ tr('إضافة قيمة', 'Add value') }}
          </button>
        </div>
      </div>
    </div>

    <div class="mt-3 flex flex-wrap items-center gap-2">
      <button type="button" class="inline-flex h-9 items-center gap-1 rounded-md border px-3 text-xs font-semibold" :style="bd" :disabled="options.length >= 6" @click="addOption">
        <Plus class="h-3.5 w-3.5" aria-hidden="true" /> {{ tr('إضافة خيار', 'Add option') }}
      </button>
      <button type="button" class="inline-flex h-9 items-center gap-1 rounded-md bg-accent px-3 text-xs font-bold text-on-accent disabled:opacity-50" :disabled="!options.length" @click="generate">
        <Wand2 class="h-3.5 w-3.5" aria-hidden="true" /> {{ tr(`توليد التركيبات (${comboCount})`, `Generate combinations (${comboCount})`) }}
      </button>
    </div>

    <div v-if="rows.length" class="mt-5">
      <div class="mb-3 flex flex-wrap items-center gap-2 rounded-md border p-2.5" :style="bd">
        <span class="text-xs font-semibold text-text">{{ tr('تعديل جماعي:', 'Bulk edit:') }}</span>
        <select v-model="bulk.valueId" :class="[inputCls, '!w-auto']" :style="bd">
          <option value="">{{ tr('كل التركيبات', 'All combinations') }}</option>
          <option v-for="v in allValues" :key="v.id" :value="v.id">{{ v.label }}</option>
        </select>
        <select v-model="bulk.field" :class="[inputCls, '!w-auto']" :style="bd">
          <option value="price">{{ tr('السعر', 'Price') }}</option>
          <option value="compareAtPrice">{{ tr('سعر قبل الخصم', 'Compare-at') }}</option>
          <option value="costPrice">{{ tr('سعر الشراء', 'Cost') }}</option>
          <option value="stock">{{ tr('المخزون', 'Stock') }}</option>
        </select>
        <input v-model="bulk.amount" type="number" min="0" step="0.01" :class="[inputCls, '!w-28']" :style="bd" placeholder="0">
        <button type="button" class="h-9 rounded-md border px-3 text-xs font-semibold" :style="bd" @click="applyBulk">{{ tr('تطبيق', 'Apply') }}</button>
        <button type="button" class="h-9 rounded-md border px-3 text-xs font-semibold" :style="bd" @click="setOnRequest(true)">{{ tr('اجعلها "عند الطلب"', 'Mark price on request') }}</button>
        <button type="button" class="h-9 rounded-md border px-3 text-xs font-semibold" :style="bd" @click="setOnRequest(false)">{{ tr('إلغاء "عند الطلب"', 'Clear price on request') }}</button>
      </div>

      <div class="overflow-x-auto rounded-md border" :style="bd">
        <table class="w-full min-w-[860px] text-start text-xs">
          <thead>
            <tr class="border-b bg-border/10 text-[11px] font-semibold uppercase text-muted" :style="bd">
              <th class="px-2 py-2 text-start">{{ tr('التركيبة', 'Combination') }}</th>
              <th class="px-2 py-2 text-start">SKU</th>
              <th class="px-2 py-2 text-start">{{ tr('السعر', 'Price') }}</th>
              <th class="px-2 py-2 text-start">{{ tr('قبل الخصم', 'Compare-at') }}</th>
              <th class="px-2 py-2 text-start">{{ tr('الشراء', 'Cost') }}</th>
              <th class="px-2 py-2 text-start">{{ tr('المخزون', 'Stock') }}</th>
              <th class="px-2 py-2 text-center">{{ tr('عند الطلب', 'On request') }}</th>
              <th class="px-2 py-2 text-center">{{ tr('نشط', 'Active') }}</th>
              <th class="px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in rows" :key="r.id" class="border-b align-top" :style="bd">
              <td class="px-2 py-1.5 font-semibold text-text">
                {{ rowLabel(r) }}
                <p v-if="rowError(r)" class="text-[11px] font-medium text-error">{{ rowError(r) }}</p>
              </td>
              <td class="px-2 py-1.5"><input v-model="r.sku" :class="[inputCls, '!w-28']" :style="bd" dir="ltr"></td>
              <td class="px-2 py-1.5"><input v-model="r.price" type="number" min="0" step="0.01" :disabled="r.priceOnRequest" :class="[inputCls, '!w-28']" :style="bd" dir="ltr"></td>
              <td class="px-2 py-1.5"><input v-model="r.compareAtPrice" type="number" min="0" step="0.01" :disabled="r.priceOnRequest" :class="[inputCls, '!w-28']" :style="bd" dir="ltr"></td>
              <td class="px-2 py-1.5"><input v-model="r.costPrice" type="number" min="0" step="0.01" :class="[inputCls, '!w-28']" :style="bd" dir="ltr"></td>
              <td class="px-2 py-1.5"><input v-model.number="r.stock" type="number" min="0" step="1" :class="[inputCls, '!w-20']" :style="bd" dir="ltr"></td>
              <td class="px-2 py-2 text-center"><input v-model="r.priceOnRequest" type="checkbox" class="h-4 w-4 accent-primary"></td>
              <td class="px-2 py-2 text-center"><input v-model="r.isActive" type="checkbox" class="h-4 w-4 accent-primary"></td>
              <td class="px-2 py-1.5 text-center">
                <button type="button" class="text-error" :aria-label="tr('حذف التركيبة', 'Remove combination')" @click="rows = rows.filter(x => x.id !== r.id)"><Trash2 class="h-4 w-4" aria-hidden="true" /></button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="mt-2 text-[11px] text-muted">{{ tr('"عند الطلب": لا يظهر سعر ولا زر إضافة للسلة، ويظهر زر "اسأل عن السعر" على واتساب.', '"On request": no price or add-to-cart; shows an "Ask for price" WhatsApp button.') }}</p>
    </div>
  </div>
</template>
