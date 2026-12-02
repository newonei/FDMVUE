<script setup lang="ts">
import type {
  ProbationLaunchOptions,
  ProbationLaunchResult,
} from '#/api/fdmhrm/probation-launch';

import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { useAccess } from '@vben/access';

import {
  Alert,
  Button,
  Checkbox,
  FormItem,
  Select,
  Space,
} from 'ant-design-vue';

import {
  getProbationLaunchOptions,
  launchProbationAssessment,
} from '#/api/fdmhrm/probation-launch';

const props = defineProps<{ caseId: number }>();
const emit = defineEmits<{ launched: [] }>();
const { hasAccessByCodes } = useAccess();
const router = useRouter();
const allowed = computed(
  () =>
    hasAccessByCodes(['fdmhrm:lifecycle:query']) &&
    hasAccessByCodes(['fdmhrm:lifecycle:manage']) &&
    [
      'fdmperformance:assessment:launch',
      'fdmperformance:assessment:read-managed',
      'fdmperformance:hr',
    ].some((code) => hasAccessByCodes([code])),
);
const options = ref<ProbationLaunchOptions>();
const selected = ref<number>();
const chosen = computed(() =>
  options.value?.templates.find((t) => t.templateId === selected.value),
);
const checked = ref(false);
const busy = ref(false);
const loadError = ref('');
const result = ref<ProbationLaunchResult>();
const detailsRoute = 'FdmPerformanceInstanceDetail';
const canOpen = computed(
  () =>
    hasAccessByCodes(['fdmperformance:assessment:query']) &&
    router.hasRoute(detailsRoute),
);
const reasons = {
  AVAILABLE: '',
  CASE_CLOSED: '该试用单已结束。',
  NO_VERIFIED_ACCOUNT: '请先核实该员工绑定的系统账号。',
  NO_VERIFIED_PERIOD: '当前没有能核实员工主岗并归入这份试用单的考核期间。',
  NO_MATCHING_TEMPLATE:
    '该期间暂无可用于此人、此岗位的试用考评表，请核对启用状态、适用岗位、人员及评分人配置。',
};
let version = 0;
function clear() {
  ++version;
  options.value = undefined;
  selected.value = undefined;
  checked.value = false;
  result.value = undefined;
  loadError.value = '';
  busy.value = false;
}
watch([() => props.caseId, allowed], clear, { flush: 'sync' });
watch(
  selected,
  () => {
    checked.value = false;
  },
  { flush: 'sync' },
);
onBeforeUnmount(clear);
async function load(periodKey?: string) {
  if (!allowed.value || busy.value) return;
  clear();
  const caseId = props.caseId;
  const request = version;
  busy.value = true;
  try {
    const data = await getProbationLaunchOptions(caseId, periodKey);
    if (version !== request) return;
    if (
      data.caseId !== caseId ||
      (periodKey && data.periodKey !== periodKey && data.status === 'AVAILABLE')
    )
      throw new Error('试用单或考核期间已变化，请重新读取');
    options.value = data;
  } catch (error) {
    if (version === request)
      loadError.value =
        error instanceof Error ? error.message : '试用考评表读取失败';
  } finally {
    if (version === request) busy.value = false;
  }
}
async function confirm() {
  const item = chosen.value;
  const periodKey = options.value?.periodKey;
  if (
    !allowed.value ||
    busy.value ||
    !checked.value ||
    !item ||
    !periodKey ||
    options.value?.status !== 'AVAILABLE'
  )
    return;
  const request = ++version;
  busy.value = true;
  loadError.value = '';
  try {
    const data = await launchProbationAssessment({
      caseId: props.caseId,
      periodKey,
      templateId: item.templateId,
      confirmationKey: item.confirmationKey,
    });
    if (version !== request) return;
    result.value = data;
    options.value = undefined;
    checked.value = false;
    emit('launched');
  } catch (error) {
    if (version === request) {
      checked.value = false;
      options.value = undefined;
      loadError.value =
        error instanceof Error
          ? error.message
          : '发起未获确认，请重新读取试用单和评分关系';
    }
  } finally {
    if (version === request) busy.value = false;
  }
}
function openResult() {
  if (result.value && canOpen.value)
    void router.push({
      name: detailsRoute,
      params: {
        batchId: String(result.value.batchId),
        instanceId: String(result.value.instanceId),
      },
    });
}
</script>
<template>
  <section v-if="allowed" class="mb-4">
    <Button :loading="busy" @click="load()">准备试用考核</Button>
    <Alert
      v-if="loadError"
      :message="loadError"
      type="error"
      show-icon
      class="my-2"
    />
    <div v-if="result" class="my-2">
      已建立试用考核实例 #{{ result.instanceId }}。
      <Button v-if="canOpen" type="link" @click="openResult">
        打开考核详情
      </Button>
    </div>
    <template v-if="options">
      <p class="my-2">
        被考核员工 {{ options.employeeName }} · 办理单岗位 #{{ options.postId }}
      </p>
      <Space wrap>
        <FormItem v-if="options.periods.length" label="试用考核期间">
          <Select
            :value="options.periodKey ?? undefined"
            placeholder="选择期间"
            class="min-w-48"
            :disabled="busy"
            :options="options.periods.map((value) => ({ value, label: value }))"
            @change="load(String($event))"
          />
        </FormItem>
        <FormItem
          v-if="options.status === 'AVAILABLE' && options.templates.length"
          label="适用试用考评表"
        >
          <Select
            v-model:value="selected"
            placeholder="选择考评表"
            class="min-w-52"
            :disabled="busy"
            :options="
              options.templates.map((t) => ({
                value: t.templateId,
                label: t.name,
              }))
            "
          />
        </FormItem>
      </Space>
      <p v-if="options.status !== 'AVAILABLE'">{{ reasons[options.status] }}</p>
      <div v-if="chosen">
        <p>
          主管评分人 {{ chosen.supervisorName || '未配置' }}。上级评分人依次为
          {{
            chosen.managerNames.length
              ? chosen.managerNames.join(' → ')
              : '无上级评分环节'
          }}。
        </p>
        <Space wrap>
          <Checkbox v-model:checked="checked" :disabled="busy">
            已核对被考核人、考核期间、考评表及评分人
          </Checkbox>
          <Button
            type="primary"
            :disabled="!checked || busy"
            :loading="busy"
            @click="confirm"
          >
            确认发起单人试用考核
          </Button>
        </Space>
      </div>
    </template>
  </section>
</template>
