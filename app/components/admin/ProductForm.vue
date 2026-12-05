<script setup lang="ts">
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  File,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  Play,
  Plus,
  Save,
  Tag,
  Trash2,
  UploadCloud,
  Video,
} from 'lucide-vue-next'

import { colorOptions } from '~~/shared/colors'

import AdminRichEditor from './AdminRichEditor.vue'

const { currencyLabel } = useMoney()

interface Category {
  id: string
  nameAr: string
  nameEn: string
  slug: string
}
interface Attr {
  keyAr: string
  keyEn: string
  valueAr: string
  valueEn: string
}
interface ProductImage {
  id?: string
  path: string
  file?: File
  sortOrder: number
  isCover: boolean
  colorValueId?: string | null
}
interface ProductVideo {
  id?: string
  type: string
  url: string
  file?: File
}
interface ProductDocument {
  id?: string
  labelAr: string
  labelEn: string
  filePath: string
  fileType: string
  sortOrder: number
  file?: File
}
interface Existing {
  id: string
  nameAr: string
  nameEn: string
  slug: string
  descriptionAr: string | null
  descriptionEn: string | null
  price: string | number
  compareAtPrice: string | number | null
  costPrice?: string | number | null
  stock?: number
  minStock?: number
  categoryId: string
  categoryIds?: string[]
  categories?: Category[]
  isActive: boolean
  attributes: Attr[]
  seo: Record<string, string | null> | null
  images: ProductImage[]
  video?: ProductVideo | null
  documents?: ProductDocument[]
  hasVariants?: boolean
  options?: Array<{ id: string, nameAr: string, nameEn: string, values: Array<{ id: string, valueAr: string, valueEn: string, colorHex?: string | null }> }>
  variants?: Array<{ id: string, optionValueIds: string[], sku: string | null, price: string | number | null, compareAtPrice: string | number | null, costPrice: string | number | null, stock: number, isActive: boolean, priceOnRequest: boolean }>
}

const props = defineProps<{ existing?: Existing | null }>()

const { t, locale } = useI18n()
const localePath = useLocalePath()
const fetch = useRequestFetch()
const toast = useAdminToast()

const { data: catData } = await useAsyncData('product-form-categories', () =>
  fetch<{ categories: Category[] }>('/api/categories'),
)

const step = ref(1)

// Deep link from the create-flow variants CTA: /admin/products/new?step=2 or edit?step=2#variants
const route = useRoute()
const linkedStep = Number(route.query.step)
if (Number.isInteger(linkedStep) && linkedStep >= 1 && linkedStep <= 5) {
  step.value = linkedStep
}
onMounted(() => {
  if (route.hash === '#variants') {
    nextTick(() => {
      document.getElementById('variants')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  }
})
const error = ref('')
const stepErrors = ref<Record<number, string>>({})
const saving = ref(false)

const form = reactive({
  nameAr: props.existing?.nameAr || '',
  nameEn: props.existing?.nameEn || '',
  slug: props.existing?.slug || '',
  categoryId: props.existing?.categoryId || '',
  categoryIds: props.existing?.categoryIds
    ?? (props.existing?.categories ? props.existing.categories.map(c => c.id) : undefined)
    ?? (props.existing?.categoryId ? [props.existing.categoryId] : []),
  descriptionAr: props.existing?.descriptionAr || '',
  descriptionEn: props.existing?.descriptionEn || '',
  isActive: props.existing?.isActive ?? true,
  price: props.existing ? String(props.existing.price) : '',
  compareAtPrice: props.existing?.compareAtPrice ? String(props.existing.compareAtPrice) : '',
  costPrice: props.existing?.costPrice !== undefined && props.existing?.costPrice !== null ? String(props.existing.costPrice) : '',
  stock: props.existing?.stock ?? 0,
  minStock: props.existing?.minStock ?? 5,
  attributes: (props.existing?.attributes || []).map(a => ({ ...a })),
  metaTitleAr: props.existing?.seo?.metaTitleAr || '',
  metaTitleEn: props.existing?.seo?.metaTitleEn || '',
  metaDescriptionAr: props.existing?.seo?.metaDescriptionAr || '',
  metaDescriptionEn: props.existing?.seo?.metaDescriptionEn || '',
  keywords: props.existing?.seo?.keywords || '',
  geoContent: props.existing?.seo?.geoContent || '',
})

// Change 7: Tag input state for keywords
const keywordInput = ref('')
const keywordTags = ref<string[]>(
  props.existing?.seo?.keywords
    ? props.existing.seo.keywords.split(',').map(s => s.trim()).filter(Boolean)
    : []
)

function addKeyword() {
  const val = keywordInput.value.replace(/,/g, '').trim()
  if (!val) return
  if (keywordTags.value.length >= 20) return
  if (!keywordTags.value.includes(val)) {
    keywordTags.value.push(val)
    form.keywords = keywordTags.value.join(', ')
  }
  keywordInput.value = ''
}

function handleKeywordKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' || e.key === ',') {
    e.preventDefault()
    addKeyword()
  }
  else if (e.key === 'Backspace' && !keywordInput.value && keywordTags.value.length > 0) {
    removeKeyword(keywordTags.value.length - 1)
  }
}

function removeKeyword(index: number) {
  keywordTags.value.splice(index, 1)
  form.keywords = keywordTags.value.join(', ')
}

// Local state for media (purely client-collected until single final save)
const localImages = ref<ProductImage[]>([
  ...(props.existing?.images || []).map((img, idx) => ({
    ...img,
    colorValueId: img.colorValueId || null,
    isCover: idx === 0,
  })),
])
const deletedImageIds = ref<string[]>([])

// Colours of this product: the values of its colour options. Colours are added
// in the options step; the button further down adds one from here for products
// sold without combinations.
const colors = ref<Array<{ id: string, valueAr: string, valueEn: string, colorHex: string | null }>>(
  colorOptions((props.existing?.options || []) as never).flatMap(o => o.values.map(v => ({
    id: v.id,
    valueAr: v.valueAr,
    valueEn: v.valueEn,
    colorHex: v.colorHex || null,
  }))),
)
const newColor = reactive({ ar: '', en: '', hex: '#000000' })
const addingColor = ref(false)

async function addColor() {
  const nameAr = newColor.ar.trim()
  const nameEn = newColor.en.trim()
  if (!nameAr && !nameEn) return
  const productId = props.existing?.id
  if (!productId) {
    toast.warning(
      locale.value === 'ar' ? 'احفظ المنتج الأول' : 'Save the product first',
      locale.value === 'ar' ? 'تقدر تضيف ألوان بعد أول حفظ للمنتج.' : 'You can add colours once the product is saved.',
    )
    return
  }
  addingColor.value = true
  try {
    const res = await $fetch<{
      option: { id: string }
      values: Array<{ id: string, valueAr: string, valueEn: string, colorHex: string | null }>
    }>(`/api/admin/products/${productId}/colors`, {
      method: 'POST',
      body: { nameAr: nameAr || nameEn, nameEn: nameEn || nameAr, colorHex: newColor.hex },
    })
    colors.value = res.values.map(v => ({ id: v.id, valueAr: v.valueAr, valueEn: v.valueEn, colorHex: v.colorHex }))
    newColor.ar = ''
    newColor.en = ''
    newColor.hex = '#000000'
    toast.success(locale.value === 'ar' ? 'تمت إضافة اللون' : 'Colour added')
  }
  catch (e: any) {
    toast.error(
      locale.value === 'ar' ? 'مش هنضيف اللون' : 'Could not add the colour',
      e?.data?.statusMessage || e?.statusMessage || '',
    )
  }
  finally {
    addingColor.value = false
  }
}

const video = ref<ProductVideo | null>(props.existing?.video ? { ...props.existing.video } : null)
const videoMode = ref<'url' | 'upload'>('url')
const videoUrlInput = ref('')
const removeVideoOnSave = ref(false)

const localDocuments = ref<ProductDocument[]>([
  ...(props.existing?.documents || []).map(d => ({ ...d })),
])
const deletedDocIds = ref<string[]>([])
const docFile = ref<File | null>(null)
const docLabelEn = ref('')
const docLabelAr = ref('')

const isEditMode = computed(() => Boolean(props.existing?.id))

