<template>
  <div class="gift-entry">
    <div class="row">
      <label>赠品图片</label>
      <div class="img-uploader">
        <div class="preview-wrap">
          <ThumbImage :image-id="local.imageId" :size="120" />
        </div>
        <div class="actions">
          <input type="file" accept="image/*" @change="onLocalFileChange" />
          <button class="link" type="button" @click="openQrUpload">手机扫码上传</button>
          <button class="link" type="button" @click="openPicker">选择已有图片</button>
        </div>
        <div class="qr" v-if="showQr">
          <div class="qr-card">
            <h4>手机扫码上传</h4>
            <p class="hint">请确保手机和电脑在同一局域网</p>
            <img :src="`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(qrLink)}`" alt="QR" />
            <div class="qr-link">{{ qrLink }}</div>
            <div class="qr-actions">
              <button class="link" type="button" @click="closeQrUpload">关闭</button>
            </div>
          </div>
        </div>
        <div class="picker" v-if="showPicker">
          <div class="picker-card">
            <div class="picker-head">
              <strong>选择已有图片</strong>
              <button class="link" type="button" @click="closePicker">关闭</button>
            </div>
            <div class="picker-grid">
              <button type="button" class="thumb" v-for="img in pickerImages" :key="img.id" @click="pickExisting(img.id)">
                <img :src="img.url" alt="thumb" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="row">
      <label>赠品份量</label>
      <input type="number" min="0" step="1" v-model.number="local.portions" placeholder="如 2" />
    </div>

    <div class="row">
      <label>赠品保质期截止</label>
      <input type="date" v-model="local.expiryDate" />
    </div>

    <div class="row">
      <label>赠品第一次使用日期</label>
      <input type="date" v-model="local.firstUseDate" />
    </div>

    <div class="row">
      <label>赠品使用完日期</label>
      <input type="date" v-model="local.usedUpDate" />
    </div>

    <div class="row">
      <label>赠品使用有效期</label>
      <div class="open-valid">
        <div class="mode">
          <label class="radio"><input type="radio" value="days" v-model="openMode" /> 按天数</label>
          <label class="radio"><input type="radio" value="date" v-model="openMode" /> 截止日期</label>
        </div>
        <div v-if="openMode === 'days'" class="field valid-use-days">
          <input type="number" min="0" step="1" v-model.number="local.openValidDays" placeholder="如 7" />
          <span class="unit">天</span>
        </div>
        <div v-else class="field valid-use-days">
          <input type="date" v-model="local.openExpiryDate" />
        </div>
      </div>
    </div>

    <div class="row end-row">
      <label></label>
      <div class="actions">
        <slot name="actions"></slot>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import ThumbImage from './ThumbImage.vue'
import { saveFileAsImage, saveImage, listAllImageMetas } from '../store/image'

interface GiftModel {
  imageId?: string
  expiryDate?: string
  firstUseDate?: string
  usedUpDate?: string
  openValidDays?: number
  openExpiryDate?: string
  portions?: number
}

const props = defineProps<{ modelValue: GiftModel }>()
const emit = defineEmits<{ (e: 'update:modelValue', v: GiftModel): void }>()

const local = reactive<GiftModel>({ ...props.modelValue })
watch(() => props.modelValue, (v) => Object.assign(local, v))
watch(local, () => emit('update:modelValue', { ...local }), { deep: true })

// Preview handled by ThumbImage via imageId

async function onLocalFileChange(e: Event) {
  const files = (e.target as HTMLInputElement).files
  if (!files || !files.length) return
  const file = files.item(0)
  if (!file) return
  const id = await saveFileAsImage(file)
  local.imageId = id
}

const showQr = ref(false)
const qrLink = ref<string>("")
let pollTimer: number | undefined
let currentToken = ""
async function openQrUpload() {
  currentToken = crypto.randomUUID()
  let origin = window.location.origin
  try {
    const info = await fetch('/api/qr-upload/lan').then(r => r.json()).catch(() => null)
    if (info?.url) origin = info.url
  } catch {}
  qrLink.value = `${origin}/upload/${currentToken}`
  showQr.value = true
  startPolling()
}
function closeQrUpload() {
  showQr.value = false
  if (pollTimer) { window.clearInterval(pollTimer); pollTimer = undefined }
}
function startPolling() {
  if (pollTimer) window.clearInterval(pollTimer)
  const statusUrl = `/api/qr-upload/status/${currentToken}`
  pollTimer = window.setInterval(async () => {
    try {
      const s = await fetch(statusUrl).then(r => r.json())
      if (s.ready) {
        const resp = await fetch(`/api/qr-upload/file/${currentToken}`)
        const blob = await resp.blob()
        const id = crypto.randomUUID()
        await saveImage(id, blob)
        local.imageId = id
        fetch(`/api/qr-upload/${currentToken}`, { method: 'DELETE' }).catch(() => {})
        closeQrUpload()
      }
    } catch {}
  }, 1000)
}

const openMode = computed({
  get: () => (local.openExpiryDate ? 'date' : 'days') as 'days'|'date',
  set: (m: 'days'|'date') => {
    if (m === 'date') local.openValidDays = undefined
    else local.openExpiryDate = undefined
  }
})

// ---- Picker for existing images ----
const showPicker = ref(false)
const pickerImages = ref<{ id: string; url: string }[]>([])
async function openPicker() {
  const metas = await listAllImageMetas()
  // newest first
  metas.sort((a, b) => b.createdAt - a.createdAt)
  const urls: { id: string; url: string }[] = []
  for (const m of metas) {
    const url = await getImageURL(m.id)
    if (url) urls.push({ id: m.id, url })
  }
  pickerImages.value = urls
  showPicker.value = true
}
function closePicker() {
  // revoke urls
  pickerImages.value.forEach((p) => URL.revokeObjectURL(p.url))
  pickerImages.value = []
  showPicker.value = false
}
function pickExisting(id: string) {
  local.imageId = id
  closePicker()
}
</script>

<style scoped>
.gift-entry { margin: 12px 0; }
.row { display: grid; grid-template-columns: 160px 1fr; gap: 8px; align-items: center; padding: 6px 0; }
.link { color: var(--rv-primary); background: transparent; border: none; cursor: pointer; }
.img-uploader .preview-wrap { width: 120px; height: 120px; border: 1px dashed var(--rv-line); display: flex; align-items: center; justify-content: center; border-radius: 8px; overflow: hidden; }
.img-uploader .preview { max-width: 100%; max-height: 100%; }
.img-uploader .placeholder { color: #9ca3af; }
.img-uploader .actions { margin-top: 8px; display: flex; gap: 8px; align-items: center; }
.end-row .actions { display: inline-flex; gap: 8px; }

.picker { position: relative; }
.picker-card { margin-top: 8px; border: 1px solid #e5e7eb; border-radius: 8px; padding: 10px; max-width: 320px; background: #fff; }
.picker-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.picker-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; max-height: 220px; overflow: auto; }
.thumb { padding: 0; border: 1px solid #e5e7eb; border-radius: 6px; overflow: hidden; background: #fff; cursor: pointer; }
.thumb img { display: block; width: 100%; height: 60px; object-fit: cover; }
</style>
