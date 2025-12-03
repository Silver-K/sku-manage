<template>
  <div class="thumb" :style="{ width: sizePx, height: sizePx }">
    <ImagePreview
      v-if="url"
      :src="url || undefined"
      :image-id="props.imageId || undefined"
      alt="thumb"
      :clickable="clickable !== false"
      thumbClass="img"
    />
    <div v-else class="placeholder"></div>
  </div>
  
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watchEffect } from 'vue'
import ImagePreview from './ImagePreview.vue'
import { getImageURL } from '../store/image'

const props = defineProps<{ imageId?: string | null, size?: number, clickable?: boolean }>()

const url = ref<string | null>(null)
let lastUrl: string | null = null

const sizePx = `${props.size ?? 24}px`

watchEffect(async () => {
  if (!props.imageId) {
    if (lastUrl) URL.revokeObjectURL(lastUrl)
    lastUrl = null
    url.value = null
    return
  }
  const u = await getImageURL(props.imageId)
  if (lastUrl) URL.revokeObjectURL(lastUrl)
  lastUrl = u || null
  url.value = u || null
})

onBeforeUnmount(() => {
  if (lastUrl) URL.revokeObjectURL(lastUrl)
})
</script>

<style scoped>
.thumb { display: inline-flex; align-items: center; justify-content: center; background: #f3f4f6; border: 1px solid var(--rv-line); border-radius: 4px; overflow: hidden; }
/* ImagePreview renders <img> with class bound by thumbClass; use deep selector to style inside child component */
:deep(.img) { width: 100%; height: 100%; object-fit: cover; display: block; }
.placeholder { width: 100%; height: 100%; background: #f3f4f6; }
</style>