const steps = computed(() => [
  { id: 1, label: locale.value === 'ar' ? 'المعلومات الأساسية' : 'Basic info', icon: Layers },
  { id: 2, label: locale.value === 'ar' ? 'التسعير' : 'Pricing', icon: Tag },
  { id: 3, label: locale.value === 'ar' ? 'المواصفات' : 'Attributes', icon: Plus },
  { id: 4, label: locale.value === 'ar' ? 'الصور والوسائط' : 'Images & Media', icon: ImageIcon },
  { id: 5, label: locale.value === 'ar' ? 'السيو والذكاء الاصطناعي' : 'SEO & AI', icon: Globe },
])

function validateStep(s: number, silent = false): boolean {
  delete stepErrors.value[s]
  if (!silent) error.value = ''

  if (s === 1) {
    if (!form.nameAr.trim() || !form.nameEn.trim() || !form.categoryIds.length) {
      const msg = locale.value === 'ar' ? 'الاسم باللغتين واختيار الفئة حقول مطلوبة.' : 'Name (AR/EN) and category are required.'
      stepErrors.value[1] = msg
      if (!silent) error.value = msg
      return false
    }
  }

  if (s === 2) {
    const price = Number(form.price)
    if (!form.price || !Number.isFinite(price) || price < 0) {
      const msg = locale.value === 'ar' ? 'يرجى إدخال سعر صحيح للمنتج.' : 'Valid price is required.'
      stepErrors.value[2] = msg
      if (!silent) error.value = msg
      return false
    }
    if (form.compareAtPrice !== '') {
      const c = Number(form.compareAtPrice)
      if (!Number.isFinite(c) || c <= price) {
        const msg = locale.value === 'ar' ? 'سعر المقارنة (قبل الخصم) يجب أن يكون أكبر من السعر الفعلي.' : 'Compare-at price must be greater than active price.'
        stepErrors.value[2] = msg
        if (!silent) error.value = msg
        return false
      }
    }
    if (form.costPrice !== '' && (Number.isNaN(Number(form.costPrice)) || Number(form.costPrice) < 0)) {
      const msg = locale.value === 'ar' ? 'يرجى إدخال سعر شراء صحيح.' : 'Valid cost price is required.'
      stepErrors.value[2] = msg
      if (!silent) error.value = msg
      return false
    }
    if (!Number.isInteger(Number(form.stock)) || Number(form.stock) < 0) {
      const msg = locale.value === 'ar' ? 'يرجى إدخال كمية مخزون صحيحة.' : 'Valid stock quantity is required.'
      stepErrors.value[2] = msg
      if (!silent) error.value = msg
      return false
    }
    if (!Number.isInteger(Number(form.minStock)) || Number(form.minStock) < 0) {
      const msg = locale.value === 'ar' ? 'يرجى إدخال حد أدنى صحيح للمخزون.' : 'Valid minimum stock is required.'
      stepErrors.value[2] = msg
      if (!silent) error.value = msg
      return false
    }
  }

  if (s === 3) {
    for (const a of form.attributes) {
      const hasAny = a.keyEn.trim() || a.keyAr.trim() || a.valueEn.trim() || a.valueAr.trim()
      if (hasAny) {
        if ((!a.keyEn.trim() && !a.keyAr.trim()) || (!a.valueEn.trim() && !a.valueAr.trim())) {
          const msg = locale.value === 'ar' ? 'يرجى إكمال اسم وقيمة المواصفة المدخلة.' : 'Please enter both attribute name and value.'
          stepErrors.value[3] = msg
          if (!silent) error.value = msg
          return false
        }
      }
    }
  }

  return true
}

function validateAll(): boolean {
  stepErrors.value = {}
  error.value = ''

  for (let s = 1; s <= 5; s++) {
    validateStep(s, true)
  }

  const invalidSteps = Object.keys(stepErrors.value).map(Number).sort((a, b) => a - b)
  if (invalidSteps.length > 0) {
    const firstInvalid = invalidSteps[0]
    step.value = firstInvalid
    error.value = stepErrors.value[firstInvalid]
    toast.error(
      locale.value === 'ar' ? `خطأ في بيانات الخطوة ${firstInvalid}` : `Validation Error in Step ${firstInvalid}`,
      error.value,
    )
    return false
  }

  return true
}

function next() {
  if (validateStep(step.value)) {
    step.value = Math.min(5, step.value + 1)
    error.value = ''
  }
}

function goToStep(s: number) {
  // Free movement between steps, clearing current error
  step.value = s
  error.value = stepErrors.value[s] || ''
}

function toggleCategory(id: string, checked: boolean) {
  const selected = new Set(form.categoryIds)
  if (checked) selected.add(id)
  else selected.delete(id)
  form.categoryIds = [...selected]
}
function addAttr() {
  form.attributes.push({ keyAr: '', keyEn: '', valueAr: '', valueEn: '' })
}

// Media: Images
function collectFiles(e: Event, colorValueId: string | null): File[] {
  const files = Array.from((e.target as HTMLInputElement).files || [])
  ;(e.target as HTMLInputElement).value = ''
  if (!files.length) return []
  error.value = ''

  const oversized = files.filter(f => f.size > 5 * 1024 * 1024)
  if (oversized.length) {
    const msg = locale.value === 'ar' ? 'حجم كل صورة يجب ألا يتجاوز 5 ميجابايت.' : 'Each image must be 5MB or less.'
    error.value = msg
    toast.warning(msg)
    return []
  }

  for (const f of files) {
    localImages.value.push({
      path: URL.createObjectURL(f),
      file: f,
      sortOrder: localImages.value.length + 1,
      isCover: false,
      colorValueId,
    })
  }
  renumberImages()
  return files
}

function onFiles(e: Event) {
  collectFiles(e, null)
}

function onColorFiles(colorValueId: string, e: Event) {
  collectFiles(e, colorValueId)
}

const generalImages = computed(() => localImages.value.filter(img => !img.colorValueId))
function imagesForColor(colorValueId: string) {
  return localImages.value.filter(img => img.colorValueId === colorValueId)
}

// Order follows the list; the first general photo stays the cover.
function renumberImages() {
  localImages.value.forEach((img, i) => {
    img.sortOrder = i + 1
  })
  const cover = localImages.value.find(img => !img.colorValueId) || localImages.value[0]
  localImages.value.forEach((img) => {
    img.isCover = img === cover
  })
}

function removeImage(img: ProductImage) {
  if (img.id) {
    deletedImageIds.value.push(img.id)
  }
  localImages.value = localImages.value.filter(item => item !== img)
  renumberImages()
}

function moveImage(img: ProductImage, dir: -1 | 1) {
  const list = generalImages.value
  const from = list.indexOf(img)
  const to = from + dir
  if (from < 0 || to < 0 || to >= list.length) return
  const a = localImages.value.indexOf(list[from]!)
  const b = localImages.value.indexOf(list[to]!)
  if (a < 0 || b < 0) return
  const temp = localImages.value[a]!
  localImages.value[a] = localImages.value[b]!
  localImages.value[b] = temp
  renumberImages()
}

// Move a saved photo between the general gallery and a colour.
async function setImageColor(img: ProductImage, colorValueId: string) {
  const next = colorValueId || null
  if (next === (img.colorValueId || null)) return
  const productId = props.existing?.id
  if (img.id && productId) {
    try {
      await $fetch(`/api/admin/products/${productId}/images/${img.id}`, {
        method: 'PUT',
        body: { colorValueId: next },
      })
    }
    catch (e: any) {
      toast.error(
        locale.value === 'ar' ? 'تعذر نقل الصورة' : 'Could not move the photo',
        e?.data?.statusMessage || e?.statusMessage || '',
      )
      return
    }
  }
  img.colorValueId = next
  renumberImages()
}

// Media: Video
function getEmbedUrl(url: string, type: string): string {
  if (type === 'youtube') {
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/
    const match = url.match(regExp)
    if (match && match[2].length === 11) {
      return `https://www.youtube.com/embed/${match[2]}`
    }
    return url
  }
  if (type === 'vimeo') {
    const regExp = /vimeo\.com\/(\d+)/
    const match = url.match(regExp)
    if (match && match[1]) {
      return `https://player.vimeo.com/video/${match[1]}`
    }
    return url
  }
  return url
}

