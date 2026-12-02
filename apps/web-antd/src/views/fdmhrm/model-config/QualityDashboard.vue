<script setup lang="ts">
import type { QualityPeriod, QualityReport } from '#/api/fdmhrm/model-config';

import { computed, reactive, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  message,
  Modal,
  Select,
  Table,
} from 'ant-design-vue';

import {
  confirmQualitySample,
  getQualityReport,
  nominateQualitySample,
  withdrawQualitySample,
} from '#/api/fdmhrm/model-config';

import { documentDigest, draftDigest, draftLines, fraction } from './quality';

const props = defineProps<{
  companyId: number;
  scene: string;
  sceneLabel: string;
}>();
const now = new Date();
const month = ref(
  `${String(now.getFullYear())}-${String(now.getMonth() + 1).padStart(2, '0')}`,
);
const period = computed<QualityPeriod>(() => ({
  companyId: props.companyId,
  scene: props.scene,
  month: month.value,
}));
const report = ref<QualityReport>();
const loading = ref(false);
let sequence = 0;
const modal = ref(false);
const signingId = ref('');
const saving = ref(false);
const proof = ref<File>();
const empty = () => ({
  observations: '',
  actions: '',
  finalObs: '',
  finalActions: '',
  used: undefined as 0 | 1 | undefined,
  checked: undefined as number | undefined,
  wrong: undefined as number | undefined,
});
const form = reactive(empty());
let opened: QualityPeriod | undefined;
function close() {
  modal.value = false;
  proof.value = undefined;
  Object.assign(form, empty());
  opened = undefined;
  signingId.value = '';
}
async function load() {
  const version = ++sequence;
  report.value = undefined;
  loading.value = false;
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month.value)) return;
  loading.value = true;
  try {
    const result = await getQualityReport(period.value);
    if (version === sequence) report.value = result;
  } finally {
    if (version === sequence) loading.value = false;
  }
}
watch(
  period,
  () => {
    close();
    void load();
  },
  { immediate: true },
);
const terminal = computed(() => {
  const r = report.value;
  return r ? r.succeeded + r.failed + r.canceled + r.uncertain : 0;
});
const metrics = computed(() => {
  const r = report.value;
  if (!r) return [];
  return [
    [
      '调用归属',
      `${String(r.registered)} 笔 HR 登记，${r.unmatched} 笔未匹配模型中心归属`,
    ],
    ['成功率', `${fraction(r.succeeded, terminal.value)}，分母为已结束调用`],
    [
      '模型状态',
      `成功 ${r.succeeded}，失败 ${r.failed}，已取消 ${
        r.canceled
      }，提交结果未知 ${r.uncertain}，处理中 ${r.pending}`,
    ],
    ['已执行重试', `${r.retryAttempts} 次，涉及 ${r.retryCalls} 笔调用`],
    [
      '终态耗时',
      r.latencySamples
        ? `平均 ${(r.latencyTotalSeconds / r.latencySamples).toFixed(
            1,
          )} 秒，最长 ${r.latencyMaxSeconds} 秒，覆盖 ${r.latencySamples} / ${
            terminal.value
          } 笔`
        : '未测（缺少可匹配的终态事件）',
    ],
    [
      '预算拦截',
      r.budgetObservation === 'OBSERVED'
        ? `单次上限 ${r.singleCallBlocks} 个请求，租户月额度 ${r.monthlyLimitBlocks} 个请求，含重试共 ${r.blockedAttempts} 次。`
        : '此期间无可核对的预算拦截记录。观察启用前的历史无法回填。',
    ],
    [
      '联系方式、长号码或外链拦截',
      `已记录 ${r.restrictedOutputs} 个输出，按调用去重`,
    ],
    ['已检查成功输出', fraction(r.checked, r.succeeded)],
    ['结构符合率', fraction(r.structured, r.checked)],
    [
      '证据引用符合率',
      `${fraction(
        r.evidencePassed,
        r.evidenceEligible,
      )}，分母为具备可检查结构的输出`,
    ],
    ['可展示草稿', `${r.publishable} 份，通过结构、证据及内容限制校验`],
    ['双人抽样覆盖', fraction(r.reviewed, r.publishable)],
    [
      '抽样事实错误率',
      `${fraction(r.factsWrong, r.factsChecked)}，按已双签核查的观察项计`,
    ],
    ['人工编辑率', `${fraction(r.edited, r.adopted)}，按已双签且采用的草稿计`],
  ];
});
function start(id = '') {
  close();
  if (!globalThis.crypto?.subtle) {
    message.warning(
      '抽样核验需要支持本地摘要的安全连接，请通过 HTTPS 或本机地址打开。',
    );
    return;
  }
  opened = { ...period.value };
  signingId.value = id;
  modal.value = true;
}
function attach(event: Event) {
  const input = event.target as HTMLInputElement;
  const next = input.files?.[0];
  if (!next || next.size === 0 || next.size > 20 * 1024 * 1024) {
    input.value = '';
    proof.value = undefined;
    message.warning('选择 1 字节至 20 MB 的审签凭证。');
    return;
  }
  proof.value = next;
}
const canSign = computed(
  () =>
    !!proof.value &&
    form.used !== undefined &&
    draftLines(form.observations).length > 0 &&
    (form.used === 0 ||
      draftLines(form.finalObs).length + draftLines(form.finalActions).length >
        0) &&
    Number.isInteger(form.checked) &&
    Number.isInteger(form.wrong) &&
    Number(form.checked) >= 1 &&
    Number(form.checked) <= draftLines(form.observations).length &&
    Number(form.wrong) >= 0 &&
    Number(form.wrong) <= Number(form.checked),
);
async function sign() {
  if (saving.value || !canSign.value || !proof.value || !opened) return;
  const snapshot = opened;
  const id = signingId.value;
  saving.value = true;
  try {
    const [originalHash, adoptedHash, documentHash] = await Promise.all([
      draftDigest(form.observations, form.actions),
      form.used ? draftDigest(form.finalObs, form.finalActions) : null,
      documentDigest(proof.value),
    ]);
    if (snapshot !== opened) return;
    const data = {
      ...snapshot,
      originalHash,
      adoptedHash,
      documentHash,
      checkedCount: form.checked!,
      errorCount: form.wrong!,
    };
    await (id ? confirmQualitySample(id, data) : nominateQualitySample(data));
    message.success(id ? '双人核验已完成' : '已登记，等待另一治理人员独立核对');
    if (snapshot === opened) {
      close();
      await load();
    }
  } finally {
    saving.value = false;
  }
}
async function withdraw(id: string) {
  await withdrawQualitySample(id, period.value);
  await load();
}
</script>
<template>
  <Card class="mt-4" title="AI 用量与质量">
    <div class="mb-4 flex flex-wrap items-center gap-3">
      <span>{{ sceneLabel }}</span><label>HR 登记月份
        <Input v-model:value="month" type="month" style="width: 160px" /></label>
      <Button :loading="loading" @click="load">刷新</Button>
    </div>
    <template v-if="report">
      <dl class="grid gap-x-4 gap-y-3 md:grid-cols-[10rem_1fr]">
        <template v-for="[name, value] in metrics" :key="name">
          <dt class="font-medium">{{ name }}</dt>
          <dd>{{ value }}</dd>
        </template>
      </dl>
      <h3 class="mb-2 mt-5">结算币种与费用</h3>
      <Table
        size="small"
        :pagination="false"
        row-key="currency"
        :data-source="report.costs"
      >
        <Table.Column title="币种" data-index="currency" /><Table.Column
          title="已计量笔数"
          data-index="measuredCount"
        /><Table.Column
          title="实测总额"
          data-index="measuredCost"
        /><Table.Column
          title="仅估算笔数"
          data-index="estimatedCount"
        /><Table.Column title="估算总额" data-index="estimatedCost" />
      </Table>
      <p class="my-2">
        终态中有
        {{ report.missingCost }}
        笔缺少可归集费用或币种。每笔优先使用实际计量，实测与估算分别统计。
      </p>
      <div class="mb-2 mt-5 flex items-center justify-between">
        <h3>人工抽样审签</h3>
        <Button @click="start()">登记已核对草稿</Button>
      </div>
      <p class="mb-2">
        从原业务办理中选择已核对的实际草稿。两人独立核验后计入样本，结果仅代表这些样本。下表显示最近
        50 笔，指标覆盖全月。
      </p>
      <Table
        size="small"
        :pagination="false"
        :data-source="report.samples"
        row-key="sampleId"
      >
        <Table.Column title="样本编号" data-index="sampleId" /><Table.Column
          title="状态"
        >
          <template #default="{ record }">
            {{ record.status === 'APPROVED' ? '已双签' : '待复核' }}
          </template>
        </Table.Column>
        <Table.Column title="操作">
          <template #default="{ record }">
            <Button
              v-if="record.canWithdraw"
              type="link"
              @click="withdraw(record.sampleId)"
            >
              撤回本人登记
            </Button>
            <Button
              v-else-if="record.status === 'PENDING'"
              type="link"
              @click="start(record.sampleId)"
            >
              独立核验
            </Button>
          </template>
        </Table.Column>
      </Table>
    </template>
    <Modal
      :open="modal"
      :title="signingId ? '独立核验样本' : '登记抽样'"
      :confirm-loading="saving"
      :ok-button-props="{ disabled: !canSign }"
      :mask-closable="false"
      destroy-on-close
      @cancel="close"
      @ok="sign"
    >
      <Alert
        class="mb-3"
        type="info"
        show-icon
        message="从有权查看的业务记录逐行复制观察、建议，选择该次审签凭证。正文与文件留在本机，服务器只接收摘要、核查数量及结论。"
      />
      <Form layout="vertical" :disabled="saving">
        <Form.Item label="原草稿观察（每项一行，保持原序）">
          <Input.TextArea
            v-model:value="form.observations"
            :rows="3"
            :maxlength="8000"
          />
        </Form.Item>
        <Form.Item label="原草稿建议（每项一行，保持原序）">
          <Input.TextArea
            v-model:value="form.actions"
            :rows="2"
            :maxlength="8000"
          />
        </Form.Item>
        <Form.Item label="本次核查的观察项数">
          <InputNumber
            v-model:value="form.checked"
            :min="1"
            :max="8"
            :precision="0"
          />
        </Form.Item>
        <Form.Item label="有事实错误的已核查项数">
          <InputNumber
            v-model:value="form.wrong"
            :min="0"
            :max="form.checked ?? 8"
            :precision="0"
          />
        </Form.Item>
        <Form.Item label="业务采用情况">
          <Select
            v-model:value="form.used"
            :options="[
              { label: '采用', value: 1 },
              { label: '未采用', value: 0 },
            ]"
          />
        </Form.Item>
        <template v-if="form.used">
          <Form.Item label="实际采用的观察（每项一行）">
            <Input.TextArea
              v-model:value="form.finalObs"
              :maxlength="8000"
            />
</Form.Item><Form.Item label="实际采用的建议（每项一行）">
            <Input.TextArea
              v-model:value="form.finalActions"
              :maxlength="8000"
            />
          </Form.Item>
        </template>
        <Form.Item label="归档核验凭证（两位审签人使用同一份文件）">
          <input type="file" @change="attach" />
        </Form.Item>
      </Form>
    </Modal>
  </Card>
</template>
