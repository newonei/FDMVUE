<script setup lang="ts">
import type { HrmOption } from '#/api/fdmhrm/directory';
import type { ModelScene } from '#/api/fdmhrm/model-config';

import { computed, onMounted, ref, watch } from 'vue';

import { useAccess } from '@vben/access';

import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  message,
  Select,
  Spin,
  Switch,
  Table,
} from 'ant-design-vue';

import { getHrmDirectoryOptions } from '#/api/fdmhrm/directory';
import { getModelScenes, saveModelScene } from '#/api/fdmhrm/model-config';

import HrmWorkspace from '../shared/HrmWorkspace.vue';
import AccessCounts from './AccessCounts.vue';
import ModelRetention from './ModelRetention.vue';
import PriceReview from './PriceReview.vue';
import QualityDashboard from './QualityDashboard.vue';
const { hasAccessByCodes } = useAccess();

const choices = [
  ['HRM_RECRUIT_INTERVIEW', '面试提纲'],
  ['HRM_PERFORMANCE_REVIEW', '绩效面谈'],
  ['HRM_GROWTH_PLAN', '成长计划'],
  ['HRM_PAYROLL_VARIANCE', '核薪差异说明'],
  ['HRM_ORG_INSIGHT', '组织分析'],
  ['HRM_POLICY_QA', '员工制度问答'],
].map(([value, label]) => ({ value: value!, label: label! }));
const companies = ref<HrmOption[]>([]);
const company = ref<number>();
const scene = ref(choices[0]!.value);
const route = ref('');
const cap = ref<number>();
const enabled = ref(false);
const rows = ref<ModelScene[]>([]);
const loading = ref(false);
const saving = ref(false);
let epoch = 0;
const canSave = computed(
  () =>
    company.value &&
    /^[\w.:-]{1,96}$/.test(route.value.trim()) &&
    Number(cap.value) > 0,
);
function populate() {
  const row = rows.value.find((item) => item.scene === scene.value);
  route.value = row?.routeKey ?? '';
  cap.value = row?.maxCost;
  enabled.value = row?.enabled ?? false;
}
async function reload() {
  const version = ++epoch;
  rows.value = [];
  populate();
  if (!company.value) return;
  loading.value = true;
  try {
    const response = await getModelScenes(company.value);
    if (version === epoch) {
      rows.value = response;
      populate();
    }
  } finally {
    if (version === epoch) loading.value = false;
  }
}
onMounted(async () => {
  const loaded = await getHrmDirectoryOptions();
  companies.value = loaded.companies;
  if (companies.value.length === 1) company.value = companies.value[0]!.id;
});
watch(company, reload);
watch(scene, populate);
async function save() {
  if (!canSave.value || saving.value) return;
  saving.value = true;
  try {
    await saveModelScene({
      companyId: company.value!,
      scene: scene.value,
      routeKey: route.value.trim(),
      maxCost: cap.value!,
      enabled: enabled.value,
    });
    message.success('已保存场景策略');
    await reload();
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <HrmWorkspace section="人事配置" auto-content-height title="人事模型配置">
    <Card title="公司与分析场景">
      <Alert
        class="mb-4"
        type="info"
        show-icon
        message="填写模型中心已有的文本路由。启用前，请在模型中心为对应公司、场景和机密等级配置供应商策略及预算。"
      />
      <Form layout="vertical" :disabled="saving">
        <div class="grid gap-x-4 md:grid-cols-2">
          <Form.Item label="公司">
            <Select
              v-model:value="company"
              :options="companies"
              :field-names="{ label: 'name', value: 'id' }"
              placeholder="选择公司"
            />
          </Form.Item>
          <Form.Item label="业务场景">
            <Select v-model:value="scene" :options="choices" />
          </Form.Item>
        </div>
        <Spin :spinning="loading">
          <Form.Item label="模型中心路由编码">
            <Input v-model:value="route" :maxlength="96" />
          </Form.Item>
          <Form.Item label="单次费用上限（路由计费币种）">
            <InputNumber v-model:value="cap" :min="0.000001" :precision="6" />
          </Form.Item>
          <Form.Item label="启用该场景">
            <Switch v-model:checked="enabled" />
          </Form.Item>
          <Button
            type="primary"
            :disabled="!canSave || loading"
            :loading="saving"
            @click="save"
          >
            保存配置
          </Button>
        </Spin>
      </Form>
    </Card>
    <Card class="mt-4" title="本公司已配置的场景">
      <Table
        size="small"
        :data-source="rows"
        row-key="scene"
        :pagination="false"
      >
        <Table.Column title="场景" data-index="scene" />
        <Table.Column title="路由" data-index="routeKey" />
        <Table.Column title="费用上限" data-index="maxCost" />
        <Table.Column title="状态" key="enabled">
          <template #default="{ record }">
            {{ record.enabled ? '已启用' : '已停用' }}
          </template>
        </Table.Column>
      </Table>
    </Card>
    <PriceReview
      v-if="company && rows.some((r) => r.scene === scene)"
      :company-id="company"
      :scene="scene"
    />
    <ModelRetention v-if="company" :company-id="company" :scene="scene" />
    <QualityDashboard
      v-if="company"
      :company-id="company"
      :scene="scene"
      :scene-label="
        choices.find((item) => item.value === scene)?.label ?? scene
      "
    />
    <AccessCounts v-if="hasAccessByCodes(['fdmhrm:scope:manage'])" />
  </HrmWorkspace>
</template>
