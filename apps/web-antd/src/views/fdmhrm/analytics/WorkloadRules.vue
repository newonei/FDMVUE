<script setup lang="ts">
import type { HrmOption } from '#/api/fdmhrm/directory';
import type {
  TeamAlertEvaluation,
  TeamAlertRule,
} from '#/api/fdmhrm/team-alert';

import { computed, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  message,
  Select,
  Space,
  Table,
} from 'ant-design-vue';

import { getHrmUserOptions } from '#/api/fdmhrm/directory';
import {
  evaluateTeamAlert,
  getTeamAlertRule,
  saveTeamAlertRule,
} from '#/api/fdmhrm/team-alert';
const props = defineProps<{
  scope: { companyId: number; deptId: number; period: string };
}>();
const form = ref<Partial<TeamAlertRule>>({});
const history = ref<TeamAlertEvaluation[]>([]);
const users = ref<HrmOption[]>([]);
const loading = ref(false);
const saving = ref(false);
const actionError = ref('');
const loadError = ref(false);
const outcomes: Record<string, string> = {
  BEFORE_START: '未到规则首个完整窗口',
  ACCESS_CHANGED: '经办或接收权限已变化',
  INSUFFICIENT_COVERAGE: '人数或锁月覆盖不足',
  BELOW_THRESHOLD: '未连续超过阈值',
  MATCHED: '已生成团队提醒',
};
let searchSeq = 0;
let seq = 0;
async function load() {
  const s = ++seq;
  loading.value = true;
  loadError.value = false;
  actionError.value = '';
  form.value = {};
  history.value = [];
  users.value = [];
  try {
    const r = await getTeamAlertRule(props.scope.companyId, props.scope.deptId);
    if (s === seq) {
      form.value = r.rule ?? {};
      history.value = r.history;
    }
  } catch {
    if (s === seq) loadError.value = true;
  } finally {
    if (s === seq) loading.value = false;
  }
}
watch(
  () => [props.scope.companyId, props.scope.deptId],
  () => {
    searchSeq++;
    void load();
  },
  { immediate: true },
);
async function search(q: string) {
  const s = ++searchSeq;
  try {
    const r = await getHrmUserOptions(
      props.scope.companyId,
      props.scope.deptId,
      q,
    );
    if (s === searchSeq) users.value = r;
  } catch {
    if (s === searchSeq) {
      users.value = [];
      actionError.value = '接收人目录暂时无法读取，请重试';
    }
  }
}
const valid = computed(() => {
  const f = form.value;
  return !!(
    f.firstMonth &&
    f.overtimeHours &&
    f.coveragePct &&
    f.consecutiveMonths &&
    f.dueDays &&
    f.ownerId &&
    f.escalatorId &&
    f.ownerId !== f.escalatorId
  );
});
async function save(enabled: boolean) {
  if (saving.value || loadError.value || (enabled && !valid.value)) return;
  saving.value = true;
  try {
    await saveTeamAlertRule({
      ...form.value,
      companyId: props.scope.companyId,
      deptId: props.scope.deptId,
      revision: form.value.revision ?? 0,
      enabled,
    } as TeamAlertRule);
    message.success(enabled ? '规则已启用' : '规则已停用');
    await load();
  } catch {
    actionError.value = '保存未完成，请刷新规则核对版本、接收人或办理权限';
  } finally {
    saving.value = false;
  }
}
async function run() {
  if (saving.value || loadError.value) return;
  saving.value = true;
  try {
    const s = await evaluateTeamAlert(
      props.scope.companyId,
      props.scope.deptId,
      props.scope.period,
    );
    message.info(outcomes[s] ?? s);
    await load();
  } catch {
    actionError.value = '所选期间暂时无法核对，请重试';
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <Card class="mb-3" title="团队负荷提醒" :loading="loading" :bordered="false">
    <Alert v-if="loadError" type="warning" message="团队负荷规则暂时无法读取">
      <template #action>
        <Button size="small" @click="load">重试读取规则</Button>
      </template>
    </Alert>
    <Alert v-if="actionError" type="warning" :message="actionError" />
    <p>
      按已锁账人均核准加班小时判断。每个月都需覆盖至少 10
      名主岗员工、达到配置覆盖率并超过阈值。系统每小时复查最近两个已结束自然月，并补查历史未执行窗口。更早月份发生锁账修订时可手动核对。
    </p>
    <p v-if="!loadError" class="mb-2">
      当前规则{{ form.enabled ? '已启用' : '未启用' }}
    </p>
    <Form layout="vertical" :disabled="saving || loadError">
      <div class="grid gap-x-4 md:grid-cols-3">
        <Form.Item label="起始月份（最早纳入的月份）">
          <Input v-model:value="form.firstMonth" type="month" />
        </Form.Item>
        <Form.Item label="人均核准加班阈值（小时）">
          <InputNumber
            v-model:value="form.overtimeHours"
            :min="0.01"
            :max="744"
            :precision="2"
          />
        </Form.Item>
        <Form.Item label="最低锁账覆盖率（%）">
          <InputNumber
            v-model:value="form.coveragePct"
            :min="0.01"
            :max="100"
            :precision="2"
          />
        </Form.Item>
        <Form.Item label="连续月份数">
          <InputNumber
            v-model:value="form.consecutiveMonths"
            :min="2"
            :max="12"
            :precision="0"
          />
        </Form.Item>
        <Form.Item label="办理期限（自然日）">
          <InputNumber
            v-model:value="form.dueDays"
            :min="1"
            :max="90"
            :precision="0"
          />
        </Form.Item>
        <Form.Item label="负责人">
          <Select
            v-model:value="form.ownerId"
            show-search
            :filter-option="false"
            :options="users"
            :field-names="{ label: 'name', value: 'id' }"
            placeholder="搜索本部门有效账号"
            @search="search"
            @focus="search('')"
          />
        </Form.Item>
        <Form.Item label="逾期升级接收人">
          <Select
            v-model:value="form.escalatorId"
            show-search
            :filter-option="false"
            :options="users"
            :field-names="{ label: 'name', value: 'id' }"
            placeholder="选择另一有权账号"
            @search="search"
            @focus="search('')"
          />
        </Form.Item>
      </div>
      <Space wrap>
        <Button type="primary" :disabled="!valid" @click="save(true)">
          保存并启用
</Button><Button v-if="form.enabled" @click="save(false)">停用规则</Button><Button v-if="form.enabled" @click="run">
          复查 {{ scope.period }}
        </Button>
      </Space>
    </Form>
    <Table
      class="mt-3"
      size="small"
      :pagination="false"
      :data-source="history"
      :row-key="(r: TeamAlertEvaluation) => `${String(r.revision)}-${r.period}`"
    >
      <Table.Column title="规则版本" data-index="revision" /><Table.Column
        title="窗口截止月"
        data-index="period"
      />
      <Table.Column title="检查结果">
        <template #default="{ record }">
          {{ outcomes[record.outcome] ?? record.outcome }}
        </template>
      </Table.Column>
    </Table>
  </Card>
</template>
