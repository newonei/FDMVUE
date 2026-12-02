<script setup lang="ts">
import type {
  ContributionFamily,
  ContributionScope,
  Rate,
} from '#/api/fdmhrm/pay-contribution';

import { reactive, ref } from 'vue';

import {
  Alert,
  Button,
  FormItem,
  Input,
  InputNumber,
  Select,
  Space,
} from 'ant-design-vue';

import { submitContributionRule } from '#/api/fdmhrm/pay-contribution';
const props = defineProps<{ month: string; scope: ContributionScope }>();
const emit = defineEmits<{ close: []; saved: [] }>();
interface DraftRate {
  code: string;
  label: string;
  min?: number;
  max?: number;
  employer?: number;
  personal?: number;
}
const empty = (): DraftRate => ({ code: '', label: '' });
const form = reactive({
  region: '',
  family: 'SOCIAL' as ContributionFamily,
  start: props.month,
  end: '',
  ref: '',
  rates: [empty()],
});
const busy = ref(false);
const errorMessage = ref('');
let key = '';
let last = '';
async function submit() {
  if (busy.value) return;
  errorMessage.value = '';
  try {
    if (
      !form.region.trim() ||
      !form.start ||
      !form.ref.trim() ||
      form.rates.length === 0
    )
      throw new Error('请填写地区、适用月份、批准依据及险种。');
    if (form.end && form.end < form.start)
      throw new Error('结束月份早于开始月份。');
    const rates: Rate[] = form.rates.map((r) => {
      if (
        !/^[a-zA-Z0-9_-]{1,32}$/.test(r.code) ||
        !r.label.trim() ||
        r.min === null ||
        r.min === undefined ||
        r.employer === null ||
        r.employer === undefined ||
        r.personal === null ||
        r.personal === undefined ||
        (r.max !== null && r.max !== undefined && r.max < r.min)
      )
        throw new Error(
          '请逐项填写险种编码、名称、基数下限和双方比例，零值也需明确填写。',
        );
      return {
        code: r.code,
        label: r.label.trim(),
        minCents: Math.round(r.min * 100),
        maxCents:
          r.max === null || r.max === undefined
            ? null
            : Math.round(r.max * 100),
        employerPercent: r.employer,
        personalPercent: r.personal,
      };
    });
    if (new Set(rates.map((r) => r.code)).size !== rates.length)
      throw new Error('同一规则内险种编码不可重复。');
    const data = {
      ...props.scope,
      region: form.region.trim(),
      family: form.family,
      startMonth: form.start,
      endMonth: form.end || undefined,
      approvalRef: form.ref.trim(),
      rates,
    };
    const digest = JSON.stringify(data);
    if (digest !== last) {
      last = digest;
      key =
        globalThis.crypto?.randomUUID?.() ??
        Array.from(crypto.getRandomValues(new Uint32Array(4)), (v) =>
          v.toString(16).padStart(8, '0'),
        ).join('');
    }
    busy.value = true;
    await submitContributionRule({ ...data, requestKey: key });
    emit('saved');
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : '提报失败，可按相同内容重试';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <fieldset>
    <legend>提报地区缴费规则</legend>
    <Space wrap>
      <FormItem label="参保地区">
        <Input
          v-model:value="form.region"
          :maxlength="80"
          placeholder="批准文件中的地区名称"
        />
      </FormItem>
      <FormItem label="工资项目">
        <Select
          v-model:value="form.family"
          :options="[
            { value: 'SOCIAL', label: '社会保险' },
            { value: 'FUND', label: '住房公积金' },
          ]"
        />
      </FormItem>
      <FormItem label="起始月">
        <Input type="month" v-model:value="form.start" />
      </FormItem>
      <FormItem label="最后适用月">
        <Input type="month" v-model:value="form.end" />
      </FormItem>
    </Space>
    <p>
      每项按批准基数上下限和双方比例分别计算，四舍五入到分后，汇入该工资项目。上限留空表示本版本无上限。
    </p>
    <div v-for="(r, i) in form.rates" :key="i">
      <Space wrap>
        <FormItem label="险种编码">
          <Input v-model:value="r.code" :maxlength="32" />
</FormItem><FormItem label="险种名称">
          <Input v-model:value="r.label" :maxlength="60" />
        </FormItem>
        <FormItem label="基数下限（元）">
          <InputNumber
            v-model:value="r.min"
            :min="0"
            :precision="2"
          />
</FormItem><FormItem label="基数上限（元）">
          <InputNumber v-model:value="r.max" :min="0" :precision="2" />
        </FormItem>
        <FormItem label="单位比例（%）">
          <InputNumber
            v-model:value="r.employer"
            :min="0"
            :max="100"
            :precision="4"
          />
</FormItem><FormItem label="个人比例（%）">
          <InputNumber
            v-model:value="r.personal"
            :min="0"
            :max="100"
            :precision="4"
          />
        </FormItem>
        <Button v-if="form.rates.length > 1" @click="form.rates.splice(i, 1)">
          移除险种
        </Button>
      </Space>
    </div>
    <Button
      :disabled="form.rates.length >= 24"
      @click="form.rates.push(empty())"
    >
      增加险种
    </Button>
    <FormItem label="批准文件或档号">
      <Input v-model:value="form.ref" :maxlength="160" />
    </FormItem>
    <Alert v-if="errorMessage" type="error" :message="errorMessage" /><Space>
      <Button type="primary" :loading="busy" @click="submit">
        提交规则待复核
</Button><Button @click="emit('close')">取消</Button>
    </Space>
  </fieldset>
</template>
