<script setup lang="ts">
import type { ApprovalConfig } from '#/api/fdmplatform/approval-config';

import { computed, onMounted, ref, watch } from 'vue';

import { useAccess } from '@vben/access';
import { Page } from '@vben/common-ui';

import {
  Alert,
  Button,
  Card,
  Collapse,
  CollapsePanel,
  InputNumber,
  message,
  Modal,
  Select,
  Space,
  Spin,
  Switch,
  Tag,
} from 'ant-design-vue';

import {
  getApprovalConfigs,
  preparePurchaseRequestTemplate,
  saveApprovalConfigs,
} from '#/api/fdmplatform/approval-config';
import { getSimpleDeptList } from '#/api/system/dept';
import { getSimpleRoleList } from '#/api/system/role';
import { getSimpleUserList } from '#/api/system/user';

import { errorText } from '../../data';
import PrintTemplateSettings from '../../printing/PrintTemplateSettings.vue';
import ApprovalImportDialog from './ApprovalImportDialog.vue';
import ApprovalNodeTable from './ApprovalNodeTable.vue';
import ApprovalRuleEditor from './ApprovalRuleEditor.vue';
import { configError, configPayload, newRule } from './model';

defineOptions({ name: 'FdmPlatformApprovalConfig' });

type Option = { label: string; value: number };

const { hasAccessByCodes, hasAccessByRoles } = useAccess();
const canUpdate = computed(() =>
  hasAccessByCodes(['fdmplatform:approval-config:update']),
);
const configs = ref<ApprovalConfig[]>([]);
const userOptions = ref<Option[]>([]);
const roleOptions = ref<Option[]>([]);
const departmentOptions = ref<Option[]>([]);
const activeDocType = ref('');
const expandedRules = ref<string[]>([]);
const importOpen = ref(false);
const printSettingsOpen = ref(false);
const pageError = ref('');
const loadFailed = ref(false);
const loading = ref(false);
const saving = ref(false);
const templatePrompt = ref(false);
const preparingTemplate = ref(false);
const templateError = ref('');
const savedSnapshot = ref<Record<string, string>>({});
const canEdit = computed(
  () =>
    canUpdate.value &&
    !saving.value &&
    !preparingTemplate.value &&
    !loadFailed.value,
);
const changedConfigs = computed(() =>
  configPayload(configs.value).filter(
    (config) => savedSnapshot.value[config.docType] !== JSON.stringify(config),
  ),
);
const hasUnsavedEdits = computed(() => changedConfigs.value.length > 0);
const activeConfig = computed(() =>
  configs.value.find((config) => config.docType === activeDocType.value),
);
const canPrepareTemplate = computed(
  () =>
    canUpdate.value &&
    hasAccessByRoles(['super_admin']) &&
    activeConfig.value?.docType === 'PURCHASE_REQUEST' &&
    !activeConfig.value.processCode?.trim(),
);
const configOptions = computed(() =>
  configs.value.map((config) => ({
    label: config.name,
    value: config.docType,
  })),
);
const sortedRules = computed(() =>
  (activeConfig.value?.rules ?? []).toSorted(
    (left, right) => left.priority - right.priority,
  ),
);

watch(activeDocType, () => {
  expandedRules.value = [];
});

function applyConfigs(data: ApprovalConfig[]) {
  configs.value = data;
  savedSnapshot.value = Object.fromEntries(
    configPayload(data).map((config) => [
      config.docType,
      JSON.stringify(config),
    ]),
  );
  if (!data.some((config) => config.docType === activeDocType.value)) {
    activeDocType.value = data[0]?.docType ?? '';
  }
}

function applyImported(data: ApprovalConfig[]) {
  applyConfigs(data);
  if (!activeConfig.value?.rules?.length) {
    activeDocType.value =
      configs.value.find((config) => config.rules?.length)?.docType ??
      activeDocType.value;
  }
}

async function load() {
  loading.value = true;
  loadFailed.value = false;
  pageError.value = '';
  try {
    const [saved, users, roles, departments] = await Promise.all([
      getApprovalConfigs(),
      getSimpleUserList(),
      getSimpleRoleList(),
      getSimpleDeptList(),
    ]);
    applyConfigs(saved);
    userOptions.value = users.flatMap((user) =>
      user.id === undefined
        ? []
        : [
            {
              label: user.deptName
                ? `${user.nickname}（${user.deptName} · #${user.id}）`
                : `${user.nickname}（#${user.id}）`,
              value: user.id,
            },
          ],
    );
    roleOptions.value = roles.flatMap((role) =>
      role.id === undefined ? [] : [{ label: role.name, value: role.id }],
    );
    departmentOptions.value = departments.flatMap((department) =>
      department.id === undefined
        ? []
        : [
            {
              label: `${department.name}（#${department.id}）`,
              value: department.id,
            },
          ],
    );
  } catch (error) {
    loadFailed.value = true;
    pageError.value = errorText(error);
  } finally {
    loading.value = false;
  }
}

