<script setup lang="ts">
import { ref } from 'vue'
import { saveImage, setImageRotation } from '../store/image'

// Old IndexedDB schema used previously in this project
// DB: sku_manage_images
// Store: images (keyPath: id), indexes: by_itemId, by_createdAt
// Record: { id, itemId?, blob: Blob, createdAt: number, mimeType: string, size: number, rotation?: number }

type OldImageRecord = {
  id: string
  itemId?: string
  blob: Blob
  createdAt: number
  mimeType: string
  size: number
  rotation?: number
}

const scanning = ref(false)
const migrating = ref(false)
const scanError = ref<string | null>(null)
const migrateError = ref<string | null>(null)
const found = ref<OldImageRecord[]>([])
const migratedIds = ref<string[]>([])
const failed: Array<{ id: string, error: string }> = []
const showDetails = ref(true)

function ensureSupport() {
  if (typeof window === 'undefined' || !("indexedDB" in window)) {
    throw new Error('当前环境不支持 IndexedDB')
  }
}

function openOldDB(): Promise<IDBDatabase> {
  ensureSupport()
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('sku_manage_images', 1)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function scanOldImages() {
  scanning.value = true
  scanError.value = null
  found.value = []
  try {
    const db = await openOldDB()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('images', 'readonly')
      const store = tx.objectStore('images')
      const req = store.getAll()
      req.onsuccess = () => {
        found.value = (req.result || []) as OldImageRecord[]
        resolve()
      }
      req.onerror = () => reject(req.error)
    })
  } catch (e: any) {
    scanError.value = String(e?.message || e)
  } finally {
    scanning.value = false
  }
}

async function migrateAll() {
  if (!found.value.length) return
  migrating.value = true
  migrateError.value = null
  migratedIds.value = []
  failed.splice(0, failed.length)
  try {
    for (const rec of found.value) {
      try {
        await saveImage(rec.id, rec.blob, rec.itemId)
        if (typeof rec.rotation === 'number' && ((rec.rotation % 360) + 360) % 360 !== 0) {
          await setImageRotation(rec.id, rec.rotation)
        }
        migratedIds.value.push(rec.id)
      } catch (e: any) {
        failed.push({ id: rec.id, error: String(e?.message || e) })
      }
    }
  } catch (e: any) {
    migrateError.value = String(e?.message || e)
  } finally {
    migrating.value = false
  }
}
</script>

<template>
  <div class="page">
    <h2>图片迁移工具（IndexedDB -> 本地 data/images）</h2>
    <p class="hint">
      本工具会读取浏览器本地 IndexedDB（库名 sku_manage_images）中的图片，并通过接口保存到项目目录下的 data/images 文件夹。
      仅用于开发模式，数据不会上传到任何远端。
    </p>

    <div class="card">
      <div class="row">
        <button class="btn" :disabled="scanning || migrating" @click="scanOldImages">扫描旧图片</button>
        <span v-if="scanning">正在扫描…</span>
      </div>
      <div class="row" v-if="scanError"><span class="error">{{ scanError }}</span></div>
      <div class="row" v-if="found.length">
        <div>共发现 {{ found.length }} 张图片可迁移。</div>
        <button class="btn primary" :disabled="migrating" @click="migrateAll">开始迁移全部</button>
      </div>
    </div>

    <div class="card" v-if="migratedIds.length || failed.length">
      <div class="row">已迁移：{{ migratedIds.length }}，失败：{{ failed.length }}</div>
      <div class="row"><label><input type="checkbox" v-model="showDetails" /> 显示明细</label></div>
      <div v-if="showDetails">
        <div class="sub">
          <div>
            <strong>成功</strong>
            <ul>
              <li v-for="id in migratedIds" :key="'ok-'+id">{{ id }}</li>
            </ul>
          </div>
          <div>
            <strong>失败</strong>
            <ul>
              <li v-for="e in failed" :key="'fail-'+e.id">{{ e.id }} — {{ e.error }}</li>
            </ul>
          </div>
        </div>
      </div>
    </div>

    <div class="card warn">
      <p>
        迁移完成后，旧的 IndexedDB 数据不会自动删除，以避免误删。确认无误后，可手动清理浏览器站点数据（应用程序 → 清除存储）。
      </p>
    </div>
  </div>
</template>

<style scoped>
.page { padding: 16px; }
.hint { color: #6b7280; margin: 8px 0 12px; }
.card { border: 1px solid #e5e7eb; border-radius: 8px; padding: 12px; margin: 12px 0; background: #fff; }
.card.warn { background: #fff7ed; border-color: #fdba74; }
.row { display: flex; align-items: center; gap: 12px; margin: 8px 0; }
.btn { padding: 6px 10px; border: 1px solid #d1d5db; border-radius: 6px; background: #f9fafb; cursor: pointer; }
.btn.primary { background: #2563eb; color: #fff; border-color: #1d4ed8; }
.btn:disabled { opacity: .6; cursor: not-allowed; }
.error { color: #dc2626; }
.sub { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
ul { margin: 6px 0; max-height: 200px; overflow: auto; border: 1px dashed #e5e7eb; padding: 8px; }
</style>
