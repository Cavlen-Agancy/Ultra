<script setup lang="ts">
import { Plus, Smartphone, Trash2, Wand2 } from 'lucide-vue-next'
import { COLOR_DUPLICATE_MESSAGE, colorNameTaken, isColorOption } from '~~/shared/colors'
import { SIM_TYPE_OPTION, isSimTypeOption } from '~~/shared/sim-types'
import { MAX_OPTIONS, makeComboKey } from '~~/shared/variants'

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
// One-click preset: the SIM type option with the configurations sold in Egypt
// already filled in, so the owner only removes what a model does not come in.
function addSimType() {
  if (options.value.some(o => isSimTypeOption(o))) {
    toast.error(
      tr('نوع الشريحة متضاف بالفعل', 'SIM type is already added'),
      tr('عدّل قيمه في الخيار اللي فوق، أو احذفه لو مش محتاجه.', 'Edit its values in the option above, or remove it if you do not need it.'),
    )
    return
  }
  if (options.value.length >= MAX_OPTIONS) {
    toast.error(tr('الحد الأقصى ٦ خيارات', 'Maximum is 6 options'))
    return
  }
  options.value.push({
    id: newId(),
    nameAr: SIM_TYPE_OPTION.nameAr,
    nameEn: SIM_TYPE_OPTION.nameEn,
    values: SIM_TYPE_OPTION.values.map(v => ({ id: newId(), valueAr: v.valueAr, valueEn: v.valueEn, colorHex: null })),
  })
}
function removeOption(id: string) {
  const o = options.value.find(x => x.id === id)
  options.value = options.value.filter(x => x.id !== id)
  // Existing rows lose that axis: they must be regenerated.
  if (o) rows.value = []
}
function addValue(o: Opt) {
  const d = draftValues[o.id] || { ar: '', en: '' }
  const en = d.en.trim()
  const arv = d.ar.trim() || d.en.trim()
  if (!arv) return
  const isColor = isColorOption(o)
  const duplicateMessage = () => toast.error(
    tr(COLOR_DUPLICATE_MESSAGE, 'This colour already exists'),
    tr('كل لون بيتكتب مرة واحدة بس، غيّر اسم اللون.', 'Each colour is listed once; use a different name.'),
  )
  const alreadyHere = o.values.some(v => v.valueAr.trim().toLowerCase() === arv.toLowerCase() || (en && v.valueEn.trim().toLowerCase() === en.toLowerCase()))
  if (alreadyHere) {
    if (isColor) duplicateMessage()
    return
  }
  // A colour is added once, whether it is typed here or on the images step.
  if (isColor && colorNameTaken(options.value, arv, en)) {
    duplicateMessage()
    return
  }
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

// Guided flow state: step 3 stays disabled (with a reason) until every option is named and has values.
const canGenerate = computed(() => options.value.length > 0
  && options.value.every(o => (o.nameAr.trim() || o.nameEn.trim()) && o.values.length > 0))
const generateHint = computed(() => {
  if (!options.value.length) return tr('ابدأ بإضافة خيار فوق (مثال: السعة).', 'Start by adding an option above (e.g. Storage).')
  if (!canGenerate.value) return tr('كل خيار محتاج اسم وقيمة واحدة على الأقل قبل التوليد.', 'Every option needs a name and at least one value before generating.')
  return tr(`هيتولد ${comboCount.value} تركيبة من ${options.value.length} خيار.`, `${comboCount.value} combinations will be generated from ${options.value.length} options.`)
})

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
          values: o.values.map(v => ({ id: v.id, valueAr: v.valueAr, valueEn: v.valueEn.trim() || v.valueAr, colorHex: v.colorHex || null })),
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
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 class="font-heading text-base font-bold text-text">{{ tr('الخيارات والتركيبات', 'Options & variants') }}</h3>
        <p class="mt-1 text-xs text-muted">
          {{ tr('التركيبة هي نسخة من نفس المنتج باختلاف السعر أو المخزون، زي: آيفون 256 جيجا أسود.', 'A variant is the same product with a different price or stock, e.g. iPhone 256GB Black.') }}
        </p>
      </div>
      <button type="button" class="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-xs font-bold text-white disabled:opacity-50" :disabled="saving || !dirty" @click="save">
        {{ saving ? tr('جاري الحفظ…', 'Saving…') : tr('حفظ التركيبات', 'Save variants') }}
      </button>
    </div>

    <details class="mt-4">
      <summary class="inline-flex cursor-pointer select-none items-center gap-1 text-xs font-bold text-primary">{{ tr('شوف مثال (منتج جاهز)', 'See an example') }}</summary>
      <div class="mt-2 space-y-2 rounded-md border bg-border/10 p-3 text-[11px] text-muted" :style="bd">
        <p><span class="font-semibold text-text">{{ tr('خيار ١: السعة', 'Option 1: Storage') }}</span> ← 128 جيجا، 256 جيجا</p>
        <p><span class="font-semibold text-text">{{ tr('خيار ٢: اللون', 'Option 2: Color') }}</span> ← أسود، أبيض</p>
        <div class="overflow-x-auto rounded-md border" :style="bd">
          <table class="w-full min-w-[520px] text-[11px]">
            <thead>
              <tr class="bg-border/20 text-muted">
                <th class="px-2 py-1.5 text-start">{{ tr('التركيبة', 'Combination') }}</th>
                <th class="px-2 py-1.5 text-start">{{ tr('السعر', 'Price') }}</th>
                <th class="px-2 py-1.5 text-start">{{ tr('المخزون', 'Stock') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr class="border-t" :style="bd"><td class="px-2 py-1.5">256 جيجا / أسود</td><td class="px-2 py-1.5">45,000</td><td class="px-2 py-1.5">3</td></tr>
              <tr class="border-t" :style="bd"><td class="px-2 py-1.5">256 جيجا / أبيض</td><td class="px-2 py-1.5">45,000</td><td class="px-2 py-1.5">1</td></tr>
              <tr class="border-t" :style="bd"><td class="px-2 py-1.5">128 جيجا / أسود</td><td class="px-2 py-1.5">39,000</td><td class="px-2 py-1.5">0</td></tr>
              <tr class="border-t" :style="bd"><td class="px-2 py-1.5">128 جيجا / أبيض</td><td class="px-2 py-1.5">39,000</td><td class="px-2 py-1.5">2</td></tr>
            </tbody>
          </table>
        </div>
        <p>{{ tr('كل صف بيتحفظ لوحده، وسعر التركيبة بيحل محل سعر المنتج الأساسي.', 'Each row is saved separately and its price replaces the base product price.') }}</p>
      </div>
    </details>

    <div class="mt-5 space-y-4">
      <div v-for="(o, idx) in options" :key="o.id" class="rounded-md border p-4" :style="bd">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="inline-flex items-center gap-2">
            <span class="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-white">{{ idx + 1 }}</span>
            <span class="text-xs font-bold text-text">{{ tr(`الخيار ${idx + 1}`, `Option ${idx + 1}`) }}</span>
          </span>
          <button type="button" class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-error hover:bg-error/10" @click="removeOption(o.id)">
            <Trash2 class="h-3.5 w-3.5" aria-hidden="true" /> {{ tr('حذف الخيار', 'Remove option') }}
          </button>
        </div>

        <div class="mt-3">
          <label class="block text-[11px] font-semibold text-text">{{ tr('١) اسم الخيار', '1) Option name') }}</label>
          <div class="mt-1.5 grid gap-2 sm:grid-cols-2">
            <input v-model="o.nameAr" :class="inputCls" :style="bd" dir="rtl" :placeholder="tr('مثال: السعة', 'e.g. Storage')">
            <input v-model="o.nameEn" :class="inputCls" :style="bd" dir="ltr" placeholder="e.g. Storage">
          </div>
        </div>

        <div class="mt-3">
          <label class="block text-[11px] font-semibold text-text">{{ tr('٢) القيم', '2) Values') }}</label>
          <div class="mt-1.5 flex flex-wrap items-center gap-2">
            <input
              v-model="(draftValues[o.id] ||= { ar: '', en: '' }).ar"
              :class="[inputCls, 'sm:!w-64']"
              :style="bd"
              dir="rtl"
              :placeholder="tr('اكتب القيمة واضغط Enter (مثال: 256 جيجا)', 'Type a value and press Enter (e.g. 256GB)')"
              @keydown.enter.prevent="addValue(o)"
            >
            <input
              v-model="(draftValues[o.id] ||= { ar: '', en: '' }).en"
              :class="[inputCls, 'sm:!w-36']"
              :style="bd"
              dir="ltr"
              :placeholder="tr('EN (اختياري)', 'EN (optional)')"
              @keydown.enter.prevent="addValue(o)"
            >
            <button type="button" class="inline-flex h-9 items-center gap-1 rounded-md bg-primary px-3 text-xs font-bold text-white" @click="addValue(o)">
              <Plus class="h-3.5 w-3.5" aria-hidden="true" /> {{ tr('إضافة', 'Add') }}
            </button>
          </div>
          <div v-if="o.values.length" class="mt-2 flex flex-wrap gap-2">
            <span v-for="v in o.values" :key="v.id" class="inline-flex items-center gap-1.5 rounded-full border bg-border/10 px-2.5 py-1 text-[11px]" :style="bd">
              <input v-model="v.colorHex" type="color" class="h-4 w-4 cursor-pointer border-0 bg-transparent p-0" :aria-label="tr('لون', 'Color')">
              <span class="font-semibold text-text">{{ ar ? v.valueAr : (v.valueEn || v.valueAr) }}</span>
              <input v-model="v.valueEn" class="w-20 border-0 bg-transparent p-0 text-[11px] text-muted focus:outline-none" dir="ltr" placeholder="EN">
              <button type="button" class="px-0.5 text-error" :aria-label="tr('حذف القيمة', 'Remove value')" @click="removeValue(o, v.id)">×</button>
            </span>
          </div>
          <p v-else class="mt-2 text-[11px] text-muted">
            {{ tr('لسه مفيش قيم. اكتب أول قيمة فوق واضغط Enter.', 'No values yet. Type the first one above and press Enter.') }}
          </p>
        </div>
      </div>

      <div v-if="options.length < MAX_OPTIONS" class="space-y-2">
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" class="inline-flex h-9 items-center gap-1 rounded-md border px-3 text-xs font-semibold text-text" :style="bd" @click="addOption">
            <Plus class="h-3.5 w-3.5" aria-hidden="true" /> {{ options.length ? tr('إضافة خيار تاني', 'Add another option') : tr('إضافة خيار', 'Add option') }}
          </button>
          <button type="button" class="inline-flex h-9 items-center gap-1 rounded-md border border-primary bg-primary/5 px-3 text-xs font-bold text-primary hover:bg-primary/10" @click="addSimType">
            <Smartphone class="h-3.5 w-3.5" aria-hidden="true" /> {{ tr('إضافة نوع الشريحة', 'Add SIM type') }}
          </button>
        </div>
        <p class="text-[11px] text-muted">
          {{ tr('زرار نوع الشريحة بيضيف الخيار بقيمه جاهزة (شريحة واحدة، شريحتين، نانو + eSIM، شريحتين eSIM، eSIM فقط). الغي اللي مش بتبيعه وبعدين ولّد التركيبات.', 'The SIM type button adds the option with its values ready (Single SIM, Dual SIM, Nano-SIM + eSIM, Dual eSIM, eSIM only). Remove what you do not sell, then generate the combinations.') }}
        </p>
      </div>
    </div>

    <div class="mt-5 rounded-md border p-4" :style="bd">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="text-xs font-bold text-text">{{ tr('٣) توليد التركيبات', '3) Generate combinations') }}</p>
          <p class="mt-1 text-[11px] text-muted">{{ generateHint }}</p>
        </div>
        <button type="button" class="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-xs font-bold text-white disabled:opacity-50" :disabled="!canGenerate" @click="generate">
          <Wand2 class="h-3.5 w-3.5" aria-hidden="true" /> {{ tr(`توليد ${comboCount} تركيبة`, `Generate ${comboCount} combinations`) }}
        </button>
      </div>
    </div>

    <div v-if="rows.length" class="mt-5">
      <div class="mb-3 flex flex-wrap items-center gap-2 rounded-md border p-2.5" :style="bd">
        <span class="text-xs font-semibold text-text">{{ tr('تعديل جماعي:', 'Bulk edit:') }}</span>
        <select v-model="bulk.valueId" :class="[inputCls, '!w-56']" :style="bd">
          <option value="">{{ tr('كل التركيبات', 'All combinations') }}</option>
          <option v-for="v in allValues" :key="v.id" :value="v.id">{{ v.label }}</option>
        </select>
        <select v-model="bulk.field" :class="[inputCls, '!w-40']" :style="bd">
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
              <th class="px-2 py-2 text-start">{{ tr('التكلفة', 'Cost') }}</th>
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
