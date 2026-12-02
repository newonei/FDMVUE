<script setup lang="ts">
import type {
  CandidateCheck,
  CandidateDecision,
  CandidateExportPurpose,
  CandidateImportLine,
  CandidateReceipt,
  CandidateReview,
} from '#/api/fdmhrm/candidate-exchange';

import { computed, onBeforeUnmount, ref } from 'vue';

import { buildUUID } from '@vben/utils';

import {
  Alert,
  Button,
  FormItem,
  Input,
  Modal,
  Select,
  Space,
} from 'ant-design-vue';

import {
  candidateVersion,
  confirmCandidates,
  exportCandidates,
  previewCandidates,
} from '#/api/fdmhrm/candidate-exchange';

import {
  candidateExportTsv,
  downloadCandidateWorkbook,
  downloadText,
  readCandidateFile,
  referencePattern,
  templateBody,
} from './candidate-exchange-file';

const props = defineProps<{
  companyId: number;
  deptId: number;
  ids: number[];
  page: number;
  scopeLabel: string;
  total: number;
}>();
const emit = defineEmits<{ close: []; imported: [] }>();
const rows = ref<CandidateImportLine[]>([]);
const checks = ref<CandidateCheck[]>([]);
const receipt = ref<CandidateReceipt>();
const reviews = ref<Record<string, Partial<CandidateReview>>>({});
const exportRef = ref('');
const importRef = ref('');
const purpose = ref<CandidateExportPurpose>('DIRECTORY_CHECK');
const busy = ref(false);
const errorMessage = ref('');
const notice = ref('');
let active = true;
let uploadTicket = 0;
let lastImport = '';
let importKey = '';
let lastExport = '';
let exportKey = '';
onBeforeUnmount(() => {
  active = false;
  ++uploadTicket;
});
const states = {
  NEW: '新增来源',
  REVIEW: '疑似同人，需核对',
  RECORDED: '来源已建档',
  SOURCE_CONFLICT: '来源档号已被不同资料使用',
};
const actions: Record<'SKIPPED' | CandidateDecision, string> = {
  CREATE: '新建候选',
  LINK_EXISTING: '使用既有候选',
  LINK_EARLIER: '使用本批前序候选',
  DISTINCT: '凭依据确认为不同人，新建',
  RECORDED: '沿用已登记结果',
  SKIP: '本行跳过',
  SKIPPED: '已跳过',
};
function choices(c: CandidateCheck): CandidateDecision[] {
  if (c.status === 'NEW') return ['CREATE', 'SKIP'];
  if (c.status === 'RECORDED') return ['RECORDED', 'SKIP'];
  if (c.status === 'SOURCE_CONFLICT') return ['SKIP'];
  const available: CandidateDecision[] = [];
  if (c.matches.length > 0) available.push('LINK_EXISTING');
  if (c.earlierSources.length > 0) available.push('LINK_EARLIER');
  if (!c.moreMatches) available.push('DISTINCT');
  return [...available, 'SKIP'];
}
const input = computed(() => ({
  companyId: props.companyId,
  deptId: props.deptId,
  schemaVersion: candidateVersion,
  rows: rows.value,
}));
const valid = computed(
  () =>
    checks.value.length > 0 &&
    referencePattern.test(importRef.value.trim()) &&
    checks.value.every((c) => {
      const r = reviews.value[c.sourceRef];
      if (!r?.decision || !choices(c).includes(r.decision)) return false;
      if (c.status !== 'REVIEW' || r.decision === 'SKIP') return true;
      if (!referencePattern.test(r.reviewRef?.trim() ?? '')) return false;
      if (r.decision === 'LINK_EXISTING')
        return c.matches.some(
          (m) => String(m.candidateId) === String(r.existingId),
        );
      if (r.decision === 'LINK_EARLIER')
        return (
          !!r.earlierSource &&
          c.earlierSources.includes(r.earlierSource) &&
          !!reviews.value[r.earlierSource]?.decision &&
          reviews.value[r.earlierSource]?.decision !== 'SKIP'
        );
      return r.decision === 'DISTINCT';
    }) &&
    checks.value.some((c) => reviews.value[c.sourceRef]?.decision !== 'SKIP'),
);
const pages = computed(() => Math.max(1, Math.ceil(props.total / 20)));
function clearChecks() {
  checks.value = [];
  reviews.value = {};
  receipt.value = undefined;
  lastImport = '';
}
async function fileChange(e: Event) {
  const el = e.target as HTMLInputElement;
  const file = el.files?.[0];
  el.value = '';
  if (!file) return;
  const ticket = ++uploadTicket;
  rows.value = [];
  clearChecks();
  errorMessage.value = '';
  notice.value = '';
  busy.value = true;
  try {
    const parsed = await readCandidateFile(file);
    if (active && ticket === uploadTicket) rows.value = parsed;
  } catch (error) {
    if (active && ticket === uploadTicket)
      errorMessage.value =
        error instanceof Error ? error.message : '文件读取失败';
  } finally {
    if (active && ticket === uploadTicket) busy.value = false;
  }
}
async function preview() {
  if (busy.value || rows.value.length === 0) return;
  busy.value = true;
  errorMessage.value = '';
  notice.value = '';
  clearChecks();
  try {
    const result = await previewCandidates(input.value);
    if (!active) return;
    if (
      result.length !== rows.value.length ||
      !result.every((c, i) => c.sourceRef === rows.value[i]?.sourceRef)
    )
      throw new Error('预览行与文件不一致，请刷新');
    for (const c of result) {
      let decision: CandidateDecision | undefined;
      if (c.status === 'NEW') decision = 'CREATE';
      else if (c.status === 'RECORDED') decision = 'RECORDED';
      else if (c.status === 'SOURCE_CONFLICT') decision = 'SKIP';
      reviews.value[c.sourceRef] = {
        sourceRef: c.sourceRef,
        fingerprint: c.fingerprint,
        decision,
      };
    }
    checks.value = result;
  } catch (error) {
    if (active)
      errorMessage.value = error instanceof Error ? error.message : '预览失败';
  } finally {
    if (active) busy.value = false;
  }
}
async function confirm() {
  if (!valid.value || busy.value || receipt.value) return;
  const decisions: CandidateReview[] = checks.value.map((c) => {
    const r = reviews.value[c.sourceRef]!;
    return {
      sourceRef: c.sourceRef,
      fingerprint: c.fingerprint,
      decision: r.decision!,
      existingId: r.decision === 'LINK_EXISTING' ? r.existingId : undefined,
      earlierSource:
        r.decision === 'LINK_EARLIER' ? r.earlierSource : undefined,
      reviewRef:
        c.status === 'REVIEW' && r.decision !== 'SKIP'
          ? r.reviewRef?.trim()
          : undefined,
    };
  });
  const payload = {
    input: input.value,
    approvalRef: importRef.value.trim(),
    reviews: decisions,
  };
  const anchor = JSON.stringify(payload);
  if (anchor !== lastImport) {
    lastImport = anchor;
    importKey = buildUUID();
  }
  busy.value = true;
  errorMessage.value = '';
  notice.value = '';
  try {
    const saved = await confirmCandidates({
      ...payload,
      requestKey: importKey,
    });
    if (active) {
      receipt.value = saved;
      emit('imported');
    }
  } catch (error) {
    if (active)
      errorMessage.value =
        error instanceof Error
          ? error.message
          : '提交未确认，可重试相同资料或重新预览';
  } finally {
    if (active) busy.value = false;
  }
}
async function download(format: 'TSV' | 'XLSX') {
  if (
    busy.value ||
    props.ids.length === 0 ||
    !referencePattern.test(exportRef.value.trim())
  )
    return;
  const payload = {
    companyId: props.companyId,
    deptId: props.deptId,
    purpose: purpose.value,
    approvalRef: exportRef.value.trim(),
    candidateIds: [...props.ids],
  };
  const anchor = JSON.stringify(payload);
  if (anchor !== lastExport) {
    lastExport = anchor;
    exportKey = buildUUID();
  }
  busy.value = true;
  errorMessage.value = '';
  notice.value = '';
  try {
    const result = await exportCandidates({
      ...payload,
      requestKey: exportKey,
    });
    if (!active) return;
    if (result.schemaVersion !== candidateVersion)
      throw new Error('导出字段版本已更新，请刷新管理端');
    if (result.rows.length > 0) {
      if (format === 'TSV')
        downloadText('候选目录.tsv', candidateExportTsv(result));
      else await downloadCandidateWorkbook(result);
    }
    notice.value = `本页导出 ${result.rows.length} 条，因储备联络授权不满足而排除 ${result.excluded} 条。`;
    lastExport = '';
  } catch (error) {
    if (active) {
      errorMessage.value = error instanceof Error ? error.message : '导出失败';
      lastExport = '';
    }
  } finally {
    if (active) busy.value = false;
  }
}
</script>
<template>
  <Modal
    open
    title="候选目录导入与导出"
    :footer="null"
    width="880px"
    @cancel="!busy && emit('close')"
  >
    <p>当前范围：{{ scopeLabel }}。</p>
    <Alert v-if="errorMessage" type="error" :message="errorMessage" show-icon />
    <Alert v-if="notice" type="success" :message="notice" show-icon />
    <h3>按来源档号导入候选人</h3>
    <p>
      下载 UTF-8 TSV 模板，保留前两行。每批 1 至 50 人，最多 128
      KiB。请逐行核对真实来源档号；同名或联系方式相似时再核对已有档案。用 Excel
      编辑时请先把联系方式列设为文本，以保留前导零。导入仅登记候选档案。
    </p>
    <Space wrap>
      <Button @click="downloadText('候选目录导入模板.tsv', templateBody)">
        下载导入模板
      </Button>
      <label>选择 TSV 文件
        <input type="file" accept=".tsv" :disabled="busy" @change="fileChange" /></label>
      <Button :disabled="busy || !rows.length" @click="preview">
        预览 {{ rows.length }} 行
      </Button>
    </Space>
    <div v-if="checks.length && !receipt">
      <article
        v-for="(c, i) in checks"
        :key="c.sourceRef"
        class="my-3 border-b pb-2"
      >
        <strong>第 {{ i + 3 }} 行 · {{ c.sourceRef }} · {{ rows[i]?.name }} ·
          {{ states[c.status] }}</strong>
        <p>
          {{ rows[i]?.contact }} · {{ rows[i]?.channel
          }}<template v-if="c.recordedId">
            · 既有候选 #{{ c.recordedId }}
          </template>
        </p>
        <p v-if="c.moreMatches">
          匹配超过 20 个，已列出优先匹配项。请在候选目录核对，必要时跳过本行。
        </p>
        <FormItem label="本行处置">
          <Select
            v-model:value="reviews[c.sourceRef]!.decision"
            :disabled="busy"
            :options="
              choices(c).map((value) => ({ value, label: actions[value] }))
            "
          />
        </FormItem>
        <FormItem
          v-if="reviews[c.sourceRef]?.decision === 'LINK_EXISTING'"
          label="已核实的既有候选"
        >
          <Select
            v-model:value="reviews[c.sourceRef]!.existingId"
            :disabled="busy"
            :options="
              c.matches.map((m) => ({
                value: m.candidateId,
                label: `#${m.candidateId} · ${m.name} · ${m.maskedContact}`,
              }))
            "
          />
        </FormItem>
        <FormItem
          v-if="reviews[c.sourceRef]?.decision === 'LINK_EARLIER'"
          label="已核实的本批前序来源"
        >
          <Select
            v-model:value="reviews[c.sourceRef]!.earlierSource"
            :disabled="busy"
            :options="
              c.earlierSources.map((value) => ({ value, label: value }))
            "
          />
        </FormItem>
        <FormItem
          v-if="
            c.status === 'REVIEW' &&
            reviews[c.sourceRef]?.decision &&
            reviews[c.sourceRef]?.decision !== 'SKIP'
          "
          label="同人核对依据编号"
        >
          <Input
            v-model:value="reviews[c.sourceRef]!.reviewRef"
            :disabled="busy"
            :maxlength="80"
          />
        </FormItem>
      </article>
      <FormItem label="本批接收工单或批准档号">
        <Input v-model:value="importRef" :disabled="busy" :maxlength="80" />
      </FormItem>
      <Button type="primary" :disabled="!valid || busy" @click="confirm">
        确认本批逐行处置
      </Button>
    </div>
    <div v-if="receipt" role="status">
      <strong>已确认本批候选档案</strong>
      <p v-for="r in receipt.rows" :key="r.sourceRef">
        {{ r.sourceRef }}
        {{ actions[r.action as keyof typeof actions] ?? r.action }}
        <template v-if="r.candidateId">· 候选 #{{ r.candidateId }}</template>
      </p>
    </div>
    <h3 class="mt-5">按用途导出当前页</h3>
    <p>
      当前筛选共 {{ total }} 条；本次限第 {{ page }} / {{ pages }} 页的
      {{ ids.length }} 条。{{
        page < pages ? '还有后续页，可回列表翻页后继续。' : '已到最后一页。'
      }}
    </p>
    <FormItem label="导出用途">
      <Select
        v-model:value="purpose"
        :disabled="busy"
        :options="[
          {
            value: 'DIRECTORY_CHECK',
            label: '招聘名录核对（编号、姓名、来源）',
          },
          { value: 'POOL_CONTACT', label: '有效储备联络（另含联系方式）' },
        ]"
      />
    </FormItem>
    <FormItem label="导出申请或用途凭据编号">
      <Input v-model:value="exportRef" :disabled="busy" :maxlength="80" />
    </FormItem>
    <Space>
      <Button
        :disabled="
          busy || !ids.length || !referencePattern.test(exportRef.trim())
        "
        @click="download('XLSX')"
      >
        导出本页 Excel
      </Button>
      <Button
        :disabled="
          busy || !ids.length || !referencePattern.test(exportRef.trim())
        "
        @click="download('TSV')"
      >
        导出本页 TSV
      </Button>
    </Space>
    <p class="mt-2">
      Excel 文件按文本保存原字段；TSV
      的联系方式和可能被视作公式的字段会加文本前缀。
    </p>
  </Modal>
</template>
