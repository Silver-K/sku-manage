<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  reactive,
  ref,
  watch,
  watchEffect,
} from "vue";
import { useRoute, useRouter } from "vue-router";
import { RvButton } from "~rv";
import {
  getItem,
  upsertItem,
  ensureItemsLoaded,
  listItems,
  saveItemsBoth,
} from "../store/items";
import type { Item } from "../types/item";
import { addDays, daysBetween, formatDateInput, todayStr } from "../utils/date";
import { getImageURL, saveFileAsImage, saveImage, listAllImageMetas } from "../store/image";
import ImagePreview from "../components/ImagePreview.vue";
import ThumbImage from "../components/ThumbImage.vue";
import TagAutocomplete from "../components/TagAutocomplete.vue";
import ItemEntryForm from "../components/ItemEntryForm.vue";
import GiftEntryForm from "../components/GiftEntryForm.vue";

const router = useRouter();
const route = useRoute();

const idParam = route.params.id as string | undefined;
const isNew = computed(() => route.path.endsWith("/new"));

const editMode = ref(isNew.value);
// View mode: gifts collapse state
const showGifts = ref(false);
// If navigated from list's gift row, default expand gifts
if ((route.query as any)?.from === 'gift') {
  showGifts.value = true;
}

// 一键使用完：设置使用完日期为今天并保存
async function markUsedUpNow() {
  try {
    const today = todayStr();
    form.usedUpDate = today;
    await onSave();
  } catch {}
}

const form = reactive<
  Required<Pick<Item, "name" | "price">> & Partial<Item>
>({
  id: "",
  name: "",
  expiryDate: undefined,
  price: 0,
  firstUseDate: undefined,
  usedUpDate: undefined,
  openValidDays: undefined,
  openExpiryDate: undefined,
  totalPortions: undefined,
  portionUnit: undefined,
  imageId: undefined,
  tags: [],
  remark: "",
  showInList: undefined,
});

// 使用有效期输入模式：'days' 表示输入天数，'date' 表示选择日期
const openMode = ref<"days" | "date">("days");

// 切换模式时清空另一种输入，避免混淆
watch(openMode, (m) => {
  if (m === "date") {
    form.openValidDays = undefined;
  } else {
    form.openExpiryDate = undefined;
  }
});

// 切换正装/小样时，若变为小样且尚未设置展示开关，则默认展示
watch(
  () => form.kind,
  (k) => {
    if (k === 'sample' && form.showInList === undefined) {
      form.showInList = true;
    }
  }
);

watchEffect(async () => {
  await ensureItemsLoaded();
  if (!isNew.value && idParam) {
    const it = getItem(idParam);
    if (it) {
      Object.assign(form, it);
      form.id = it.id;
      // 默认：小样未设置时展示
      if (form.kind === 'sample' && form.showInList === undefined) {
        form.showInList = true;
      }
      // 根据已有数据推断模式
      openMode.value = it.openExpiryDate
        ? "date"
        : it.openValidDays
        ? "days"
        : "days";
    }
  } else {
    form.id = crypto.randomUUID();
  }
});

const shelfRemainDays = computed(() => {
  if (!form.expiryDate) return null;
  // 包含结束日
  return Math.max(0, daysBetween(todayStr(), form.expiryDate) + 1);
});

const openRemainDays = computed(() => {
  // date 模式：直接使用 openExpiryDate
  if (openMode.value === "date") {
    if (!form.openExpiryDate) return null;
    return Math.max(0, daysBetween(todayStr(), form.openExpiryDate) + 1);
  }
  // days 模式：需要 firstUseDate + openValidDays
  if (!form.firstUseDate || !form.openValidDays) return null;
  const end = addDays(form.firstUseDate, form.openValidDays);
  return Math.max(0, daysBetween(todayStr(), end) + 1);
});

const dailyAvg = computed(() => {
  const today = todayStr();
  // 优先使用：第一次使用日期 -> 使用完日期
  if (form.firstUseDate && form.usedUpDate) {
    const start = form.firstUseDate;
    const end = new Date(form.usedUpDate);
    const totalDays = Math.max(1, daysBetween(start, end) + 1); // 包含结束日
    return +(Number(form.price) / totalDays).toFixed(2);
  }
  // 回退：按照打开有效期（天数或截止日期）与保质期较早者
  let openEnd: Date | null = null;
  if (openMode.value === "date") {
    openEnd = form.openExpiryDate ? new Date(form.openExpiryDate) : null;
  } else if (form.firstUseDate && form.openValidDays) {
    openEnd = addDays(form.firstUseDate, form.openValidDays);
  }
  if (!form.expiryDate && !openEnd) {
    // 没有任何截止信息时，按1天计算
    return +(Number(form.price) / 1).toFixed(2);
  }
  const totalEnd = openEnd && form.expiryDate
    ? new Date(Math.min(new Date(form.expiryDate).getTime(), openEnd.getTime()))
    : (openEnd ?? new Date(todayStr()));
  const start = form.firstUseDate ?? today;
  const totalDays = Math.max(1, daysBetween(start, totalEnd) + 1); // 包含结束日
  return +(Number(form.price) / totalDays).toFixed(2);
});

