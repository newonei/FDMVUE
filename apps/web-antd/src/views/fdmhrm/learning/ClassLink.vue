<script setup lang="ts">
import type { DeliveryLinkKind, View } from '#/api/fdmhrm/learning';

import { onBeforeUnmount, ref, watch } from 'vue';

import { Alert, Button, FormItem, Input, Space } from 'ant-design-vue';

import { openClassLink, revokeClassLink } from '#/api/fdmhrm/learning';
const props = defineProps<{
  id: number;
  kind: DeliveryLinkKind;
  manage?: boolean;
  view: View;
}>();
const emit = defineEmits<{ changed: [] }>();
const basis = ref('');
const busy = ref(false);
const editing = ref(false);
const loadError = ref('');
let generation = 0;
function clear() {
  generation++;
  busy.value = false;
  editing.value = false;
  basis.value = '';
  loadError.value = '';
}
watch(() => [props.id, props.view, props.kind, props.manage], clear);
onBeforeUnmount(clear);
async function open() {
  if (busy.value) return;
  const g = generation;
  busy.value = true;
  loadError.value = '';
  try {
    const r = await openClassLink(props.view, props.id);
    if (g !== generation) return;
    const url = new URL(r.url);
    if (url.protocol !== 'https:' || url.username || url.password)
      throw new Error('本场地址无效，请联系培训经办核对');
    // Navigate only after rechecking permission; do not retain the address in the component.
    const a = document.createElement('a');
    a.href = url.href;
    a.target = '_self';
    a.rel = 'noreferrer noopener';
    a.referrerPolicy = 'no-referrer';
    a.click();
  } catch (error) {
    if (g === generation)
      loadError.value =
        error instanceof Error ? error.message : '本场线上入口无法打开';
  } finally {
    if (g === generation) busy.value = false;
  }
}
async function revoke() {
  if (!basis.value.trim()) {
    loadError.value = '请填写停用依据';
    return;
  }
  if (busy.value) return;
  const g = generation;
  busy.value = true;
  loadError.value = '';
  try {
    await revokeClassLink(props.id, basis.value.trim());
    if (g === generation) {
      editing.value = false;
      emit('changed');
    }
  } catch (error) {
    if (g === generation)
      loadError.value =
        error instanceof Error ? error.message : '线上入口停用失败';
  } finally {
    if (g === generation) busy.value = false;
  }
}
</script>
<template>
  <section>
    <Space>
      <Button :loading="busy" @click="open">
        {{ kind === 'LIVE' ? '进入本场直播' : '打开外部课程' }}
      </Button>
      <Button
        v-if="manage && view === 'admin' && !editing"
        @click="editing = true"
      >
        停用本场线上入口
      </Button>
    </Space>
    <Alert v-if="loadError" :message="loadError" type="error" />
    <template v-if="manage && view === 'admin' && editing">
      <FormItem label="停用依据">
        <Input v-model:value="basis" :maxlength="160" />
      </FormItem>
      <p>确认后，该场次的学员、讲师和导师将无法再从工作台取得此地址。</p>
      <Space>
        <Button :loading="busy" @click="revoke">确认停用入口</Button><Button @click="editing = false">返回</Button>
      </Space>
    </template>
  </section>
</template>
