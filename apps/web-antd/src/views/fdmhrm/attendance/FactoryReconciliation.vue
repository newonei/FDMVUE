<script setup lang="ts">
import type { FactoryLine, FactoryResults } from '#/api/fdmhrm/attendance';

import { onMounted, reactive, ref } from 'vue';

import {
  Alert,
  Button,
  Form,
  FormItem,
  message,
  Select,
  Space,
} from 'ant-design-vue';

import {
  payrollFactoryOptions,
  reconcileFactoryPay,
} from '#/api/fdmhrm/attendance';

import FactoryProcessPost from './FactoryProcessPost.vue';
import { clockText, money, payItems } from './format';
const props = defineProps<{ id: number }>();
const data = ref<FactoryResults>();
const details = ref<
  { id: number; lines: FactoryLine[]; name: string; time: string }[]
>([]);
const factory = ref<number>();
const busy = ref(false);
const err = ref('');
const mapping = reactive<Record<string, string>>({});
const types: Record<string, string> = {
  PROCESS: '工序计件',
  TIME: '计时',
  MISC: '杂活',
  ALLOWANCE: '补助',
};
const items = [
  'base',
  'grade',
  'shiftAllowance',
  'otherAllowance',
  'otherAddition',
  'bonus',
  'commission',
].map((v) => ({ label: payItems[v], value: v }));
async function load() {
  const r = await payrollFactoryOptions(props.id);
  data.value = r;
  if (r.factories.length === 1) factory.value = r.factories[0]!.id;
  details.value = r.checks.map((c) => ({
    id: c.id,
    name: `${
      r.factories.find((f) => f.id === c.factory_id)?.name ?? '工厂'
    } · 结算单 #${c.settlement_id}`,
    time: clockText(c.settled_at),
    lines: JSON.parse(c.lines_json),
  }));
}
async function run(fn: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  err.value = '';
  try {
    await fn();
  } catch (error) {
    err.value = error instanceof Error ? error.message : '工厂对账失败';
  } finally {
    busy.value = false;
  }
}
onMounted(() => void run(load));
async function check() {
  if (!factory.value) throw new Error('请选择已授权工厂');
  await reconcileFactoryPay(
    props.id,
    factory.value,
    Object.fromEntries(Object.entries(mapping).filter(([, v]) => !!v)),
  );
  await load();
  message.success('已保存锁月报工对账快照');
}
</script>
<template>
  <Alert v-if="err" :message="err" type="error" show-icon /><Button
    v-if="!data && !busy"
    @click="run(load)"
  >
    重新读取工厂来源
  </Button>
  <template v-if="data?.factories.length">
    <Form layout="vertical">
      <FormItem label="与任职部门对应的工厂">
        <Select
          v-model:value="factory"
          :options="data.factories.map((f) => ({ value: f.id, label: f.name }))"
        />
      </FormItem>
      <p>选择原工资表中已包含各类报工的工资项。同一项会合并核对一次。</p>
      <Space wrap>
        <FormItem v-for="(label, code) in types" :key="code" :label="label">
          <Select
            v-model:value="mapping[code]"
            allow-clear
            placeholder="选择工资项"
            style="width: 140px"
            :options="items"
          />
        </FormItem>
      </Space>
      <Button :loading="busy" @click="run(check)">核对锁月报工</Button>
    </Form>
    <FactoryProcessPost v-if="factory" :id="id" :factory="factory" />
    <div v-for="d in details" :key="d.id" style="margin-top: 10px">
      <strong>{{ d.name }} · {{ d.time }}</strong>
      <p v-for="l in d.lines" :key="l.item">
        {{ payItems[l.item] }} ·
        {{
          Object.entries(l.categories)
            .map(([k, v]) => `${types[k]} ${money(v)}`)
            .join('、')
        }}；工厂合计 {{ money(l.factoryCents) }} 元，原表
        {{ money(l.sourceCents) }} 元，差额 {{ money(l.differenceCents) }} 元。
      </p>
    </div>
  </template>
  <p v-else-if="data">本次锁月任职部门没有可访问的工厂来源。</p>
</template>