function attachVideoUrl() {
  const url = videoUrlInput.value.trim()
  if (!url) return
  const isVimeo = /vimeo\.com/.test(url)
  video.value = {
    type: isVimeo ? 'vimeo' : 'youtube',
    url,
  }
  removeVideoOnSave.value = false
  videoUrlInput.value = ''
}

function onVideoFileUpload(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (file.size > 50 * 1024 * 1024) {
    const msg = locale.value === 'ar' ? 'حجم ملف الفيديو يجب ألا يتجاوز 50 ميجابايت.' : 'Video file must be 50MB or less.'
    error.value = msg
    toast.warning(msg)
    return
  }
  const previewUrl = URL.createObjectURL(file)
  video.value = {
    type: 'upload',
    url: previewUrl,
    file,
  }
  removeVideoOnSave.value = false
  ;(e.target as HTMLInputElement).value = ''
}

function removeVideo() {
  video.value = null
  removeVideoOnSave.value = true
}

// Media: Documents
function onDocFileSelected(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (file) {
    docFile.value = file
    if (!docLabelEn.value) {
      docLabelEn.value = file.name.replace(/\.pdf$/i, '')
    }
  }
}

function addDocument() {
  const file = docFile.value
  if (!file) return
  if (file.size > 10 * 1024 * 1024) {
    const msg = locale.value === 'ar' ? 'حجم ملف الـ PDF يجب ألا يتجاوز 10 ميجابايت.' : 'PDF file must be 10MB or less.'
    error.value = msg
    toast.warning(msg)
    return
  }

  localDocuments.value.push({
    labelEn: docLabelEn.value.trim() || file.name,
    labelAr: docLabelAr.value.trim() || docLabelEn.value.trim() || file.name,
    filePath: file.name,
    fileType: 'pdf',
    sortOrder: localDocuments.value.length + 1,
    file,
  })

  docFile.value = null
  docLabelEn.value = ''
  docLabelAr.value = ''
}

function removeDocument(index: number) {
  const item = localDocuments.value[index]
  if (item.id) {
    deletedDocIds.value.push(item.id)
  }
  localDocuments.value.splice(index, 1)
}

// Save, then land on the edit page's Pricing tab at the variants section.
function saveAndOpenVariants() {
  return saveAll({ after: 'variants' })
}

// Single Save Handler: Submits Core Product + Uploads Media in One Unified Flow
async function saveAll(options?: { after?: 'variants' }) {
  if (saving.value) return
  if (!validateAll()) return

  saving.value = true
  error.value = ''

  try {
    const payload = {
      nameAr: form.nameAr.trim(),
      nameEn: form.nameEn.trim(),
      slug: form.slug.trim() || undefined,
      categoryId: form.categoryIds[0] || '',
      categoryIds: form.categoryIds,
      descriptionAr: form.descriptionAr || null,
      descriptionEn: form.descriptionEn || null,
      isActive: form.isActive,
      price: Number(form.price),
      compareAtPrice: form.compareAtPrice === '' ? null : Number(form.compareAtPrice),
      costPrice: form.costPrice === '' ? null : Number(form.costPrice),
      stock: Math.max(0, Math.floor(Number(form.stock) || 0)),
      minStock: Math.max(0, Math.floor(Number(form.minStock) || 0)),
      attributes: form.attributes.filter(a => (a.keyEn.trim() || a.keyAr.trim()) && (a.valueEn.trim() || a.valueAr.trim())),
      seo: {
        metaTitleAr: form.metaTitleAr || null,
        metaTitleEn: form.metaTitleEn || null,
        metaDescriptionAr: form.metaDescriptionAr || null,
        metaDescriptionEn: form.metaDescriptionEn || null,
        keywords: form.keywords || null,
        geoContent: form.geoContent || null,
      },
    }

    let productId = props.existing?.id

    if (productId) {
      await $fetch(`/api/admin/products/${productId}`, { method: 'PUT', body: payload })
    }
    else {
      const res = await $fetch<{ product: { id: string } }>('/api/admin/products', {
        method: 'POST',
        body: payload,
      })
      productId = res.product.id
    }

    // Process deleted images
    for (const imgId of deletedImageIds.value) {
      await $fetch(`/api/admin/products/${productId}/images/${imgId}`, { method: 'DELETE' }).catch(() => null)
    }

    // Upload new image files, one batch per colour (no colour = general photos)
    const batches = new Map<string, File[]>()
    for (const img of localImages.value) {
      if (!img.file) continue
      const key = img.colorValueId || ''
      const list = batches.get(key) || []
      list.push(img.file)
      batches.set(key, list)
    }
    for (const [colorValueId, files] of batches) {
      const fd = new FormData()
      for (const f of files) fd.append('images', f)
      if (colorValueId) fd.append('colorValueId', colorValueId)
      await $fetch(`/api/admin/products/${productId}/images`, { method: 'POST', body: fd })
    }

    // Process video changes
    if (removeVideoOnSave.value) {
      await $fetch(`/api/admin/products/${productId}/video`, { method: 'DELETE' }).catch(() => null)
    }
    else if (video.value?.file) {
      const fd = new FormData()
      fd.append('video', video.value.file)
      await $fetch(`/api/admin/products/${productId}/video`, { method: 'POST', body: fd })
    }
    else if (video.value?.url && video.value.url !== props.existing?.video?.url && !video.value.file) {
      await $fetch(`/api/admin/products/${productId}/video`, {
        method: 'POST',
        body: { url: video.value.url },
      })
    }

    // Process deleted documents
    for (const docId of deletedDocIds.value) {
      await $fetch(`/api/admin/products/${productId}/documents/${docId}`, { method: 'DELETE' }).catch(() => null)
    }

    // Upload new documents
    const newDocs = localDocuments.value.filter(d => d.file)
    for (const d of newDocs) {
      const fd = new FormData()
      fd.append('document', d.file!)
      fd.append('labelEn', d.labelEn)
      fd.append('labelAr', d.labelAr)
      await $fetch(`/api/admin/products/${productId}/documents`, { method: 'POST', body: fd })
    }

    toast.success(
      isEditMode.value
        ? (locale.value === 'ar' ? 'تم حفظ التعديلات بنجاح' : 'Changes Saved Successfully')
        : (locale.value === 'ar' ? 'تم إنشاء المنتج بنجاح' : 'Product Created Successfully'),
      locale.value === 'ar' ? `تم حفظ كافة بيانات ومواصفات المنتج "${form.nameAr || form.nameEn}".` : `All data and media for "${form.nameEn || form.nameAr}" have been saved.`,
    )

    await navigateTo(options?.after === 'variants'
      ? localePath(`/admin/products/${productId}/edit?step=2#variants`)
      : localePath('/admin/products'))
  }
  catch (e: any) {
    const msg = e?.data?.message || (locale.value === 'ar' ? 'حدث خطأ أثناء حفظ المنتج.' : 'Failed to save product.')
    error.value = msg
    toast.error(
      locale.value === 'ar' ? 'فشل حفظ المنتج' : 'Save Failed',
      msg,
    )
  }
  finally {
    saving.value = false
  }
}

const inputCls = 'h-10 w-full rounded-md border bg-surface px-3 text-sm transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 dark:focus:border-primary'
</script>

