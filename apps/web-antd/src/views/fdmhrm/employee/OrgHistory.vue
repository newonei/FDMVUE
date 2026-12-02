<script setup lang="ts">
import type { HrmDirectory } from '#/api/fdmhrm/directory';
import type {
  OrgNode,
  OrgSnapshot,
  OrgVersion,
} from '#/api/fdmhrm/org-history';

import { computed, ref, watch } from 'vue';

import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  DatePicker,
  Drawer,
  Input,
  Select,
  Space,
} from 'ant-design-vue';

import {
  decideOrgVersion,
  getOrgSnapshot,
  getOrgVersion,
  getOrgVersions,
  proposeOrgVersion,
} from '#/api/fdmhrm/org-history';

import { departmentOptions } from './employment';

const props = defineProps<{
  asOf: string;
  canManage: boolean;
  companyId?: number;
  directory: HrmDirectory;
}>();
const emit = defineEmits<{
  close: [];
  roster: [company: number, dept: number, day: string];
}>();
const company = ref(props.companyId ?? props.directory.companies[0]?.id);
const day = ref(props.asOf);
const snapshot = ref<OrgSnapshot>();
const selected = ref<OrgSnapshot>();
const versions = ref<OrgVersion[]>([]);
const more = ref(false);
const loading = ref(false);
const working = ref(false);
const error = ref('');
const info = ref('');
const edit = ref<OrgNode[]>();
const reference = ref('');
const reason = ref('');
const note = ref('');
const addId = ref<number>();
const requestKey = ref('');
let ticket = 0;
const register = computed(
  () => props.canManage && snapshot.value?.companyWide === true,
);
const shown = computed(() => selected.value ?? snapshot.value);
const available = computed(() =>
  departmentOptions(props.directory, company.value).filter(
    (d) => !edit.value?.some((n) => n.deptId === d.id),
  ),
);
const status = { PENDING: '待复核', APPROVED: '已核准', RETURNED: '已退回' };
const fields = { label: 'name', value: 'id' };

