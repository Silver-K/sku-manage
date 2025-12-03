<script setup lang="ts">
import { onMounted, ref, computed } from "vue";
import { ensureItemsLoaded } from "../store/items";
import ThumbImage from "../components/ThumbImage.vue";
import type { Item } from "../types/item";

const items = ref<Item[]>([]);
const q = ref("");
const createdFrom = ref("");
const createdTo = ref("");
const updatedFrom = ref("");
const updatedTo = ref("");

onMounted(async () => {
  items.value = await ensureItemsLoaded();
});

const filtered = computed(() => {
  const keyword = q.value.trim().toLowerCase();
  return items.value.filter((it) => {
    // date filters
    const createdKey = (it.createdAt || "").slice(0, 10);
    const updatedKey = (it.updatedAt || "").slice(0, 10);
    if (createdFrom.value && createdKey && createdKey < createdFrom.value)
      return false;
    if (createdTo.value && createdKey && createdKey > createdTo.value)
      return false;
    if (updatedFrom.value && updatedKey && updatedKey < updatedFrom.value)
      return false;
    if (updatedTo.value && updatedKey && updatedKey > updatedTo.value)
      return false;
    const fields: Array<string | number | undefined | null> = [
      it.name,
      it.kind,
      it.price,
      it.totalPortions,
      it.portionUnit,
      it.expiryDate,
      it.firstUseDate,
      it.usedUpDate,
      it.openValidDays,
      it.openExpiryDate,
      it.createdAt,
      it.updatedAt,
      it.remark,
      ...(it.tags || []),
    ];
    if (!keyword) return true;
    return fields.some((v) =>
      String(v ?? "")
        .toLowerCase()
        .includes(keyword)
    );
  });
});

const totalCount = computed(() => filtered.value.length);
const totalPrice = computed(() => {
  const sum = filtered.value.reduce((s, it) => s + (Number(it.price) || 0), 0);
  return sum.toFixed(2);
});

function fmt(v: any) {
  if (v === undefined || v === null || v === "") return "-";
  return String(v);
}
</script>

<template>
  <div class="page">
    <div class="stats">
      <span
        class="statics"
        >总数：<b>{{ totalCount }}</b></span
      >
      <span
        class="statics"
        >总价：<b>{{ totalPrice }}</b></span
      >
    </div>
    <div class="toolbar">
      <div class="toolbar-actions">
        <input v-model="q" placeholder="关键字搜索（名称/标签/备注等）" />
        <div class="date-range">
          <label>录入日期</label>
          <input type="date" v-model="createdFrom" />
          <span class="sep">~</span>
          <input type="date" v-model="createdTo" />
        </div>
        <div class="date-range">
          <label>更新日期</label>
          <input type="date" v-model="updatedFrom" />
          <span class="sep">~</span>
          <input type="date" v-model="updatedTo" />
        </div>
      </div>
    </div>

    <div class="scroll-y card">
      <div class="scroll-x">
        <table class="table all-items">
          <thead>
            <tr>
              <th>图片</th>
              <th>名称</th>
              <th>类型</th>
              <th>到手价</th>
              <th>份量</th>
              <th>单位</th>
              <th>保质期</th>
              <th>第一次使用</th>
              <th>使用完日期</th>
              <th>使用有效期(天)</th>
              <th>使用有效期截止</th>
              <th>录入时间</th>
              <th>更新时间</th>
              <th>标签</th>
              <th>备注</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="it in filtered" :key="it.id">
              <td>
                <ThumbImage
                  :image-id="it.imageId"
                  :size="48"
                  :clickable="true"
                />
              </td>
              <td class="bold">{{ it.name }}</td>
              <td>{{ it.kind || "-" }}</td>
              <td>{{ it.price }}</td>
              <td>{{ it.totalPortions ?? "-" }}</td>
              <td>{{ it.portionUnit || "-" }}</td>
              <td>{{ fmt(it.expiryDate) }}</td>
              <td>{{ fmt(it.firstUseDate) }}</td>
              <td>{{ fmt(it.usedUpDate) }}</td>
              <td>{{ it.openValidDays ?? "-" }}</td>
              <td>{{ fmt(it.openExpiryDate) }}</td>
              <td>{{ it.createdAt }}</td>
              <td>{{ fmt(it.updatedAt) }}</td>
              <td>
                <template v-if="it.tags && it.tags.length">
                  <span
                    v-for="(t, i) in it.tags"
                    :key="t + '-' + i"
                    class="chip tag-chip"
                    >{{ t }}</span
                  >
                </template>
                <span v-else>-</span>
              </td>
              <td style="white-space: pre-wrap">{{ it.remark || "-" }}</td>
            </tr>
            <tr v-if="filtered.length === 0">
              <td :colspan="15" style="text-align: center; color: #888">
                暂无数据
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.page {
  padding: 16px;
  height: 100%;
  display: flex;
  flex-direction: column;
}
.stats {
  margin-bottom: 12px;
}
.statics {
  + .statics {
    margin-left: 18px;
  }
}
.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
  flex: 0 0 auto;
}
.toolbar-actions {
  display: inline-flex;
  gap: 8px;
  align-items: center;
}
.date-range {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.date-range label {
  color: var(--rv-text-title);
  white-space: nowrap;
}
.sep {
  color: #9ca3af;
}
/* 垂直滚动容器，占据表格区域 */
.scroll-y {
  flex: 1 1 auto;
  overflow-y: auto;
  overflow-x: hidden;
}
/* 水平滚动容器，仅包裹表格，使横向滚动条紧贴表格底部 */
.scroll-x {
  overflow-x: auto;
  overflow-y: visible;
}
.table {
  border-collapse: collapse;
  min-width: 1200px;
  width: 100%;
}
.table th,
.table td {
  border: 1px solid #ddd;
  padding: 8px;
  white-space: nowrap;
}
.table th {
  background: #f9fafb;
  text-align: left;
}
.bold {
  font-weight: 700;
}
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
