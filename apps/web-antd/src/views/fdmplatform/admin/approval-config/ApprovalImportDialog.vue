<script setup lang="ts">
import type { ApprovalIdentityMapping } from './model';

import type {
  ApprovalConfig,
  ApprovalImportIssue,
  ApprovalImportResult,
} from '#/api/fdmplatform/approval-config';

import { computed, ref } from 'vue';

import {
  Alert,
  Button,
  Modal,
  Select,
  Space,
  Table,
  Tag,
} from 'ant-design-vue';

import {
  importApprovalConfigs,
  previewApprovalImport,
} from '#/api/fdmplatform/approval-config';

import { errorText } from '../../data';
import {
  approvalIdentityMappings,
  approvalImportMappings,
  approvalImportSource,
} from './model';

type Option = { label: string; value: number };
type MappingKind = 'department' | 'user';
interface MappingEntry {
  key: string;
  kind: MappingKind;
  label: string;
  sourceKey: string;
}

const props = defineProps<{
  departmentOptions: Option[];
  hasUnsavedEdits: boolean;
  userOptions: Option[];
}>();
const emit = defineEmits<{ imported: [configs: ApprovalConfig[]] }>();
const open = defineModel<boolean>('open', { required: true });

const source = ref<Record<string, unknown>>();
const sourceName = ref('');
const preview = ref<ApprovalImportResult>();
const missingEntries = ref<MappingEntry[]>([]);
const verifiedMappings = ref<ApprovalIdentityMapping[]>([]);
const mappingFileName = ref('');
const manualMappings = ref<Record<string, null | number>>({});
const busy = ref('');
const previewDirty = ref(false);
const imported = ref(false);
const importError = ref('');

const issueColumns = [
  { title: '规则编号', dataIndex: 'sourceId', width: 115 },
  { title: '单据类型', dataIndex: 'docType', width: 135 },
  { title: '状态', key: 'blocking', width: 110 },
  { title: '预检结果', dataIndex: 'message' },
];

const mappingColumns = [
  { title: '金智人员或部门', key: 'source', width: 290 },
  { title: 'FDM 对应项', key: 'mapping' },
];
const ruleColumns = [
  { title: '单据类型', dataIndex: 'docName', width: 135 },
  { title: '优先级', dataIndex: 'priority', width: 100 },
  { title: '规则名称', dataIndex: 'name' },
  { title: '金智状态', key: 'sourceEnabled', width: 110 },
  { title: 'FDM 状态', key: 'readiness', width: 115 },
];

const docNames = computed(() =>
  Object.fromEntries(
    (preview.value?.configs ?? []).map((config) => [
      config.docType,
      config.name,
    ]),
  ),
);
const previewRules = computed(() =>
  (preview.value?.configs ?? []).flatMap((config) =>
    (config.rules ?? []).map((rule) => ({
      ...rule,
      docName: config.name,
      supportsRuntime: config.supportsRuntime,
    })),
  ),
);
const pendingIssues = computed(
  () => preview.value?.issues.filter((issue) => issue.blocking).length ?? 0,
);
const effectiveMappings = computed(() =>
  approvalImportMappings(verifiedMappings.value, manualMappings.value),
);
const mappingEntries = computed(() => {
  const entries = new Map<string, MappingEntry>(
    verifiedMappings.value.map((identity) => {
      const key = `${identity.kind}:${identity.sourceKey}`;
      return [key, { ...identity, key }] as const;
    }),
  );
  for (const entry of missingEntries.value) {
    if (!entries.has(entry.key)) entries.set(entry.key, entry);
  }
  return [...entries.values()];
});

function rememberMissingMappings(issues: ApprovalImportIssue[]) {
  const mappings = new Map(
    missingEntries.value.map((entry) => [entry.key, entry]),
  );
  for (const issue of issues) {
    if (!issue.sourceKey) continue;
    if (
      ![
        'UNBOUND_DINGTALK_USER',
        'UNMAPPED_DEPARTMENT',
        'UNMAPPED_USER',
      ].includes(issue.code)
    )
      continue;
    const kind = issue.code === 'UNMAPPED_DEPARTMENT' ? 'department' : 'user';
    const key = `${kind}:${issue.sourceKey}`;
    mappings.set(key, {
      key,
      kind,
      label: issue.label || issue.sourceKey,
      sourceKey: issue.sourceKey,
    });
  }
  missingEntries.value = [...mappings.values()];
}