function addRule(config: ApprovalConfig) {
  const rule = newRule(config);
  config.rules = [...(config.rules ?? []), rule];
  expandedRules.value = [...expandedRules.value, rule.id];
}

function removeRule(config: ApprovalConfig, id: string) {
  config.rules = config.rules?.filter((rule) => rule.id !== id);
  expandedRules.value = expandedRules.value.filter((key) => key !== id);
}

async function save() {
  if (!canEdit.value || loading.value) return;
  pageError.value = configError(changedConfigs.value);
  if (pageError.value) return;
  saving.value = true;
  try {
    applyConfigs(await saveApprovalConfigs(changedConfigs.value));
    message.success('已保存。新提交的单据将按已启用的规则匹配。');
  } catch (error) {
    pageError.value = errorText(error);
  } finally {
    saving.value = false;
  }
}

function openTemplatePrompt() {
  templateError.value = '';
  templatePrompt.value = true;
}

async function prepareTemplate() {
  const current = activeConfig.value;
  if (!current || !canPrepareTemplate.value || !canEdit.value || loading.value)
    return;
  preparingTemplate.value = true;
  templateError.value = '';
  try {
    const preparedConfigs = await preparePurchaseRequestTemplate();
    const prepared = preparedConfigs.find(
      (config) => config.docType === current.docType,
    );
    if (!prepared?.processCode)
      throw new Error('未读取到钉钉模板编码，请刷新配置后核对。');
    current.processCode = prepared.processCode;
    const snapshot = savedSnapshot.value[current.docType];
    if (snapshot) {
      const saved: ApprovalConfig = JSON.parse(snapshot);
      saved.processCode = prepared.processCode;
      savedSnapshot.value[current.docType] = JSON.stringify(saved);
    }
    templatePrompt.value = false;
    message.success('采购申请钉钉模板已准备');
  } catch (error) {
    templateError.value = errorText(error);
  } finally {
    preparingTemplate.value = false;
  }
}

onMounted(load);
</script>

