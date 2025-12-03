<template>
  <div class="tag-autocomplete" @click="focusInput">
    <div class="tags">
      <span v-for="(t, i) in internal" :key="t + '-' + i" class="tag">
        <span>{{ t }}</span>
        <div class="remove" title="移除" @click.stop="remove(i)">
          <CloseIcon />
        </div>
      </span>
      <input
        ref="inp"
        v-model="query"
        :placeholder="placeholder"
        @keydown.enter.prevent="tryAdd()"
        @keydown.tab.prevent="tryAdd()"
        @keydown="onKeydown"
        @keydown.backspace="onBackspace"
        @focus="onFocus"
        @blur="onBlur"
      />
    </div>
    <ul v-if="showDropdown" class="dropdown">
      <li
        v-for="(opt, i) in filtered"
        :key="opt + '-' + i"
        :class="{ active: i === activeIndex }"
        @mousemove="activeIndex = i"
        @mousedown.prevent="add(opt)"
      >
        {{ opt }}
      </li>
      <li v-if="filtered.length === 0" class="empty">无匹配</li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import CloseIcon from "./CloseIcon.vue";

const props = defineProps<{
  modelValue?: string[];
  suggestions?: string[];
  placeholder?: string;
  max?: number;
}>();
const emit = defineEmits<{ (e: "update:modelValue", v: string[]): void }>();

const internal = ref<string[]>(props.modelValue ? [...props.modelValue] : []);
const query = ref("");
const inp = ref<HTMLInputElement | null>(null);
const focused = ref(false);
const activeIndex = ref(-1);

watch(
  () => props.modelValue,
  (v) => {
    internal.value = v ? [...v] : [];
  }
);

const norm = (s: string) => s.trim();
const exists = (s: string) =>
  internal.value.some((t) => t.toLowerCase() === s.toLowerCase());

function focusInput() {
  inp.value?.focus();
}

function update() {
  emit("update:modelValue", [...internal.value]);
}

function add(s?: string) {
  const v = norm(s ?? query.value);
  if (!v) return;
  if (props.max && internal.value.length >= props.max) return;
  if (exists(v)) {
    query.value = "";
    return;
  }
  internal.value.push(v);
  query.value = "";
  update();
}

function tryAdd() {
  if (showDropdown.value && activeIndex.value >= 0 && activeIndex.value < filtered.value.length) {
    add(filtered.value[activeIndex.value]);
  } else {
    add();
  }
}

function remove(i: number) {
  internal.value.splice(i, 1);
  update();
}

function onBackspace(e: KeyboardEvent) {
  if (!query.value && internal.value.length > 0) {
    internal.value.pop();
    update();
    e.preventDefault();
  }
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === ",") {
    e.preventDefault();
    tryAdd();
    return;
  }
  if (e.key === "ArrowDown") {
    if (!focused.value) focused.value = true;
    if (filtered.value.length > 0) {
      e.preventDefault();
      const next = activeIndex.value + 1;
      activeIndex.value = next >= filtered.value.length ? 0 : next;
    }
    return;
  }
  if (e.key === "ArrowUp") {
    if (!focused.value) focused.value = true;
    if (filtered.value.length > 0) {
      e.preventDefault();
      const prev = activeIndex.value - 1;
      activeIndex.value = prev < 0 ? filtered.value.length - 1 : prev;
    }
    return;
  }
  if (e.key === "Enter") {
    // 已由 @keydown.enter.prevent 触发 tryAdd，这里避免二次处理
    return;
  }
}

const filtered = computed(() => {
  const pool = (props.suggestions || []).filter(Boolean);
  const q = norm(query.value);
  let arr = pool.filter((s) => !exists(s));
  if (q) arr = arr.filter((s) => s.toLowerCase().includes(q.toLowerCase()));
  // 去重
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of arr) {
    const k = s.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      out.push(s);
    }
  }
  return out;
});

function onFocus() {
  focused.value = true;
}

function onBlur() {
  // 略作延迟，确保点击下拉项时不会被过早隐藏
  setTimeout(() => {
    focused.value = false;
  }, 0);
}

const showDropdown = computed(() => focused.value && filtered.value.length > 0);

// 当查询变化或建议列表变化时，重置或纠正选中索引
watch([query, filtered], () => {
  if (!focused.value) { activeIndex.value = -1; return; }
  if (filtered.value.length === 0) { activeIndex.value = -1; return; }
  // 若原索引越界，重置到 0；若还未选择，默认选择第一个
  if (activeIndex.value < 0 || activeIndex.value >= filtered.value.length) {
    activeIndex.value = 0;
  }
});
</script>

<style scoped>
.tag-autocomplete {
  position: relative;
}
.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-height: 24px;
}
.tags input {
  flex: 1 1 120px;
  min-width: 120px;
}
.tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background-color: var(--rv-success);
  color: var(--rv-text-inverse);
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 12px;
}
.tag .remove {
  display: flex;
  border: none;
  background: transparent;
  cursor: pointer;
  color: var(--rv-text-inverse);
}
.dropdown {
  position: absolute;
  left: 0;
  right: 0;
  top: 24px;
  background: #fff;
  border: 1px solid var(--rv-line);
  border-radius: 6px;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.12);
  max-height: 220px;
  overflow: auto;
  z-index: 30;
  padding: 2px 0;
}
.dropdown li {
  list-style: none;
  padding: 6px 10px;
  cursor: pointer;
  transition: all ease 0.3s;
}
.dropdown li:hover {
  background-color: var(--rv-primary-hover);
  color: var(--rv-text-inverse);
}
.dropdown li.active {
  background-color: var(--rv-primary);
  color: var(--rv-text-inverse);
}
.dropdown .empty {
  color: #9ca3af;
  cursor: default;
}
</style>
