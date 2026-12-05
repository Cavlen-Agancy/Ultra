<script setup lang="ts">
import {
  Check,
  Copy,
  Download,
  FileText,
  Minus,
  Plus,
  ShoppingCart,
} from 'lucide-vue-next'

import { colorOptions } from '~~/shared/colors'
import { mergeSimSpecs } from '~~/shared/sim-types'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const slug = String(route.params.slug)

interface LandingProduct {
  id?: string
  nameAr: string
  nameEn: string
  slug: string
  descriptionAr: string | null
  descriptionEn: string | null
  price: string | number
  compareAtPrice: string | number | null
  category: { slug: string, nameAr: string, nameEn: string }
  images: { path: string, altAr: string | null, altEn: string | null, colorValueId?: string | null }[]
  attributes: { keyAr: string, keyEn: string, valueAr: string, valueEn: string }[]
  seo: { metaTitleEn: string | null, metaDescriptionEn: string | null } | null
  video?: { id: string, type: string, url: string } | null
  hasVariants?: boolean
  options?: { id: string, nameAr: string, nameEn: string, values: { id: string, valueAr: string, valueEn: string, colorHex?: string | null }[] }[]
  variants?: { id: string, optionValueIds: string[], price: string | number | null, compareAtPrice: string | number | null, stock: number, priceOnRequest: boolean }[]
  documents?: { id: string, labelAr: string, labelEn: string, filePath: string, fileType: string, sortOrder: number }[]
}

const { data, error } = await useAsyncData(`product-${slug}`, () =>
  $fetch<{ product: LandingProduct }>(`/api/products/${slug}`),
)

if (error.value) {
  throw createError({ statusCode: 404, statusMessage: 'Product not found', fatal: true })
}

const p = computed(() => data.value!.product)
// Several SIM type rows (they feed the storefront filter) read as one line here.
const specRows = computed(() => mergeSimSpecs(p.value.attributes || []))
const name = computed(() => (locale.value === 'ar' ? p.value.nameAr : p.value.nameEn))
const desc = computed(() => (locale.value === 'ar' ? p.value.descriptionAr : p.value.descriptionEn))
const activeImage = ref(0)
const copied = ref(false)
const added = ref(false)
const quantity = ref(1)
const runtimeConfig = useRuntimeConfig()
const siteBase = computed(() => (runtimeConfig.public.siteUrl as string) || '')

const pageUrl = computed(() => `${siteBase.value}/p/${p.value.slug}`)

const hasVariants = computed(() => !!p.value.hasVariants && !!p.value.options?.length && !!p.value.variants?.length)
const selected = ref<Record<string, string>>({})
const selectedValueIds = computed(() => Object.values(selected.value))
const allSelected = computed(() => hasVariants.value && selectedValueIds.value.length === (p.value.options?.length || 0))
const selectedVariant = computed(() => {
  if (!allSelected.value) return null
  return p.value.variants!.find(v => v.optionValueIds.length === selectedValueIds.value.length && selectedValueIds.value.every(id => v.optionValueIds.includes(id))) || null
})
// A value is available if some variant matches it together with the other current picks.
function valueAvailable(optionId: string, valueId: string) {
  const others = Object.entries(selected.value).filter(([oid]) => oid !== optionId).map(([, vid]) => vid)
  return p.value.variants!.some(v => v.optionValueIds.includes(valueId) && others.every(id => v.optionValueIds.includes(id)))
}
function pick(optionId: string, valueId: string) {
  const next = { ...selected.value }
  if (next[optionId] === valueId) delete next[optionId]
  else next[optionId] = valueId
  // Drop picks that no longer lead to an existing combination.
  for (const [oid, vid] of Object.entries(next)) {
    if (oid === optionId) continue
    const ids = Object.values(next)
    if (!p.value.variants!.some(v => ids.every(id => v.optionValueIds.includes(id)))) delete next[oid]
    void vid
  }
  selected.value = next
}
// ── Colour photos ──
// Picking a colour swaps the gallery to that colour's photos. A colour with no
// photos of its own falls back to the general photos, so nothing looks empty.
const productColors = computed(() => colorOptions((p.value.options || []) as never))
const colorSwatches = computed(() =>
  productColors.value
    .flatMap(o => o.values.map(v => ({ ...v, optionId: o.id })))
    .filter(v => p.value.images.some(img => img.colorValueId === v.id)),
)
const pickedColor = ref<string | null>(null)
const activeColorId = computed(() => {
  for (const option of productColors.value) {
    const chosen = selected.value[option.id]
    if (chosen) return chosen
  }
  return pickedColor.value
})
const generalImages = computed(() => p.value.images.filter(img => !img.colorValueId))
const galleryImages = computed(() => {
  const colorId = activeColorId.value
  if (colorId) {
    const own = p.value.images.filter(img => img.colorValueId === colorId)
    if (own.length) return own
  }
  return generalImages.value.length ? generalImages.value : p.value.images
})
const cover = computed(() => galleryImages.value[0]?.path || null)
const showColorRow = computed(() =>
  !hasVariants.value
  && colorSwatches.value.length > 0
  && (colorSwatches.value.length > 1 || generalImages.value.length > 0),
)
watch(activeColorId, () => { activeImage.value = 0 })

