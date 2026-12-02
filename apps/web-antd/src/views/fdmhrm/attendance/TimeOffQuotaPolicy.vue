<script setup lang="ts">
import type { QuotaPolicy } from '#/api/fdmhrm/timeoff-quota';

import { reactive, ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  Form,
  FormItem,
  Input,
  InputNumber,
  Select,
  Space,
} from 'ant-design-vue';

import {
  proposeQuota,
  readQuotaPolicies,
  reviewQuota,
} from '#/api/fdmhrm/timeoff-quota';
const props = defineProps<{ periodId: number }>();
const busy = ref(false);
const canSet = ref(false);
const draft = ref(false);
const errorMessage = ref('');
const key = ref('');
const open = ref(false);
const versions = ref<QuotaPolicy[]>([]);
const notes = ref<Record<number, string>>({});
const states: Record<string, string> = {
  PENDING: '待第二人复核',
  APPROVED: '已批准',
  REJECTED: '已退回',
};
const blank = () => ({
  effectiveDay: '',
  mode: undefined as string | undefined,
  validityUnit: undefined as string | undefined,
  validityCount: undefined as number | undefined,
  useOrder: undefined as string | undefined,
  carryMonth: undefined as number | undefined,
  carryDay: undefined as number | undefined,
  carryCapMinutes: undefined as number | undefined,
  carryDays: undefined as number | undefined,
  approvalRef: '',
});
const form = reactive(blank());
let generation = 0;
watch(
  () => props.periodId,
  () => {
    generation++;
    open.value = false;
    busy.value = false;
    draft.value = false;
    versions.value = [];
    canSet.value = false;
    errorMessage.value = '';
    Object.assign(form, blank());
    notes.value = {};
  },
);
async function load() {
  const g = ++generation;
  try {
    const r = await readQuotaPolicies(props.periodId);
    if (g === generation) {
      versions.value = r.versions;
      canSet.value = r.canSet;
      errorMessage.value = '';
    }
  } catch (error) {
    if (g === generation) {
      errorMessage.value =
        error instanceof Error ? error.message : '额度制度读取失败';
      versions.value = [];
      canSet.value = false;
    }
  }
}
function start() {
  Object.assign(form, blank());
  key.value = buildUUID();
  errorMessage.value = '';
  draft.value = true;
}
async function save(id?: number, approve?: boolean) {
  if (busy.value) return;
  const g = generation;
  busy.value = true;
  errorMessage.value = '';
  try {
    if (id) {
      if (!notes.value[id]?.trim()) throw new Error('请填写复核依据');
      await reviewQuota(id, {
        periodId: props.periodId,
        approve,
        note: notes.value[id]!.trim(),
      });
    } else {
      const enabled = form.mode === 'ENABLE';
      if (!form.mode || !form.effectiveDay || !form.approvalRef.trim())
        throw new Error('请填写生效日、办理方式与企业依据');
      if (
        enabled &&
        (!form.validityUnit ||
          !form.validityCount ||
          !form.useOrder ||
          !form.carryMonth ||
          !form.carryDay ||
          form.carryCapMinutes === null ||
          form.carryCapMinutes === undefined ||
          !form.carryDays)
      )
        throw new Error(
          '请逐项填写有效期、核销和年度结转规则，上限为零也须明确填写',
        );
      await proposeQuota({
        periodId: props.periodId,
        effectiveDay: form.effectiveDay,
        enabled,
        approvalRef: form.approvalRef.trim(),
        requestKey: key.value,
        ...(enabled
          ? {
              validityUnit: form.validityUnit,
              validityCount: form.validityCount,
              useOrder: form.useOrder,
              carryMonth: form.carryMonth,
              carryDay: form.carryDay,
              carryCapMinutes: form.carryCapMinutes,
              carryDays: form.carryDays,
            }
          : {}),
      });
    }
    if (g === generation) {
      draft.value = false;
      busy.value = false;
      await load();
    }
  } catch (error) {
    if (g === generation)
      errorMessage.value =
        error instanceof Error ? error.message : '额度制度办理失败';
  } finally {
    if (g === generation) busy.value = false;
  }
}
</script>
<template>
  <section>
    <Button
      @click="
        open = !open;
        if (open) load();
      "
    >
      额度有效期与跨年结转
    </Button>
    <div v-if="open">
      <Alert v-if="errorMessage" type="error" :message="errorMessage" />
      <p v-if="!versions.length">
        尚无可显示的额度政策。未绑定额度制度的余额继续沿用原台账。
      </p>
      <div v-for="v in versions" :key="v.id">
        <p>
          <strong>#{{ v.id }} · {{ v.effectiveDay }} · {{ states[v.status] }}</strong>
          · {{ v.approvalRef }}
          <template v-if="v.enabled">
            · 有效 {{ v.validityCount
            }}{{ v.validityUnit === 'DAYS' ? '天' : '个月' }} ·
            {{ v.useOrder === 'FIFO' ? '先得先用' : '先到期先用' }} · 每年{{
              v.carryMonth
            }}月{{ v.carryDay }}日每人最多结转
            {{ v.carryCapMinutes }} 分钟，结转后
            {{ v.carryDays }} 天内可用
