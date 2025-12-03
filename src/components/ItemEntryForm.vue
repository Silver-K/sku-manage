<template>
  <div class="entry card">
    <div class="row">
      <label>类型</label>
      <div class="kind">
        <label class="radio"><input type="radio" value="full" v-model="local.kind" /> 正装</label>
        <label class="radio"><input type="radio" value="sample" v-model="local.kind" /> 小样</label>
      </div>

    </div>

    <div class="row" v-if="local.kind === 'sample'">
      <label>列表展示</label>
      <div>
        <label class="checkbox">
          <input type="checkbox" v-model="local.showInList" />
          在列表中展示该小样
        </label>
      </div>
    </div>

    <div class="row">
      <label>图片</label>
      <div class="img-uploader">
        <div class="preview-wrap">
          <ImagePreview
            v-if="imagePreviewUrl"
            :src="imagePreviewUrl || undefined"
            :image-id="local.imageId || undefined"
            alt="预览"
            :clickable="true"
            thumbClass="preview"
          />
          <div v-else class="placeholder">暂无图片</div>
        </div>
        <div class="actions">
          <input type="file" accept="image/*" @change="onLocalFileChange" />
          <button class="link" type="button" @click="openQrUpload">手机扫码上传</button>
          <button class="link" type="button" @click="openPicker">选择已有图片</button>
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
      </div>
    </div>

    <div class="row">
      <label>名称</label>
      <div>
        <input v-model="local.name" placeholder="请输入名称" list="name-suggestions" />
        <datalist id="name-suggestions">
          <option v-for="n in nameSuggestions" :key="n" :value="n">{{ n }}</option>
        </datalist>
      </div>
    </div>

    <div class="row">
      <label>标签</label>
      <div>
        <TagAutocomplete
          v-model="local.tags"
          :suggestions="tagSuggestions"
          placeholder="输入标签，回车/逗号/Tab添加，可多选"
        />
      </div>
    </div>

    <div class="row">
      <label>备注</label>
      <div>
        <textarea v-model="local.remark" rows="2" placeholder="请输入备注（可选）" style="width: 100%; resize: vertical;"></textarea>
      </div>
    </div>

    <div class="row">
      <label>到手价</label>
      <div>
        <input type="number" min="0" step="0.01" v-model.number="local.price" placeholder="如 19.9" />
      </div>
    </div>

    <div class="row">
      <label>份量</label>
      <div class="inline">
        <input type="number" min="0" step="1" v-model.number="local.totalPortions" placeholder="总份数，如 12" />
        <input v-model="local.portionUnit" placeholder="单位，如 瓶/包/克/片" style="max-width: 200px" />
        <span class="hint">单品均价：
          <template v-if="unitAvg !== null">{{ unitAvg }} / {{ local.portionUnit || '份' }}</template>
          <template v-else>-</template>
        </span>
      </div>
    </div>

    <div class="row">
      <label></label>
      <div>
        <button type="button" class="link" @click="toggleAdvanced">
          {{ showAdvanced ? '收起日期相关' : '展开日期相关' }}
        </button>
      </div>
    </div>

    <div v-if="showAdvanced" class="advanced">
      <div class="row">
        <label>保质期截止</label>
        <input type="date" v-model="local.expiryDate" />
      </div>
      <div class="row">
        <label>第一次使用日期</label>
        <input type="date" v-model="local.firstUseDate" />
      </div>
      <div class="row">
        <label>使用完日期</label>
        <input type="date" v-model="local.usedUpDate" />
      </div>
      <div class="row">
        <label>使用有效期</label>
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
    </div>

    <!-- 多个赠品，放在日期相关下面 -->
    <div class="gifts-section">
      <div class="row">
        <label>赠品</label>
        <div>
          <button type="button" class="link" @click="addGift">+ 添加赠品</button>
        </div>
      </div>
      <div v-if="(local.gifts?.length || 0) > 0">
        <div v-for="(g, gi) in local.gifts" :key="gi" class="gift-item">
          <GiftEntryForm :model-value="g" @update:modelValue="(val) => (local.gifts![gi] = val)">
            <template #actions>
              <button type="button" class="link" @click="removeGift(gi)">移除赠品</button>
            </template>
          </GiftEntryForm>
          <hr v-if="gi < (local.gifts!.length - 1)" />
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
import { computed, reactive, watch, ref, onBeforeUnmount } from 'vue'
import TagAutocomplete from './TagAutocomplete.vue'
import ImagePreview from './ImagePreview.vue'
import GiftEntryForm from './GiftEntryForm.vue'
import { getImageURL, saveFileAsImage, saveImage, listAllImageMetas } from '../store/image'

type GiftModel = {
  imageId?: string
  expiryDate?: string
  firstUseDate?: string
  usedUpDate?: string
  openValidDays?: number
  openExpiryDate?: string
  portions?: number
}