const variantLabelText = computed(() => {
  if (!selectedVariant.value) return ''
  const parts: string[] = []
  for (const o of p.value.options || []) {
    const v = o.values.find(x => selectedValueIds.value.includes(x.id))
    if (v) parts.push(locale.value === 'ar' ? v.valueAr : v.valueEn)
  }
  return parts.join(' / ')
})
const variantLabelFor = (lang: 'ar' | 'en') => {
  const parts: string[] = []
  for (const o of p.value.options || []) {
    const v = o.values.find(x => selectedValueIds.value.includes(x.id))
    if (v) parts.push(lang === 'ar' ? v.valueAr : v.valueEn)
  }
  return parts.join(' / ')
}
const onRequest = computed(() => !!selectedVariant.value?.priceOnRequest)
const shownPrice = computed(() => {
  if (!hasVariants.value) return Number(p.value.price)
  if (selectedVariant.value) return selectedVariant.value.priceOnRequest ? null : Number(selectedVariant.value.price)
  return Number(p.value.price)
})
const shownCompare = computed(() => {
  if (!hasVariants.value) return p.value.compareAtPrice
  return selectedVariant.value && !selectedVariant.value.priceOnRequest ? selectedVariant.value.compareAtPrice : (selectedVariant.value ? null : p.value.compareAtPrice)
})
const showFrom = computed(() => hasVariants.value && !selectedVariant.value)
const allOnRequest = computed(() => hasVariants.value && p.value.variants!.every(v => v.priceOnRequest))
const variantOutOfStock = computed(() => !!selectedVariant.value && !selectedVariant.value.priceOnRequest && selectedVariant.value.stock <= 0)
const needsSelection = computed(() => hasVariants.value && !selectedVariant.value)
const contact = await useAsyncData('contact-wa', () => $fetch<any>('/api/settings/contact')).then(r => r.data)
const askHref = computed(() => {
  const c = contact.value || {}
  const num = toWhatsAppIntl(c.contactWhatsapp || c.contactPhone1 || '')
  const label = variantLabelFor(locale.value === 'ar' ? 'ar' : 'en')
  const custom = (locale.value === 'ar' ? c.whatsappAskMessageAr : c.whatsappAskMessageEn) as string | null | undefined
  const fill = (tpl: string) => tpl
    .replace(/\{product\}/g, name.value)
    .replace(/\s*\(\{variant\}\)/g, label ? ` (${label})` : '')
    .replace(/\{variant\}/g, label)
    .replace(/\{url\}/g, pageUrl.value)
  const msg = custom && custom.trim()
    ? fill(custom)
    : (locale.value === 'ar'
        ? `مرحباً، أريد معرفة سعر ${name.value}${label ? ` (${label})` : ''}\n${pageUrl.value}`
        : `Hi, I'd like to know the price of ${name.value}${label ? ` (${label})` : ''}\n${pageUrl.value}`)
  return num ? `https://wa.me/${num}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`
})

