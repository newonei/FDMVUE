<script setup lang="ts">
import type {
  ActionReview,
  CareTopic,
  TeamAction,
  TeamPeriod,
} from '#/api/fdmhrm/analytics';
import type { HrmOption } from '#/api/fdmhrm/directory';

import { computed, reactive, ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  Checkbox,
  DatePicker,
  Drawer,
  Form,
  FormItem,
  Modal,
  Select,
  Space,
  Table,
  Textarea,
} from 'ant-design-vue';

import {
  createTeamAction,
  followTeamAction,
  getActionReviews,
  getTeamActions,
} from '#/api/fdmhrm/analytics';
import { getHrmUserOptions } from '#/api/fdmhrm/directory';

const props = defineProps<{
  canManage: boolean;
  canRetention: boolean;
  enough: boolean;
  scope: TeamPeriod;
}>();
const topics: Record<CareTopic, string> = {
  WORKLOAD: '团队工时与排班',
  STAFFING: '人员与岗位配置',
  DEVELOPMENT: '学习与带教',
  RETENTION: '团队留任',
};
const allowed = computed(() =>
  Object.entries(topics)
    .filter(([key]) => key !== 'RETENTION' || props.canRetention)
    .map(([value, label]) => ({ value, label })),
);
const listError = ref('');
const loading = ref(false);
const page = ref(1);
const rows = ref<TeamAction[]>([]);
const total = ref(0);
const reviewError = ref('');
const reviewLoading = ref(false);
const reviews = ref<ActionReview[]>([]);
const selected = ref<TeamAction>();
const creating = ref(false);
const saving = ref(false);
const loadError = ref('');
const users = ref<HrmOption[]>([]);
const userError = ref(false);
const form = reactive({
  topic: undefined as CareTopic | undefined,
  action: '',
  owner: undefined as number | undefined,
  date: '',
  close: false,
  result: '',
});
let listVersion = 0;
let reviewVersion = 0;
let userVersion = 0;
let attempt = { key: '', id: '' };
async function load() {
  const token = ++listVersion;
  loading.value = true;
  listError.value = '';
  try {
    const { list, total: count } = await getTeamActions({
      companyId: props.scope.companyId,
      deptId: props.scope.deptId,
      pageNo: page.value,
      pageSize: 10,
    });
    if (token === listVersion) {
      rows.value = list;
      total.value = count;
    }
  } catch (error) {
    if (token === listVersion) {
      rows.value = [];
      total.value = 0;
      listError.value =
        error instanceof Error ? error.message : '读取行动失败。';
    }
  } finally {
    if (token === listVersion) loading.value = false;
  }
}
function closeDetails() {
  ++reviewVersion;
  selected.value = undefined;
  reviews.value = [];
}
async function show(row: TeamAction) {
  const token = ++reviewVersion;
  selected.value = row;
  reviews.value = [];
  reviewLoading.value = true;
  reviewError.value = '';
  loadError.value = '';
  form.result = '';
  form.close = false;
  form.date = '';
  try {
    const result = await getActionReviews(row.id);
    if (token === reviewVersion) reviews.value = result;
  } catch (error) {
    if (token === reviewVersion)
      reviewError.value =
        error instanceof Error ? error.message : '复访记录读取失败。';
  } finally {
    if (token === reviewVersion) reviewLoading.value = false;
  }
}
watch(
  () => [props.scope.companyId, props.scope.deptId, props.scope.period],
  () => {
    closeDetails();
    creating.value = false;
    page.value = 1;
    users.value = [];
    ++userVersion;
    void load();
  },
  { immediate: true },
);
async function searchOwner(keyword = '') {
  const token = ++userVersion;
  userError.value = false;
  try {
    const result = await getHrmUserOptions(
      props.scope.companyId,
      props.scope.deptId,
      keyword.trim(),
    );
    if (token === userVersion) users.value = result;
  } catch {
    if (token === userVersion) {
      users.value = [];
      userError.value = true;
    }
  }
}
function start() {
  if (!props.canManage || !props.enough) return;
  Object.assign(form, {
    topic: undefined,
    action: '',
    owner: undefined,
    date: '',
    close: false,
    result: '',
  });
  attempt = { key: '', id: '' };
  loadError.value = '';
  creating.value = true;
}
async function save() {
  if (!props.canManage || !props.enough || saving.value) return;
  if (!form.topic || !form.action.trim() || !form.owner || !form.date) {
    loadError.value = '请填写改善主题、行动、责任人和复访日。';
    return;
  }
  const data = {
    ...props.scope,
    topic: form.topic,
    action: form.action.trim(),
    ownerUserId: form.owner,
    followupDate: form.date,
  };
  const key = JSON.stringify(data);
  if (attempt.key !== key) attempt = { key, id: buildUUID() };
  saving.value = true;
  loadError.value = '';
  try {
    await createTeamAction({ ...data, requestId: attempt.id });
    creating.value = false;
    page.value = 1;
    await load();
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '行动创建失败。';
  } finally {
    saving.value = false;
  }
}
async function follow() {
  const row = selected.value;
  if (!props.canManage || !row || row.status !== 'OPEN' || saving.value) return;
  if (!form.result.trim() || (!form.close && !form.date)) {
    loadError.value = '请填写复访结果，继续跟进时还需填写下次复访日期。';
    return;
  }
  saving.value = true;
  loadError.value = '';
  try {
    await followTeamAction({
      id: row.id,
      revision: row.revision,
      result: form.result.trim(),
      close: form.close,
      nextDate: form.close ? undefined : form.date,
    });
    await load();
    const fresh = rows.value.find((r) => r.id === row.id);
    if (fresh) await show(fresh);
    else closeDetails();
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '复访提交失败。';
  } finally {
    saving.value = false;
  }
}
const columns = [
  { title: '团队行动', key: 'description' },
  { title: '依据月份', dataIndex: 'period', width: 115 },
  { title: '责任人', key: 'owner', width: 110 },
  { title: '复访日期', dataIndex: 'followupDate', width: 130 },
  { title: '状态', key: 'status', width: 95 },
  { title: '操作', key: 'action', width: 90 },
];
</script>
<template>
  <div class="mb-2 flex items-center justify-between">
    <h3 class="m-0 font-semibold">团队改善行动</h3>
    <Button v-if="canManage" :disabled="!enough" @click="start">
      登记改善行动
    </Button>
  </div>
  <Alert v-if="listError" type="error" :message="listError" show-icon>
    <template #action>
      <Button size="small" @click="load">重试</Button>
    </template>
  </Alert>
  <Table
    v-else
    :data-source="rows"
    row-key="id"
    :loading="loading"
    :columns="columns"
    :scroll="{ x: 720 }"
    :pagination="{ current: page, pageSize: 10, total, showSizeChanger: false }"
    @change="
      (p) => {
        page = p.current ?? 1;
        load();
      }
    "
  >
    <template #bodyCell="{ column, record }">
      <template v-if="column.key === 'description'">
        <strong>{{ topics[record.topic as CareTopic] }}</strong>
        <p>{{ record.action }}</p>
      </template>
      <template v-else-if="column.key === 'owner'">
        账号 #{{ record.ownerUserId }}
      </template>
      <template v-else-if="column.key === 'status'">
        {{ record.status === 'OPEN' ? '跟进中' : '已关闭' }}
      </template>
      <Button
        v-else-if="column.key === 'action'"
        type="link"
        @click="show(record as TeamAction)"
      >
        复访记录
      </Button>
    </template>
  </Table>
  <Modal
    v-if="creating"
    open
    title="登记团队改善行动"
    ok-text="登记"
    :confirm-loading="saving"
    :closable="!saving"
    :keyboard="!saving"
    :mask-closable="!saving"
    :cancel-button-props="{ disabled: saving }"
    @ok="save"
    @cancel="creating = false"
  >
    <Form layout="vertical" :disabled="saving">
      <FormItem label="改善主题" required>
        <Select v-model:value="form.topic" :options="allowed" />
      </FormItem>
      <FormItem label="团队行动" required>
        <Textarea
          v-model:value="form.action"
          :maxlength="500"
          :rows="3"
          placeholder="记录排班、资源或成长机会等团队层面的改善安排"
        />
      </FormItem>
      <FormItem label="责任人" required>
        <Select
          v-model:value="form.owner"
          show-search
          :filter-option="false"
          :options="
            users.map((u) => ({ value: u.id, label: `${u.name} · #${u.id}` }))
          "
          @search="searchOwner"
          @dropdown-visible-change="(open: boolean) => open && searchOwner()"
        />
        <p v-if="userError">读取负责人失败，请重新搜索。</p>
      </FormItem>
      <FormItem label="复访日期" required>
        <DatePicker
          v-model:value="form.date"
          class="w-full"
          value-format="YYYY-MM-DD"
        />
      </FormItem>
      <Alert v-if="loadError" type="warning" :message="loadError" show-icon />
    </Form>
  </Modal>
  <Drawer
    v-if="selected"
    open
    title="团队行动复访"
    :width="540"
    @close="closeDetails"
  >
    <h3>{{ topics[selected.topic] }}</h3>
    <p>{{ selected.action }}</p>
    <p>
      责任人 #{{ selected.ownerUserId }} · 复访日期 {{ selected.followupDate }}
    </p>
    <Alert v-if="reviewError" type="error" :message="reviewError" show-icon>
      <template #action>
        <Button size="small" @click="show(selected)">重试</Button>
      </template>
    </Alert>
    <ul v-else>
      <li v-for="r in reviews" :key="r.revision">
        <strong>{{ r.createdAt }}</strong> · 经办人 #{{ r.actorId }}
        <p>{{ r.result }}</p>
        <p>{{ r.nextDate ? `下次复访 ${r.nextDate}` : '关闭行动' }}</p>
      </li>
    </ul>
    <p v-if="!reviewLoading && !reviewError && !reviews.length">
      暂无复访记录。
    </p>
    <Form
      v-if="canManage && selected.status === 'OPEN'"
      layout="vertical"
      :disabled="saving"
    >
      <FormItem label="本次复访结果" required>
        <Textarea v-model:value="form.result" :maxlength="500" :rows="3" />
      </FormItem>
      <Checkbox v-model:checked="form.close" class="mb-4">
        本次复访后关闭行动
      </Checkbox>
      <FormItem v-if="!form.close" label="下次复访日期" required>
        <DatePicker
          v-model:value="form.date"
          class="w-full"
          value-format="YYYY-MM-DD"
        />
      </FormItem>
      <Alert
        v-if="loadError"
        type="warning"
        :message="loadError"
        show-icon
        class="mb-2"
      />
      <Space>
        <Button type="primary" :loading="saving" @click="follow">
          记录复访
</Button><Button
          @click="
            load().then(() => {
              const row = rows.find((r) => r.id === selected?.id);
              if (row) show(row);
            })
          "
        >
          刷新行动
        </Button>
      </Space>
    </Form>
  </Drawer>
</template>
