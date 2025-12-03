<script setup lang="ts">
import { reactive, onMounted, ref, computed } from "vue";
import { useRouter } from "vue-router";
import { RvButton } from "~rv";
import ThumbImage from "../components/ThumbImage.vue";
import CloseIcon from "../components/CloseIcon.vue";
import { listItems, ensureItemsLoaded, deleteItem, upsertItem } from "../store/items";
import type { Item } from "../types/item";
import { daysBetween, todayStr, addDays } from "../utils/date";
import TagAutocomplete from "../components/TagAutocomplete.vue";

const router = useRouter();

function load(): Item[] {
  return listItems();
}

async function onMarkGiftUsedUp(parentId: string, gi: number) {
  if (!parentId) return;
  try {
    const all = listItems();
    const it = all.find((x) => x.id === parentId);
    if (!it) return;
    const gifts = Array.isArray((it as any).gifts) ? (it as any).gifts : [];
    if (!gifts[gi]) return;
    if (gifts[gi].usedUpDate) return;
    gifts[gi].usedUpDate = todayStr();
    await upsertItem(it as Item);
    items.value = listItems();
  } catch {}
}
// 对赠品：若未开封（无 firstUseDate），按“与正品一致”的规则用父记录的 createdAt 到赠品的 expiryDate 计算保质期进度
function shelfProgressForGift(parent: any, gift: any): number | null {
  const start = parent?.createdAt;
  const end = gift?.expiryDate;
  return progressPercent(start, end as any);
}

const items = ref(load());
// show/hide filters
const showFilters = ref(true);

// filters state
const filters = reactive({
  name: "",
  expiryFrom: "",
  expiryTo: "",
  firstFrom: "",
  firstTo: "",
  priceMin: undefined as number | undefined,
  priceMax: undefined as number | undefined,
  tags: [] as string[],
  hasImage: false,
});

// 全部库存总价（按分组总价求和）
const inventoryTotalPrice = computed(() => {
  const arr = groupedByName.value as Array<any>
  const sum = arr.reduce((s, g) => s + (Number(g.totalPrice) || 0), 0)
  return sum.toFixed(2)
})

// filtered list (per-record), kept for potential filter usage
const filtered = computed(() => {
  const q = filters.name.trim().toLowerCase();
  const ef = filters.expiryFrom;
  const et = filters.expiryTo;
  const ff = filters.firstFrom;
  const ft = filters.firstTo;
  const pmin = filters.priceMin;
  const pmax = filters.priceMax;
  const tagSet = new Set(filters.tags.map((s) => s.toLowerCase()));
  const requireTags = tagSet.size > 0;

  return items.value.filter((it) => {
    // 库存列表：仅当主品与全部赠品都标记为使用完，才从列表移除
    if (isItemFullyUsed(it as any)) return false;
    if (q && !it.name.toLowerCase().includes(q)) return false;
    if (ef && it.expiryDate && it.expiryDate < ef) return false;
    if (et && it.expiryDate && it.expiryDate > et) return false;
    const fu = it.firstUseDate;
    if (ff && (!fu || fu < ff)) return false;
    if (ft && (!fu || fu > ft)) return false;
    if (typeof pmin === "number" && it.price < pmin) return false;
    if (typeof pmax === "number" && it.price > pmax) return false;
    if (filters.hasImage && !it.imageId) return false;
    if (requireTags) {
      const own = new Set((it.tags || []).map((s) => s.toLowerCase()));
      for (const t of tagSet) {
        if (!own.has(t)) return false;
      }
    }
    return true;
  });
});

