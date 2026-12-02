<script setup lang="ts">
import type { Match } from '#/api/fdmhrm/preference';

import { ref, watch } from 'vue';

import { Button } from 'ant-design-vue';

import { getPreferenceCourses, labels } from '#/api/fdmhrm/preference';
const props = defineProps<{ postId: number }>();
const emit = defineEmits<{ choose: [id: number] }>();
const busy = ref(false);
const msg = ref('');
const rows = ref<Match[]>();
let epoch = 0;
watch(
  () => props.postId,
  () => {
    epoch++;
    rows.value = undefined;
    msg.value = '';
    busy.value = false;
  },
);
async function read(selected?: Match) {
  const v = ++epoch;
  busy.value = true;
  msg.value = '';
  try {
    const r = await getPreferenceCourses(props.postId);
    if (v !== epoch) return;
    rows.value = r;
    if (selected) {
      if (
        r.some(
          (c) =>
            c.courseId === selected.courseId &&
            c.sourceId === selected.sourceId &&
            c.revision === selected.revision &&
            c.courseVersion === selected.courseVersion,
        )
      )
        emit('choose', selected.courseId);
      else msg.value = '解释、用途或课程已有变化，请重新选择。';
    }
  } catch {
    if (v === epoch) {
      rows.value = undefined;
      msg.value = '选课依据暂不可用，可手动选择已发布课程。';
    }
  } finally {
    if (v === epoch) busy.value = false;
  }
}
</script>
<template>
  <section class="mb-3">
    <Button :loading="busy" @click="read()">按我已确认的学习方式选课</Button>
    <p v-if="msg">{{ msg }}</p>
    <p v-if="rows && !rows.length">
      当前没有已获本人同意且符合该岗位教学方式的课程。
    </p>
    <div v-for="c in rows" :key="c.courseId">
      <strong>{{ c.title }}</strong> · {{ c.skill }} · {{ c.minutes }} 分钟
      <p>
        实际教学方式匹配 {{ c.methods.map((m) => labels[m]).join('、') }} ·
        本人解释 #{{ c.sourceId }} V{{ c.revision }} · 课程 #{{
          c.courseId
        }}
        方式 V{{ c.courseVersion }}
      </p>
      <Button :disabled="busy" @click="read(c)">加入计划选课</Button>
    </div>
  </section>
</template>
