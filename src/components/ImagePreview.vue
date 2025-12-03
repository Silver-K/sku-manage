<template>
  <div class="img-preview" :class="{ clickable }" @click="onOpen">
    <img
      v-if="src"
      :src="src"
      :alt="alt"
      :class="thumbClass"
      :style="thumbStyle"
    />
    <slot v-else />
  </div>

  <div v-if="visible" class="overlay" @click.self="onClose">
    <div class="dialog">
      <div class="close" @click="onClose" aria-label="关闭预览">
        <CloseIcon />
      </div>
      <img
        v-if="src"
        :src="src"
        :alt="alt"
        class="full"
        :style="{ transform: `rotate(${rotation}deg)` }"
      />

      <div class="toolbar">
        <button class="ctrl-btn" @click.stop="rotateLeft" title="左旋转 90°">⟲ 左转</button>
        <button class="ctrl-btn" @click.stop="rotateRight" title="右旋转 90°">右转 ⟳</button>
        <button class="ctrl-btn" @click.stop="resetRotate" title="重置方向">重置</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watchEffect } from "vue";
import CloseIcon from "./CloseIcon.vue";
import { getImageRotation, setImageRotation } from "../store/image";

const props = defineProps<{
  src?: string;
  imageId?: string; // 用于持久化旋转
  alt?: string;
  clickable?: boolean;
  thumbClass?: string | string[] | Record<string, boolean>;
}>();

const visible = ref(false);
const rotation = ref(0); // 单位：度

// 初始化/监听 imageId 的旋转值
watchEffect(async () => {
  if (!props.imageId) return;
  const rot = await getImageRotation(props.imageId);
  rotation.value = (rot ?? 0) % 360;
});

function onOpen() {
  if (!props.clickable) return;
  if (!props.src) return;
  visible.value = true;
}

function onClose() {
  visible.value = false;
}

function rotateLeft() {
  rotation.value = (rotation.value - 90) % 360;
  if (props.imageId) void setImageRotation(props.imageId, rotation.value);
}

function rotateRight() {
  rotation.value = (rotation.value + 90) % 360;
  if (props.imageId) void setImageRotation(props.imageId, rotation.value);
}

function resetRotate() {
  rotation.value = 0;
  if (props.imageId) void setImageRotation(props.imageId, rotation.value);
}

const thumbStyle = computed(() => ({ transform: `rotate(${rotation.value}deg)` }));
</script>

<style lang="scss" scoped>
.img-preview {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.img-preview.clickable {
  cursor: zoom-in;
}

.overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
}
.dialog {
  position: relative;
  background: transparent;
  padding: 12px;
  border-radius: 10px;
  max-width: 90vw;
  max-height: 90vh;
}
.full {
  max-width: 86vw;
  max-height: 80vh;
  display: block;
  margin: 0 auto;
  transition: transform 0.2s ease;
  will-change: transform;
  transform-origin: center center;
}
.close {
  position: absolute;
  right: 32px;
  top: 32px;
  display: flex;
  justify-content: center;
  align-items: center;
  border: 2px solid rgba(0, 0, 0, 0.6);
  border-radius: 50%;
  background: transparent;
  color: rgba(0, 0, 0, 0.5);
  font-size: 32px;
  padding: 4px;
  cursor: pointer;
  transition: all ease 0.3s;

  &:hover {
    color: rgba(255, 255, 255, 0.8);
    background-color: rgba(0, 0, 0, 0.8);
  }
}

.toolbar {
  position: absolute;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  display: inline-flex;
  gap: 8px;
  background: rgba(0, 0, 0, 0.5);
  padding: 8px 12px;
  border-radius: 999px;
}

.ctrl-btn {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.35);
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
  padding: 6px 12px;
  border-radius: 999px;
  cursor: pointer;
  font-size: 14px;
  transition: background 0.2s ease, border-color 0.2s ease;

  &:hover {
    background: rgba(255, 255, 255, 0.2);
    border-color: rgba(255, 255, 255, 0.6);
  }
}
</style>