function mappingValue(entry: MappingEntry) {
  const { departmentMappings, userMappings } = effectiveMappings.value;
  const mappings = entry.kind === 'user' ? userMappings : departmentMappings;
  return mappings?.[entry.sourceKey];
}

function setMapping(entry: MappingEntry, value: unknown) {
  manualMappings.value[entry.sourceKey] =
    typeof value === 'number' ? value : null;
  previewDirty.value = true;
}

async function loadIdentityMappings(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  importError.value = '';
  busy.value = 'read-mappings';
  try {
    verifiedMappings.value = approvalIdentityMappings(await file.text());
    mappingFileName.value = file.name;
    imported.value = false;
    previewDirty.value = true;
  } catch (error) {
    importError.value = errorText(error);
    return;
  } finally {
    busy.value = '';
  }
  if (source.value) await run('preview');
}

async function loadSource(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  source.value = undefined;
  sourceName.value = file.name;
  preview.value = undefined;
  missingEntries.value = [];
  manualMappings.value = {};
  previewDirty.value = false;
  imported.value = false;
  importError.value = '';
  busy.value = 'read';
  try {
    source.value = approvalImportSource(await file.text());
  } catch (error) {
    importError.value = errorText(error);
  } finally {
    busy.value = '';
  }
  if (source.value) await run('preview');
}

async function run(action: 'import' | 'preview') {
  if (!source.value || busy.value) return;
  if (
    action === 'import' &&
    (!preview.value || previewDirty.value || props.hasUnsavedEdits)
  )
    return;
  busy.value = action;
  importError.value = '';
  try {
    const data = {
      source: source.value,
      ...effectiveMappings.value,
    };
    preview.value = await (action === 'preview'
      ? previewApprovalImport(data)
      : importApprovalConfigs(data));
    previewDirty.value = false;
    rememberMissingMappings(preview.value.issues);
    if (action === 'import') {
      imported.value = true;
      emit('imported', preview.value.configs);
    }
  } catch (error) {
    previewDirty.value = true;
    importError.value = errorText(error);
  } finally {
    busy.value = '';
  }
}
</script>

