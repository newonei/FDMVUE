<script setup lang="ts">
import type { DirectReport } from '#/api/fdmhrm/assignment-relation';

import { onBeforeUnmount, onMounted, ref } from 'vue';

import {
  Alert,
  Button,
  DatePicker,
  Empty,
  Input,
  Pagination,
  Space,
} from 'ant-design-vue';
import dayjs from 'dayjs';

import { getMyDirectReports } from '#/api/fdmhrm/assignment-relation';
defineProps<{ canReview?: boolean }>();
const emit = defineEmits<{ review: [] }>();
const date = ref(dayjs().format('YYYY-MM-DD'));
const text = ref('');
const page = ref(1);
const total = ref(0);
const results = ref<DirectReport[]>([]);
const loading = ref(false);
const errorMessage = ref('');
let seq = 0;
async function load(number = 1) {
  const ticket = ++seq;
  page.value = number;
  errorMessage.value = '';
  results.value = [];
  total.value = 0;
  loading.value = true;
  try {
    const data = await getMyDirectReports(
      date.value,
      number,
      text.value.trim() || undefined,
    );
    if (ticket === seq) {
      results.value = data.list;
      total.value = data.total;
    }
  } catch (error) {
    if (ticket === seq)
      errorMessage.value =
        error instanceof Error ? error.message : '团队查询失败';
  } finally {
    if (ticket === seq) loading.value = false;
  }
}
onMounted(() => void load());
onBeforeUnmount(() => {
  seq++;
});
</script>
<template>
  <Space wrap class="mb-3">
    <DatePicker
      v-model:value="date"
      value-format="YYYY-MM-DD"
      :allow-clear="false"
      @change="load(1)"
    />
    <Input
      v-model:value="text"
      :maxlength="64"
      placeholder="姓名或工号"
      @press-enter="load(1)"
    /><Button :loading="loading" @click="load(1)">查询直属任职</Button>
    <Button v-if="canReview" @click="emit('review')">办理直属团队申请</Button>
  </Space>
  <Alert v-if="errorMessage" type="error" :message="errorMessage" show-icon />
  <div v-else-if="results.length" class="overflow-auto">
    <table class="w-full text-left">
      <thead>
        <tr>
          <th>员工</th>
          <th>公司 / 部门</th>
          <th>当日任职</th>
          <th>成本中心</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="r in results" :key="r.id">
          <td>{{ r.name }} · {{ r.employeeNo }}</td>
          <td>{{ r.companyName }} / {{ r.deptName }}</td>
          <td>
            {{ r.postName }} · {{ r.kind === 'PRIMARY' ? '主岗' : '兼岗' }}
          </td>
          <td>{{ r.costCenterCode }} · {{ r.costCenterName }}</td>
        </tr>
      </tbody>
    </table>
  </div>
  <Empty
    v-else-if="!loading"
    description="该日没有在授权范围内向本人汇报的有效任职"
  />
  <Pagination
    v-if="total > 20"
    :current="page"
    :page-size="20"
    :show-size-changer="false"
    :total="total"
    @change="load"
  />
</template>
