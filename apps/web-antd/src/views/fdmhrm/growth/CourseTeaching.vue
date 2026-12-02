<script setup lang="ts">
import type { Method } from '#/api/fdmhrm/preference';

import { ref } from 'vue';

import { Button, Modal, Select } from 'ant-design-vue';

import { getTeaching, options, setTeaching } from '#/api/fdmhrm/preference';
const props = defineProps<{ courseId: number }>();
const busy = ref(false);
const error = ref('');
const methods = ref<Method[]>([]);
const open = ref(false);
const revision = ref<number>();
async function begin() {
  busy.value = true;
  open.value = true;
  error.value = '';
  revision.value = undefined;
  methods.value = [];
  try {
    const r = await getTeaching(props.courseId);
    revision.value = r.revision;
    methods.value = r.methods;
  } catch {
    error.value = '课程方式暂时无法读取。';
  } finally {
    busy.value = false;
  }
}
async function save() {
  if (revision.value === null || revision.value === undefined || busy.value)
    return;
  busy.value = true;
  try {
    await setTeaching(props.courseId, revision.value, methods.value);
    open.value = false;
  } catch {
    error.value = '课程方式未保存，请重新打开核对版本。';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Button type="link" @click="begin">教学方式</Button><Modal
    :open="open"
    title="课程实际采用的教学方式"
    :confirm-loading="busy"
    @ok="save"
    @cancel="open = false"
  >
    <p>按课程实际安排选择；清空后停止按学习方式推荐本课。</p>
    <Select
      v-model:value="methods"
      mode="multiple"
      class="w-full"
      :options="options"
    />
    <p v-if="error">{{ error }}</p>
  </Modal>
</template>
