<script lang="ts" setup>
import type { HrmDirectory, HrmOption } from '#/api/fdmhrm/directory';
import type { HrmScopeGrant } from '#/api/fdmhrm/scope';

import { computed, onMounted, ref, watch } from 'vue';

import {
  Button,
  Card,
  Empty,
  Form,
  message,
  Popconfirm,
  Select,
  Space,
  Spin,
  Table,
} from 'ant-design-vue';

import {
  getHrmDirectoryOptions,
  getHrmUserOptions,
} from '#/api/fdmhrm/directory';
import {
  getHrmGrants,
  grantHrmScope,
  revokeHrmScope,
} from '#/api/fdmhrm/scope';

import HrmWorkspace from '../shared/HrmWorkspace.vue';

const directory = ref<HrmDirectory>();
const company = ref<number>();
const employeeDept = ref<number>();
const userId = ref<number>();
const targetDept = ref<number>();
const rangeMode = ref<'company' | 'department'>('department');
const users = ref<HrmOption[]>([]);
const grants = ref<HrmScopeGrant[]>([]);
const loading = ref(false);
const saving = ref(false);
const userLoading = ref(false);
const listLoading = ref(false);
let userRequest = 0;
let listRequest = 0;
const fields = { label: 'name', value: 'id' };
const ready = computed(
  () =>
    !!company.value &&
    !!userId.value &&
    (rangeMode.value === 'company' || !!targetDept.value),
);

async function loadDirectory() {
  loading.value = true;
  try {
    directory.value = await getHrmDirectoryOptions();
    if (directory.value.companies.length === 1)
      company.value = directory.value.companies[0]?.id;
  } finally {
    loading.value = false;
  }
}

async function searchUsers(keyword: string) {
  const seq = ++userRequest;
  if (!company.value || !employeeDept.value) {
    users.value = [];
    userLoading.value = false;
    return;
  }
  userLoading.value = true;
  try {
    const result = await getHrmUserOptions(
      company.value,
      employeeDept.value,
      keyword,
    );
    if (seq === userRequest) users.value = result;
  } finally {
    if (seq === userRequest) userLoading.value = false;
  }
}

async function refreshGrants() {
  const seq = ++listRequest;
  grants.value = [];
  if (!userId.value) {
    listLoading.value = false;
    return;
  }
  listLoading.value = true;
  try {
    const result = await getHrmGrants(userId.value);
    if (seq === listRequest) grants.value = result;
  } finally {
    if (seq === listRequest) listLoading.value = false;
  }
}

watch([company, employeeDept], () => {
  userId.value = undefined;
  users.value = [];
  void searchUsers('');
});
watch(userId, refreshGrants);
onMounted(loadDirectory);

async function grant() {
  if (!ready.value || !company.value || !userId.value || saving.value) return;
  saving.value = true;
  try {
    await grantHrmScope({
      companyId: company.value,
      userId: userId.value,
      deptId: rangeMode.value === 'company' ? undefined : targetDept.value,
    });
    await refreshGrants();
    message.success('已保存数据范围');
  } finally {
    saving.value = false;
  }
}

async function revoke(id: number) {
  if (saving.value) return;
  saving.value = true;
  try {
    await revokeHrmScope(id);
    await refreshGrants();
    message.success('已撤销数据范围');
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <HrmWorkspace section="人事配置" auto-content-height title="人事数据授权">
    <Spin :spinning="loading">
      <Card title="经办人数据范围">
        <Form layout="vertical">
          <div class="grid gap-x-4 md:grid-cols-3">
            <Form.Item label="授权公司">
              <Select
                v-model:value="company"
                :options="directory?.companies"
                :field-names="fields"
                placeholder="选择公司"
                show-search
                option-filter-prop="name"
              />
            </Form.Item>
            <Form.Item label="经办人所在部门">
              <Select
                v-model:value="employeeDept"
                :options="directory?.departments"
                :field-names="fields"
                placeholder="选择部门"
                show-search
                option-filter-prop="name"
              />
            </Form.Item>
            <Form.Item label="经办人账号">
              <Select
                v-model:value="userId"
                :disabled="!company || !employeeDept"
                :options="users"
                :field-names="fields"
                :filter-option="false"
                :loading="userLoading"
                placeholder="按姓名或账号编号搜索"
                show-search
                @search="searchUsers"
              >
                <template #option="person">
                  {{ person.name }}（{{ person.id }}）
                </template>
              </Select>
            </Form.Item>
          </div>
          <Space wrap align="end">
            <Form.Item label="可办理范围">
              <Select
                v-model:value="rangeMode"
                class="min-w-44"
                :options="[
                  { label: '指定部门', value: 'department' },
                  { label: '全公司', value: 'company' },
                ]"
              />
            </Form.Item>
            <Form.Item v-if="rangeMode === 'department'" label="业务部门">
              <Select
                v-model:value="targetDept"
                class="min-w-48"
                :options="directory?.departments"
                :field-names="fields"
                placeholder="选择部门"
                show-search
                option-filter-prop="name"
              />
            </Form.Item>
            <Form.Item>
              <Button
                type="primary"
                :disabled="!ready"
                :loading="saving"
                @click="grant"
              >
                添加数据范围
              </Button>
            </Form.Item>
          </Space>
        </Form>
      </Card>
      <Card class="mt-4" title="该经办人已有授权">
        <Empty v-if="!userId" description="选择经办人后可查看授权" />
        <Table
          v-else
          :data-source="grants"
          row-key="id"
          :loading="listLoading"
          :pagination="false"
          :columns="[
            { title: '公司', key: 'company' },
            { title: '业务部门', key: 'dept' },
            { title: '操作', key: 'action' },
          ]"
        >
          <template #bodyCell="{ column, record }">
            <span v-if="column.key === 'company'">{{
              record.companyName || record.companyId
            }}</span>
            <span v-else-if="column.key === 'dept'">{{
              record.deptId === null
                ? '全公司（限系统部门权限）'
                : record.deptName || record.deptId
            }}</span>
            <Popconfirm
              v-else-if="column.key === 'action'"
              title="撤销这条公司部门授权？"
              @confirm="revoke(record.id)"
            >
              <Button type="link" danger :disabled="saving">撤销</Button>
            </Popconfirm>
          </template>
        </Table>
      </Card>
    </Spin>
  </HrmWorkspace>
</template>