</template><template v-else> · 停止绑定新增额度</template>
          <span v-if="v.reviewNote"> · 复核依据 {{ v.reviewNote }}</span>
        </p>
        <Space v-if="v.canReview" wrap>
          <Input
            v-model:value="notes[v.id]"
            placeholder="复核依据"
            :maxlength="200"
          /><Button :disabled="busy" @click="save(v.id, true)">批准版本</Button><Button :disabled="busy" @click="save(v.id, false)">
            退回版本
          </Button>
        </Space>
      </div>
      <Button v-if="canSet && !draft" @click="start">提报额度制度</Button>
      <Form v-if="canSet && draft" layout="vertical">
        <Space wrap>
          <FormItem label="制度生效日">
            <Input v-model:value="form.effectiveDay" type="date" />
          </FormItem>
          <FormItem label="新增换休额度">
            <Select
              v-model:value="form.mode"
              style="min-width: 170px"
              :options="[
                { label: '绑定额度制度', value: 'ENABLE' },
                { label: '停止绑定新增额度', value: 'DISABLE' },
              ]"
            />
          </FormItem>
</Space><template v-if="form.mode === 'ENABLE'">
          <p>
            按天包含取得日。按月可用至第 N
            个月同日，缺少同日时取月末。每年结转日先处理到期再结转，2 月 29
            日在平年按 2 月 28 日办理。当天新取得的额度参与下一次结转。
          </p>
          <Space wrap>
            <FormItem label="有效期单位">
              <Select
                v-model:value="form.validityUnit"
                style="min-width: 90px"
                :options="[
                  { label: '天', value: 'DAYS' },
                  { label: '月', value: 'MONTHS' },
                ]"
              />
</FormItem><FormItem label="有效期数量">
              <InputNumber
                v-model:value="form.validityCount"
                :min="1"
                :precision="0"
              />
            </FormItem>
            <FormItem label="核销顺序">
              <Select
                v-model:value="form.useOrder"
                style="min-width: 150px"
                :options="[
                  { label: '先到期先用', value: 'FIRST_EXPIRY' },
                  { label: '先得先用', value: 'FIFO' },
                ]"
              />
            </FormItem>
            <FormItem label="年度结转月">
              <InputNumber
                v-model:value="form.carryMonth"
                :min="1"
                :max="12"
                :precision="0"
              />
</FormItem><FormItem label="年度结转日">
              <InputNumber
                v-model:value="form.carryDay"
                :min="1"
                :max="31"
                :precision="0"
              />
            </FormItem>
            <FormItem label="每人年度结转上限（分钟）">
              <InputNumber
                v-model:value="form.carryCapMinutes"
                :min="0"
                :precision="0"
              />
            </FormItem>
            <FormItem label="结转后可用天数">
              <InputNumber
                v-model:value="form.carryDays"
                :min="1"
                :precision="0"
              />
            </FormItem>
          </Space>
        </template>
        <FormItem label="批准制度或审批档号">
          <Input v-model:value="form.approvalRef" :maxlength="160" />
        </FormItem>
        <p>
          第二位公司授权经办人批准后，新取得的加班换休额度开始按制度入账。原期初、人工调整及先前未绑定的加班额度保留。
        </p>
        <Space>
          <Button type="primary" :loading="busy" @click="save()">
            提交第二人复核
</Button><Button @click="draft = false">取消</Button>
        </Space>
      </Form>
    </div>
  </section>
</template>
