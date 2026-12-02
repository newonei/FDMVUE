<script setup lang="ts">
import type { DevelopmentIntent } from '#/api/fdmhrm/growth';

import { computed } from 'vue';

import { Button } from 'ant-design-vue';

const props = defineProps<{
  fixedPost?: boolean;
  intent?: DevelopmentIntent | null;
  posts: { label: string; value: number }[];
  resource: '导师与轮岗' | '岗位观察' | '课程';
}>();
const emit = defineEmits<{ interest: [text: string]; post: [id: number] }>();
const target = computed(() =>
  props.posts.find((p) => p.value === props.intent?.targetPostId),
);
</script>
<template>
  <section
    v-if="
      intent &&
      (intent.hasTarget || intent.interest || intent.minutesPerWeek != null)
    "
    class="mb-3 rounded border px-3 py-2"
    aria-label="个人发展意向"
  >
    <strong>我的发展意向</strong>
    <p v-if="target">
      意向岗位 · {{ target.label }}
      <Button
        v-if="!fixedPost"
        size="small"
        type="link"
        @click="emit('post', target.value)"
      >
        使用这个岗位
      </Button>
    </p>
    <p v-else-if="intent.hasTarget">
      已保存的意向岗位暂无可选的{{ resource }}资源。
    </p>
    <p v-if="intent.interest">
      {{ intent.interest }}
      <Button
        size="small"
        type="link"
        @click="emit('interest', intent.interest)"
      >
        带入本次学习兴趣
      </Button>
    </p>
    <p v-if="intent.minutesPerWeek != null">
      每周可投入 {{ intent.minutesPerWeek }} 分钟
    </p>
  </section>
</template>
<style scoped>
p {
  margin: 4px 0 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
</style>
