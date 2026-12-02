<script setup lang="ts">
import type {
  ArchiveCategory,
  ArchiveField,
  ArchiveGrant,
  ArchivePurpose,
  PolicyRevision,
} from '#/api/fdmhrm/archive-index';
import type { HrmDirectory, HrmOption } from '#/api/fdmhrm/directory';

import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue';

import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  Checkbox,
  DatePicker,
  FormItem,
  Input,
  Pagination,
  Select,
  Space,
} from 'ant-design-vue';

import {
  archiveCategories,
  archiveFields,
  archivePurposes,
  categoryFields,
  getArchiveGrants,
  getArchivePolicyHistory,
  writeArchivePolicy,
} from '#/api/fdmhrm/archive-index';
import {
  getHrmDirectoryOptions,
  getHrmUserOptions,
} from '#/api/fdmhrm/directory';

import { departmentOptions } from '../employee/employment';
import ArchiveAccessHistory from './ArchiveAccessHistory.vue';
const emit = defineEmits<{ changed: [] }>();
const directory = ref<HrmDirectory>();
const rows = ref<ArchiveGrant[]>([]);
const total = ref(0);
const page = ref(1);
const active = ref<ArchiveGrant>();
const formOpen = ref(false);
const history = ref<PolicyRevision[]>([]);
const historyId = ref<number>();
const auditId = ref<number>();
const busy = ref(false);
const error = ref('');
const lookupDept = ref<number>();
const users = ref<HrmOption[]>([]);
let command = '';
let historyVersion = 0;
let last = '';
let userVersion = 0;
let version = 0;
const blank = () => ({
  companyId: undefined as number | undefined,
  deptId: undefined as number | undefined,
  userId: undefined as number | undefined,
  category: 'PERSONNEL' as ArchiveCategory,
  purposes: [] as ArchivePurpose[],
  readFields: [] as ArchiveField[],
  exportFields: [] as ArchiveField[],
  canFile: false,
  startDate: '',
  endDate: '',
  approvalRef: '',
});
const f = reactive(blank());
const opts = (values: Record<string, string>) =>
  Object.entries(values).map(([value, label]) => ({ value, label }));
const orgOpts = (values: HrmOption[] | undefined) =>
  values?.map((o) => ({ value: o.id, label: o.name })) || [];
