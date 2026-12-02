<script setup lang="ts">
import type { TimeOffPolicy } from '#/api/fdmhrm/attendance';

import { onMounted, reactive, ref } from 'vue';

import {
  Alert,
  Button,
  Checkbox,
  Form,
  FormItem,
  Input,
  InputNumber,
  message,
  Space,
} from 'ant-design-vue';

import { getTimeOffPolicies, saveTimeOffPolicy } from '#/api/fdmhrm/attendance';

import { clockText } from './format';
import TimeOffQuotaPolicy from './TimeOffQuotaPolicy.vue';
const props = defineProps<{ periodId: number }>();
const busy = ref(false);
const canSet = ref(false);
const errorMessage = ref('');
const versions = ref<TimeOffPolicy[]>([]);
const form = reactive({
  effectiveDay: '',
  enabled: true,
  factor: undefined as number | undefined,
  approvalRef: '',
});
async function load() {
  const r = await getTimeOffPolicies(props.periodId);
  versions.value = r.versions;
  canSet.value = r.canSet;
}
async function run(save: boolean) {
  if (busy.value) return;
  busy.value = true;
  errorMessage.value = '';
  try {
    if (save) {
      await saveTimeOffPolicy({
        periodId: props.periodId,
        ...form,
        factor: form.enabled ? form.factor : 0,
      });
      message.success('政策版本已登记');
    }
    await load();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '办理失败';
  } finally {
    busy.value = false;
  }
}
onMounted(() => void run(false));
</script>
<template>
  <Alert v-if="errorMessage" type="error" :message="errorMessage" />
  <p v-if="!versions.length">尚未设置换休政策，已批调休沿用人工凭证流程。</p>
  <p v-for="v in versions" :key="v.id">
    {{ clockText(v.effective_day, true) }} 起 ·
    {{ v.enabled ? `启用，折算系数 ${v.factor}` : '停用' }} ·
    {{ v.approval_ref }}
  </p>
  <Form v-if="canSet" layout="vertical">
    <Space wrap>
      <FormItem label="新版本生效日">
        <Input v-model:value="form.effectiveDay" type="date" />
</FormItem><Checkbox v-model:checked="form.enabled">启用换休</Checkbox><FormItem v-if="form.enabled" label="每分钟加班折合调休分钟">
        <InputNumber
          v-model:value="form.factor"
          :precision="4"
          :min="0.0001"
          :max="10"
        />
      </FormItem>
    </Space>
    <FormItem label="批准的公司制度或审批凭证">
      <Input v-model:value="form.approvalRef" :maxlength="160" />
</FormItem><Button type="primary" :loading="busy" @click="run(true)">
      登记新政策版本
    </Button>
  </Form>
  <TimeOffQuotaPolicy :period-id="periodId" />
</template>
