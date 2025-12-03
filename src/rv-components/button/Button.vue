<template>
  <button class="rv-button" :class="extendsClass" :disabled="props.disabled">
    <slot></slot>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue';

type ArrayUnion<T extends (readonly any[]) | any[]> = T[number];
const RadiusInnerTypes = ['round', 'square', 'normal'] as const;
type RadiusInnerTypeUnion = ArrayUnion<typeof RadiusInnerTypes>;

const BtnType = ['primary', 'success', 'warning'] as const;
type BtnTypeUnion = ArrayUnion<typeof BtnType>;
type Props = {
  disabled?: boolean;
  radius?: RadiusInnerTypeUnion | undefined;
  type?: BtnTypeUnion | undefined;
};

const props = withDefaults(defineProps<Props>(), {
  disabled: false,
  radius: void 0,
  type: void 0,
});

const extendsClass = computed(() => {
  const result: string[] = [];
  if (props.disabled) {
    result.push('is-disabled');
  }
  if (RadiusInnerTypes.includes(props.radius as RadiusInnerTypeUnion)) {
    result.push(`is-${props.radius}`);
  }
  if (BtnType.includes(props.type as BtnTypeUnion)) {
    result.push(`rv-button--${props.type}`);
  }
  return result;
})
</script>