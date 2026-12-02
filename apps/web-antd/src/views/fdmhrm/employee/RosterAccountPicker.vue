<script setup lang="ts">
import type { RosterAccountCandidate } from '#/api/fdmhrm/roster';

import { onMounted, onScopeDispose, ref } from 'vue';

import { Alert, Button, Space } from 'ant-design-vue';

import { getUnboundRosterAccounts } from '#/api/fdmhrm/roster';

const props = defineProps<{ companyId: number; deptId: number }>();
const emit = defineEmits<{
  choose: [account: RosterAccountCandidate];
  close: [];
}>();
const items = ref<RosterAccountCandidate[]>([]);
const previous = ref<number[]>([]);
const cursor = ref(0);
const next = ref<null | number>(null);
const loading = ref(false);
const error = ref(false);
let revision = 0;

async function load(after: number, back: number[]) {
  const request = ++revision;
  loading.value = true;
  error.value = false;
  try {
    const result = await getUnboundRosterAccounts(
      props.companyId,
      props.deptId,
      after,
    );
    if (revision !== request) return;
    items.value = result.items;
    cursor.value = after;
    next.value = result.nextAfterId;
    previous.value = back;
  } catch {
    if (revision === request) error.value = true;
  } finally {
    if (revision === request) loading.value = false;
  }
}
onMounted(() => load(0, []));
onScopeDispose(() => {
  ++revision;
});
function previousPage() {
  const after = previous.value.at(-1);
  if (after !== undefined) void load(after, previous.value.slice(0, -1));
}
function nextPage() {
  if (next.value !== null)
    void load(next.value, [...previous.value, cursor.value]);
}
</script>
<template>
  <section aria-label="本部门未建档账号" class="rounded border p-3">
    <p>选择要核对的账号。系统账号也可能出现在这里，请按员工名册核实身份。</p>
    <p v-if="loading" role="status">正在读取部门账号…</p>
    <Alert
      v-else-if="error"
      type="error"
      message="部门账号读取失败，可刷新后重试。"
    />
    <p v-else-if="!items.length">本页没有尚未绑定员工档案的启用账号。</p>
    <ul v-if="!loading && !error">
      <li v-for="account in items" :key="account.accountId" class="mb-2">
        <span>{{ account.accountName }}（账号 {{ account.accountId }}）</span>
        <span class="mx-2">{{
          account.accountPosts.map((p) => p.name).join('、') ||
          '未关联启用的系统岗位'
        }}</span>
        <Button size="small" @click="emit('choose', account)">
          带入此账号
        </Button>
      </li>
    </ul>
    <Space wrap>
      <Button v-if="previous.length" :disabled="loading" @click="previousPage">
        上一页
      </Button>
      <Button
        v-if="next !== null && next !== undefined"
        :disabled="loading"
        @click="nextPage"
      >
        下一页
      </Button>
      <Button :disabled="loading" @click="load(cursor, previous)">
        刷新账号
      </Button>
      <Button @click="emit('close')">收起账号列表</Button>
    </Space>
  </section>
</template>
