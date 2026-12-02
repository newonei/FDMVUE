<script setup lang="ts">
import type {
  BodyPreview,
  RetentionPolicy,
} from '#/api/fdmhrm/model-retention';

import { computed, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Card,
  Checkbox,
  FormItem,
  Input,
  InputNumber,
  Space,
} from 'ant-design-vue';

import {
  clearExpiredBodies,
  policyState,
  previewBodies,
  setBodyPolicy,
} from '#/api/fdmhrm/model-retention';
const props = defineProps<{ companyId: number; scene: string }>();
const ack = ref(false);
const auto = ref(false);
const basis = ref('');
const busy = ref(false);
const days = ref<number>();
const error = ref('');
const policy = ref<RetentionPolicy>();
const preview = ref<BodyPreview>();
const receipt = ref('');
let epoch = 0;
const valid = computed(
  () => Number.isInteger(days.value) && days.value! >= 1 && days.value! <= 3650,
);
const matches = computed(
  () =>
    policy.value?.enabled &&
    days.value === policy.value.keepDays &&
    auto.value === policy.value.automatic,
);
const basisOk = computed(
  () =>
    basis.value.trim().length > 0 &&
    basis.value.trim().length <= 128 &&
    !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(basis.value),
);
watch([days, auto], () => {
  preview.value = undefined;
  ack.value = false;
});
function policySummary(current: RetentionPolicy) {
  if (!current.enabled) return '当前未启用正文清理';
  const method = current.automatic ? '按小时检查到期记录' : '由管理员手动清理';
  return `当前保存 ${current.keepDays} 天，${method}`;
}
async function refresh() {
  const v = ++epoch;
  policy.value = undefined;
  preview.value = undefined;
  ack.value = false;
  basis.value = '';
  days.value = undefined;
  auto.value = false;
  error.value = '';
  busy.value = true;
  try {
    const p = await policyState(props.companyId, props.scene);
    if (v === epoch) {
      policy.value = p;
      days.value = p.keepDays ?? undefined;
      auto.value = p.automatic;
    }
  } catch {
    if (v === epoch) error.value = '保存策略暂时无法读取。';
  } finally {
    if (v === epoch) busy.value = false;
  }
}
watch(
  () => [props.companyId, props.scene],
  () => {
    receipt.value = '';
    void refresh();
  },
  { immediate: true },
);
async function inspect() {
  if (!valid.value || busy.value || !policy.value) return;
  const a = auto.value;
  const d = days.value!;
  const v = epoch;
  preview.value = undefined;
  ack.value = false;
  error.value = '';
  receipt.value = '';
  busy.value = true;
  try {
    const p = await previewBodies(props.companyId, props.scene, d, a);
    if (v === epoch && d === days.value && a === auto.value) preview.value = p;
  } catch {
    if (v === epoch) error.value = '预览失败，请重新核对范围。';
  } finally {
    if (v === epoch) busy.value = false;
  }
}
async function act(kind: 'APPROVE' | 'PAUSE' | 'RUN') {
  const p = preview.value;
  if (
    !p ||
    !ack.value ||
    busy.value ||
    (kind === 'RUN' ? !matches.value || !p.nextBatch : !basisOk.value)
  )
    return;
  const v = epoch;
  busy.value = true;
  error.value = '';
  try {
    const n =
      kind === 'RUN'
        ? await clearExpiredBodies(p.ticket)
        : await setBodyPolicy(p.ticket, basis.value.trim(), kind === 'APPROVE');
    if (v === epoch) {
      await refresh();
      if (v + 1 === epoch)
        receipt.value =
          kind === 'RUN'
            ? `本批已清理 ${n} 份正文。`
            : `保存策略已更新，版本 ${n}。`;
    }
  } catch {
    if (v === epoch) {
      error.value =
        '办理未确认，可重试原操作。预览到期、范围或版本发生变化时请重新预览。';
    }
  } finally {
    if (v === epoch) busy.value = false;
  }
}
</script>
<template>
  <Card title="人事模型正文保存期限" class="mt-4">
    <p v-if="policy">
      {{ policySummary(policy) }}
      · 累计已清理 {{ policy.cleared }} 份
    </p>
    <p v-if="policy?.approvalRef">
      现行依据 {{ policy.approvalRef }} · 版本 {{ policy.revision }}
    </p>
    <p>
      期限从模型调用进入终态起计算。只处理本公司、本场景已完成结算的文本调用，每批最多
      100 份。费用、审批及质量核验记录保留。
    </p>
    <FormItem label="保存天数（1–3650）">
      <InputNumber
        v-model:value="days"
        :min="1"
        :max="3650"
        :precision="0"
        :disabled="busy || !policy"
      />
    </FormItem>
    <Checkbox v-model:checked="auto" :disabled="busy || !policy">
      批准后按小时自动清理到期正文
    </Checkbox>
    <Button :disabled="busy || !policy || !valid" @click="inspect">
      预览到期范围
    </Button>
    <Alert v-if="error" class="my-2" type="warning" :message="error" />
    <p v-if="receipt">{{ receipt }}</p>
    <section v-if="preview" class="mt-3">
      <p>
        截至 {{ preview.cutoffUtc }}（UTC），符合条件
        {{ preview.eligible }} 份，本批最多 {{ preview.nextBatch }} 份；另有
        {{ preview.unverifiable }} 份归属无法核对。预览有效至
        {{ preview.validUntilUtc }}（UTC）。
      </p>
      <p>
        清理包括模型请求正文、服务商恢复快照、输出正文与元数据、事件和失败说明。清理完成后原模型草稿不可恢复。
      </p>
      <FormItem label="审批依据档号（配置或暂停时必填）">
        <Input v-model:value="basis" :maxlength="128" :disabled="busy" />
      </FormItem>
      <Checkbox v-model:checked="ack" :disabled="busy">
        已核对以上公司、场景、保存期和影响范围
      </Checkbox>
      <Space wrap class="mt-2">
        <Button :disabled="!ack || busy || !basisOk" @click="act('APPROVE')">
          批准保存策略
        </Button>
        <Button
          v-if="policy?.enabled"
          :disabled="!ack || busy || !basisOk"
          @click="act('PAUSE')"
        >
          暂停策略
        </Button>
        <Button
          v-if="matches && preview.nextBatch > 0"
          danger
          :disabled="!ack || busy"
          @click="act('RUN')"
        >
          清理本批到期正文
        </Button>
      </Space>
    </section>
  </Card>
</template>
