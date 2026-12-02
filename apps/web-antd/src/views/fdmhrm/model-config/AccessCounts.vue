<script setup lang="ts">
import { ref, watch } from 'vue';

import { Alert, Button, Card, DatePicker, Space } from 'ant-design-vue';
import dayjs from 'dayjs';

import { getHrmAccessCounts } from '#/api/fdmhrm/model-config';
const error = ref('');
const loading = ref(false);
const period = ref(dayjs().format('YYYY-MM'));
const rows = ref<{ code: number; reads: number; total: number }[]>();
let seq = 0;
watch(period, () => {
  ++seq;
  rows.value = undefined;
  loading.value = false;
  error.value = '';
});
async function check() {
  const request = ++seq;
  loading.value = true;
  rows.value = undefined;
  error.value = '';
  try {
    const response = await getHrmAccessCounts(period.value);
    const counts = [403, 404].map(
      (code) =>
        response.find((r) => r.code === code) ?? { code, total: 0, reads: 0 },
    );
    if (request === seq) rows.value = counts;
  } catch {
    if (request === seq)
      error.value = '访问日志服务暂时无法读取，请核对日志查询权限与服务状态';
  } finally {
    if (request === seq) loading.value = false;
  }
}
</script>
<template>
  <Card title="人事接口访问核对（当前租户）" class="mt-4">
    <Space wrap>
      <DatePicker
        v-model:value="period"
        picker="month"
        value-format="YYYY-MM"
        :allow-clear="false"
      />
      <Button :loading="loading" @click="check">查询访问记录数</Button>
    </Space>
    <Alert v-if="error" class="mt-2" type="warning" :message="error" />
    <dl v-if="rows" class="mt-3 flex gap-8">
      <div v-for="r in rows" :key="r.code">
        <dt>
          {{ r.code === 403 ? '权限拒绝（403）' : '记录或路径未找到（404）' }}
        </dt>
        <dd>{{ r.total }} 条，其中 GET 读取 {{ r.reads }} 条</dd>
      </div>
    </dl>
    <p class="mt-2">
      统计审计启用后，已登录账号访问人事受保护接口时返回的 403 和 404
      业务响应。按上海日期归月，404 也可能来自失效链接。
    </p>
  </Card>
</template>