<template>
  <Modal
    v-model:open="open"
    :closable="!busy"
    :footer="null"
    :keyboard="!busy"
    :mask-closable="!busy"
    :width="960"
    title="导入金智审批规则"
  >
    <div class="import-dialog">
      <Space wrap>
        <label>
          <span class="file-label">选择金智源配置 JSON</span>
          <input
            type="file"
            accept=".json,application/json"
            :disabled="!!busy"
            @change="loadSource"
          />
        </label>
        <Button
          :disabled="!source || !!busy || imported"
          :loading="busy === 'preview'"
          @click="run('preview')"
        >
          重新预检
        </Button>
        <span v-if="sourceName" class="source-key">{{ sourceName }}</span>
      </Space>
      <Space wrap>
        <label>
          <span class="file-label">选择身份映射核对 JSON（可选）</span>
          <input
            type="file"
            accept=".json,application/json"
            :disabled="!!busy"
            @change="loadIdentityMappings"
          />
        </label>
        <span v-if="mappingFileName" class="source-key">
          {{ mappingFileName }}，已载入
          {{ verifiedMappings.length }} 项已核对映射
        </span>
      </Space>

      <Alert v-if="importError" :message="importError" type="error" show-icon />
      <Alert
        v-if="hasUnsavedEdits && !imported"
        message="请保存当前配置改动后再保存导入结果。可先完成预检。"
        type="warning"
        show-icon
      />
      <Alert
        v-if="imported"
        message="已保存导入结果。请到对应单据中核对草稿和差异，再启用可运行的规则。"
        type="success"
        show-icon
      />
      <template v-if="preview">
        <Space wrap>
          <span>规则 {{ preview.workflowCount }} 条</span>
          <Tag color="green">可核对启用 {{ preview.readyCount }} 条</Tag>
          <Tag v-if="pendingIssues" color="warning">
            需处理 {{ pendingIssues }} 项
          </Tag>
          <Tag v-if="previewDirty" color="warning">映射已更改，请重新预检</Tag>
        </Space>

        <section v-if="!imported && previewRules.length" aria-label="规则预览">
          <h3>规则预览</h3>
          <Table
            :columns="ruleColumns"
            :data-source="previewRules"
            :pagination="{ hideOnSinglePage: true, pageSize: 8 }"
            row-key="id"
            size="small"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'sourceEnabled'">
                {{ record.sourceEnabled ? '启用' : '停用' }}
              </template>
              <template v-else-if="column.key === 'readiness'">
                <Tag v-if="record.supportsRuntime === false">待接入</Tag>
                <Tag
                  v-else-if="
                    record.priorityReviewRequired || record.importIssues?.length
                  "
                  color="warning"
                >
                  待处理
                </Tag>
                <Tag v-else>停用草稿</Tag>
              </template>
            </template>
          </Table>
        </section>

        <section v-if="mappingEntries.length" aria-label="人员与部门映射">
          <h3>人员与部门映射</h3>
          <p v-if="mappingFileName" class="source-key">
            只载入核对文件中的已匹配身份。可在此修改，手工选择优先。
          </p>
          <Table
            :columns="mappingColumns"
            :data-source="mappingEntries"
            :pagination="{ hideOnSinglePage: true, pageSize: 8 }"
            row-key="key"
            size="small"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'source'">
                <Tag>{{ record.kind === 'user' ? '人员' : '部门' }}</Tag>
                {{ record.label }}
                <span class="source-key">（{{ record.sourceKey }}）</span>
              </template>
              <Select
                v-else-if="column.key === 'mapping'"
                :value="mappingValue(record as MappingEntry)"
                :disabled="!!busy || imported"
                :options="
                  record.kind === 'user' ? userOptions : departmentOptions
                "
                :aria-label="`映射 ${record.label}`"
                allow-clear
                option-filter-prop="label"
                placeholder="选择 FDM 对应项"
                show-search
                style="width: 100%"
                @update:value="setMapping(record as MappingEntry, $event)"
              />
            </template>
          </Table>
        </section>

        <section v-if="preview.issues.length" aria-label="导入差异">
          <h3>导入差异</h3>
          <Table
            :columns="issueColumns"
            :data-source="preview.issues"
            :pagination="{ hideOnSinglePage: true, pageSize: 8 }"
            :row-key="
              (issue: ApprovalImportIssue, index?: number) =>
                [issue.sourceId, issue.code, index].join(':')
            "
            size="small"
          >
            <template #bodyCell="{ column, record }">
              <Tag
                v-if="column.key === 'blocking'"
                :color="record.blocking ? 'warning' : 'default'"
              >
                {{ record.blocking ? '待处理' : '差异信息' }}
              </Tag>
              <template v-else-if="column.dataIndex === 'docType'">
                {{ (docNames[record.docType] || record.docType) ?? '—' }}
              </template>
            </template>
          </Table>
        </section>

        <Space v-if="!imported" class="footer" wrap>
          <span>新导入的规则先保存为停用草稿。</span>
          <Button
            :disabled="previewDirty || hasUnsavedEdits || !!busy"
            :loading="busy === 'import'"
            type="primary"
            @click="run('import')"
          >
            保存导入结果
          </Button>
        </Space>
      </template>
    </div>
  </Modal>
</template>

<style scoped>
.import-dialog {
  display: grid;
  gap: 16px;
}

.file-label {
  margin-inline-end: 12px;
}

.footer {
  justify-content: flex-end;
}

.source-key {
  color: var(--ant-color-text-secondary, #8c8c8c);
}
</style>
