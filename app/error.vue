<script setup lang="ts">
import type { NuxtError } from '#app'

const { locale } = useI18n()
const isAr = computed(() => locale.value === 'ar')

defineProps({
  error: Object as () => NuxtError
})

const handleError = () => clearError({ redirect: '/' })
</script>

<template>
  <NuxtLayout>
    <div class="mx-auto max-w-2xl px-4 py-32 text-center">
      <h1 class="font-heading text-6xl font-bold text-primary mb-4">{{ error?.statusCode || 500 }}</h1>
      <h2 class="text-3xl font-bold mb-6">
        <template v-if="error?.statusCode === 404">{{ isAr ? 'الصفحة غير موجودة' : 'Page Not Found' }}</template>
        <template v-else>{{ isAr ? 'حدث خطأ' : 'An error occurred' }}</template>
      </h2>
      <p class="text-muted mb-8 text-lg">
        <template v-if="error?.statusCode === 404">
          {{ isAr ? 'لم نتمكن من العثور على الصفحة المطلوبة. ربما تم نقلها أو غير موجودة.' : "We couldn't find the page you're looking for. It might have been moved or doesn't exist." }}
        </template>
        <template v-else>
          {{ isAr ? 'حدث خطأ من جانبنا. برجاء المحاولة لاحقا.' : 'Something went wrong on our end. Please try again later.' }}
        </template>
      </p>
      <button @click="handleError" class="h-12 inline-flex items-center justify-center rounded bg-primary px-8 font-bold text-on-primary hover:bg-accent-hover transition-colors">
        {{ isAr ? 'العودة للرئيسية' : 'Go Back Home' }}
      </button>
    </div>
  </NuxtLayout>
</template>
