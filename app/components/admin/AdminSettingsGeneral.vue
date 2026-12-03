<script setup lang="ts">
import { Check, Image as ImageIcon, Trash2, UploadCloud } from 'lucide-vue-next'

const { locale } = useI18n()
const canManageSettings = useAdminCan('settings.manage')
const toast = useAdminToast()

const {
  form, data, refresh, loading, statusMessage, isError, dirty, save, reset,
} = await useSettingsForm({
  key: 'settings-general',
  endpoint: '/api/admin/settings',
  defaults: {
    siteNameAr: '',
    siteNameEn: '',
    taglineAr: '',
    taglineEn: '',
    primaryDarkColor: '#000000',
    primaryColor: '#000000',
    accentColor: 'rgb(var(--accent) / 1)',
  },
  saveEndpoint: '/api/admin/settings/general',
  successAr: 'تم حفظ الإعدادات العامة بنجاح.',
  successEn: 'General brand settings saved successfully.',
  failAr: 'حدث خطأ أثناء الحفظ.',
  failEn: 'Failed to save settings.',
})

const uploadingType = ref<string | null>(null)
const dragOver = ref<string | null>(null)
const deletingHeroKey = ref<string | null>(null)

type HeroSlot = 1 | 2 | 3
type HeroVariant = 'desktop' | 'mobile'

const HERO_SLOTS = [
  { slot: 1 as HeroSlot, desktopField: 'heroImagePath', mobileField: 'heroMobileImagePath' },
  { slot: 2 as HeroSlot, desktopField: 'heroImagePath2', mobileField: 'heroMobileImagePath2' },
  { slot: 3 as HeroSlot, desktopField: 'heroImagePath3', mobileField: 'heroMobileImagePath3' },
] as const

const HERO_VARIANTS = [
  { id: 'desktop' as HeroVariant, en: 'Desktop image', ar: 'صورة الكمبيوتر' },
  { id: 'mobile' as HeroVariant, en: 'Mobile image', ar: 'صورة الهاتف' },
] as const

const heroSlots = computed(() => HERO_SLOTS.map(({ slot, desktopField, mobileField }) => ({
  slot,
  desktop: (data.value?.[desktopField] as string | null | undefined) || null,
  mobile: (data.value?.[mobileField] as string | null | undefined) || null,
})))

function heroKey(slot: HeroSlot, variant: HeroVariant) {
  return `hero-${slot}-${variant}`
}

// Non-blocking hints: flag EN-filled / AR-empty pairs so missing translations are noticed before publishing.
const missingAr = computed(() => ({
  siteName: !!form.siteNameEn.trim() && !form.siteNameAr.trim(),
  tagline: !!form.taglineEn.trim() && !form.taglineAr.trim(),
}))

const missingArCount = computed(() => Object.values(missingAr.value).filter(Boolean).length)

const uploadLabels: Record<'logo' | 'favicon', { en: string, ar: string }> = {
  logo: { en: 'Logo', ar: 'الشعار' },
  favicon: { en: 'Favicon', ar: 'أيقونة المتصفح' },
}

async function uploadFileData(type: 'logo' | 'favicon', file: File) {
  uploadingType.value = type
  const label = uploadLabels[type][locale.value === 'ar' ? 'ar' : 'en']
  const fd = new FormData()
  fd.append('file', file)
  try {
    await $fetch(`/api/admin/settings/${type}`, { method: 'POST', body: fd })
    await refresh()
    toast.success(
      locale.value === 'ar' ? 'تم رفع الملف بنجاح' : 'Upload Successful',
      locale.value === 'ar' ? `تم حفظ ${label} الجديد.` : `New ${label.toLowerCase()} saved.`,
    )
  }
  catch (e: any) {
    const msg = e?.data?.message || (locale.value === 'ar' ? 'فشل رفع الملف.' : 'Upload failed.')
    statusMessage.value = msg
    isError.value = true
    toast.error(
      locale.value === 'ar' ? 'فشل رفع الملف' : 'Upload Failed',
      msg,
    )
  }
  finally {
    uploadingType.value = null
  }
}

async function uploadFile(type: 'logo' | 'favicon', event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  ;(event.target as HTMLInputElement).value = ''
  if (!file) return
  await uploadFileData(type, file)
}