// Tag suggestions for filter
const tagSuggestions = computed(() => {
  const itemsAll = listItems();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const it of itemsAll) {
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

// Grouped by name for list display: 名称、库存量、物品单价、物品总份数、单位、每份均价、标签
const groupedByName = computed(() => {
  type Agg = {
    name: string;
    count: number;
    sumPrice: number;
    portionSum: number;
    unitCount: Map<string, number>;
    tagSet: Set<string>;
  };
  const map = new Map<string, Agg>();
  for (const it of filtered.value) {
    const name = (it.name || "").trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const rec: Agg = map.get(key) || {
      name,
      count: 0,
      sumPrice: 0,
      portionSum: 0,
      unitCount: new Map(),
      tagSet: new Set(),
    };
    rec.count += 1;
    rec.sumPrice += Number(it.price) || 0;
    const base = Number((it as any).totalPortions);
    const giftSum = Array.isArray((it as any).gifts)
      ? (it as any).gifts.reduce((s: number, g: any) => s + (Number(g?.portions) || 0), 0)
      : 0;
    const portions = (Number.isFinite(base) ? base : 0) + giftSum;
    if (!Number.isNaN(portions) && portions > 0) rec.portionSum += portions;
    const unit = (it as any).portionUnit
      ? String((it as any).portionUnit).trim()
      : "";
    if (unit) rec.unitCount.set(unit, (rec.unitCount.get(unit) || 0) + 1);
    for (const t of it.tags || []) {
      const k = (t || "").trim();
      if (k) rec.tagSet.add(k);
    }
    map.set(key, rec);
  }
  return Array.from(map.values()).map((r) => {
    // pick most frequent unit
    let unit = "-";
    let maxC = 0;
    for (const [u, c] of r.unitCount.entries()) {
      if (c > maxC) {
        unit = u;
        maxC = c;
      }
    }
    const inventory = r.count;
    const unitPrice = +(r.sumPrice / Math.max(1, r.count)).toFixed(2);
    const totalPortions = r.portionSum;
    const perPortion =
      totalPortions > 0 ? +(r.sumPrice / totalPortions).toFixed(2) : "-";
    const tags = Array.from(r.tagSet.values());
    return {
      name: r.name,
      inventory,
      unitPrice,
      totalPortions,
      unit,
      perPortion,
      tags,
      totalPrice: +r.sumPrice.toFixed(2),
    } as any;
  });
});

// 展开状态：按名称（小写）记录是否展开
const expanded = ref(new Set<string>());
const EXPANDED_KEY = 'sku_manage_list_expanded';
function keyOf(name: string) { return (name || '').trim().toLowerCase(); }
function isExpanded(name: string) { return expanded.value.has(keyOf(name)); }
function saveExpandedState() {
  try {
    const arr = Array.from(expanded.value.values());
    sessionStorage.setItem(EXPANDED_KEY, JSON.stringify(arr));
  } catch {}
}
function loadExpandedState() {
  try {
    const raw = sessionStorage.getItem(EXPANDED_KEY);
    if (!raw) return;
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) expanded.value = new Set(arr as string[]);
  } catch {}
}
function toggleExpand(name: string) {
  const k = keyOf(name);
  const s = new Set(expanded.value);
  if (s.has(k)) s.delete(k); else s.add(k);
  expanded.value = s;
  saveExpandedState();
}

// 获取指定名称的所有记录，按 createdAt 倒序（没有 createdAt 的放最后）
function recordsFor(name: string) {
  const k = keyOf(name);
  const arr = filtered.value.filter((it) => keyOf(it.name) === k);
  const withTime = arr.filter((a) => !!a.createdAt);
  const noTime = arr.filter((a) => !a.createdAt);
  withTime.sort(
    (a, b) =>
      new Date(b.createdAt!).getTime() - new Date(a.createdAt!).getTime()
  );
  return [...withTime, ...noTime];
}

// 供展示用：小样展示与否由开关 showInList 控制（默认展示）；不再按“是否录入日期”决定
function displayedRecordsFor(name: string) {
  const recs = recordsFor(name);
  return recs.filter((it: any) => {
    const isSample = (it as any).kind === "sample";
    if (isSample) {
      // 未设置时默认展示；显式为 false 才隐藏
      if ((it as any).showInList === false) return false;
    }
    return true;
  });
}

// 将记录按 createdAt 的日期（YYYY-MM-DD）分组
function groupByCreatedDate(items: any[]) {
  const map = new Map<string, any[]>();
  for (const it of items) {
    const d = (
      it.createdAt ? String(it.createdAt).slice(0, 10) : "-"
    ) as string;
    if (!map.has(d)) map.set(d, []);
    map.get(d)!.push(it);
  }
  return Array.from(map.entries()).sort((a, b) =>
    a[0] === "-" ? 1 : b[0] === "-" ? -1 : a[0] < b[0] ? 1 : -1
  );
}

// ---- progress helpers ----
function sumPriceOf(items: any[]): number {
  let s = 0;
  for (const it of items) s += Number(it.price) || 0;
  return +s.toFixed(2);
}
function sumPortionsOf(items: any[]): number {
  let s = 0;
  for (const it of items) {
    const base = Number((it as any).totalPortions);
    const giftSum = Array.isArray((it as any).gifts)
      ? (it as any).gifts.reduce((s: number, g: any) => s + (Number(g?.portions) || 0), 0)
      : 0;
    const v = (Number.isFinite(base) ? base : 0) + giftSum;
    if (!Number.isNaN(v) && v > 0) s += v;
  }
  return s;
}
function perPortionAvgOf(items: any[]): number | null {
  const totalPrice = sumPriceOf(items);
  const totalPortions = sumPortionsOf(items);
  if (totalPortions <= 0) return null;
  return +(totalPrice / totalPortions).toFixed(2);
}
function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}
function pctClass(p: number | null): string {
  if (p == null) return "";
  if (p >= 100) return "gray";
  if (p <= 60) return "green";
  if (p <= 90) return "yellow";
  return "red";
}
// 根据剩余天数进行更紧急的颜色覆盖：<=2天 红色；<=7天 黄色；否则按百分比规则
function pctClassWithRemain(
  p: number | null,
  remainDays: number | null
): string {
  if (remainDays != null) {
    if (remainDays <= 2) return "red";
    if (remainDays <= 7) return "yellow";
  }
  return pctClass(p);
}
function isItemFullyUsed(it: any): boolean {
  const main = !!it.usedUpDate;
  const gifts = Array.isArray(it.gifts) ? it.gifts : [];
  const allGiftsUsed = gifts.length === 0 || gifts.every((g: any) => !!g?.usedUpDate);
  return main && allGiftsUsed;
}
function isUsedUp(it: any): boolean { return isItemFullyUsed(it); }
function progressPercent(
  start: string | Date | undefined,
  end: string | Date | undefined
): number | null {
  if (!start || !end) return null;
  const s = typeof start === "string" ? new Date(start) : start;
  const e = typeof end === "string" ? new Date(end) : end;
  const total = daysBetween(s, e) + 1;
  if (!Number.isFinite(total) || total <= 0) return 0;
  const today = todayStr();
  const elapsed = daysBetween(s, today) + 1;
  const pct = Math.floor((100 * clamp(elapsed, 0, total)) / total);
  return clamp(pct, 0, 100);
}
function usePeriodProgress(it: any): number | null {
  const start = it.firstUseDate;
  if (!start) return null;
  let end: any = it.openExpiryDate;
  if (!end && it.openValidDays != null)
    end = addDays(start, Number(it.openValidDays));
  return progressPercent(start, end);
}
function shelfProgress(it: any): number | null {
  const start = it.createdAt;
  const end = it.expiryDate;
  return progressPercent(start, end);
}
function useEndDate(it: any): Date | string | null {
  if (!it.firstUseDate) return null;
  let end: any = it.openExpiryDate;
  if (!end && it.openValidDays != null)
    end = addDays(it.firstUseDate, Number(it.openValidDays));
  return end || null;
}
function remainDaysTo(end: Date | string | undefined): number | null {
  if (!end) return null;
  const e = typeof end === "string" ? new Date(end) : end;
  const today = todayStr();
  return Math.max(0, daysBetween(today, e) + 1);
}
function useRemainDays(it: any): number | null {
  const end = useEndDate(it);
  return remainDaysTo(end || undefined);
}
function shelfRemainDaysOf(it: any): number | null {
  return remainDaysTo(it.expiryDate);
}
function maxCombinedProgress(name: string): number | null {
  const recs = recordsFor(name);
  let maxP: number | null = null;
  for (const it of recs) {
    if (isUsedUp(it)) continue; // 已使用完的记录不参与颜色统计
    const u = usePeriodProgress(it);
    const s = shelfProgress(it);
    const m = Math.max(u ?? -1, s ?? -1);
    if (m >= 0) maxP = maxP == null ? m : Math.max(maxP, m);
  }
  return maxP;
}
// 组行颜色：先看该组内是否存在剩余天数<=2（红）或<=7（黄），否则回退到最大进度百分比的颜色
function groupRowClass(name: string): string {
  const recs = recordsFor(name).filter((it) => !isUsedUp(it));
  let minRemain: number | null = null;
  for (const it of recs) {
    const r1 = useRemainDays(it);
    const r2 = shelfRemainDaysOf(it);
    const localMin = Math.min(r1 ?? Infinity, r2 ?? Infinity);
    if (Number.isFinite(localMin)) {
      minRemain = minRemain == null ? localMin : Math.min(minRemain, localMin);
    }
  }
  if (minRemain != null) {
    if (minRemain <= 2) return "row-red";
    if (minRemain <= 7) return "row-yellow";
  }
  const p = maxCombinedProgress(name);
  const cls = pctClass(p);
  return cls ? `row-${cls}` : "";
}