<template>
  <div class="space-y-6">
    <!-- Top Persistent Controls Header: Wizard Step Navigator + Save Button -->
    <div class="rounded-md border bg-surface p-3.5 shadow-xs" :style="{ borderColor: 'var(--color-border)' }">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <!-- Step Navigation Indicator -->
        <ol class="flex flex-wrap items-center gap-1.5 text-xs" aria-label="Product form wizard">
          <li
            v-for="(s, idx) in steps"
            :key="s.id"
            class="flex items-center gap-1.5"
          >
            <button
              type="button"
              class="flex items-center gap-2 rounded-md px-3 py-1.5 font-medium transition-all"
              :class="[
                stepErrors[s.id]
                  ? 'border border-error bg-error/10 text-error dark:bg-error/15 dark:text-error dark:border-error/50'
                  : step === s.id
                    ? 'bg-primary text-on-primary shadow-xs font-semibold'
                    : 'text-muted hover:bg-border/40 dark:text-muted dark:hover:bg-ink-800'
              ]"
              :title="stepErrors[s.id] || s.label"
              @click="goToStep(s.id)"
            >
              <span
                class="flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold"
                :class="[
                  stepErrors[s.id]
                    ? 'bg-error text-white'
                    : step === s.id
                      ? 'bg-surface/20 text-white'
                      : 'bg-border/50 text-text dark:text-muted'
                ]"
              >
                <AlertCircle v-if="stepErrors[s.id]" class="h-3 w-3" aria-hidden="true" />
                <span v-else>{{ s.id }}</span>
              </span>
              <span>{{ s.label }}</span>
            </button>
            <span v-if="idx < steps.length - 1" class="hidden text-muted sm:inline dark:text-text">›</span>
          </li>
        </ol>

        <!-- Top Persistent Save Action Button -->
        <div class="flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            :disabled="saving"
            class="inline-flex h-9 items-center gap-2 rounded-md bg-accent px-5 text-xs font-bold text-on-accent shadow-xs transition-all hover:bg-accent active:scale-[0.98] disabled:opacity-50"
            @click="saveAll"
          >
            <Save class="h-4 w-4" aria-hidden="true" />
            <span>{{ saving ? (locale === 'ar' ? 'جاري الحفظ…' : 'Saving…') : (isEditMode ? (locale === 'ar' ? 'حفظ التعديلات' : 'Save Changes') : (locale === 'ar' ? 'حفظ المنتج' : 'Save Product')) }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Error Banner -->
    <div
      v-if="error"
      role="alert"
      class="flex items-center gap-2 rounded-md border border-error/30 bg-error/10 p-3.5 text-xs font-medium text-error dark:border-error/30 dark:bg-error/15 dark:text-error"
    >
      <AlertCircle class="h-4 w-4 shrink-0" />
      <span>{{ error }}</span>
    </div>

    <!-- Step 1: Basic Information -->
    <div
      v-show="step === 1"
      class="rounded-md border bg-surface p-6 shadow-xs"
      :style="{ borderColor: 'var(--color-border)' }"
    >
      <h2 class="mb-1 font-heading text-lg font-bold text-text">
        {{ locale === 'ar' ? 'البيانات الأساسية للمنتج' : 'Basic Product Information' }}
      </h2>
      <p class="mb-5 text-xs text-muted">
        {{ locale === 'ar' ? 'حدد اسم المنتج باللغتين العربية والإنجليزية وتصنيف الفئة المناسب.' : 'Provide dual-language titles and choose the appropriate category.' }}
      </p>

      <div class="space-y-4">
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block">
            <span class="mb-1.5 block text-xs font-semibold text-text">{{ locale === 'ar' ? 'الاسم بالإنجليزية *' : 'Name (EN) *' }}</span>
            <input v-model="form.nameEn" type="text" required :placeholder="locale === 'ar' ? 'مثال: iPhone 17 Pro Max' : 'e.g. iPhone 17 Pro Max'" :class="inputCls" :style="{ borderColor: 'var(--color-border)' }" />
          </label>
          <label class="block">
            <span class="mb-1.5 block text-xs font-semibold text-text">{{ locale === 'ar' ? 'الاسم بالعربية *' : 'Name (AR) *' }}</span>
            <input v-model="form.nameAr" type="text" required :placeholder="locale === 'ar' ? 'مثال: آيفون 17 برو ماكس' : 'e.g. آيفون 17 برو ماكس'" dir="rtl" :class="inputCls" :style="{ borderColor: 'var(--color-border)' }" />
          </label>
        </div>

        <div>
          <span class="mb-1.5 block text-xs font-semibold text-text">Categories *</span>
          <div class="grid gap-3 sm:grid-cols-2">
            <label
              v-for="c in (catData?.categories || [])"
              :key="c.id"
              class="flex cursor-pointer items-center gap-2 rounded-md border bg-surface p-3 text-sm"
              :style="{ borderColor: 'var(--color-border)' }"
            >
              <input
                type="checkbox"
                :checked="form.categoryIds.includes(c.id)"
                class="h-4 w-4 rounded"
                @change="toggleCategory(c.id, ($event.target as HTMLInputElement).checked)"
              />
              <span>
                {{ locale === 'ar' ? (c.nameAr || c.nameEn) : c.nameEn }}
              </span>
            </label>
          </div>
          <p class="mt-1 text-[11px] text-muted">
            {{ locale === 'ar' ? 'اختر فئة واحدة أو أكثر لهذا المنتج.' : 'Select one or more categories for this product.' }}
          </p>
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block">
            <span class="mb-1.5 block text-xs font-semibold text-text">{{ locale === 'ar' ? 'الرابط (Slug)' : 'Slug (URL identifier)' }}</span>
            <input v-model="form.slug" type="text" :placeholder="locale === 'ar' ? 'يُنشأ تلقائياً إذا تُرك فارغاً' : 'Auto-generated if empty'" :class="inputCls" :style="{ borderColor: 'var(--color-border)' }" />
          </label>
          <span />

        </div>

        <!-- Rich Text Editor for Descriptions (Change 9) -->
        <div class="space-y-4">
          <div>
            <label class="mb-1.5 block text-xs font-semibold text-text">
              {{ locale === 'ar' ? 'الوصف الكامل للمنتج (بالعربية) *' : 'Full Product Description (Arabic) *' }}
            </label>
            <AdminRichEditor
              v-model="form.descriptionAr"
              dir="rtl"
              placeholder="اكتب وصفاً تفصيلياً للمنتج... يمكنك إضافة صور توضيحية وتنسيق العناوين"
            />
          </div>

          <div>
            <label class="mb-1.5 block text-xs font-semibold text-text">
              {{ locale === 'ar' ? 'الوصف الكامل للمنتج (بالإنجليزية)' : 'Full Product Description (English)' }}
            </label>
            <AdminRichEditor
              v-model="form.descriptionEn"
              dir="ltr"
              placeholder="Write a detailed product description... you can add illustrative images"
            />
          </div>
        </div>

        <!-- Tag Input for Keywords (Change 7) -->
        <div class="rounded-lg border border-border bg-border/10 p-4">
          <div class="mb-2 flex items-center justify-between">
            <label class="flex items-center gap-1.5 text-xs font-semibold text-text dark:text-text">
              <span>{{ locale === 'ar' ? 'الكلمات التعريفية للبحث' : 'Search Keywords' }}</span>
              <span 
                class="inline-flex cursor-help items-center justify-center text-muted hover:text-primary"
                :title="locale === 'ar' ? 'هذه الكلمات تساعد العملاء في إيجاد المنتج عند البحث في الموقع' : 'These keywords help customers find the product when searching on the site'"
              >
                ⓘ
              </span>
            </label>
            <span class="font-mono text-[11px] text-muted">
              {{ keywordTags.length }} / 20 {{ locale === 'ar' ? 'كلمة' : 'tags' }}
            </span>
          </div>

          <!-- Tags display + Inline text input -->
          <div 
            class="flex min-h-[46px] flex-wrap items-center gap-1.5 rounded-lg border border-border bg-surface p-2 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20"
          >
            <span
              v-for="(tag, i) in keywordTags"
              :key="tag"
              class="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-[13px] font-medium text-primary dark:bg-primary/15 dark:text-primary"
            >
              <span>{{ tag }}</span>
              <button
                type="button"
                class="flex h-3.5 w-3.5 items-center justify-center rounded-full text-muted hover:bg-primary/20 hover:text-primary dark:hover:text-white"
                @click="removeKeyword(i)"
              >
                ×
              </button>
            </span>

            <input
              v-if="keywordTags.length < 20"
              v-model="keywordInput"
              type="text"
              :placeholder="keywordTags.length ? '' : (locale === 'ar' ? 'اكتب كلمة ثم اضغط Enter أو فاصلة...' : 'Type a keyword and press Enter...')"
              class="min-w-[150px] flex-1 bg-transparent px-1.5 py-0.5 text-xs text-text placeholder:text-muted focus:outline-none dark:text-white"
              @keydown="handleKeywordKeydown"
              @blur="addKeyword"
            />
          </div>

          <p class="mt-2 text-[13px] text-muted">
            {{ locale === 'ar' ? 'مثال: آيفون، ايفون 17، iPhone 17 Pro، جوال أبل' : 'Example: iphone, iPhone 17 Pro, apple phone, smartphone' }}
          </p>
        </div>

        <div class="pt-2">
          <label class="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-text">
            <input v-model="form.isActive" type="checkbox" class="h-4 w-4 rounded accent-primary" />
            <span>{{ locale === 'ar' ? 'المنتج نشط ومتاح للشراء في الموقع العام' : 'Active and visible on public storefront' }}</span>
          </label>
        </div>
      </div>
    </div>

    <!-- Step 2: Pricing -->
    <div
      v-show="step === 2"
      class="rounded-md border bg-surface p-6 shadow-xs"
      :style="{ borderColor: 'var(--color-border)' }"
    >
      <h2 class="mb-1 font-heading text-lg font-bold text-text">
        {{ locale === 'ar' ? 'التسعير والعروض' : 'Pricing & Discounts' }}
      </h2>
      <p class="mb-5 text-xs text-muted">
        {{ locale === 'ar' ? 'أدخل السعر الحالي بعملة المتجر وسعر المقارنة في حال وجود تخفيض.' : 'Set the current retail price in the store currency and an optional compare-at price.' }}
      </p>

      <div class="grid max-w-xl gap-4 sm:grid-cols-2">
        <label class="block">
          <span class="mb-1.5 block text-xs font-semibold text-text">Price (store currency) *</span>
          <div class="relative">
            <input v-model="form.price" type="number" min="0" step="0.01" required placeholder="0.00" :class="inputCls" :style="{ borderColor: 'var(--color-border)' }" />
            <span class="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs text-muted">{{ currencyLabel }}</span>
          </div>
        </label>

        <label class="block">
          <span class="mb-1.5 block text-xs font-semibold text-text">Compare-at price (Optional strike-through)</span>
          <div class="relative">
            <input v-model="form.compareAtPrice" type="number" min="0" step="0.01" placeholder="0.00" :class="inputCls" :style="{ borderColor: 'var(--color-border)' }" />
            <span class="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs text-muted">{{ currencyLabel }}</span>
          </div>
        </label>
      </div>

      <!-- Options & variants: per-variant price / cost / stock (above inventory so it is visible) -->
      <div id="variants" class="mt-6 border-t pt-5" :style="{ borderColor: 'var(--color-border)' }">
        <AdminVariantsEditor
          v-if="isEditMode && props.existing"
          :product-id="props.existing.id"
          :initial-options="props.existing.options || []"
          :initial-variants="props.existing.variants || []"
          @saved="refreshNuxtData()"
        />
        <div v-else class="rounded-md border-2 border-dashed p-5" :style="{ borderColor: 'var(--color-primary)' }">
          <div class="flex items-start gap-3">
            <span class="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Layers class="h-4 w-4" aria-hidden="true" />
            </span>
            <div class="min-w-0">
              <h3 class="font-heading text-sm font-bold text-text">
                {{ locale === 'ar' ? 'الخيارات والتركيبات (مساحة، لون، رامات...)' : 'Options & variants (storage, color, RAM...)' }}
              </h3>
              <p class="mt-1 text-xs text-muted">
                {{ locale === 'ar' ? 'التركيبات بتتضاف بعد أول حفظ للمنتج. بعدها تحدد لكل تركيبة سعر وتكلفة ومخزون لوحدها، وأسعار التركيبات بتحل محل سعر المنتج الأساسي.' : 'Variants are added after the product is saved for the first time. Then each combination gets its own price, cost and stock, and variant prices replace the product price above.' }}
              </p>
              <button
                type="button"
                class="mt-3 inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-xs font-bold text-white transition-colors hover:bg-primary/90 disabled:opacity-60"
                :disabled="saving"
                @click="saveAndOpenVariants"
              >
                <Save class="h-3.5 w-3.5" aria-hidden="true" />
                <span>{{ saving ? (locale === 'ar' ? 'جاري الحفظ…' : 'Saving…') : (locale === 'ar' ? 'احفظ المنتج وافتح التركيبات' : 'Save product and open variants') }}</span>
              </button>
              <p class="mt-2 text-[11px] text-muted">
                {{ locale === 'ar' ? 'هيحفظ بيانات كل التابات ويفتح صفحة التعديل على تاب التسعير عند قسم التركيبات.' : 'Saves every tab, then opens the edit page on the Pricing tab at the variants section.' }}
              </p>
            </div>
          </div>
        </div>
      </div>

      <!-- Inventory: purchase cost + stock levels (internal only) -->
      <div class="mt-6 border-t pt-5" :style="{ borderColor: 'var(--color-border)' }">
        <h3 class="mb-1 font-heading text-sm font-bold text-text">
          {{ locale === 'ar' ? 'المخزون والتكلفة' : 'Inventory & Cost' }}
        </h3>
        <p class="mb-4 text-xs text-muted">
          {{ locale === 'ar' ? 'بيانات داخلية لإدارة المخزون — لا تظهر للعملاء.' : 'Internal inventory data — never shown to customers.' }}
        </p>
        <div class="grid max-w-xl gap-4 sm:grid-cols-3">
          <label class="block">
            <span class="mb-1.5 block text-xs font-semibold text-text">
              {{ locale === 'ar' ? 'سعر الشراء (تكلفة الوحدة)' : 'Cost Price (per unit)' }}
            </span>
            <div class="relative">
              <input v-model="form.costPrice" type="number" min="0" step="0.01" placeholder="0.00" :class="inputCls" :style="{ borderColor: 'var(--color-border)' }" />
              <span class="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs text-muted">{{ currencyLabel }}</span>
            </div>
            <span class="mt-1 block text-[11px] text-muted">
              {{ locale === 'ar' ? 'للاستخدام الداخلي فقط — لا يظهر للعملاء' : 'Internal use only — hidden from customers' }}
            </span>
          </label>

          <label class="block">
            <span class="mb-1.5 block text-xs font-semibold text-text">
              {{ locale === 'ar' ? 'الكمية بالمخزون' : 'Stock Quantity' }}
            </span>
            <input v-model.number="form.stock" type="number" min="0" step="1" placeholder="0" :class="inputCls" :style="{ borderColor: 'var(--color-border)' }" />
            <span class="mt-1 block text-[11px] text-muted">
              {{ locale === 'ar' ? 'عدد القطع المتاحة حالياً' : 'Currently available units' }}
            </span>
          </label>

          <label class="block">
            <span class="mb-1.5 block text-xs font-semibold text-text">
              {{ locale === 'ar' ? 'الحد الأدنى للمخزون' : 'Minimum Stock Alert' }}
            </span>
            <input v-model.number="form.minStock" type="number" min="0" step="1" placeholder="5" :class="inputCls" :style="{ borderColor: 'var(--color-border)' }" />
            <span class="mt-1 block text-[11px] text-muted">
              {{ locale === 'ar' ? 'ستصلك إشعار عندما يصل المخزون لهذا الرقم أو أقل' : 'Alert triggers at or below this level' }}
            </span>
          </label>
        </div>
      </div>
    </div>

    <!-- Step 3: Attributes & Specifications -->
    <div
      v-show="step === 3"
      class="rounded-md border bg-surface p-6 shadow-xs"
      :style="{ borderColor: 'var(--color-border)' }"
    >
      <div class="mb-4 flex items-center justify-between">
        <div>
          <h2 class="font-heading text-lg font-bold text-text">
            {{ locale === 'ar' ? 'المواصفات الفنية' : 'Technical Specifications' }}
          </h2>
          <p class="text-xs text-muted">
            {{ locale === 'ar' ? 'أضف معايير ومواصفات المنتج كأزواج مفتاح وقيمة باللغتين.' : 'Add structured product specs like Voltage, Dimensions, Microcontroller model, etc.' }}
          </p>
        </div>
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1 rounded-md border border-primary px-3 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 dark:text-primary"
          @click="addAttr"
        >
          <Plus class="h-3.5 w-3.5" aria-hidden="true" />
          <span>{{ locale === 'ar' ? 'إضافة مواصفة' : 'Add Specification' }}</span>
        </button>
      </div>

      <div v-if="form.attributes.length" class="space-y-2.5">
        <div
          v-for="(a, i) in form.attributes"
          :key="i"
          class="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center sm:gap-3"
          :style="{ borderColor: 'var(--color-border)' }"
        >
          <input v-model="a.keyEn" placeholder="Key (EN): e.g. Voltage" :class="inputCls" :style="{ borderColor: 'var(--color-border)' }" />
          <input v-model="a.valueEn" placeholder="Value (EN): e.g. 5V" :class="inputCls" :style="{ borderColor: 'var(--color-border)' }" />
          <input v-model="a.keyAr" placeholder="المفتاح (AR): مثال: الجهد" dir="rtl" :class="inputCls" :style="{ borderColor: 'var(--color-border)' }" />
          <input v-model="a.valueAr" placeholder="القيمة (AR): مثال: 5 فولت" dir="rtl" :class="inputCls" :style="{ borderColor: 'var(--color-border)' }" />
          <button
            type="button"
            class="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-error/30 text-error transition-colors hover:bg-error/10 dark:border-error/30 dark:text-error dark:hover:bg-error/15"
            :aria-label="locale === 'ar' ? 'حذف المواصفة' : 'Remove specification'"
            @click="form.attributes.splice(i, 1)"
          >
            <Trash2 class="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div v-else class="rounded-md border border-dashed p-6 text-center text-xs text-muted" :style="{ borderColor: 'var(--color-border)' }">
        {{ locale === 'ar' ? 'لا توجد مواصفات فنية مسجلة. اضغط على "إضافة مواصفة" لإدراج واحدة.' : 'No technical specifications added yet. Click "Add Specification" to create one.' }}
      </div>
    </div>

    <!-- Step 4: Images & Media -->
    <div
      v-show="step === 4"
      class="rounded-md border bg-surface p-6 shadow-xs"
      :style="{ borderColor: 'var(--color-border)' }"
    >
      <h2 class="mb-1 font-heading text-lg font-bold text-text">
        {{ locale === 'ar' ? 'صور المنتج' : 'Product Images' }}
      </h2>
      <p class="mb-5 text-xs text-muted">
        {{ locale === 'ar' ? 'صورة لكل لون، وصور عامة تظهر لكل الألوان.' : 'A set of photos per colour, plus general photos shown for every colour.' }}
      </p>

      <!-- Colour photos: one card per colour of the product -->
      <div class="rounded-md border p-4" :style="{ borderColor: 'var(--color-border)' }">
        <div>
          <h3 class="font-heading text-base font-bold text-text">{{ locale === 'ar' ? 'صور الألوان' : 'Colour photos' }}</h3>
          <p class="mt-1 text-[11px] text-muted">
            {{ locale === 'ar' ? 'أي لون تضيفه في الخيارات بيظهر هنا تلقائي. ارفع صورته، ولما العميل يختار اللون الصور بتتغير.' : 'Every colour from the options step appears here automatically. Upload its photos and the storefront swaps them when the customer picks that colour.' }}
          </p>
        </div>

        <div v-if="colors.length" class="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="c in colors"
            :key="c.id"
            class="rounded-md border p-3"
            :style="{ borderColor: 'var(--color-border)' }"
          >
            <div class="flex items-center gap-2">
              <span class="h-4 w-4 shrink-0 rounded-full border border-black/20" :style="{ backgroundColor: c.colorHex || '#e5e5e5' }" aria-hidden="true" />
              <span class="min-w-0 flex-1 truncate text-xs font-bold text-text">{{ locale === 'ar' ? c.valueAr : (c.valueEn || c.valueAr) }}</span>
              <span class="font-mono text-[11px] text-muted">{{ imagesForColor(c.id).length }}</span>
            </div>

            <div v-if="imagesForColor(c.id).length" class="mt-2 grid grid-cols-3 gap-2">
              <div
                v-for="img in imagesForColor(c.id)"
                :key="img.id || img.path"
                class="relative overflow-hidden rounded border bg-surface"
                :style="{ borderColor: 'var(--color-border)' }"
              >
                <div class="aspect-square w-full overflow-hidden bg-border/40">
                  <img :src="img.path" :alt="c.valueAr" class="h-full w-full object-cover" loading="lazy">
                </div>
                <span v-if="img.file" class="absolute start-1 top-1 rounded-full bg-primary px-1.5 text-[9px] font-bold text-on-primary">New</span>
                <button
                  type="button"
                  class="absolute bottom-1 end-1 flex h-6 w-6 items-center justify-center rounded bg-surface/90 text-error"
                  :title="locale === 'ar' ? 'حذف الصورة' : 'Delete photo'"
                  @click="removeImage(img)"
                >
                  <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <label
              class="mt-2 flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-dashed px-2 py-2 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/5"
              :style="{ borderColor: 'var(--color-border)' }"
            >
              <UploadCloud class="h-3.5 w-3.5" aria-hidden="true" />
              <span>{{ locale === 'ar' ? 'رفع صور اللون' : 'Upload colour photos' }}</span>
              <input type="file" multiple accept="image/jpeg,image/png,image/webp" class="hidden" @change="onColorFiles(c.id, $event)">
            </label>
          </div>
        </div>
        <p v-else class="mt-3 rounded-md border border-dashed p-4 text-center text-[11px] text-muted" :style="{ borderColor: 'var(--color-border)' }">
          {{ locale === 'ar' ? 'مفيش ألوان للمنتج ده. ضيف لون من تحت، أو من صفحة الخيارات لو المنتج ليه تركيبات.' : 'No colours on this product yet. Add one below, or from the options step when the product has combinations.' }}
        </p>

        <!-- Add a colour straight from this page -->
        <div class="mt-4 rounded-md border border-dashed p-3" :style="{ borderColor: 'var(--color-border)' }">
          <p class="text-[11px] font-bold text-text">{{ locale === 'ar' ? 'ضيف لون' : 'Add a colour' }}</p>
          <div class="mt-2 flex flex-wrap items-center gap-2">
            <input
              v-model="newColor.ar"
              :class="[inputCls, 'sm:!w-44']"
              :style="{ borderColor: 'var(--color-border)' }"
              dir="rtl"
              :placeholder="locale === 'ar' ? 'اسم اللون (مثال: أسود)' : 'Colour name (e.g. Black)'"
            >
            <input
              v-model="newColor.en"
              :class="[inputCls, 'sm:!w-36']"
              :style="{ borderColor: 'var(--color-border)' }"
              dir="ltr"
              placeholder="EN (optional)"
            >
            <input
              v-model="newColor.hex"
              type="color"
              class="h-10 w-12 cursor-pointer rounded-md border bg-surface p-1"
              :style="{ borderColor: 'var(--color-border)' }"
              :aria-label="locale === 'ar' ? 'لون العينة' : 'Swatch colour'"
            >
            <button
              type="button"
              :disabled="addingColor"
              class="inline-flex h-10 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-bold text-white disabled:opacity-50"
              @click="addColor"
            >
              <Plus class="h-3.5 w-3.5" aria-hidden="true" />
              <span>{{ locale === 'ar' ? 'إضافة اللون' : 'Add colour' }}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- General photos -->
      <h3 class="mt-6 font-heading text-base font-bold text-text">{{ locale === 'ar' ? 'الصور العامة' : 'General photos' }}</h3>
      <p class="mb-3 text-xs text-muted">
        {{ locale === 'ar' ? 'الصورة الأولى هي غلاف المنتج، والصور دي بتظهر لكل الألوان وكمان لو اللون مالوش صور.' : 'The first photo is the product cover. These show for every colour, and whenever a colour has no photos of its own.' }}
      </p>

      <!-- Dropzone -->
      <label
        class="group block cursor-pointer rounded-md border-2 border-dashed p-8 text-center transition-colors hover:border-primary hover:bg-primary/5"
        :style="{ borderColor: 'var(--color-border)' }"
      >
        <div class="flex flex-col items-center">
          <UploadCloud class="h-8 w-8 text-muted transition-colors group-hover:text-primary" aria-hidden="true" />
          <span class="mt-2 block text-xs font-semibold text-text">
            {{ locale === 'ar' ? 'اضغط لاختيار الصور أو اسحبها هنا' : 'Click to browse images or drag & drop files here' }}
          </span>
          <span class="mt-1 block text-[11px] text-muted">{{ locale === 'ar' ? 'JPG أو PNG أو WEBP. الحد الأقصى 5 ميجابايت للصورة.' : 'JPG, PNG, or WEBP. Max 5MB each.' }}</span>
        </div>
        <input type="file" multiple accept="image/jpeg,image/png,image/webp" class="hidden" @change="onFiles">
      </label>

      <!-- Gallery Grid -->
      <div v-if="generalImages.length" class="mt-6 grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        <div
          v-for="(img, i) in generalImages"
          :key="img.id || img.path"
          class="group relative overflow-hidden rounded-md border bg-surface p-1.5"
          :class="{ 'ring-2 ring-primary': i === 0 }"
          :style="{ borderColor: 'var(--color-border)' }"
        >
          <div class="aspect-square w-full overflow-hidden rounded bg-border/50">
            <img :src="img.path" :alt="`Product photo ${i + 1}`" class="h-full w-full object-cover" loading="lazy" />
          </div>

          <span
            v-if="i === 0"
            class="absolute start-2.5 top-2.5 rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-text shadow-xs"
          >
            Cover
          </span>

          <span
            v-if="img.file"
            class="absolute end-2.5 top-2.5 rounded-full bg-primary text-on-primary px-1.5 py-0.2 text-[9px] font-bold shadow-xs"
          >
            New
          </span>

          <div class="mt-1.5 flex items-center justify-between gap-1 pt-1 text-xs">
            <button
              type="button"
              class="flex h-7 w-7 items-center justify-center rounded text-muted hover:bg-border/50 disabled:opacity-30 dark:hover:bg-ink-700"
              :disabled="i === 0"
              :title="locale === 'ar' ? 'تحريك للأمام' : 'Move left'"
              @click="moveImage(img, -1)"
            >
              <ChevronLeft v-if="locale === 'en'" class="h-3.5 w-3.5" aria-hidden="true" />
              <ChevronRight v-else class="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="flex h-7 items-center justify-center rounded px-2 text-error hover:bg-error/10 dark:hover:bg-error/15"
              :title="locale === 'ar' ? 'حذف الصورة' : 'Delete photo'"
              @click="removeImage(img)"
            >
              <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="flex h-7 w-7 items-center justify-center rounded text-muted hover:bg-border/50 disabled:opacity-30 dark:hover:bg-ink-700"
              :disabled="i === generalImages.length - 1"
              :title="locale === 'ar' ? 'تحريك للخلف' : 'Move right'"
              @click="moveImage(img, 1)"
            >
              <ChevronRight v-if="locale === 'en'" class="h-3.5 w-3.5" aria-hidden="true" />
              <ChevronLeft v-else class="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <select
            v-if="colors.length"
            :value="img.colorValueId || ''"
            class="mt-1 h-8 w-full rounded border bg-surface px-1 text-[11px] text-text"
            :style="{ borderColor: 'var(--color-border)' }"
            :aria-label="locale === 'ar' ? 'اللون' : 'Colour'"
            @change="setImageColor(img, ($event.target as HTMLSelectElement).value)"
          >
            <option value="">{{ locale === 'ar' ? 'بدون لون (عامة)' : 'No colour (general)' }}</option>
            <option v-for="c in colors" :key="c.id" :value="c.id">{{ locale === 'ar' ? c.valueAr : (c.valueEn || c.valueAr) }}</option>
          </select>
        </div>
      </div>

      <!-- Video Section -->
      <div class="mt-8 border-t border-border/80 pt-6">
        <h3 class="font-heading text-base font-bold text-text mb-1">
          {{ locale === 'ar' ? 'فيديو المنتج (اختياري)' : 'Product Demonstration Video (Optional)' }}
        </h3>
        <p class="text-xs text-muted mb-4">
          {{ locale === 'ar' ? 'أضف رابط فيديو من يوتيوب أو فيميو أو ارفع ملف فيديو مباشر للمنتج.' : 'Attach a YouTube/Vimeo URL or select a direct video file.' }}
        </p>

        <!-- Current Video Preview -->
        <div v-if="video && !removeVideoOnSave" class="rounded-xl border border-border bg-surface p-4 max-w-xl space-y-3">
          <div class="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
            <iframe
              v-if="video.type === 'youtube' || video.type === 'vimeo'"
              :src="getEmbedUrl(video.url, video.type)"
              class="h-full w-full"
              allowfullscreen
            ></iframe>
            <video
              v-else
              controls
              :src="video.url"
              class="h-full w-full object-cover"
            ></video>
          </div>

          <div class="flex items-center justify-between text-xs pt-1">
            <span class="font-mono text-muted truncate max-w-xs">{{ video.url }}</span>
            <button
              type="button"
              class="inline-flex items-center gap-1 text-error hover:underline dark:text-error font-semibold"
              @click="removeVideo"
            >
              <Trash2 class="h-3.5 w-3.5" />
              <span>{{ locale === 'ar' ? 'إزالة الفيديو' : 'Remove Video' }}</span>
            </button>
          </div>
        </div>

        <!-- Add Video Form -->
        <div v-else class="space-y-3 max-w-xl">
          <div class="flex items-center gap-2 text-xs">
            <button
              type="button"
              class="rounded-lg px-3 py-1.5 font-semibold transition-colors"
              :class="videoMode === 'url' ? 'bg-primary text-on-primary' : 'border border-border bg-surface text-text dark:text-muted'"
              @click="videoMode = 'url'"
            >
              {{ locale === 'ar' ? 'رابط فيديو (YouTube / Vimeo)' : 'Video URL (YouTube / Vimeo)' }}
            </button>
            <button
              type="button"
              class="rounded-lg px-3 py-1.5 font-semibold transition-colors"
              :class="videoMode === 'upload' ? 'bg-primary text-on-primary' : 'border border-border bg-surface text-text dark:text-muted'"
              @click="videoMode = 'upload'"
            >
              {{ locale === 'ar' ? 'رفع ملف فيديو مباشر' : 'Upload Video File' }}
            </button>
          </div>

          <!-- URL Mode -->
          <div v-if="videoMode === 'url'" class="flex items-center gap-2">
            <input
              v-model="videoUrlInput"
              type="url"
              :placeholder="locale === 'ar' ? 'مثال: https://www.youtube.com/watch?v=...' : 'e.g. https://www.youtube.com/watch?v=...'"
              :class="inputCls"
              :style="{ borderColor: 'var(--color-border)' }"
            />
            <button
              type="button"
              :disabled="!videoUrlInput.trim()"
              class="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-on-primary hover:bg-accent-hover disabled:opacity-50 transition-colors"
              @click="attachVideoUrl"
            >
              <span>{{ locale === 'ar' ? 'إرفاق الرابط' : 'Attach Video' }}</span>
            </button>
          </div>

          <!-- Upload Mode -->
          <div v-else>
            <label class="flex cursor-pointer items-center justify-between rounded-md border border-dashed p-4 hover:border-primary hover:bg-surface dark:hover:bg-ink-800/50 transition-colors">
              <div class="flex items-center gap-3">
                <Video class="h-6 w-6 text-muted" />
                <div>
                  <span class="text-xs font-semibold text-text dark:text-text block">
                    {{ locale === 'ar' ? 'اختر ملف فيديو (MP4, WebM)' : 'Choose a video file (MP4, WebM)' }}
                  </span>
                  <span class="text-[11px] text-muted block">Max 50MB</span>
                </div>
              </div>
              <input type="file" accept="video/mp4,video/webm" class="hidden" @change="onVideoFileUpload" />
            </label>
          </div>
        </div>
      </div>

      <!-- Technical Documents Section -->
      <div class="mt-8 border-t border-border/80 pt-6">
        <h3 class="font-heading text-base font-bold text-text mb-1">
          {{ locale === 'ar' ? 'كتيبات المواصفات والملفات الفنية (PDF)' : 'Technical Documents & Datasheets (PDF)' }}
        </h3>
        <p class="text-xs text-muted mb-4">
          {{ locale === 'ar' ? 'أرفق ملفات PDF مثل كتيبات المواصفات (Datasheets) أو مخططات التوصيل (Schematics).' : 'Attach PDF datasheets, schematics, or user guides for clients.' }}
        </p>

        <!-- Current Documents List -->
        <div v-if="localDocuments.length" class="space-y-2 mb-4 max-w-xl">
          <div
            v-for="(doc, i) in localDocuments"
            :key="doc.id || doc.labelEn + i"
            class="flex items-center justify-between rounded-lg border border-border bg-surface p-3"
          >
            <div class="flex items-center gap-2.5 min-w-0">
              <FileText class="h-5 w-5 text-error shrink-0" />
              <div class="min-w-0">
                <span class="font-bold text-xs text-text block truncate">{{ doc.labelEn }}</span>
                <span v-if="doc.labelAr" class="text-[10px] text-muted block truncate">{{ doc.labelAr }}</span>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <span v-if="doc.file" class="rounded bg-primary/10 text-primary px-1.5 py-0.2 text-[9px] font-bold">New</span>
              <button
                type="button"
                class="text-error hover:bg-error/10 dark:hover:bg-error/15 p-1.5 rounded transition-colors"
                :title="locale === 'ar' ? 'حذف المستند' : 'Remove document'"
                @click="removeDocument(i)"
              >
                <Trash2 class="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        <!-- Add Document Form -->
        <div class="rounded-xl border border-border bg-surface p-4 max-w-xl space-y-3">
          <span class="text-xs font-bold text-text dark:text-text block mb-1">
            {{ locale === 'ar' ? 'إرفاق ملف PDF جديد' : 'Attach New PDF Document' }}
          </span>

          <div class="grid gap-3 sm:grid-cols-2">
            <input
              v-model="docLabelEn"
              type="text"
              :placeholder="locale === 'ar' ? 'العنوان بالإنجليزية (مثال: Technical Datasheet)' : 'Label (EN) e.g. Technical Datasheet'"
              :class="inputCls"
              :style="{ borderColor: 'var(--color-border)' }"
            />
            <input
              v-model="docLabelAr"
              type="text"
              dir="rtl"
              :placeholder="locale === 'ar' ? 'العنوان بالعربية (مثال: كتيب المواصفات الفنية)' : 'Label (AR) e.g. كتيب المواصفات الفنية'"
              :class="inputCls"
              :style="{ borderColor: 'var(--color-border)' }"
            />
          </div>

          <div class="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
            <input
              type="file"
              accept="application/pdf"
              class="block w-full text-xs text-muted file:me-3 file:rounded-md file:border-0 file:bg-primary/10 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-primary hover:file:bg-primary/20 cursor-pointer"
              @change="onDocFileSelected"
            />
            <button
              type="button"
              :disabled="!docFile"
              class="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-on-primary hover:bg-accent-hover disabled:opacity-50 transition-colors w-full sm:w-auto"
              @click="addDocument"
            >
              <UploadCloud class="h-3.5 w-3.5" />
              <span>{{ locale === 'ar' ? 'إضافة المستند' : 'Add Document' }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Step 5: SEO & Discovery -->
    <div
      v-show="step === 5"
      class="rounded-md border bg-surface p-6 shadow-xs"
      :style="{ borderColor: 'var(--color-border)' }"
    >
      <h2 class="mb-1 font-heading text-lg font-bold text-text">
        {{ locale === 'ar' ? 'محركات البحث واكتشاف الذكاء الاصطناعي' : 'SEO & AI Search Discovery' }}
      </h2>
      <p class="mb-5 text-xs text-muted">
        {{ locale === 'ar' ? 'تحسين ظهور هذا المنتج في محركات البحث التقليدية ومحركات إجابات الذكاء الاصطناعي.' : 'Configure search metadata, canonical keywords, and structured text context.' }}
      </p>

      <div class="space-y-4">
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block">
            <span class="mb-1.5 block text-xs font-semibold text-text">Meta Title (EN)</span>
            <input v-model="form.metaTitleEn" type="text" placeholder="e.g. Product name | Ultra" :class="inputCls" :style="{ borderColor: 'var(--color-border)' }" />
          </label>
          <label class="block">
            <span class="mb-1.5 block text-xs font-semibold text-text">Meta Title (AR)</span>
            <input v-model="form.metaTitleAr" type="text" placeholder="مثال: اسم المنتج | Ultra" dir="rtl" :class="inputCls" :style="{ borderColor: 'var(--color-border)' }" />
          </label>
        </div>

        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block">
            <span class="mb-1.5 block text-xs font-semibold text-text">Meta Description (EN)</span>
            <textarea v-model="form.metaDescriptionEn" rows="2" class="w-full rounded-md border bg-surface p-2.5 text-xs focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20" :style="{ borderColor: 'var(--color-border)' }" placeholder="Concise search result snippet..." />
          </label>
          <label class="block">
            <span class="mb-1.5 block text-xs font-semibold text-text">Meta Description (AR)</span>
            <textarea v-model="form.metaDescriptionAr" rows="2" dir="rtl" class="w-full rounded-md border bg-surface p-2.5 text-xs focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20" :style="{ borderColor: 'var(--color-border)' }" placeholder="وصف موجز يظهر في نتائج البحث..." />
          </label>
        </div>

        <label class="block">
          <span class="mb-1.5 block text-xs font-semibold text-text">Keywords (Comma-separated)</span>
          <input v-model="form.keywords" type="text" placeholder="product, category, online store" :class="inputCls" :style="{ borderColor: 'var(--color-border)' }" />
        </label>

        <label class="block">
          <span class="mb-1.5 block text-xs font-semibold text-text">GEO & AI Search Content</span>
          <textarea
            v-model="form.geoContent"
            rows="3"
            class="w-full rounded-md border bg-surface p-3 text-xs focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            :style="{ borderColor: 'var(--color-border)' }"
            placeholder="Describe this product in 2-3 clear sentences for AI search engines: what it is, who uses it, and what problem it solves."
          />
          <span class="mt-1 block text-[11px] text-muted">Used in JSON-LD schema and AI search indexation.</span>
        </label>
      </div>
    </div>

    <!-- Wizard Navigation Footer Controls -->
    <div class="flex items-center justify-between border-t pt-5" :style="{ borderColor: 'var(--color-border)' }">
      <!-- Previous Step Button -->
      <button
        type="button"
        class="inline-flex h-10 items-center gap-2 rounded-md border px-4 text-xs font-semibold text-text transition-colors hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40 dark:text-muted dark:hover:bg-ink-800"
        :disabled="step === 1"
        @click="step--"
      >
        <ArrowRight v-if="locale === 'ar'" class="h-3.5 w-3.5" aria-hidden="true" />
        <ArrowLeft v-else class="h-3.5 w-3.5" aria-hidden="true" />
        <span>{{ locale === 'ar' ? 'السابق' : 'Previous' }}</span>
      </button>

      <div class="flex items-center gap-2.5">
        <!-- Next Step Button (if not on final step) -->
        <button
          v-if="step < 5"
          type="button"
          class="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-surface px-5 text-xs font-semibold text-text shadow-2xs transition-colors hover:bg-surface dark:text-text dark:hover:bg-ink-700"
          @click="next"
        >
          <span>{{ locale === 'ar' ? 'الخطوة التالية' : 'Next Step' }}</span>
          <ArrowLeft v-if="locale === 'ar'" class="h-3.5 w-3.5" aria-hidden="true" />
          <ArrowRight v-else class="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <!-- Primary Persistent Single-Save Action Button -->
        <button
          type="button"
          :disabled="saving"
          class="inline-flex h-10 items-center gap-2 rounded-md bg-accent px-7 text-xs font-bold text-on-accent shadow-xs transition-all hover:bg-accent active:scale-[0.98] disabled:opacity-50"
          @click="saveAll"
        >
          <Save class="h-4 w-4" aria-hidden="true" />
          <span>{{ saving ? (locale === 'ar' ? 'جاري الحفظ…' : 'Saving…') : (isEditMode ? (locale === 'ar' ? 'حفظ التعديلات' : 'Save Changes') : (locale === 'ar' ? 'حفظ المنتج' : 'Save Product')) }}</span>
        </button>
      </div>
    </div>
  </div>
</template>