// 单品均价（到手价/份量）
const unitAvg = computed(() => {
  const base = Number(form.totalPortions);
  const giftSum = Array.isArray((form as any).gifts)
    ? (form as any).gifts.reduce((s: number, g: any) => s + (Number(g?.portions) || 0), 0)
    : 0;
  const total = (Number.isFinite(base) ? base : 0) + giftSum;
  const price = Number(form.price);
  if (!Number.isFinite(total) || total <= 0) return null;
  if (!Number.isFinite(price)) return null;
  return +(price / Math.max(1, total)).toFixed(2);
});

// Build tag suggestions from existing items (deduplicated)
const tagSuggestions = computed(() => {
  const items = listItems();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const it of items) {
    for (const t of it.tags || []) {
      const k = t.trim();
      if (!k) continue;
      const low = k.toLowerCase();
      if (!seen.has(low)) {
        seen.add(low);
        out.push(k);
      }
    }
  }
  return out;
});

// Name suggestions for autocomplete (deduplicated by case-insensitive)
const nameSuggestions = computed(() => {
  const items = listItems();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const it of items) {
    const k = (it.name || "").trim();
    if (!k) continue;
    const low = k.toLowerCase();
    if (!seen.has(low)) {
      seen.add(low);
      out.push(k);
    }
  }
  return out;
});

// 模板选择：选择曾经录入过的物品名称后，自动填充最近一次的该物品数据
const templatePick = ref<string>("");
function applyTemplate(name: string) {
  const norm = (name || "").trim().toLowerCase();
  if (!norm) return;
  const items = listItems();
  const same = items.filter(
    (i) => (i.name || "").trim().toLowerCase() === norm
  );
  if (!same.length) return;
  // 取最近一条（按 createdAt 降序，缺失 createdAt 的排后）
  const withTime = same
    .filter((s) => !!s.createdAt)
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  const rest = same.filter((s) => !s.createdAt);
  const latest = withTime[0] || rest[0];
  if (!latest) return;
  form.name = latest.name; // 名称沿用模板名
  form.expiryDate = latest.expiryDate;
  form.firstUseDate = latest.firstUseDate;
  form.usedUpDate = latest.usedUpDate;
  form.openValidDays = latest.openValidDays;
  form.openExpiryDate = latest.openExpiryDate;
  form.price = latest.price;
  form.totalPortions = latest.totalPortions;
  form.portionUnit = latest.portionUnit;
  form.tags = [...(latest.tags || [])];
  form.remark = latest.remark || "";
  // 根据模板数据设定模式
  openMode.value = latest.openExpiryDate
    ? "date"
    : latest.openValidDays
    ? "days"
    : openMode.value;
}