const lines = computed(() => {
  const groups = new Map<null | number, OrgNode[]>();
  for (const n of shown.value?.nodes ?? []) {
    const group = groups.get(n.parentId) ?? [];
    group.push(n);
    groups.set(n.parentId, group);
  }
  const stack = (groups.get(null) ?? [])
    .map((node) => ({ node, depth: 0 }))
    .toReversed();
  const list: typeof stack = [];
  while (stack.length > 0) {
    const entry = stack.pop()!;
    list.push(entry);
    for (const node of (groups.get(entry.node.deptId) ?? []).toReversed())
      stack.push({ node, depth: entry.depth + 1 });
  }
  return list;
});
async function reload() {
  const seq = ++ticket;
  selected.value = undefined;
  snapshot.value = undefined;
  edit.value = undefined;
  versions.value = [];
  more.value = false;
  note.value = '';
  error.value = '';
  if (!company.value || !day.value) {
    loading.value = false;
    return;
  }
  loading.value = true;
  try {
    const snap = await getOrgSnapshot(company.value, day.value);
    if (seq !== ticket) return;
    snapshot.value = snap;
    const rows = await getOrgVersions(company.value, register.value);
    if (seq === ticket) {
      versions.value = rows;
      more.value = rows.length === 50;
    }
  } catch {
    if (seq === ticket) error.value = '组织记录未载入，请重试。';
  } finally {
    if (seq === ticket) loading.value = false;
  }
}
watch(
  [company, day],
  () => {
    info.value = '';
    void reload();
  },
  { immediate: true },
);
async function loadMore() {
  if (!company.value || versions.value.length === 0) return;
  const seq = ticket;
  working.value = true;
  try {
    const rows = await getOrgVersions(
      company.value,
      register.value,
      versions.value.at(-1)?.id,
    );
    if (seq === ticket) {
      versions.value.push(...rows);
      more.value = rows.length === 50;
    }
  } catch {
    if (seq === ticket) error.value = '版本历史未载入，请重试。';
  } finally {
    working.value = false;
  }
}
async function openVersion(id: number) {
  if (!company.value) return;
  const seq = ticket;
  working.value = true;
  try {
    const detail = await getOrgVersion(company.value, id, register.value);
    if (seq === ticket) {
      selected.value = detail;
      note.value = '';
      error.value = '';
      edit.value = undefined;
    }
  } catch {
    if (seq === ticket) error.value = '组织版本未载入，请重试。';
  } finally {
    working.value = false;
  }
}
function startEdit() {
  edit.value = (snapshot.value?.nodes ?? []).map((n) => ({ ...n }));
  selected.value = undefined;
  reference.value = '';
  reason.value = '';
  addId.value = undefined;
  requestKey.value = buildUUID();
  error.value = '';
  info.value = '';
}
function addNode() {
  const item = available.value.find((n) => n.id === addId.value);
  if (item && edit.value)
    edit.value.push({ deptId: item.id, name: item.name, parentId: null });
  addId.value = undefined;
}
function removeNode(id: number) {
  if (edit.value?.some((n) => n.parentId === id)) {
    error.value = '请先调整下级部门的归属。';
    return;
  }
  edit.value = edit.value?.filter((n) => n.deptId !== id);
  error.value = '';
}
async function save() {
  if (!company.value || !edit.value || working.value) return;
  if (
    edit.value.length === 0 ||
    edit.value.some((n) => !n.name.trim()) ||
    !reference.value.trim() ||
    !reason.value.trim()
  ) {
    error.value = '请填写部门名称、批准依据及变更说明。';
    return;
  }
  working.value = true;
  error.value = '';
  try {
    await proposeOrgVersion({
      companyId: company.value,
      effectiveDate: day.value,
      baseId: snapshot.value?.version?.id ?? null,
      nodes: edit.value.map((n) => ({ ...n, name: n.name.trim() })),
      sourceRef: reference.value.trim(),
      reason: reason.value.trim(),
      requestKey: requestKey.value,
    });
    info.value = '版本已提交，请由另一名有权经办人复核。';
    await reload();
  } catch {
    error.value = '提交未确认。可用原请求重试；如有效版本已变化，请重新载入。';
  } finally {
    working.value = false;
  }
}
async function decide(approve: boolean) {
  const id = selected.value?.version?.id;
  if (!company.value || !id || !note.value.trim() || working.value) return;
  working.value = true;
  error.value = '';
  try {
    await decideOrgVersion({
      companyId: company.value,
      id,
      approve,
      note: note.value.trim(),
    });
    info.value = approve ? '已核准组织版本。' : '已退回组织版本。';
    await reload();
  } catch {
    error.value = '复核未完成，请核对经办人与版本状态。';
  } finally {
    working.value = false;
  }
}
</script>
<template>
  <Drawer
    title="按生效日查看组织沿革"
    :open="true"
    :width="850"
    @close="emit('close')"
  >
    <Space wrap class="mb-4">
      <label>公司<Select
          v-model:value="company"
          :disabled="working"
          :options="directory.companies"
          :field-names="fields"
          style="min-width: 160px"
      /></label>
      <label>查询或生效日期<DatePicker
          v-model:value="day"
          :disabled="working"
          :allow-clear="false"
          value-format="YYYY-MM-DD"
      /></label>
      <Button :disabled="working" @click="reload">重新载入</Button>
    </Space>
    <Alert v-if="error" type="error" :message="error" show-icon class="mb-3" />
    <Alert v-if="info" type="success" :message="info" show-icon class="mb-3" />
    <p v-if="loading">正在载入组织版本…</p>
    <template v-else-if="snapshot">
      <p>
        此处展示 HR
        按生效日核准的部门名称与上下级。实时部门目录由系统部门管理维护。
      </p>
      <template v-if="!edit">
        <h3>{{ selected ? '选定版本' : '当日有效组织' }}</h3>
        <p v-if="!shown?.version">该日期或版本没有您可见的已确认组织记录。</p>
        <template v-else>
          <p>
            版本 {{ shown.version.id }} · {{ shown.version.effectiveDate }} ·
            {{ status[shown.version.status] }}
          </p>
          <p v-if="shown.version.sourceRef">
            依据 {{ shown.version.sourceRef }} · {{ shown.version.reason }}
          </p>
          <p v-if="shown.version.reviewNote">
            复核意见 {{ shown.version.reviewNote }}
          </p>
          <ul class="space-y-1">
            <li
              v-for="{ node, depth } in lines"
              :key="node.deptId"
              :style="{ paddingLeft: `${Math.min(depth, 10) * 16}px` }"
            >
              {{ node.name }}
              <span class="text-gray-500">#{{ node.deptId }}</span>
              <Button
                v-if="!selected && company"
                type="link"
                size="small"
                @click="emit('roster', company, node.deptId, day)"
              >
                查看当日任职
              </Button>
            </li>
          </ul>
        </template>
        <Space wrap class="my-3">
          <Button v-if="selected" @click="selected = undefined">
            返回当日组织
          </Button>
          <Button v-if="register" :disabled="working" @click="startEdit">
            登记或更正当日组织
          </Button>
        </Space>
        <Space
          v-if="register && selected?.version?.status === 'PENDING'"
          wrap
          class="mb-3"
        >
          <Input v-model:value="note" placeholder="复核意见" :maxlength="300" />
          <Button
            type="primary"
            :disabled="!note.trim() || working"
            @click="decide(true)"
          >
            核准
          </Button>
          <Button :disabled="!note.trim() || working" @click="decide(false)">
            退回
          </Button>
        </Space>
        <h3>版本记录</h3>
        <p v-if="!versions.length">没有可见版本。</p>
        <div v-for="v in versions" :key="v.id">
          <Button type="link" :disabled="working" @click="openVersion(v.id)">
            #{{ v.id }} · {{ v.effectiveDate }} ·
            {{ status[v.status] }}
          </Button>
        </div>
        <Button v-if="more" :disabled="working" @click="loadMore">
          更早版本
        </Button>
      </template>
      <div v-else class="space-y-3">
        <h3>提交 {{ day }} 生效的完整部门结构</h3>
        <p>
          基于当日已核准版本增删部门、修改历史名称或上级。首次录入请按批件逐项添加。
        </p>
        <Space wrap>
          <Select
            v-model:value="addId"
            :options="available"
            :field-names="fields"
            show-search
            option-filter-prop="name"
            placeholder="选择要加入的部门"
            style="min-width: 180px"
          /><Button :disabled="!addId" @click="addNode">加入部门</Button>
        </Space>
        <div v-for="n in edit" :key="n.deptId">
          <Space wrap>
            <span>#{{ n.deptId }}</span><Input
              v-model:value="n.name"
              placeholder="生效时部门名称"
              :maxlength="100"
            />
            <Select
              :value="n.parentId ?? undefined"
              :options="
                edit
                  .filter((d) => d.deptId !== n.deptId)
                  .map((d) => ({ label: d.name, value: d.deptId }))
              "
              allow-clear
              placeholder="顶层部门"
              style="min-width: 150px"
              @update:value="
                (id) => (n.parentId = typeof id === 'number' ? id : null)
              "
            />
            <Button :disabled="working" @click="removeNode(n.deptId)">
              移除
            </Button>
          </Space>
        </div>
        <Input
          v-model:value="reference"
          placeholder="批准依据编号"
          :maxlength="160"
        />
        <Input.TextArea
          v-model:value="reason"
          placeholder="组织调整或更正说明"
          :maxlength="400"
        />
        <Space>
          <Button type="primary" :loading="working" @click="save">
            提交复核
</Button><Button :disabled="working" @click="edit = undefined">
            取消编辑
          </Button>
        </Space>
      </div>
    </template>
  </Drawer>
</template>