function onDrop(type: 'logo' | 'favicon', event: DragEvent) {
  event.preventDefault()
  dragOver.value = null
  const file = event.dataTransfer?.files?.[0]
  if (file) void uploadFileData(type, file)
}

async function uploadHeroFileData(slot: HeroSlot, variant: HeroVariant, file: File) {
  const key = heroKey(slot, variant)
  uploadingType.value = key
  const variantLabel = HERO_VARIANTS.find(v => v.id === variant)!
  const label = locale.value === 'ar'
    ? `${variantLabel.ar} للشريحة ${slot}`
    : `Slide ${slot} ${variantLabel.en.toLowerCase()}`
  const fd = new FormData()
  fd.append('slot', String(slot))
  fd.append('variant', variant)
  fd.append('file', file)
  try {
    await $fetch('/api/admin/settings/hero', { method: 'POST', body: fd })
    await refresh()
    toast.success(
      locale.value === 'ar' ? 'تم رفع الملف بنجاح' : 'Upload Successful',
      locale.value === 'ar' ? `تم حفظ ${label}.` : `${label} saved.`,
    )
  }
  catch (e: any) {
    const msg = e?.data?.message || (locale.value === 'ar' ? 'فشل رفع الملف.' : 'Upload failed.')
    statusMessage.value = msg
    isError.value = true
    toast.error(
      locale.value === 'ar' ? 'فشل رفع الملف' : 'Upload Failed',
      msg,
    )
  }
  finally {
    uploadingType.value = null
  }
}

async function uploadHeroFile(slot: HeroSlot, variant: HeroVariant, event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  ;(event.target as HTMLInputElement).value = ''
  if (!file) return
  await uploadHeroFileData(slot, variant, file)
}

function onHeroDrop(slot: HeroSlot, variant: HeroVariant, event: DragEvent) {
  event.preventDefault()
  dragOver.value = null
  const file = event.dataTransfer?.files?.[0]
  if (file) void uploadHeroFileData(slot, variant, file)
}

async function deleteHeroImage(slot: HeroSlot, variant: HeroVariant) {
  const key = heroKey(slot, variant)
  if (deletingHeroKey.value) return
  deletingHeroKey.value = key
  try {
    await $fetch('/api/admin/settings/hero', { method: 'DELETE', query: { slot, variant } })
    await refresh()
    const variantLabel = HERO_VARIANTS.find(v => v.id === variant)!
    toast.success(
      locale.value === 'ar' ? 'تم حذف الصورة' : 'Image removed',
      locale.value === 'ar'
        ? `تم حذف ${variantLabel.ar} للشريحة ${slot}.`
        : `Slide ${slot} ${variantLabel.en.toLowerCase()} removed.`,
    )
  }
  catch (e: any) {
    const msg = e?.data?.message || (locale.value === 'ar' ? 'فشل حذف الصورة.' : 'Failed to remove image.')
    statusMessage.value = msg
    isError.value = true
    toast.error(
      locale.value === 'ar' ? 'فشل حذف الصورة' : 'Remove Failed',
      msg,
    )
  }
  finally {
    deletingHeroKey.value = null
  }
}

const deletingLogo = ref(false)
async function deleteLogo() {
  if (deletingLogo.value) return
  deletingLogo.value = true
  try {
    await $fetch('/api/admin/settings/logo', { method: 'DELETE' })
    await refresh()
    toast.success(
      locale.value === 'ar' ? 'تم حذف الشعار' : 'Logo deleted',
      locale.value === 'ar' ? 'تم حذف الشعار الحالي.' : 'Current logo removed.',
    )
  }
  catch (e: any) {
    const msg = e?.data?.message || (locale.value === 'ar' ? 'فشل حذف الشعار.' : 'Failed to delete logo.')
    statusMessage.value = msg
    isError.value = true
  }
  finally {
    deletingLogo.value = false
  }
}
</script>