const discountPercent = computed(() => {
  const price = Number(shownPrice.value)
  const compare = Number(shownCompare.value)
  if (!compare || !Number.isFinite(price) || !Number.isFinite(compare)) return 0
  if (!(compare > price)) return 0
  return Math.round(((compare - price) / compare) * 100)
})

useHead(() => ({
  script: [
    {
      type: 'application/ld+json',
      children: JSON.stringify({
        "@context": "https://schema.org/",
        "@type": "Product",
        "name": name.value,
        "image": p.value.images.map(i => siteBase.value + i.path),
        "description": plainText(desc.value, 300),
        "sku": p.value.slug,
        "offers": hasVariants.value
          ? {
              "@type": "AggregateOffer",
              "priceCurrency": "EGP",
              "lowPrice": String(p.value.price),
              "offerCount": p.value.variants!.filter(v => !v.priceOnRequest).length,
              "offers": p.value.variants!.filter(v => !v.priceOnRequest && v.price !== null).map(v => ({
                "@type": "Offer",
                "url": siteBase.value + "/p/" + p.value.slug,
                "priceCurrency": "EGP",
                "price": String(v.price),
                "availability": v.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
              })),
            }
          : {
              "@type": "Offer",
              "url": siteBase.value + "/p/" + p.value.slug,
              "priceCurrency": "EGP",
              "price": String(p.value.price),
              "availability": "https://schema.org/InStock"
            }
      })
    }
  ]
}))

// NOTE: Title/meta use useHead (not useSeoMeta) — useSeoMeta silently emitted
// no <title>/meta during SSR on this page. Same useHead pattern as products/[slug].vue.
const siteSeo = await useSiteSeo()

useHead(() => {
  const title = name.value ? `${name.value} | ${t('brand.name')}` : t('brand.name')
  // Product-specific data first, site-wide description as fallback.
  const description = plainText(data.value?.product.seo?.metaDescriptionEn, 160)
    || plainText(desc.value, 160)
    || (locale.value === 'ar' ? siteSeo.value?.descriptionAr : siteSeo.value?.descriptionEn)
    || undefined
  const image = cover.value ? (cover.value.startsWith('http') ? cover.value : `${siteBase.value}${cover.value}`) : undefined
  return {
    title,
    meta: [
      ...(description ? [{ name: 'description', content: description }] : []),
      { property: 'og:title', content: title },
      ...(description ? [{ property: 'og:description', content: description }] : []),
      ...(image ? [{ property: 'og:image', content: image }] : []),
    ],
  }
})

const cart = useCartStore()
const { money } = useMoney()

function handleAddToCart() {
  if (hasVariants.value && (!selectedVariant.value || onRequest.value || variantOutOfStock.value)) return
  cart.addItem({
    variantId: selectedVariant.value?.id || null,
    variantLabelAr: selectedVariant.value ? variantLabelFor('ar') : null,
    variantLabelEn: selectedVariant.value ? variantLabelFor('en') : null,
    productId: p.value.id || p.value.slug,
    slug: p.value.slug,
    nameAr: p.value.nameAr,
    nameEn: p.value.nameEn,
    price: Number(shownPrice.value),
    coverImage: cover.value,
    quantity: quantity.value,
  })
  added.value = true
  setTimeout(() => {
    added.value = false
  }, 2200)
}

function updateQty(delta: number) {
  quantity.value = Math.max(1, quantity.value + delta)
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(pageUrl.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  }
  catch { /* clipboard unavailable */ }
}

const waHref = computed(() => {
  const msg = `${name.value} - ${pageUrl.value}`
  return `https://wa.me/?text=${encodeURIComponent(msg)}`
})