const depts = computed(() => departmentOptions(directory.value, f.companyId));
const fieldOpts = computed(() =>
  categoryFields[f.category].map((value) => ({
    value,
    label: archiveFields[value],
  })),
);
const expOpts = computed(() =>
  f.readFields.map((value) => ({ value, label: archiveFields[value] })),
);
function message(e: unknown) {
  error.value = e instanceof Error ? e.message : '操作失败，请刷新后重试';
}
async function load(p = 1) {
  const v = ++version;
  page.value = p;
  rows.value = [];
  total.value = 0;
  error.value = '';
  try {
    const a = await getArchiveGrants(true, p);
    if (v === version) {
      rows.value = a.list;
      total.value = a.total;
    }
  } catch (error) {
    if (v === version) message(error);
  }
}
async function directories() {
  try {
    directory.value = await getHrmDirectoryOptions();
  } catch (error) {
    message(error);
  }
}
onMounted(() => {
  void load();
  void directories();
});
onBeforeUnmount(() => {
  version++;
  historyVersion++;
  userVersion++;
});
function edit(grant?: ArchiveGrant) {
  active.value = grant;
  Object.assign(f, blank());
  if (grant)
    Object.assign(f, {
      companyId: grant.companyId,
      deptId: grant.deptId,
      userId: grant.userId,
      category: grant.category,
      startDate: grant.startDate,
      endDate: grant.endDate,
      purposes: [...grant.purposes],
      readFields: [...grant.readFields],
      exportFields: [...grant.exportFields],
      canFile: !!grant.canFile,
    });
  lookupDept.value = f.deptId;
  users.value = [];
  formOpen.value = true;
  error.value = '';
}
async function search(keyword = '') {
  const v = ++userVersion;
  users.value = [];
  if (!f.companyId || !lookupDept.value) return;
  try {
    const a = await getHrmUserOptions(f.companyId, lookupDept.value, keyword);
    if (v === userVersion) users.value = a;
  } catch (error) {
    if (v === userVersion) message(error);
  }
}
function companyChanged() {
  f.deptId = undefined;
  lookupDept.value = undefined;
  resetUser();
}
function resetUser() {
  userVersion++;
  f.userId = undefined;
  users.value = [];
}
watch(
  () => f.category,
  () => {
    f.readFields = f.readFields.filter((x) =>
      categoryFields[f.category].includes(x),
    );
  },
);
watch(
  () => [...f.readFields],
  () => {
    f.exportFields = f.exportFields.filter((x) => f.readFields.includes(x));
  },
);
async function save(revoke: boolean) {
  if (busy.value) return;
  error.value = '';
  if (
    !f.companyId ||
    !f.deptId ||
    !f.userId ||
    f.purposes.length === 0 ||
    f.readFields.length === 0 ||
    !f.startDate ||
    !f.endDate ||
    !f.approvalRef.trim()
  ) {
    error.value = '请补全组织、账号、授权日期、用途、字段及审批依据';
    return;
  }
  const body = {
    companyId: f.companyId,
    deptId: f.deptId,
    userId: f.userId,
    category: f.category,
    expectedRevision: active.value?.revision || 0,
    revoke,
    startDate: f.startDate,
    endDate: f.endDate,
    purposes: f.purposes,
    readFields: f.readFields,
    exportFields: f.exportFields,
    canFile: f.canFile,
    approvalRef: f.approvalRef.trim(),
  };
  const signature = JSON.stringify(body);
  if (signature !== last) {
    last = signature;
    command = buildUUID();
  }
  busy.value = true;
  try {
    await writeArchivePolicy({ ...body, requestKey: command });
    formOpen.value = false;
    historyId.value = undefined;
    auditId.value = undefined;
    emit('changed');
    await load(page.value);
  } catch (error) {
    message(error);
  } finally {
    busy.value = false;
  }
}
async function versions(id: number) {
  const v = ++historyVersion;
  historyId.value = id;
  history.value = [];
  error.value = '';
  try {
    const a = await getArchivePolicyHistory(id);
    if (v === historyVersion) history.value = a;
  } catch (error) {
    if (v === historyVersion) message(error);
  }
}
function org(company: number, dept: number) {
  const companyName =
    directory.value?.companies.find((item) => item.id === company)?.name ||
    `#${company}`;
  const departmentName =
    directory.value?.departments.find((item) => item.id === dept)?.name ||
    `#${dept}`;
  return `${companyName} / ${departmentName}`;
}
</script>
<template>
  <section class="mt-4 border-t pt-3">
    <h3>档案分类授权</h3>
    <Space class="mb-2">
      <Button @click="edit()">新建分类授权</Button><Button @click="load(page)">刷新授权</Button>
    </Space>
    <Alert v-if="error" type="error" :message="error" />
    <p v-if="!rows.length && !error">授权范围内尚无分类授权</p>
    <div v-for="g in rows" :key="g.id" class="mb-2 border-b py-2">
      <strong>{{ archiveCategories[g.category] }} ·
        {{ org(g.companyId, g.deptId) }} · 账号 #{{ g.userId }}</strong>
      <p>
        授权 v{{ g.revision }} ·
        {{ g.revoked ? '已撤回' : `${g.startDate} 至 ${g.endDate}` }}
      </p>
      <Space>
        <Button size="small" @click="edit(g)">修改或撤回授权</Button><Button size="small" @click="versions(g.id)">授权历史</Button><Button size="small" @click="auditId = g.id">操作记录</Button>
      </Space>
    </div>
    <Pagination
      v-if="total > 20"
      :current="page"
      :total="total"
      :page-size="20"
      :show-size-changer="false"
      @change="load"
    />
    <section v-if="formOpen" class="my-3 border p-3">
      <h4>{{ active ? `修订授权 v${active.revision}` : '新建授权' }}</h4>
      <div class="grid gap-x-3 md:grid-cols-2">
        <FormItem label="档案公司">
          <Select
            v-model:value="f.companyId"
            :disabled="!!active"
            :options="orgOpts(directory?.companies)"
            @change="companyChanged"
          />
        </FormItem>
        <FormItem label="档案部门">
          <Select
            v-model:value="f.deptId"
            :disabled="!!active || !f.companyId"
            :options="orgOpts(depts)"
            @change="
              (d) => {
                lookupDept = Number(d);
                resetUser();
              }
            "
          />
        </FormItem>
        <FormItem v-if="!active" label="查询账号所在部门">
          <Select
            v-model:value="lookupDept"
            :disabled="!f.companyId"
            :options="orgOpts(depts)"
            @change="resetUser"
          />
        </FormItem>
        <FormItem label="受权账号">
          <span v-if="active">#{{ active.userId }}</span><Select
            v-else
            v-model:value="f.userId"
            :disabled="!lookupDept"
            show-search
            :filter-option="false"
            :options="orgOpts(users)"
            @search="search"
            @dropdown-visible-change="(o: boolean) => o && search()"
          />
        </FormItem>
        <FormItem label="资料分类">
          <Select
            v-model:value="f.category"
            :disabled="!!active"
            :options="opts(archiveCategories)"
          />
        </FormItem>
        <FormItem label="生效日期">
          <DatePicker
            v-model:value="f.startDate"
            class="w-full"
            value-format="YYYY-MM-DD"
          />
        </FormItem>
        <FormItem label="截止日期">
          <DatePicker
            v-model:value="f.endDate"
            class="w-full"
            value-format="YYYY-MM-DD"
          />
        </FormItem>
        <FormItem label="批准用途">
          <Select
            v-model:value="f.purposes"
            mode="multiple"
            :options="opts(archivePurposes)"
          />
        </FormItem>
        <FormItem label="可查字段">
          <Select
            v-model:value="f.readFields"
            mode="multiple"
            :options="fieldOpts"
          />
        </FormItem>
        <FormItem label="可导出字段">
          <Select
            v-model:value="f.exportFields"
            mode="multiple"
            :options="expOpts"
          />
        </FormItem>
        <FormItem label="审批凭据编号">
          <Input v-model:value="f.approvalRef" :maxlength="100" />
        </FormItem>
      </div>
      <Checkbox v-model:checked="f.canFile">
        允许登记和撤回现场资料索引（需授权档号和员工）
      </Checkbox>
      <Space class="mt-2">
        <Button type="primary" :loading="busy" @click="save(false)">
          签发授权版本
</Button><Button
          v-if="active && !active.revoked"
          danger
          :disabled="busy"
          @click="save(true)"
        >
          确认撤回授权
</Button><Button :disabled="busy" @click="formOpen = false">取消</Button>
      </Space>
    </section>
    <section v-if="historyId">
      <h4>授权 #{{ historyId }} 历史</h4>
      <p v-for="p in history" :key="p.revision">
        v{{ p.revision }} · {{ p.revoked ? '撤回' : '签发' }} ·
        {{ p.startDate }} 至 {{ p.endDate }} · 审批凭据 {{ p.approvalRef }} ·
        经办 #{{ p.actorId }}<br />用途
        {{ p.purposes.map((x) => archivePurposes[x]).join('、') }}；查阅
        {{ p.readFields.map((x) => archiveFields[x]).join('、') }}；导出
        {{
          p.exportFields.map((x) => archiveFields[x]).join('、') || '无'
        }}；归档 {{ p.canFile ? '允许' : '关闭' }}
      </p>
    </section>
    <ArchiveAccessHistory v-if="auditId" :grant-id="auditId" admin />
  </section>
</template>