interface EntryModel {
  id?: string
  kind?: 'full' | 'sample'
  name: string
  tags?: string[]
  remark?: string
  price: number
  totalPortions?: number
  portionUnit?: string
  expiryDate?: string
  firstUseDate?: string
  usedUpDate?: string
  openValidDays?: number
  openExpiryDate?: string
  __advanced?: boolean
  imageId?: string
  showInList?: boolean
  gifts?: GiftModel[]
}

const props = defineProps<{
  modelValue: EntryModel
  tagSuggestions: string[]
  nameSuggestions: string[]
}>()
const emit = defineEmits<{(e:'update:modelValue', v: EntryModel): void}>()

const local = reactive<EntryModel>({...props.modelValue})

watch(() => props.modelValue, (v) => {
  Object.assign(local, v)
})

watch(local, () => {
  emit('update:modelValue', {...local})
}, { deep: true })

const unitAvg = computed(() => {
  const base = Number(local.totalPortions)
  const giftSum = (local.gifts || []).reduce((s, g) => s + (Number(g?.portions) || 0), 0)
  const total = (Number.isFinite(base) ? base : 0) + giftSum
  const price = Number(local.price)
  if (!Number.isFinite(total) || total <= 0) return null
  if (!Number.isFinite(price)) return null
  return +(price / Math.max(1, total)).toFixed(2)
})

// open mode state within component
const openMode = computed({
  get: () => (local.openExpiryDate ? 'date' : 'days') as 'days'|'date',
  set: (m: 'days'|'date') => {
    if (m === 'date') local.openValidDays = undefined
    else local.openExpiryDate = undefined
  }
})

const showAdvanced = computed({
  get: () => !!(local.__advanced as any),
  set: (v: boolean) => (local as any).__advanced = v,
})

function toggleAdvanced() {
  showAdvanced.value = !showAdvanced.value
}

// --- image preview for this entry ---
const imagePreviewUrl = ref<string | null>(null)
let lastUrl: string | null = null

async function loadPreview() {
  if (!local.imageId) {
    if (lastUrl) URL.revokeObjectURL(lastUrl)
    lastUrl = null
    imagePreviewUrl.value = null
    return
  }
  const url = await getImageURL(local.imageId)
  if (lastUrl) URL.revokeObjectURL(lastUrl)
  lastUrl = url || null
  imagePreviewUrl.value = url || null
}

watch(() => local.imageId, () => { void loadPreview() })
onBeforeUnmount(() => { if (lastUrl) URL.revokeObjectURL(lastUrl) })

async function onLocalFileChange(e: Event) {
  const files = (e.target as HTMLInputElement).files
  if (!files || !files.length) return
  const file = files.item(0)
  if (!file) return
  const id = await saveFileAsImage(file)
  local.imageId = id
}

// --- QR upload (phone) ---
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
        // cleanup token
        fetch(`/api/qr-upload/${currentToken}`, { method: 'DELETE' }).catch(() => {})
        closeQrUpload()
      }
    } catch {}
  }, 1000)
}

// Existing images picker
const showPicker = ref(false)
const pickerImages = ref<{ id: string; url: string }[]>([])
async function openPicker() {
  const metas = await listAllImageMetas()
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
  pickerImages.value.forEach((p) => URL.revokeObjectURL(p.url))
  pickerImages.value = []
  showPicker.value = false
}
function pickExisting(id: string) {
  local.imageId = id
  closePicker()
}


function addGift() {
  if (!local.gifts) local.gifts = []
  local.gifts.push({})
}
function removeGift(i: number) {
  if (!local.gifts) return
  local.gifts.splice(i, 1)
}
</script>

<style scoped>
.entry {
  margin-bottom: 16px;
}
.row {
  display: grid;
  grid-template-columns: 160px 1fr;
  gap: 8px;
  padding: 8px 0;
  align-items: center;
}
.kind .radio { margin-right: 10px; }
.inline { display: flex; gap: 8px; align-items: center; }
.hint { color: #6b7280; }
.advanced { padding: 8px 0; }
.end-row .actions { display: inline-flex; gap: 8px; }
.link { color: var(--rv-primary); background: transparent; border: none; cursor: pointer; }

.img-uploader .preview-wrap {
  width: 160px;
  height: 160px;
  border: 1px dashed var(--rv-line);
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  overflow: hidden;
}
.img-uploader .preview { max-width: 100%; max-height: 100%; }
.img-uploader .placeholder { color: #9ca3af; }
.img-uploader .actions { margin-top: 8px; display: flex; gap: 8px; align-items: center; }
.
.picker { position: relative; }
.picker-card { margin-top: 8px; border: 1px solid #e5e7eb; border-radius: 8px; padding: 10px; max-width: 320px; background: #fff; }
.picker-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.picker-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; max-height: 220px; overflow: auto; }
.thumb { padding: 0; border: 1px solid #e5e7eb; border-radius: 6px; overflow: hidden; background: #fff; cursor: pointer; }
.thumb img { display: block; width: 100%; height: 60px; object-fit: cover; }
</style>