function getEmbedUrl(url: string, type?: string): string {
  if (!url) return ''
  if (type === 'youtube' || url.includes('youtube.com') || url.includes('youtu.be')) {
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/
    const match = url.match(regExp)
    if (match && match[2]?.length === 11) {
      return `https://www.youtube.com/embed/${match[2]}`
    }
    return url
  }
  if (type === 'vimeo' || url.includes('vimeo.com')) {
    const regExp = /vimeo\.com\/(\d+)/
    const match = url.match(regExp)
    if (match && match[1]) {
      return `https://player.vimeo.com/video/${match[1]}`
    }
    return url
  }
  return url
}
</script>
<template>
  <div class="bg-white text-black">
    <div class="container-editorial py-6 sm:py-10">
      <nav class="flex flex-wrap items-center gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-black/60" aria-label="Breadcrumb">
        <NuxtLink :to="localePath('/')" class="transition-colors hover:text-black">{{ t('nav.home') }}</NuxtLink>
        <span aria-hidden="true">/</span>
        <NuxtLink :to="localePath('/products')" class="transition-colors hover:text-black">{{ t('products.title') }}</NuxtLink>
        <span aria-hidden="true">/</span>
        <NuxtLink :to="localePath(`/products/${p.category.slug}`)" class="transition-colors hover:text-black">
          {{ locale === 'ar' ? p.category.nameAr : p.category.nameEn }}
        </NuxtLink>
        <span aria-hidden="true">/</span>
        <span class="truncate text-black" aria-current="page">{{ name }}</span>
      </nav>
    </div>

    <div class="container-editorial grid gap-10 pb-16 lg:grid-cols-12 lg:gap-14 lg:pb-24">
      <div class="lg:col-span-7">
        <div class="relative aspect-square overflow-hidden bg-[#F7F7F7]">
          <img
            v-if="galleryImages[activeImage]"
            :src="galleryImages[activeImage]!.path"
            :alt="name"
            class="h-full w-full object-contain p-5 sm:p-8"
          />
          <div v-else class="flex h-full w-full items-center justify-center text-sm text-black/30">
            {{ t('common.noImage') }}
          </div>
          <span
            v-if="discountPercent > 0"
            class="absolute start-4 top-4 bg-ultra-500 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-white"
          >
            {{ locale === 'ar' ? `خصم ${discountPercent}%` : `-${discountPercent}%` }}
          </span>
        </div>

        <div v-if="galleryImages.length > 1" class="mt-3 grid grid-cols-5 gap-2 sm:gap-3">
          <button
            v-for="(img, i) in galleryImages"
            :key="img.path"
            type="button"
            class="aspect-square overflow-hidden border bg-[#F7F7F7] p-1.5 transition-colors"
            :class="i === activeImage ? 'border-black' : 'border-transparent hover:border-black/25'"
            :aria-label="`${name} ${i + 1}`"
            :aria-current="i === activeImage ? 'true' : undefined"
            @click="activeImage = i"
          >
            <img :src="img.path" :alt="`${name} ${i + 1}`" class="h-full w-full object-contain" loading="lazy" />
          </button>
        </div>

        <div v-if="p.video" class="mt-8">
          <p class="eyebrow">{{ locale === 'ar' ? 'فيديو المنتج' : 'Product video' }}</p>
          <div class="mt-3 aspect-video w-full bg-black">
            <iframe
              v-if="p.video.type === 'youtube' || p.video.type === 'vimeo'"
              :src="getEmbedUrl(p.video.url, p.video.type)"
              class="h-full w-full"
              allowfullscreen
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            />
            <video v-else controls :src="p.video.url" class="h-full w-full object-cover" />
          </div>
        </div>
      </div>

      <div class="lg:col-span-5">
        <div class="lg:sticky lg:top-24">
          <NuxtLink :to="localePath(`/products/${p.category.slug}`)" class="eyebrow !text-ultra-600 hover:underline">
            {{ locale === 'ar' ? p.category.nameAr : p.category.nameEn }}
          </NuxtLink>

          <h1 class="mt-3 font-heading text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
            {{ name }}
          </h1>

          <div v-if="showColorRow" class="mt-5">
            <p class="text-xs font-semibold uppercase tracking-[0.12em] text-black/60">
              {{ locale === 'ar' ? 'اللون' : 'Colour' }}
              <span v-if="pickedColor" class="font-normal normal-case tracking-normal text-black">: {{ locale === 'ar' ? colorSwatches.find(v => v.id === pickedColor)?.valueAr : colorSwatches.find(v => v.id === pickedColor)?.valueEn }}</span>
            </p>
            <div class="mt-2 flex flex-wrap gap-2">
              <button
                v-for="v in colorSwatches"
                :key="v.id"
                type="button"
                :aria-pressed="pickedColor === v.id"
                class="inline-flex min-h-10 items-center gap-2 border px-4 text-sm transition-colors"
                :class="pickedColor === v.id ? 'border-black bg-black text-white' : 'border-black/20 text-black hover:border-black'"
                @click="pickedColor = pickedColor === v.id ? null : v.id"
              >
                <span class="h-3.5 w-3.5 rounded-full border border-black/20" :style="{ backgroundColor: v.colorHex || '#e5e5e5' }" aria-hidden="true" />
                {{ locale === 'ar' ? v.valueAr : v.valueEn }}
              </button>
            </div>
          </div>

          <div class="mt-5 flex flex-wrap items-baseline gap-3">
            <template v-if="shownPrice === null || allOnRequest">
              <span class="text-lg font-semibold text-black">{{ locale === 'ar' ? 'السعر عند الطلب' : 'Price on request' }}</span>
            </template>
            <template v-else>
              <span v-if="showFrom" class="text-sm text-black/60">{{ locale === 'ar' ? 'يبدأ من' : 'From' }}</span>
              <span class="text-xl font-semibold text-black sm:text-2xl">{{ money(shownPrice) }}</span>
              <span v-if="shownCompare" class="text-sm text-black/55 line-through">{{ money(shownCompare) }}</span>
            </template>
          </div>

          <div v-if="hasVariants" class="mt-6 space-y-5">
            <div v-for="o in p.options" :key="o.id">
              <p class="text-xs font-semibold uppercase tracking-[0.12em] text-black/60">
                {{ locale === 'ar' ? o.nameAr : o.nameEn }}
                <span v-if="selected[o.id]" class="font-normal normal-case tracking-normal text-black">: {{ locale === 'ar' ? o.values.find(v => v.id === selected[o.id])?.valueAr : o.values.find(v => v.id === selected[o.id])?.valueEn }}</span>
              </p>
              <div class="mt-2 flex flex-wrap gap-2">
                <button
                  v-for="v in o.values"
                  :key="v.id"
                  type="button"
                  :disabled="!valueAvailable(o.id, v.id)"
                  :aria-pressed="selected[o.id] === v.id"
                  class="inline-flex min-h-10 items-center gap-2 border px-4 text-sm transition-colors disabled:cursor-not-allowed disabled:border-black/10 disabled:text-black/30 disabled:line-through"
                  :class="selected[o.id] === v.id ? 'border-black bg-black text-white' : 'border-black/20 text-black hover:border-black'"
                  @click="pick(o.id, v.id)"
                >
                  <span v-if="v.colorHex" class="h-3.5 w-3.5 rounded-full border border-black/20" :style="{ backgroundColor: v.colorHex }" aria-hidden="true" />
                  {{ locale === 'ar' ? v.valueAr : v.valueEn }}
                </button>
              </div>
            </div>
            <p v-if="selectedVariant && !onRequest" class="text-xs" :class="variantOutOfStock ? 'text-ultra-600' : 'text-black/60'">
              {{ variantOutOfStock ? (locale === 'ar' ? 'غير متوفر حالياً' : 'Out of stock') : (locale === 'ar' ? 'متوفر' : 'In stock') }}
            </p>
          </div>

          <div v-if="desc" class="mt-7 border-t border-black/10 pt-6 text-sm leading-7 text-black/65 [&_figure]:my-5 [&_figcaption]:mt-2 [&_figcaption]:text-xs [&_figcaption]:text-black/55 [&_img]:h-auto [&_img]:max-w-full" v-html="sanitizeHtml(desc)" />

          <div class="mt-8 border-t border-black/10 pt-6">
            <div class="flex flex-wrap items-center gap-3">
              <div class="flex h-12 items-center border border-black/20">
                <button type="button" class="flex h-11 w-11 items-center justify-center text-black/60 hover:text-black" :aria-label="locale === 'ar' ? 'تقليل الكمية' : 'Decrease quantity'" @click="updateQty(-1)">
                  <Minus class="h-4 w-4" aria-hidden="true" />
                </button>
                <span class="w-9 text-center font-mono text-sm font-semibold text-black">{{ quantity }}</span>
                <button type="button" class="flex h-11 w-11 items-center justify-center text-black/60 hover:text-black" :aria-label="locale === 'ar' ? 'زيادة الكمية' : 'Increase quantity'" @click="updateQty(1)">
                  <Plus class="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <a
                v-if="onRequest || allOnRequest"
                :href="askHref"
                target="_blank"
                rel="noopener"
                class="inline-flex min-h-12 flex-1 items-center justify-center gap-2 bg-[#25D366] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#1ebe5b]"
              >
                <span>{{ locale === 'ar' ? 'اسأل عن السعر عبر واتساب' : 'Ask for price on WhatsApp' }}</span>
              </a>
              <button
                v-else
                type="button"
                :disabled="needsSelection || variantOutOfStock"
                class="inline-flex min-h-12 flex-1 items-center justify-center gap-2 px-6 text-sm font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:bg-black/30"
                :class="added ? 'bg-black' : 'bg-ultra-500 hover:bg-ultra-600'"
                @click="handleAddToCart"
              >
                <Check v-if="added" class="h-4 w-4" aria-hidden="true" />
                <ShoppingCart v-else class="h-4 w-4" aria-hidden="true" />
                <span>{{ added ? (locale === 'ar' ? 'تمت الإضافة للسلة' : 'Added to cart') : needsSelection ? (locale === 'ar' ? 'اختر الخيارات' : 'Select options') : variantOutOfStock ? (locale === 'ar' ? 'غير متوفر' : 'Out of stock') : (locale === 'ar' ? 'إضافة إلى السلة' : 'Add to cart') }}</span>
              </button>
            </div>

            <div class="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-black/60">
              <a :href="waHref" target="_blank" rel="noopener" class="transition-colors hover:text-black">{{ locale === 'ar' ? 'مشاركة واتساب' : 'Share on WhatsApp' }}</a>
              <button type="button" class="transition-colors hover:text-black" @click="copyLink">
                {{ copied ? (locale === 'ar' ? 'تم نسخ الرابط' : 'Link copied') : (locale === 'ar' ? 'نسخ الرابط' : 'Copy link') }}
              </button>
            </div>
          </div>

          <div v-if="p.attributes?.length" class="mt-10 border-t border-black/10 pt-6">
            <h2 class="eyebrow">{{ t('products.specs') }}</h2>
            <dl class="mt-4 divide-y divide-black/10">
              <div v-for="a in specRows" :key="a.keyEn + a.valueEn" class="grid grid-cols-2 gap-4 py-2.5 text-sm">
                <dt class="text-black/60">{{ locale === 'ar' ? a.keyAr : a.keyEn }}</dt>
                <dd class="text-end font-medium text-black">{{ locale === 'ar' ? a.valueAr : a.valueEn }}</dd>
              </div>
            </dl>
          </div>

          <div v-if="p.documents?.length" class="mt-10 border-t border-black/10 pt-6">
            <h2 class="eyebrow">{{ locale === 'ar' ? 'الملفات' : 'Documents' }}</h2>
            <ul class="mt-3 divide-y divide-black/10">
              <li v-for="doc in p.documents" :key="doc.id">
                <a :href="doc.filePath" target="_blank" download class="flex items-center justify-between gap-4 py-3 text-sm text-black/70 transition-colors hover:text-black">
                  <span class="flex min-w-0 items-center gap-2">
                    <FileText class="h-4 w-4 shrink-0 text-black/55" aria-hidden="true" />
                    <span class="truncate">{{ locale === 'ar' ? doc.labelAr : doc.labelEn }}</span>
                  </span>
                  <Download class="h-4 w-4 shrink-0 text-black/35" aria-hidden="true" />
                </a>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