<template>
  <Page auto-content-height>
    <div class="approval-config">
      <Space class="toolbar" wrap>
        <label for="approval-config-type">单据类型</label>
        <Select
          id="approval-config-type"
          v-model:value="activeDocType"
          :options="configOptions"
          :disabled="loading || loadFailed"
          style="width: 230px"
        />
        <Button v-if="canEdit" :disabled="loading" @click="importOpen = true">
          导入金智规则
        </Button>
        <Button
          v-if="canUpdate"
          :disabled="!canEdit || loading || !hasUnsavedEdits"
          :loading="saving"
          type="primary"
          @click="save"
        >
          保存配置
        </Button>
        <Button
          v-if="hasAccessByRoles(['super_admin'])"
          @click="printSettingsOpen = true"
        >
          单据打印模板
        </Button>
      </Space>

      <Alert v-if="pageError" :message="pageError" type="error" show-icon>
        <template v-if="loadFailed" #action>
          <Button size="small" :loading="loading" @click="load">重试</Button>
        </template>
      </Alert>

      <Spin :spinning="loading">
        <Card v-if="activeConfig" :title="activeConfig.name" size="small">
          <template #extra>
            <Space v-if="activeConfig.supportsRuntime !== false">
              <span>{{
                activeConfig.docType === 'SHIPMENT_NOTE'
                  ? '发送钉钉抄送'
                  : '走钉钉审批'
              }}</span>
              <Switch
                v-model:checked="activeConfig.enabled"
                :disabled="!canEdit"
              />
            </Space>
            <Tag v-else>待接入业务</Tag>
          </template>

          <div class="config-content">
            <Alert
              v-if="activeConfig.docType === 'PAYMENT'"
              type="info"
              show-icon
              message="每笔采购付款都需审批。请启用钉钉审批，并配置原有审批节点作为默认流程。"
            />
            <Alert
              v-if="
                activeConfig.docType === 'SHIPMENT_NOTE' &&
                activeConfig.supportsRuntime !== false
              "
              type="info"
              show-icon
              message="发货规则只配置抄送。发货登记完成后，系统向收件人发送钉钉通知。"
            />
            <Alert
              v-if="activeConfig.supportsRuntime === false"
              message="该单据尚未接入运行。可保存和核对配置草稿。"
              type="info"
              show-icon
            />
            <Space v-else wrap>
              <span>
                {{
                  activeConfig.docType === 'PAYMENT'
                    ? '人民币专属规则起审金额'
                    : '人民币低于此金额免审批'
                }}
              </span>
              <InputNumber
                :disabled="!canEdit"
                :min="0"
                :value="activeConfig.minAmount ?? undefined"
                placeholder="留空无金额门槛"
                string-mode
                style="width: 170px"
                @update:value="activeConfig.minAmount = $event"
              />
              <span
                v-if="activeConfig.docType !== 'SHIPMENT_NOTE'"
                class="muted"
              >
                钉钉模板 {{ activeConfig.processCode ?? '保存启用时创建' }}
              </span>
              <Button
                v-if="canPrepareTemplate"
                :disabled="!canEdit || loading"
                :loading="preparingTemplate"
                size="small"
                @click="openTemplatePrompt"
              >
                准备钉钉模板
              </Button>
            </Space>

            <section aria-label="匹配规则">
              <div class="section-heading">
                <strong>匹配规则</strong>
                <span class="muted">
                  优先级数值较小的规则先匹配。指定人员或部门均可命中发起范围。
                </span>
                <Button
                  v-if="canEdit"
                  size="small"
                  @click="addRule(activeConfig)"
                >
                  添加规则
                </Button>
              </div>
              <Collapse
                v-if="sortedRules.length"
                v-model:active-key="expandedRules"
                :destroy-inactive-panel="false"
              >
                <CollapsePanel v-for="rule in sortedRules" :key="rule.id">
                  <template #header>
                    <Space wrap>
                      <span>{{ rule.priority }} · {{ rule.name || '新规则' }}</span>
                      <Tag
                        :color="
                          rule.enabled && activeConfig.enabled
                            ? 'green'
                            : 'default'
                        "
                      >
                        {{
                          rule.enabled
                            ? activeConfig.enabled
                              ? '已启用'
                              : '等待单据启用'
                            : '草稿'
                        }}
                      </Tag>
                      <Tag
                        v-if="
                          rule.priorityReviewRequired ||
                          rule.importIssues?.length
                        "
                        color="warning"
                      >
                        待核对
                      </Tag>
                    </Space>
                  </template>
                  <template v-if="canEdit" #extra>
                    <Button
                      danger
                      size="small"
                      type="text"
                      @click.stop="removeRule(activeConfig, rule.id)"
                    >
                      删除规则
                    </Button>
                  </template>
                  <ApprovalRuleEditor
                    :editable="canEdit"
                    :reimbursement="activeConfig.docType === 'REIMBURSEMENT'"
                    :supports-runtime="activeConfig.supportsRuntime !== false"
                    :rule="rule"
                    :department-options="departmentOptions"
                    :role-options="roleOptions"
                    :user-options="userOptions"
                  />
                </CollapsePanel>
              </Collapse>
              <div v-else class="muted">暂无匹配规则</div>
            </section>

            <section
              v-if="activeConfig.supportsRuntime !== false"
              aria-label="原有审批节点"
            >
              <div class="section-heading">
                <strong>原有审批节点</strong>
                <span class="muted">
                  {{
                    activeConfig.docType === 'PAYMENT'
                      ? '默认流程必填。未匹配规则或低于专属规则起审金额时使用原有审批节点。'
                      : '未启用匹配规则时使用原有审批节点。'
                  }}
                </span>
              </div>
              <ApprovalNodeTable
                v-model="activeConfig.nodes"
                :editable="canEdit"
                :role-options="roleOptions"
                :user-options="userOptions"
              />
            </section>
          </div>
        </Card>
      </Spin>
    </div>

    <ApprovalImportDialog
      v-if="canUpdate"
      v-model:open="importOpen"
      :has-unsaved-edits="hasUnsavedEdits"
      :department-options="departmentOptions"
      :user-options="userOptions"
      @imported="applyImported"
    />
    <Modal
      :open="templatePrompt"
      :closable="!preparingTemplate"
      :mask-closable="!preparingTemplate"
      :keyboard="!preparingTemplate"
      :cancel-button-props="{ disabled: preparingTemplate }"
      :ok-button-props="{ disabled: !canPrepareTemplate || loading }"
      :confirm-loading="preparingTemplate"
      title="准备采购申请钉钉模板"
      ok-text="确认准备"
      @cancel="!preparingTemplate && (templatePrompt = false)"
      @ok="prepareTemplate"
    >
      <p>
        此操作只在钉钉准备采购申请模板，普通采购申请的审批开关和现有规则保持当前设置。历史补审仍需在合同中逐单确认移交。
      </p>
      <Alert
        v-if="templateError"
        :message="templateError"
        type="error"
        show-icon
      />
    </Modal>
    <PrintTemplateSettings
      v-if="printSettingsOpen"
      @close="printSettingsOpen = false"
    />
  </Page>
</template>

<style scoped>
.approval-config,
.config-content {
  display: grid;
  gap: 16px;
}

.section-heading {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin-bottom: 8px;
}

.muted {
  color: var(--ant-color-text-secondary, #8c8c8c);
}
</style>
