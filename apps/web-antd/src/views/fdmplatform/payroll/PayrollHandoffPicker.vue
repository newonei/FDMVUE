<script setup lang="ts">
import type { PayrollHandoff } from '#/api/fdmplatform/payroll';

import { ref, watch } from 'vue';

import {
  payrollHandoffItems,
  payrollHandoffs,
} from '#/api/fdmplatform/payroll';

import { money, payItems } from '../../fdmhrm/attendance/format';
const props = defineProps<{
  disabled: boolean;
  ids: number[];
  month: string;
}>();
const emit = defineEmits<{ 'update:ids': [number[]] }>();
const detail = ref<number>();
const err = ref('');
const items = ref<Record<string, number>>();
const open = ref(false);
const page = ref(1);
const rows = ref<PayrollHandoff[]>([]);
const total = ref(0);
let detailVersion = 0;
let version = 0;
async function load() {
  const v = ++version;
  rows.value = [];
  if (!open.value) return;
  try {
    const r = await payrollHandoffs(props.month, page.value);
    if (v === version) {
      rows.value = r.list;
      total.value = r.total;
      err.value = '';
    }
  } catch (error) {
    if (v === version)
      err.value = error instanceof Error ? error.message : '交接记录读取失败';
  }
}
watch(
  () => props.month,
  () => {
    page.value = 1;
    items.value = undefined;
    detail.value = undefined;
    ++detailVersion;
    void load();
  },
);
watch([open, page], load);
function select(id: number) {
  if (props.disabled) return;
  emit(
    'update:ids',
    props.ids.includes(id)
      ? props.ids.filter((x) => x !== id)
      : [...props.ids, id].toSorted((a, b) => a - b),
  );
}
async function show(id: number) {
  const v = ++detailVersion;
  detail.value = id;
  items.value = undefined;
  try {
    const r = await payrollHandoffItems(id);
    if (v === detailVersion) items.value = r;
  } catch (error) {
    if (v === detailVersion)
      err.value = error instanceof Error ? error.message : '分项读取失败';
  }
}
const label = (k: string) =>
  payItems[k] ??
  (
    { gross: '应发', net: '实发', performanceBase: '绩效基数' } as Record<
      string,
      string
    >
  )[k] ??
  k;
</script>
<template>
  <section>
    <button type="button" class="text-button" @click="open = !open">
      {{ open ? '收起' : '选取' }}人事核薪交接
      <span v-if="ids.length">（已选 {{ ids.length }}）</span>
    </button>
    <template v-if="open">
      <p class="helper">
        基础试算核对本月项目全额，后期追补核对相对上一确认版本的逐项差额。导入整月工作表时，其他工资行须与现有版本一致。
      </p>
      <p v-if="err" role="alert">
        {{ err }} <button type="button" @click="load">重试</button>
      </p>
      <p v-if="!rows.length && !err">当月没有可见交接。</p>
      <div v-for="r in rows" :key="r.id">
        <label><input
            type="checkbox"
            :disabled="disabled || r.status === 'APPLIED'"
            :checked="ids.includes(r.id)"
            @change="select(r.id)"
          />
          #{{ r.id }} {{ r.name }} · {{ r.period }}
          {{ r.kind === 'BASE' ? '基础全额' : '后期差额' }} · 应发
          {{ money(r.grossCents) }} / 实发 {{ money(r.netCents) }} 元</label>
        <span v-if="r.appliedVersion"> 已入账 v{{ r.appliedVersion }}</span>
        <button type="button" class="text-button" @click="show(r.id)">
          查看分项
        </button>
      </div>
      <div v-if="detail && items">
        <b>交接 #{{ detail }} 工资项（元）</b>
        <div v-for="(c, k) in items" :key="k">
          {{ label(k) }}&#12288;{{ money(c) }}
        </div>
      </div>
      <div v-if="total > 10">
        <button type="button" :disabled="page <= 1" @click="page--">
          上一页
        </button>
        {{ page }} / {{ Math.ceil(total / 10) }}
        <button type="button" :disabled="page * 10 >= total" @click="page++">
          下一页
        </button>
      </div>
    </template>
  </section>
</template>