// —— 标签变更提示：同名会同步 ——
function normalizeTags(tags?: string[]): string[] {
  return (tags || [])
    .map((s) => String(s).trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
}
const sameNameRecords = computed(() => {
  const nm = (form.name || "").trim().toLowerCase();
  if (!nm) return [] as Item[];
  return listItems().filter((i) => (i.name || "").trim().toLowerCase() === nm);
});
const groupTags = computed(() => {
  const recs = sameNameRecords.value;
  if (!recs.length) return [] as string[];
  const first = normalizeTags(recs[0]?.tags);
  // 若组内标签不一致，也返回第一条的标签用于对比（提示仍然显示）
  return first;
});
const tagsDifferFromGroup = computed(() => {
  if (!sameNameRecords.value.length) return false;
  const curr = normalizeTags(form.tags as any);
  const base = groupTags.value;
  return JSON.stringify(curr) !== JSON.stringify(base);
});

// image preview handling
const imagePreviewUrl = ref<string | null>(null);
let lastUrl: string | null = null;
const loadPreview = async () => {
  if (!form.imageId) {
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = null;
    imagePreviewUrl.value = null;
    return;
  }
  const url = await getImageURL(form.imageId);
  if (lastUrl) URL.revokeObjectURL(lastUrl);
  lastUrl = url || null;
  imagePreviewUrl.value = url || null;
};
watchEffect(() => {
  // track form.imageId changes
  void loadPreview();
});
onBeforeUnmount(() => {
  if (lastUrl) URL.revokeObjectURL(lastUrl);
});

// local file upload
async function onLocalFileChange(e: Event) {
  const files = (e.target as HTMLInputElement).files;
  if (!files || !files.length) return;
  const file = files.item(0);
  if (!file) return;
  const id = await saveFileAsImage(file, { itemId: form.id });
  form.imageId = id;
}

// phone upload via QR
const showQr = ref(false);
const qrLink = ref<string>("");
let pollTimer: number | undefined;
let currentToken = "";

async function openQrUpload() {
  currentToken = crypto.randomUUID();
  let origin = window.location.origin;
  try {
    const info = await fetch("/api/qr-upload/lan").then((r) => r.json());
    if (info?.url) origin = info.url;
  } catch {}
  qrLink.value = `${origin}/upload/${currentToken}`;
  showQr.value = true;
  startPolling();
}

function closeQrUpload() {
  showQr.value = false;
  if (pollTimer) {
    window.clearInterval(pollTimer);
    pollTimer = undefined;
  }
}

function startPolling() {
  if (pollTimer) window.clearInterval(pollTimer);
  const statusUrl = `/api/qr-upload/status/${currentToken}`;
  pollTimer = window.setInterval(async () => {
    try {
      const s = await fetch(statusUrl).then((r) => r.json());
      if (s.ready) {
        // fetch file
        const resp = await fetch(`/api/qr-upload/file/${currentToken}`);
        const blob = await resp.blob();
        const id = crypto.randomUUID();
        await saveImage(id, blob, form.id);
        form.imageId = id;
        // cleanup token
        fetch(`/api/qr-upload/${currentToken}`, { method: "DELETE" }).catch(
          () => {}
        );
        closeQrUpload();
      }
    } catch (e) {
      // ignore transient errors
    }
  }, 1000);
}

// ---- existing images picker for main item ----
const showPickerMain = ref(false);
const pickerImagesMain = ref<{ id: string; url: string }[]>([]);
async function openPickerMain() {
  const metas = await listAllImageMetas();
  metas.sort((a, b) => b.createdAt - a.createdAt);
  const urls: { id: string; url: string }[] = [];
  for (const m of metas) {
    const url = await getImageURL(m.id);
    if (url) urls.push({ id: m.id, url });
  }
  pickerImagesMain.value = urls;
  showPickerMain.value = true;
}
function closePickerMain() {
  pickerImagesMain.value.forEach((p) => URL.revokeObjectURL(p.url));
  pickerImagesMain.value = [];
  showPickerMain.value = false;
}
function pickExistingMain(id: string) {
  form.imageId = id;
  closePickerMain();
}

// 赠品一键使用完
async function markGiftUsedUp(index: number) {
  if (!Array.isArray((form as any).gifts)) return;
  const g = (form as any).gifts[index];
  if (!g) return;
  g.usedUpDate = todayStr();
  // 保存当前记录
  const nowIso = formatDateInput(new Date());
  const existing = (!isNew.value && !!form.id) ? getItem(form.id) : undefined;
  const item: Item = {
    id: form.id || crypto.randomUUID(),
    name: String(form.name || '').trim(),
    kind: form.kind,
    expiryDate: form.expiryDate,
    firstUseDate: form.firstUseDate || undefined,
    usedUpDate: form.usedUpDate || undefined,
    openValidDays:
      openMode.value === 'days' && form.openValidDays != null
        ? Number(form.openValidDays)
        : undefined,
    openExpiryDate:
      openMode.value === 'date' ? form.openExpiryDate || undefined : undefined,
    totalPortions:
      form.totalPortions != null && (form.totalPortions as any) !== ''
        ? Number(form.totalPortions)
        : undefined,
    portionUnit: form.portionUnit ? String(form.portionUnit).trim() || undefined : undefined,
    price: Number(form.price) || 0,
    createdAt: existing?.createdAt || form.createdAt || nowIso,
    updatedAt: existing ? nowIso : undefined,
    imageId: form.imageId,
    tags: (form.tags || []).map((s) => String(s).trim()).filter(Boolean),
    remark: form.remark ? String(form.remark).trim() || undefined : undefined,
    showInList: form.kind === 'sample' ? (form.showInList ?? true) : undefined,
    gifts: Array.isArray((form as any).gifts)
      ? (form as any).gifts.map((gg: any) => ({
          imageId: gg.imageId,
          expiryDate: gg.expiryDate || undefined,
          firstUseDate: gg.firstUseDate || undefined,
          usedUpDate: gg.usedUpDate || undefined,
          openValidDays: gg.openValidDays != null ? Number(gg.openValidDays) : undefined,
          openExpiryDate: gg.openExpiryDate || undefined,
          portions: gg.portions != null ? Number(gg.portions) : undefined,
        }))
      : undefined,
  };
  await upsertItem(item);
}

// gifts edit helpers
function ensureGifts() { if (!(form as any).gifts) (form as any).gifts = []; }
function addGift() { ensureGifts(); (form as any).gifts.push({}); }
function removeGift(i: number) {
  if (!Array.isArray((form as any).gifts)) return;
  (form as any).gifts.splice(i, 1);
}

const originForm = ref<typeof form>();
function onEdit() {
  editMode.value = true;
  originForm.value = { ...form };
}

function onCancel() {
  if (isNew.value) return router.back();
  editMode.value = false;
  Object.assign(form, originForm.value);
}

async function onSave() {
  const nowIso = formatDateInput(new Date());
  // Preserve original createdAt if this is an edit
  const existing = (!isNew.value && !!form.id) ? getItem(form.id) : undefined;
  const item: Item = {
    id: form.id || crypto.randomUUID(),
    name: form.name.trim(),
    kind: form.kind,
    expiryDate: form.expiryDate,
    firstUseDate: form.firstUseDate || undefined,
    usedUpDate: form.usedUpDate || undefined,
    openValidDays:
      openMode.value === "days" && form.openValidDays != null
        ? Number(form.openValidDays)
        : undefined,
    openExpiryDate:
      openMode.value === "date" ? form.openExpiryDate || undefined : undefined,
    totalPortions:
      form.totalPortions != null && form.totalPortions !== ("" as any)
        ? Number(form.totalPortions)
        : undefined,
    portionUnit: form.portionUnit
      ? String(form.portionUnit).trim() || undefined
      : undefined,
    price: Number(form.price) || 0,
    createdAt: existing?.createdAt || form.createdAt || nowIso,
    updatedAt: existing ? nowIso : undefined,
    imageId: form.imageId,
    tags: (form.tags || []).map((s) => String(s).trim()).filter(Boolean),
    remark: form.remark ? String(form.remark).trim() || undefined : undefined,
    // 仅小样使用该开关；默认 true
    showInList: form.kind === 'sample' ? (form.showInList ?? true) : undefined,
    gifts: Array.isArray((form as any).gifts)
      ? (form as any).gifts.map((g: any) => ({
          imageId: g.imageId,
          expiryDate: g.expiryDate || undefined,
          firstUseDate: g.firstUseDate || undefined,
          usedUpDate: g.usedUpDate || undefined,
          openValidDays: g.openValidDays != null ? Number(g.openValidDays) : undefined,
          openExpiryDate: g.openExpiryDate || undefined,
          portions: g.portions != null ? Number(g.portions) : undefined,
        }))
      : undefined,
  };
  if (!item.name) return alert("请输入名称");
  // expiryDate 非必填
  await upsertItem(item);
  // 如果发生了重命名，提示是否迁移旧名称的记录到新名称
  try {
    const prevName = originForm.value?.name
      ? String(originForm.value.name).trim()
      : "";
    const newName = item.name.trim();
    const prevKey = prevName.toLowerCase();
    const newKey = newName.toLowerCase();
    if (prevName && prevKey !== newKey) {
      const ok = confirm(
        `检测到名称已从“${prevName}”修改为“${newName}”。\n是否将库存中所有“${prevName}”的记录迁移为“${newName}”？`
      );
      if (ok) {
        const allItems = listItems();
        let changed = false;
        for (const it of allItems) {
          const k = (it.name || "").trim().toLowerCase();
          if (k === prevKey) {
            it.name = newName;
            changed = true;
          }
        }
        if (changed) await saveItemsBoth(allItems);
      }
    }
  } catch {}
  // 同名物品标签保持一致：若修改了标签，同步更新库存中所有该名称记录
  try {
    const all = listItems();
    const k = (item.name || "").trim().toLowerCase();
    let changed = false;
    for (const it of all) {
      if ((it.name || "").trim().toLowerCase() === k) {
        const a = (it.tags || []).map((s) => s.trim()).filter(Boolean);
        const b = (item.tags || []).map((s) => s.trim()).filter(Boolean);
        const sameLen = a.length === b.length;
        const sameSet = sameLen && a.every((x) => b.includes(x));
        if (!sameSet) {
          it.tags = [...b];
          changed = true;
        }
      }
    }
    if (changed) await saveItemsBoth(all);
  } catch {}
  editMode.value = false;
  if (isNew.value) router.replace(`/detail/${item.id}`);
}

// ---- 多条录入（仅新建模式） ----
type EntryModel = {
  id?: string;
  kind?: 'full' | 'sample';
  name: string;
  tags?: string[];
  remark?: string;
  price: number;
  totalPortions?: number;
  portionUnit?: string;
  expiryDate?: string;
  firstUseDate?: string;
  usedUpDate?: string;
  openValidDays?: number;
  openExpiryDate?: string;
  imageId?: string;
  __advanced?: boolean; // UI-only: 是否展开高级
  showInList?: boolean;
  gifts?: Array<{
    imageId?: string;
    expiryDate?: string;
    firstUseDate?: string;
    usedUpDate?: string;
    openValidDays?: number;
    openExpiryDate?: string;
    portions?: number;
  }>;
};

const entries = ref<EntryModel[]>([]);

function addEntry(seed?: Partial<EntryModel>) {
  entries.value.push({
    kind: "full",
    name: "",
    tags: [],
    remark: "",
    price: 0,
    totalPortions: undefined,
    portionUnit: undefined,
    expiryDate: undefined,
    firstUseDate: undefined,
    usedUpDate: undefined,
    openValidDays: undefined,
    openExpiryDate: undefined,
    __advanced: false,
    ...(seed || {}),
  });
}

function removeEntry(i: number) {
  entries.value.splice(i, 1);
}

// 当进入新建页面时，初始化至少一条
if (isNew.value && entries.value.length === 0) {
  addEntry();
}

async function onSaveAllNew() {
  // 校验
  let invalidMsg: string | null = null;
  entries.value.forEach((e, idx) => {
    if (invalidMsg) return;
    if (!e.name || !e.name.trim()) {
      invalidMsg = `第 ${idx + 1} 条：请输入名称`;
      return;
    }
  });
  if (invalidMsg) {
    alert(invalidMsg);
    return;
  }

  const all = listItems();
  const now = formatDateInput(new Date());
  for (const e of entries.value) {
    const it: Item = {
      id: crypto.randomUUID(),
      name: e.name.trim(),
      kind: e.kind,
      expiryDate: e.expiryDate,
      firstUseDate: e.firstUseDate || undefined,
      usedUpDate: e.usedUpDate || undefined,
      openValidDays:
        e.openValidDays != null ? Number(e.openValidDays) : undefined,
      openExpiryDate: e.openExpiryDate || undefined,
      totalPortions:
        e.totalPortions != null && (e.totalPortions as any) !== ""
          ? Number(e.totalPortions)
          : undefined,
      portionUnit: e.portionUnit
        ? String(e.portionUnit).trim() || undefined
        : undefined,
      price: Number(e.price) || 0,
      createdAt: now,
      imageId: e.imageId || undefined,
      tags: (e.tags || []).map((s) => String(s).trim()).filter(Boolean),
      remark: e.remark ? String(e.remark).trim() || undefined : undefined,
      showInList: e.kind === 'sample' ? (e.showInList ?? true) : undefined,
      gifts: Array.isArray(e.gifts)
        ? e.gifts.map((g) => ({
            imageId: g.imageId,
            expiryDate: g.expiryDate || undefined,
            firstUseDate: g.firstUseDate || undefined,
            usedUpDate: g.usedUpDate || undefined,
            openValidDays: g.openValidDays != null ? Number(g.openValidDays) : undefined,
            openExpiryDate: g.openExpiryDate || undefined,
            portions: g.portions != null ? Number(g.portions) : undefined,
          }))
        : undefined,
    };
    all.unshift(it);
  }
  await saveItemsBoth(all);
  editMode.value = false;
  router.replace("/");
}

</script>

<template>
  <div class="page">
    <div class="toolbar">
      <h2>物品详情</h2>
      <div>
        <RvButton @click="router.back()">返回</RvButton>
        <RvButton v-if="!editMode && !form.usedUpDate" type="warning" @click="markUsedUpNow">使用完毕</RvButton>
        <template v-if="isNew && editMode">
          <RvButton @click="addEntry">新增一条</RvButton>
          <RvButton type="primary" @click="onSaveAllNew">保存全部</RvButton>
        </template>
        <template v-else>
          <RvButton v-if="!editMode" type="primary" @click="onEdit"
            >编辑</RvButton
          >
          <RvButton v-else @click="onCancel">取消</RvButton>
          <RvButton v-if="editMode" type="primary" @click="onSave"
            >保存</RvButton
          >
        </template>
      </div>
      
    </div>

    <div v-if="!editMode" class="card">
      <div class="row">
        <label>图片</label>
        <div>
          <ImagePreview
            v-if="imagePreviewUrl"
            :src="imagePreviewUrl || undefined"
            :image-id="form.imageId || undefined"
            alt="预览"
            :clickable="true"
            thumbClass="preview"
          />
          <span v-else>-</span>
        </div>
      </div>
      <div class="row">
        <label>标签</label>
        <div class="tags-view">
          <template v-if="form.tags && form.tags.length">
            <span v-for="(t, i) in form.tags" :key="t + '-' + i" class="chip">{{
              t
            }}</span>
          </template>
          <span v-else>-</span>
        </div>
      </div>
      <div class="row">
        <label>备注</label>
        <div style="white-space: pre-wrap">{{ form.remark || "-" }}</div>
      </div>
      <div class="row">
        <label>名称</label>
        <div>{{ form.name }}</div>
      </div>
      <div class="row">
        <label>保质期截止</label>
        <div>{{ form.expiryDate || '-' }}</div>
      </div>
      <div class="row">
        <label>保质期剩余时间</label>
        <div>
          {{ shelfRemainDays ?? '-' }}<template v-if="shelfRemainDays !== null"> 天</template>
        </div>
      </div>
      <div class="row">
        <label>第一次使用日期</label>
        <div>{{ form.firstUseDate || "-" }}</div>
      </div>
      <div class="row">
        <label>使用完日期</label>
        <div>{{ form.usedUpDate || "-" }}</div>
      </div>
      <div class="row">
        <label>使用有效期剩余时间</label>
        <div>
          {{ openRemainDays ?? "-"
          }}<template v-if="openRemainDays !== null"> 天</template>
        </div>
      </div>
      <div class="row">
        <label>份量</label>
        <div>{{ form.totalPortions ?? "-" }}</div>
      </div>
      <div class="row">
        <label>单位</label>
        <div>{{ form.portionUnit || "-" }}</div>
      </div>
      <div class="row">
        <label>到手价</label>
        <div>{{ form.price }}</div>
      </div>
      <div class="row">
        <label>单品均价</label>
        <div>
          {{ unitAvg ?? "-" }}
          <template v-if="unitAvg !== null">
            / {{ form.portionUnit || "份" }}</template
          >
        </div>
      </div>
      <div class="row">
        <label>日平均价</label>
        <div>{{ dailyAvg }}</div>
      </div>

      <!-- 赠品（查看模式）折叠区 -->
      <template v-if="Array.isArray((form as any).gifts) && (form as any).gifts.length">
        <div class="row">
          <label>赠品</label>
          <div>
            <RvButton size="small" @click="showGifts = !showGifts">
              {{ showGifts ? '收起赠品' : `展开赠品（共 ${ (form as any).gifts.length } 件）` }}
            </RvButton>
          </div>
        </div>
        <Transition name="fade">
          <div v-show="showGifts" class="gifts-view">
            <div class="row" v-for="(g, gi) in (form as any).gifts" :key="'vg-'+gi">
              <label>赠品 #{{ gi + 1 }}</label>
              <div>
                <div class="gift-line">
                  <ThumbImage :image-id="g.imageId" :size="72" />
                  <div class="gift-meta">保质期：{{ g.expiryDate || '-' }}</div>
                  <div class="gift-meta">第一次使用：{{ g.firstUseDate || '-' }}</div>
                  <div class="gift-meta">使用完：{{ g.usedUpDate || '-' }}</div>
                  <div class="gift-meta">
                    使用有效期：
                    <template v-if="g.openExpiryDate">截止至 {{ g.openExpiryDate }}</template>
                    <template v-else-if="g.openValidDays != null">{{ g.openValidDays }} 天</template>
                    <template v-else>-</template>
                  </div>
                  <div class="gift-meta">份量：{{ g.portions ?? '-' }}</div>
                  <RvButton v-if="!g.usedUpDate" size="small" type="warning" @click="markGiftUsedUp(gi)">使用完毕</RvButton>
                </div>
              </div>
            </div>
          </div>
        </Transition>
      </template>
    </div>

    <div v-else-if="!isNew" class="card form">
      <div class="row">
        <label>类型</label>
        <div class="kind">
          <label class="radio"><input type="radio" value="full" v-model="(form as any).kind" /> 正装</label>
          <label class="radio"><input type="radio" value="sample" v-model="(form as any).kind" /> 小样</label>
        </div>
      </div>
      <div class="row">
        <label>图片</label>
        <div class="img-uploader">
          <div class="preview-wrap">
            <ImagePreview
              v-if="imagePreviewUrl"
              :src="imagePreviewUrl || undefined"
              alt="预览"
              :clickable="true"
              thumbClass="preview"
            />
            <div v-else class="placeholder">暂无图片</div>
          </div>
          <div class="actions">
            <input type="file" accept="image/*" @change="onLocalFileChange" />
            <RvButton @click="openQrUpload">手机扫码上传</RvButton>
            <RvButton @click="openPickerMain">选择已有图片</RvButton>
          </div>
          <div class="picker" v-if="showPickerMain">
            <div class="picker-card">
              <div class="picker-head">
                <strong>选择已有图片</strong>
                <RvButton size="small" @click="closePickerMain">关闭</RvButton>
              </div>
              <div class="picker-grid">
                <button type="button" class="thumb" v-for="img in pickerImagesMain" :key="img.id" @click="pickExistingMain(img.id)">
                  <img :src="img.url" alt="thumb" />
                </button>
              </div>
            </div>
          </div>
          <div class="qr" v-if="showQr">
            <div class="qr-card">
              <h4>手机扫码上传</h4>
              <p>请确保手机和电脑在同一局域网</p>
              <img
                :src="`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(
                  qrLink
                )}`"
                alt="QR"
              />
              <div class="qr-link">{{ qrLink }}</div>
              <RvButton class="mt8" @click="closeQrUpload">关闭</RvButton>
            </div>
          </div>
        </div>
      </div>
      <div class="row">
        <label>模板</label>
        <div>
          <select v-model="templatePick" @change="applyTemplate(templatePick)">
            <option value="">从历史名称选择一个模板</option>
            <option v-for="n in nameSuggestions" :key="'tpl-' + n" :value="n">
              {{ n }}
            </option>
          </select>
        </div>
      </div>
      <div class="row" v-if="form.kind === 'sample'">
        <label>列表展示</label>
        <div>
          <label class="checkbox">
            <input type="checkbox" v-model="form.showInList" /> 在列表中展示该小样
          </label>
        </div>
      </div>
      <div class="row">
        <label>名称</label>
        <div>
          <input
            v-model="form.name"
            placeholder="请输入名称"
            list="name-suggestions"
          />
          <datalist id="name-suggestions">
            <option v-for="n in nameSuggestions" :key="n" :value="n">
              {{ n }}
            </option>
          </datalist>
        </div>
      </div>
      <div class="row">
        <label>保质期截止</label><input type="date" v-model="form.expiryDate" />
      </div>
      <div class="row">
        <label>第一次使用日期</label
        ><input type="date" v-model="form.firstUseDate" />
      </div>
      <div class="row">
        <label>使用完日期</label>
        <input type="date" v-model="form.usedUpDate" />
      </div>
      <div class="row">
        <label>使用有效期</label>
        <div class="open-valid">
          <div class="mode">
            <label class="radio"
              ><input type="radio" value="days" v-model="openMode" />
              按天数</label
            >
            <label class="radio"
              ><input type="radio" value="date" v-model="openMode" />
              截止日期</label
            >
          </div>
          <div v-if="openMode === 'days'" class="field valid-use-days">
            <input
              type="number"
              min="0"
              step="1"
              v-model.number="form.openValidDays"
              placeholder="如 7"
            />
            <span class="unit">天</span>
          </div>
          <div v-else class="field valid-use-days">
            <input type="date" v-model="form.openExpiryDate" />
          </div>
        </div>
      </div>
      <div class="row">
        <label>到手价</label
        ><input
          type="number"
          min="0"
          step="0.01"
          v-model.number="form.price"
          placeholder="如 19.9"
        />
      </div>
      <div class="row">
        <label>单品均价</label>
        <div>
          {{ unitAvg ?? "-" }}
          <template v-if="unitAvg !== null">
            / {{ form.portionUnit || "份" }}</template
          >
        </div>
      </div>
      <div class="row">
        <label>份量</label>
        <input
          type="number"
          min="0"
          step="1"
          v-model.number="form.totalPortions"
          placeholder="总份数，如 12"
        />
      </div>
      <div class="row">
        <label>单位</label>
        <input
          v-model="form.portionUnit"
          placeholder="一份的单位，如 瓶/包/克/片"
        />
      </div>

      <div class="row">
        <label>标签</label>
        <div>
          <TagAutocomplete
            v-model="form.tags"
            :suggestions="tagSuggestions"
            placeholder="输入标签，回车/逗号/Tab添加，可多选"
          />
          <div
            v-if="sameNameRecords.length"
            class="tag-hint"
            :class="{ warn: tagsDifferFromGroup }"
          >
            修改标签将影响同名全部记录
          </div>
        </div>
      </div>
      <div class="row">
        <label>备注</label>
        <div>
          <textarea
            v-model="form.remark"
            rows="3"
            placeholder="请输入备注（可选）"
            style="width: 100%; resize: vertical"
          ></textarea>
        </div>
      </div>

      <!-- 多个赠品，置于主品信息之后，与录入页一致 -->
      <div class="row">
        <label>赠品</label>
        <div>
          <RvButton size="small" @click="addGift">+ 添加赠品</RvButton>
        </div>
      </div>
      <div v-if="Array.isArray((form as any).gifts) && (form as any).gifts.length">
        <div v-for="(g, gi) in (form as any).gifts" :key="'eg-'+gi" class="gift-item">
          <GiftEntryForm :model-value="g" @update:modelValue="(val) => ((form as any).gifts[gi] = val)">
            <template #actions>
              <RvButton size="small" type="warning" @click="removeGift(gi)">移除赠品</RvButton>
            </template>
          </GiftEntryForm>
          <hr v-if="gi < ((form as any).gifts.length - 1)" />
        </div>
      </div>

      <div class="row">
        <label>保质期剩余时间</label>
        <div>{{ shelfRemainDays }} 天</div>
      </div>
      <div class="row">
        <label>使用有效期剩余时间</label>
        <div>
          {{ openRemainDays ?? "-"
          }}<template v-if="openRemainDays !== null"> 天</template>
        </div>
      </div>
      <div class="row">
        <label>日平均价</label>
        <div>{{ dailyAvg }}</div>
      </div>
    </div>

    <!-- 新建模式：多条录入 -->
    <div v-else class="card">
      <div v-for="(e, i) in entries" :key="i" class="entry-wrap">
        <ItemEntryForm
          :model-value="e"
          @update:modelValue="(val) => (entries[i] = val)"
          :tag-suggestions="tagSuggestions"
          :name-suggestions="nameSuggestions"
        >
          <template #actions>
            <RvButton
              size="small"
              type="warning"
              @click="removeEntry(i)"
              v-if="entries.length > 1"
              >移除该条</RvButton
            >
          </template>
        </ItemEntryForm>
        <hr v-if="i < entries.length - 1" />
      </div>
      <div style="margin-top: 8px; display: flex; gap: 8px">
        <RvButton @click="addEntry">+ 再添加一条</RvButton>
        <RvButton type="primary" @click="onSaveAllNew">保存全部</RvButton>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.page {
  padding: 16px;
}
.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}
.card {
  &.entry {
    box-shadow: var(--rv-shadow-lighter);
    border-radius: var(--rv-radius-card);
    padding: 16px 24px;
  }
}
.row {
  display: grid;
  grid-template-columns: 240px 1fr;
  gap: 8px;
  padding: 8px 0;
  align-items: center;
}
label {
  color: var(--rv-text-title);
  font-weight: 500;
}
.valid-use-days {
  display: flex;
  align-items: center;
  height: 36px;
}

:deep(.preview) {
  height: 128px;
}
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
.img-uploader .preview {
  max-width: 100%;
  max-height: 100%;
}
.img-uploader .placeholder {
  color: #9ca3af;
}
.img-uploader .actions {
  margin-top: 8px;
  display: flex;
  gap: 8px;
  align-items: center;
}
.qr {
  position: relative;
}
.qr-card {
  margin-top: 8px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  padding: 10px;
  max-width: 260px;
  text-align: center;
}
.qr-card .qr-link {
  font-size: 12px;
  color: #6b7280;
  word-break: break-all;
  margin-top: 6px;
}
.mt8 {
  margin-top: 8px;
}
.rv-button + .rv-button {
  margin-left: 6px;
}
/* image picker */
.picker { position: relative; }
.picker-card { margin-top: 8px; border: 1px solid #e5e7eb; border-radius: 8px; padding: 10px; max-width: 320px; background: #fff; }
.picker-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.picker-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; max-height: 220px; overflow: auto; }
.thumb { padding: 0; border: 1px solid #e5e7eb; border-radius: 6px; overflow: hidden; background: #fff; cursor: pointer; }
.thumb img { display: block; width: 100%; height: 60px; object-fit: cover; }
/* tag chips in view mode */
.tags-view {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background-color: var(--rv-success);
  color: var(--rv-text-inverse);
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 12px;
}
</style>