<template>
  <form class="space-y-4" :dir="locale === 'ar' ? 'rtl' : 'ltr'" @submit.prevent="save">
    <!-- Field 1: Store Name -->
    <div class="rounded-md border bg-surface p-4 shadow-xs" :style="{ borderColor: 'var(--color-border)' }">
      <h2 class="mb-1 font-heading text-base font-bold text-text">
        {{ locale === 'ar' ? 'اسم المتجر' : 'Store Name' }}
      </h2>
      <p class="mb-3 text-xs text-muted">
        {{ locale === 'ar' ? 'اسم المنصة باللغتين العربية والإنجليزية كما يظهر في شريط التنقل.' : 'Platform name in Arabic and English as shown in the navbar.' }}
      </p>

      <div class="grid gap-4 sm:grid-cols-2">
        <div>
          <label class="block">
            <span class="mb-1.5 block text-xs font-semibold text-text">
              {{ locale === 'ar' ? 'اسم المتجر بالعربية' : 'Store Name (AR)' }}
            </span>
            <input v-model="form.siteNameAr" type="text" placeholder="Ultra" dir="rtl" :class="settingsInputCls" :style="{ borderColor: missingAr.siteName ? '#F59E0B' : 'var(--color-border)' }" />
            <span v-if="missingAr.siteName" class="mt-1 block text-[11px] font-medium text-warning dark:text-warning">
              {{ locale === 'ar' ? 'تنبيه: الاسم بالإنجليزية موجود لكن الترجمة العربية فارغة.' : 'Heads up: English is filled but the Arabic translation is empty.' }}
            </span>
          </label>
          <!-- Live navbar preview (AR) -->
          <div class="mt-2 flex h-14 items-center gap-2 rounded-lg border border-border bg-surface px-3">
            <img v-if="data?.logoPath" :src="data.logoPath" alt="" class="h-8 w-auto max-w-[80px] rounded object-contain" loading="lazy" />
            <div class="leading-tight">
              <span class="block text-sm font-bold text-text dark:text-white">{{ form.siteNameAr || 'Ultra' }}</span>
              <span class="block text-[10px] text-muted">{{ form.taglineAr || 'متجر إلكتروني' }}</span>
            </div>
          </div>
        </div>

        <div>
          <label class="block">
            <span class="mb-1.5 block text-xs font-semibold text-text">
              {{ locale === 'ar' ? 'اسم المتجر بالإنجليزية' : 'Store Name (EN)' }}
            </span>
            <input v-model="form.siteNameEn" type="text" placeholder="Ultra" dir="ltr" :class="settingsInputCls" :style="{ borderColor: 'var(--color-border)' }" />
          </label>
          <!-- Live navbar preview (EN) -->
          <div class="mt-2 flex h-14 items-center gap-2 rounded-lg border border-border bg-surface px-3" dir="ltr">
            <img v-if="data?.logoPath" :src="data.logoPath" alt="" class="h-8 w-auto max-w-[80px] rounded object-contain" loading="lazy" />
            <div class="leading-tight">
              <span class="block text-sm font-bold text-text dark:text-white">{{ form.siteNameEn || 'Ultra' }}</span>
              <span class="block text-[10px] text-muted">{{ form.taglineEn || 'Online store' }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Field 2: Logo -->
    <div class="rounded-md border bg-surface p-4 shadow-xs" :style="{ borderColor: 'var(--color-border)' }">
      <h2 class="mb-1 font-heading text-base font-bold text-text">
        {{ locale === 'ar' ? 'الشعار (Logo)' : 'Logo' }}
      </h2>
      <p class="mb-3 text-xs text-muted">
        {{ locale === 'ar' ? 'الحجم المقترح: 200×60px — PNG بخلفية شفافة' : 'Recommended size: 200×60px — transparent PNG' }}
      </p>

      <label
        class="group block cursor-pointer rounded-md border-2 border-dashed p-6 text-center transition-colors hover:border-primary hover:bg-primary/5"
        :style="{ borderColor: dragOver === 'logo' ? 'rgb(var(--accent) / 1)' : 'var(--color-border)' }"
        @dragover.prevent="dragOver = 'logo'"
        @dragleave="dragOver = null"
        @drop="onDrop('logo', $event)"
      >
        <div class="flex flex-col items-center">
          <div v-if="data?.logoPath" class="mb-2 flex h-16 items-center justify-center overflow-hidden rounded-md border bg-surface px-4">
            <img :src="data.logoPath" alt="Logo preview" class="max-h-full max-w-[200px] object-contain" loading="lazy" />
          </div>
          <UploadCloud v-else class="h-8 w-8 text-muted transition-colors group-hover:text-primary" aria-hidden="true" />
          <span class="mt-2 block text-xs font-semibold text-text">
            {{ uploadingType === 'logo' ? (locale === 'ar' ? 'جاري الرفع…' : 'Uploading…') : (locale === 'ar' ? 'اضغط لاختيار الشعار أو اسحبه هنا' : 'Click to browse logo or drag & drop here') }}
          </span>
          <span class="mt-1 block text-[11px] text-muted">{{ locale === 'ar' ? 'PNG أو SVG أو WEBP. الحد الأقصى 5 ميجابايت.' : 'PNG, SVG, or WEBP. Max 5MB.' }}</span>
        </div>
        <input type="file" accept="image/*" class="hidden" @change="uploadFile('logo', $event)" />
      </label>

      <div v-if="data?.logoPath" class="mt-2 flex items-center justify-between">
        <span class="text-[11px] text-muted">{{ locale === 'ar' ? 'الشعار الحالي معروض أعلاه.' : 'Current logo previewed above.' }}</span>
        <button
          type="button"
          :disabled="deletingLogo || !canManageSettings"
          class="inline-flex h-8 items-center gap-1.5 rounded-md border border-error/30 px-3 text-xs font-semibold text-error transition-colors hover:bg-error/10 disabled:opacity-50 dark:border-error/30 dark:text-error dark:hover:bg-error/15"
          @click="deleteLogo"
        >
          <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
          <span>{{ deletingLogo ? '…' : (locale === 'ar' ? 'حذف الشعار' : 'Delete logo') }}</span>
        </button>
      </div>
    </div>

    <!-- Field 3: Tagline -->
    <div class="rounded-md border bg-surface p-4 shadow-xs" :style="{ borderColor: 'var(--color-border)' }">
      <h2 class="mb-1 font-heading text-base font-bold text-text">
        {{ locale === 'ar' ? 'الشعار النصي (Tagline)' : 'Tagline' }}
      </h2>
      <p class="mb-3 text-xs text-muted">
        {{ locale === 'ar' ? 'الجملة التعريفية أسفل اسم المتجر وفي الواجهة.' : 'Brand statement below the store name and in the hero.' }}
      </p>
      <div class="grid gap-4 sm:grid-cols-2">
        <label class="block">
          <span class="mb-1.5 block text-xs font-semibold text-text">
            {{ locale === 'ar' ? 'الشعار بالعربية' : 'Tagline (AR)' }}
          </span>
          <input v-model="form.taglineAr" type="text" placeholder="متجر إلكتروني" dir="rtl" :class="settingsInputCls" :style="{ borderColor: missingAr.tagline ? '#F59E0B' : 'var(--color-border)' }" />
          <span v-if="missingAr.tagline" class="mt-1 block text-[11px] font-medium text-warning dark:text-warning">
            {{ locale === 'ar' ? 'تنبيه: النص بالإنجليزية موجود لكن الترجمة العربية فارغة.' : 'Heads up: English is filled but the Arabic translation is empty.' }}
          </span>
        </label>
        <label class="block">
          <span class="mb-1.5 block text-xs font-semibold text-text">
            {{ locale === 'ar' ? 'الشعار بالإنجليزية' : 'Tagline (EN)' }}
          </span>
          <input v-model="form.taglineEn" type="text" placeholder="Online store" dir="ltr" :class="settingsInputCls" :style="{ borderColor: 'var(--color-border)' }" />
        </label>
      </div>
    </div>

    <!-- Field 4: Brand Colors -->
    <div class="rounded-md border bg-surface p-4 shadow-xs" :style="{ borderColor: 'var(--color-border)' }">
      <h2 class="mb-1 font-heading text-base font-bold text-text">
        {{ locale === 'ar' ? 'الألوان الرئيسية' : 'Brand Colors' }}
      </h2>
      <p class="mb-3 text-xs text-muted">
        {{ locale === 'ar' ? 'اختر ألوان الهوية وستظهر مباشرة في المعاينة.' : 'Pick brand colors with instant preview.' }}
      </p>

      <div class="grid gap-4 sm:grid-cols-3">
        <div>
          <span class="mb-1.5 block text-xs font-semibold text-text">
            {{ locale === 'ar' ? 'اللون الأساسي الداكن' : 'Dark Primary' }}
          </span>
          <div class="flex items-center gap-2">
            <label class="relative h-10 w-10 shrink-0 cursor-pointer overflow-hidden rounded-full border border-border shadow-xs" :style="{ backgroundColor: form.primaryDarkColor }" :title="locale === 'ar' ? 'اختر اللون' : 'Pick color'">
              <input v-model="form.primaryDarkColor" type="color" class="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
            </label>
            <input v-model="form.primaryDarkColor" type="text" placeholder="#000000" dir="ltr" :class="settingsInputCls" pattern="#[0-9a-fA-F]{6}" maxlength="7" />
          </div>
        </div>

        <div>
          <span class="mb-1.5 block text-xs font-semibold text-text">
            {{ locale === 'ar' ? 'اللون الأساسي' : 'Primary' }}
          </span>
          <div class="flex items-center gap-2">
            <label class="relative h-10 w-10 shrink-0 cursor-pointer overflow-hidden rounded-full border border-border shadow-xs" :style="{ backgroundColor: form.primaryColor }" :title="locale === 'ar' ? 'اختر اللون' : 'Pick color'">
              <input v-model="form.primaryColor" type="color" class="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
            </label>
            <input v-model="form.primaryColor" type="text" placeholder="#000000" dir="ltr" :class="settingsInputCls" pattern="#[0-9a-fA-F]{6}" maxlength="7" />
          </div>
        </div>

        <div>
          <span class="mb-1.5 block text-xs font-semibold text-text">
            {{ locale === 'ar' ? 'لون التمييز' : 'Accent' }}
          </span>
          <div class="flex items-center gap-2">
            <label class="relative h-10 w-10 shrink-0 cursor-pointer overflow-hidden rounded-full border border-border shadow-xs" :style="{ backgroundColor: form.accentColor }" :title="locale === 'ar' ? 'اختر اللون' : 'Pick color'">
              <input v-model="form.accentColor" type="color" class="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
            </label>
            <input v-model="form.accentColor" type="text" placeholder="#D2312D" dir="ltr" :class="settingsInputCls" pattern="#[0-9a-fA-F]{6}" maxlength="7" />
          </div>
        </div>
      </div>

      <!-- Live mini-navbar preview -->
      <div class="mt-4 overflow-hidden rounded-lg border border-border">
        <div class="flex h-14 items-center justify-between gap-3 px-4" :style="{ backgroundColor: form.primaryDarkColor }" dir="ltr">
          <div class="flex items-center gap-2">
            <span class="flex h-8 w-8 items-center justify-center rounded bg-surface/15 text-sm font-black" :style="{ color: form.accentColor }">U</span>
            <div class="leading-tight">
              <span class="block text-sm font-bold text-white">{{ form.siteNameEn || 'Ultra' }}</span>
              <span class="block text-[10px]" :style="{ color: form.accentColor }">{{ form.taglineEn || 'Online store' }}</span>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <span class="rounded-md px-3 py-1.5 text-xs font-bold text-white" :style="{ backgroundColor: form.primaryColor }">Shop</span>
            <span class="rounded-md px-3 py-1.5 text-xs font-bold text-on-accent" :style="{ backgroundColor: form.accentColor }">Cart</span>
          </div>
        </div>
      </div>
    </div>

    <!-- Field 5: Favicon -->
    <div class="rounded-md border bg-surface p-4 shadow-xs" :style="{ borderColor: 'var(--color-border)' }">
      <h2 class="mb-1 font-heading text-base font-bold text-text">
        {{ locale === 'ar' ? 'الفافيكون (Favicon)' : 'Favicon' }}
      </h2>
      <p class="mb-3 text-xs text-muted">
        {{ locale === 'ar' ? 'الحجم المقترح: 32×32px أو 64×64px — ICO أو PNG' : 'Recommended size: 32×32px or 64×64px — ICO or PNG' }}
      </p>
      <div class="flex items-center gap-4">
        <label
          class="group flex h-20 w-20 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border-2 border-dashed transition-colors hover:border-primary hover:bg-primary/5"
          :style="{ borderColor: dragOver === 'favicon' ? 'rgb(var(--accent) / 1)' : 'var(--color-border)' }"
          @dragover.prevent="dragOver = 'favicon'"
          @dragleave="dragOver = null"
          @drop="onDrop('favicon', $event)"
        >
          <img v-if="data?.faviconPath" :src="data.faviconPath" alt="Favicon preview" class="h-16 w-16 object-contain" style="width: 64px; height: 64px;" loading="lazy" />
          <ImageIcon v-else class="h-6 w-6 text-muted" aria-hidden="true" />
          <input type="file" accept="image/x-icon,image/png" class="hidden" @change="uploadFile('favicon', $event)" />
        </label>
        <div class="text-xs text-muted">
          <p class="font-semibold text-text">
            {{ uploadingType === 'favicon' ? (locale === 'ar' ? 'جاري الرفع…' : 'Uploading…') : (locale === 'ar' ? 'اضغط أو اسحب ملف الأيقونة هنا' : 'Click or drag the icon file here') }}
          </p>
          <p class="mt-1 text-[11px]">{{ locale === 'ar' ? 'ICO أو PNG. أيقونة مربعة.' : 'ICO, PNG. Square icon.' }}</p>
        </div>
      </div>
    </div>

    <!-- Homepage Hero Slideshow: three slides, each with desktop + mobile variants -->
    <div class="rounded-md border bg-surface p-4 shadow-xs" :style="{ borderColor: 'var(--color-border)' }">
      <h2 class="mb-1 font-heading text-base font-bold text-text">
        {{ locale === 'ar' ? 'صور الواجهة (Hero)' : 'Homepage Hero Slideshow' }}
      </h2>
      <p class="mb-3 text-xs text-muted">
        {{ locale === 'ar' ? 'ارفع صورة للكمبيوتر وصورة للهاتف لكل شريحة. تظهر الصور بالترتيب في عرض شرائح الواجهة (1920×800).' : 'Upload desktop and mobile images for up to three slides, shown in order in the homepage slideshow (1920×800).' }}
      </p>

      <div class="grid gap-3 sm:grid-cols-3">
        <div
          v-for="hero in heroSlots"
          :key="hero.slot"
          class="rounded-md border p-2 transition-colors"
          :style="{ borderColor: 'var(--color-border)' }"
        >
          <div class="mb-2 flex items-center justify-between gap-2">
            <span class="text-xs font-semibold text-text">
              {{ locale === 'ar' ? `الشريحة ${hero.slot}` : `Slide ${hero.slot}` }}
            </span>
          </div>

          <div class="space-y-3">
            <div
              v-for="variant in HERO_VARIANTS"
              :key="variant.id"
              class="rounded-md border p-2 transition-colors"
              :style="{ borderColor: dragOver === heroKey(hero.slot, variant.id) ? 'rgb(var(--accent) / 1)' : 'var(--color-border)' }"
              @dragover.prevent="dragOver = heroKey(hero.slot, variant.id)"
              @dragleave="dragOver = null"
              @drop="onHeroDrop(hero.slot, variant.id, $event)"
            >
              <div class="mb-1.5 flex items-center justify-between gap-2">
                <span class="text-[11px] font-semibold text-text">
                  {{ locale === 'ar' ? variant.ar : variant.en }}
                </span>
                <span v-if="hero[variant.id]" class="inline-flex items-center gap-1 text-[10px] font-medium text-success">
                  <Check class="h-3 w-3" aria-hidden="true" />
                  {{ locale === 'ar' ? 'محفوظة' : 'Saved' }}
                </span>
              </div>

              <div class="relative flex aspect-[16/9] items-center justify-center overflow-hidden rounded bg-border/40">
                <img
                  v-if="hero[variant.id]"
                  :src="hero[variant.id] || undefined"
                  :alt="locale === 'ar'
                    ? `معاينة ${variant.ar} للشريحة ${hero.slot}`
                    : `Slide ${hero.slot} ${variant.en.toLowerCase()} preview`"
                  class="h-full w-full object-cover"
                  loading="lazy"
                />
                <div v-else class="flex flex-col items-center gap-1 text-muted">
                  <ImageIcon class="h-5 w-5" aria-hidden="true" />
                  <span class="text-[10px]">{{ locale === 'ar' ? 'لا توجد صورة' : 'No image' }}</span>
                </div>
                <div
                  v-if="uploadingType === heroKey(hero.slot, variant.id)"
                  class="absolute inset-0 flex items-center justify-center bg-black/55 text-[11px] font-semibold text-white"
                >
                  {{ locale === 'ar' ? 'جاري الرفع…' : 'Uploading…' }}
                </div>
              </div>

              <div class="mt-2 flex items-center gap-2">
                <label
                  class="inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2 text-[11px] font-semibold text-text transition-colors hover:bg-primary/5"
                  :class="!canManageSettings ? 'pointer-events-none opacity-50' : ''"
                  :style="{ borderColor: 'var(--color-border)' }"
                >
                  <UploadCloud class="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{{ hero[variant.id] ? (locale === 'ar' ? 'استبدال' : 'Replace') : (locale === 'ar' ? 'رفع صورة' : 'Upload') }}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    class="hidden"
                    :disabled="!canManageSettings"
                    @change="uploadHeroFile(hero.slot, variant.id, $event)"
                  />
                </label>
                <button
                  v-if="hero[variant.id]"
                  type="button"
                  :disabled="deletingHeroKey !== null || !canManageSettings"
                  class="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-error/30 px-2 text-[11px] font-semibold text-error transition-colors hover:bg-error/10 disabled:cursor-not-allowed disabled:opacity-50"
                  @click="deleteHeroImage(hero.slot, variant.id)"
                >
                  <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{{ deletingHeroKey === heroKey(hero.slot, variant.id) ? '…' : (locale === 'ar' ? 'حذف' : 'Remove') }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <p class="mt-2 text-[11px] text-muted">
        {{ locale === 'ar' ? 'JPG أو PNG أو WEBP. الحد الأقصى 5 ميجابايت لكل صورة.' : 'JPG, PNG, or WEBP. Max 5MB per image.' }}
      </p>
    </div>

    <!-- Inline Feedback Banner -->
    <div
      v-if="statusMessage"
      role="alert"
      aria-live="polite"
      class="rounded-md border p-3 text-xs font-medium transition-all"
      :class="isError ? 'border-error/30 bg-error/10 text-error dark:border-error/30 dark:bg-error/15 dark:text-error' : 'border-success/30 bg-success/10 text-success dark:border-success/30 dark:bg-success/15 dark:text-success'"
    >
      {{ statusMessage }}
    </div>

    <!-- Full-width yellow save -->
    <button
      type="submit"
      :disabled="loading || !canManageSettings"
      class="h-12 w-full rounded-lg bg-accent text-sm font-bold text-on-accent shadow-xs transition-all hover:bg-accent active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
    >
      {{ loading ? (locale === 'ar' ? 'جاري الحفظ…' : 'Saving…') : (locale === 'ar' ? 'حفظ التغييرات' : 'Save Changes') }}
    </button>
    <div class="flex items-center justify-center gap-3 text-[11px]">
      <span :class="dirty ? 'text-warning dark:text-warning' : 'text-muted'">
        {{ dirty ? (locale === 'ar' ? 'توجد تغييرات غير محفوظة' : 'Unsaved changes') : (locale === 'ar' ? 'لا توجد تغييرات معلقة' : 'All changes saved') }}
      </span>
      <button
        v-if="dirty"
        type="button"
        class="font-semibold text-muted underline-offset-2 hover:underline dark:text-muted"
        @click="reset"
      >
        {{ locale === 'ar' ? 'تراجع' : 'Reset' }}
      </button>
      <span v-if="missingArCount > 0" class="font-medium text-warning dark:text-warning">
        {{ locale === 'ar' ? `يوجد ${missingArCount} حقول عربية فارغة رغم وجود مقابلها الإنجليزي.` : `${missingArCount} Arabic field${missingArCount > 1 ? 's' : ''} empty while English is filled.` }}
      </span>
    </div>
  </form>
</template>