onMounted(async () => {
  // 恢复展开状态
  loadExpandedState();
  // Seed from file if localStorage is empty
  items.value = await ensureItemsLoaded();
});

function onAdd() {
  router.push("/detail/new");
}

async function onDeleteRecord(id: string) {
  if (!id) return;
  if (confirm("确认删除该条记录？")) {
    await deleteItem(id);
    // refresh list from storage
    items.value = listItems();
  }
}

async function onMarkUsedUp(id: string) {
  if (!id) return;
  try {
    const all = listItems();
    const it = all.find((x) => x.id === id);
    if (!it) return;
    // already used up
    if ((it as any).usedUpDate) return;
    (it as any).usedUpDate = todayStr();
    await upsertItem(it as Item);
    items.value = listItems();
  } catch {}
}

// 取消按名称直接跳最近一条的行为，改为展开后逐条进入
</script>

<template>
  <div class="page">
    <div class="toolbar">
      <span> </span>
      <div class="toolbar-actions">
        <RvButton @click="showFilters = !showFilters">{{
          showFilters ? "收起筛选" : "展开筛选"
        }}</RvButton>
        <RvButton type="primary" @click="onAdd">录入</RvButton>
      </div>
    </div>

    <Transition name="fade">
      <div v-show="showFilters" class="filters card">
        <div class="row">
          <label>名称过滤</label>
          <input v-model="filters.name" placeholder="输入名称关键字" />
        </div>
        <div class="row">
          <label>标签过滤</label>
          <TagAutocomplete
            v-model="filters.tags"
            :suggestions="tagSuggestions"
            placeholder="输入标签，回车/逗号/Tab添加，可多选"
          />
        </div>
      </div>
    </Transition>
    <table class="table">
      <thead>
        <tr>
          <th>名称</th>
          <th>库存量</th>
          <th>物品单价</th>
          <th>物品总份数</th>
          <th>单位</th>
          <th>每份均价</th>
          <th>库存总价</th>
          <th>标签</th>
        </tr>
      </thead>
      <tbody>
        <template v-for="g in groupedByName" :key="g.name">
          <tr :class="groupRowClass(g.name)">
            <td>
              <span class="text-type" style="margin-right: 8px">{{
                g.name
              }}</span>
              <RvButton size="small" @click="toggleExpand(g.name)">{{
                isExpanded(g.name) ? "收起记录" : "查看记录"
              }}</RvButton>
            </td>
            <td>
              <span class="number-type">{{ g.inventory }}</span>
            </td>
            <td>
              <span class="number-type">{{ g.unitPrice }}</span>
            </td>
            <td>
              <span class="number-type">{{ g.totalPortions }}</span>
            </td>
            <td>
              <span class="text-type">{{ g.unit }}</span>
            </td>
            <td>
              <span class="number-type">{{ g.perPortion }}</span>
            </td>
            <td>
              <span class="number-type">{{ g.totalPrice }}</span>
            </td>
            <td>
              <template v-if="g.tags && g.tags.length">
                <span
                  v-for="(t, i) in g.tags"
                  :key="t + '-' + i"
                  class="chip tag-chip"
                  >{{ t }}</span
                >
              </template>
              <span v-else>-</span>
            </td>
          </tr>
          <tr v-if="isExpanded(g.name)">
            <td colspan="8">
              <div class="record-list">
                <template
                  v-for="([dateKey, recs], gi) in groupByCreatedDate(
                    displayedRecordsFor(g.name)
                  )"
                  :key="g.name + '-grp-' + gi"
                >
                  <div class="subgroup-header-row">
                    录入时间：{{ dateKey }}
                    <span class="bar-text">· 总价：{{ sumPriceOf(recs) }}</span>
                    <span class="bar-text"
                      >· 每份均价：{{ perPortionAvgOf(recs) ?? "-" }}</span
                    >
                  </div>
                  <div v-for="it in recs" :key="it.id">
                    <!-- 主品行（不显示赠标） -->
                    <div class="record-item">
                      <div class="record-thumb">
                        <ThumbImage
                          :image-id="it.imageId"
                          :size="64"
                          :clickable="true"
                        />
                      </div>
                      <button
                        class="progress-btn"
                        @click="router.push(`/detail/${it.id}`)"
                      >
                        <div v-if="isUsedUp(it)" class="bar usedup">
                          <div class="bar-label">已使用完</div>
                        </div>
                        <template v-else>
                          <!-- 若已开盖使用，则显示使用有效期；否则显示保质期 -->
                          <div
                            v-if="usePeriodProgress(it) !== null"
                            :class="[
                              'bar',
                              pctClassWithRemain(
                                usePeriodProgress(it),
                                useRemainDays(it)
                              ),
                            ]"
                          >
                            <div
                              class="bar-inner"
                              :class="
                                pctClassWithRemain(
                                  usePeriodProgress(it),
                                  useRemainDays(it)
                                )
                              "
                              :style="{
                                width: (usePeriodProgress(it) || 0) + '%',
                              }"
                            ></div>
                            <div class="bar-label">
                              使用有效期：剩余 {{ useRemainDays(it) }} 天 ·
                              {{ usePeriodProgress(it) }}%
                            </div>
                          </div>
                          <div
                            v-else-if="shelfProgress(it) !== null"
                            :class="[
                              'bar',
                              pctClassWithRemain(
                                shelfProgress(it),
                                shelfRemainDaysOf(it)
                              ),
                            ]"
                          >
                            <div
                              class="bar-inner"
                              :class="
                                pctClassWithRemain(
                                  shelfProgress(it),
                                  shelfRemainDaysOf(it)
                                )
                              "
                              :style="{ width: (shelfProgress(it) || 0) + '%' }"
                            ></div>
                            <div class="bar-label">
                              保质期：剩余 {{ shelfRemainDaysOf(it) }} 天 ·
                              {{ shelfProgress(it) }}%
                            </div>
                          </div>
                          <div v-else class="bar">
                            <div class="bar-label">无有效期信息</div>
                          </div>
                        </template>
                        <span
                          class="delete-pill"
                          title="删除"
                          @click.stop.prevent="onDeleteRecord(it.id)"
                        >
                          <CloseIcon />
                        </span>
                        <span
                          v-if="!(it as any).usedUpDate"
                          class="used-pill"
                          title="一键使用完"
                          @click.stop.prevent="onMarkUsedUp(it.id)"
                        >
                          毕
                        </span>
                      </button>
                    </div>

                    <!-- 赠品子行（显示赠标；点击进入主品详情；不显示删除） -->
                    <div
                      v-for="(g, gi) in (it as any).gifts || []"
                      :key="it.id + '-gift-' + gi"
                      class="record-item gift-sub"
                    >
                      <div class="record-thumb">
                        <span class="gift-badge" title="赠品">赠</span>
                        <ThumbImage
                          :image-id="g.imageId"
                          :size="64"
                          :clickable="true"
                        />
                      </div>
                      <button
                        class="progress-btn"
                        @click="router.push({ path: `/detail/${it.id}` , query: { from: 'gift' } })"
                        title="查看主品详情"
                      >
                        <div v-if="isUsedUp(it)" class="bar usedup">
                          <div class="bar-label">已使用完</div>
                        </div>
                        <template v-else>
                        <div
                          v-if="usePeriodProgress(g) !== null"
                          :class="[
                            'bar',
                            pctClassWithRemain(
                              usePeriodProgress(g),
                              useRemainDays(g)
                            ),
                          ]"
                        >
                          <div
                            class="bar-inner"
                            :class="
                              pctClassWithRemain(usePeriodProgress(g), useRemainDays(g))
                            "
                            :style="{
                              width: (usePeriodProgress(g) || 0) + '%',
                            }"
                          ></div>
                          <div class="bar-label">
                            使用有效期：剩余 {{ useRemainDays(g) }} 天 ·
                            {{ usePeriodProgress(g) }}%
                          </div>
                        </div>
                        <div
                          v-else-if="shelfProgressForGift(it, g) !== null"
                          :class="[
                            'bar',
                            pctClassWithRemain(shelfProgressForGift(it, g), remainDaysTo(g?.expiryDate))
                            ,
                          ]"
                        >
                          <div
                            class="bar-inner"
                            :class="
                              pctClassWithRemain(shelfProgressForGift(it, g), remainDaysTo(g?.expiryDate))
                            "
                            :style="{ width: (shelfProgressForGift(it, g) || 0) + '%' }"
                          ></div>
                          <div class="bar-label">
                            保质期：剩余 {{ remainDaysTo(g?.expiryDate) }} 天 ·
                            {{ shelfProgressForGift(it, g) }}%
                          </div>
                        </div>
                        <div v-else class="bar">
                          <div class="bar-label">无有效期信息</div>
                        </div>
                        </template>
                        <span
                          v-if="!(g as any).usedUpDate"
                          class="used-gift-pill"
                          title="一键使用完该赠品"
                          @click.stop.prevent="onMarkGiftUsedUp(it.id, gi)"
                        >
                          毕
                        </span>
                      </button>
                    </div>
                  </div>
                </template>
              </div>
            </td>
          </tr>
        </template>
        <tr v-if="groupedByName.length === 0">
          <td colspan="8" style="text-align: center; color: #888">
            暂无数据，点击右上角“录入”添加
          </td>
        </tr>
        <tr v-else>
          <td colspan="8" style="text-align:right; font-weight:700; background:#f9fafb;">
            全部库存总价：<span class="number-type">{{ inventoryTotalPrice }}</span>
          </td>
        </tr>
      </tbody>
    </table>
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
.toolbar .toolbar-actions {
  display: inline-flex;
  gap: 8px;
  align-items: center;
}
.filters {
  margin-bottom: 12px;
}
.filters .row {
  display: grid;
  grid-template-columns: min-content 1fr;
  gap: 8px;
  align-items: center;
  padding: 6px 0;

  label {
    white-space: nowrap;
    margin-right: 14px;
  }
}
.filters .inline {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.filters input[type="text"],
.filters input[type="date"],
.filters input[type="number"] {
  padding: 6px 8px;
}
.filters .sep {
  color: #9ca3af;
}
.filters .ck {
  color: #374151;
}
.subtable {
  width: 100%;
  border-collapse: collapse;
  margin-top: 8px;
}
.subtable .subgroup-header td {
  background: #f3f4f6;
  color: #374151;
  font-weight: 700;
  padding: 6px 8px;
}
.record-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 8px;
}
.subgroup-header-row {
  background: #f3f4f6;
  color: #374151;
  font-weight: 700;
  padding: 6px 8px;
  border-radius: 6px;
}
.bar-text {
  margin-left: 12px;
  + .bar-text {
    margin-left: 12px;
  }
}
.record-item {
  display: grid;
  grid-template-columns: 72px 1fr auto;
  gap: 8px;
  align-items: center;
  padding: 4px 0;
}
.record-thumb {
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
}
.gift-badge {
  position: absolute;
  left: -6px;
  top: -6px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--rv-primary);
  color: var(--rv-text-inverse);
  font-size: 12px;
  line-height: 18px;
  text-align: center;
  box-shadow: 0 1px 2px rgba(0,0,0,0.2);
  z-index: 2; /* 确保在缩略图之上 */
  pointer-events: none; /* 不遮挡点击预览 */
}
.progress-btn {
  background: transparent;
  border: none;
  padding: 0;
  text-align: left;
  cursor: pointer;
  width: 100%;
}
.progress-btn {
  position: relative;
}
.delete-pill {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--rv-warning);
  color: var(--rv-text-inverse);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.2s ease;
}
.used-pill {
  position: absolute;
  right: 38px;
  top: 50%;
  transform: translateY(-50%);
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--rv-primary);
  color: var(--rv-text-inverse);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.2s ease;
  font-weight: 700;
}
.progress-btn:hover .delete-pill {
  opacity: 1;
}
.progress-btn:hover .used-pill {
  opacity: 1;
}
.used-gift-pill {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--rv-primary);
  color: var(--rv-text-inverse);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.2s ease;
  font-weight: 700;
}
.progress-btn:hover .used-gift-pill { opacity: 1; }
.subtable .img-cell {
  width: 30px;
}
.subtable th.ops,
.subtable td.ops {
  width: 120px; /* 固定较窄宽度，避免挤占进度条 */
  white-space: nowrap;
}
/* progress bar container */
.bar {
  position: relative;
  height: 48px; /* 调高进度条高度 */
  background: var(--rv-bg-light-gray);
  border-radius: 24px;
  overflow: hidden;
}
.bar-inner {
  height: 100%;
  transition: width 0.3s ease;
}
.bar-inner.green {
  background: var(--rv-success-hover);
}
.bar-inner.yellow {
  background: var(--rv-note);
}
.bar-inner.red {
  background: var(--rv-warning);
}
.bar-inner.gray {
  background: var(--rv-line);
}
.bar-label {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  text-align: center;
  font-size: 12px;
  color: var(--rv-text-content);
  pointer-events: none;
  white-space: nowrap; /* 不换行 */
  text-overflow: ellipsis;
  overflow: hidden;
}
.bar.usedup {
  background: var(--rv-line);
}
.bar.usedup .bar-label {
  color: var(--rv-text-inverse2);
}
.table {
  width: 100%;
  border-collapse: collapse;
}
.table th,
.table td {
  border: 1px solid #ddd;
  padding: 8px;
}
.table th {
  background: #f9fafb;
  text-align: left;
}
.link {
  color: var(--rv-primary);
  cursor: pointer;
}
.rv-button + .rv-button {
  margin-left: 6px;
}
.text-type {
  font-weight: 700;
}
.number-type {
  font-weight: 700;
}

/* grouped row highlight */
tr.row-green {
  background: var(--rv-bg-light-gray);
  border-left: 4px solid var(--rv-success);
}
tr.row-yellow {
  background: var(--rv-bg-light-gray);
  border-left: 4px solid var(--rv-note);
}
tr.row-red {
  background: var(--rv-bg-light-gray);
  border-left: 4px solid var(--rv-warning);
}
tr.row-gray {
  background: var(--rv-bg-light-gray);
  border-left: 4px solid var(--rv-line);
}
.text-type {
  font-weight: 700;
}

/* 仅当 >90%（红色）时，文字改为白色以增强对比度 */
.bar.red .bar-label {
  color: var(--rv-text-inverse);
}

/* 标签样式与 DetailPage 保持一致 */
.tag-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background-color: var(--rv-success);
  color: var(--rv-text-inverse);
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 12px;
  margin-right: 6px;
  margin-bottom: 4px;
}
</style>
