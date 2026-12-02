<script setup lang="ts">
import type {
  TaxCalculation,
  TaxContext,
  TaxFiling,
  TaxRule,
} from '#/api/fdmhrm/wage-tax';

import { computed, onScopeDispose, ref, watch } from 'vue';

import { useUserStore } from '@vben/stores';

import {
  Alert,
  Button,
  Input,
  Modal,
  Pagination,
  Space,
  Tag,
} from 'ant-design-vue';

import {
  previewTaxFiling,
  reviewTax,
  taxContext,
  taxRules,
} from '#/api/fdmhrm/wage-tax';

import { money, payItems } from './format';
import { modes, taxRequestKey, taxStates } from './wage-tax-format';
import WageTaxCalculation from './WageTaxCalculation.vue';
import WageTaxFilingForm from './WageTaxFilingForm.vue';
import WageTaxLedger from './WageTaxLedger.vue';
import WageTaxRuleForm from './WageTaxRuleForm.vue';
const props = defineProps<{
  companyId: number;
  deptId: number;
  scopeLabel: string;
  trialId?: number;
}>();
const emit = defineEmits<{ close: [] }>();
const actor = computed(() =>
  Number(user.userInfo?.id ?? user.userInfo?.userId),
);
const user = useUserStore();
const scope = computed(() => ({
  companyId: props.companyId,
  deptId: props.deptId,
}));
const context = ref<TaxContext>();
const eligible = ref<string[]>([]);
const filingRule = ref<TaxRule>();
const page = ref(1);
const ruleForm = ref(false);
const rules = ref<TaxRule[]>([]);
const total = ref(0);
const wide = ref(false);
const approvalPreview = ref<TaxCalculation>();
const busy = ref(false);
const errorMessage = ref('');
const loading = ref(false);
const note = ref('');
const notice = ref('');
const review = ref<{ id: number; kind: 'filings' | 'rules' }>();
let action = 0;
let serial = 0;
function closeForms() {
  action++;
  ruleForm.value = false;
  filingRule.value = undefined;
  review.value = undefined;
  approvalPreview.value = undefined;
  busy.value = false;
  note.value = '';
}
async function load() {
  const seq = ++serial;
  closeForms();
  context.value = undefined;
  rules.value = [];
  wide.value = false;
  eligible.value = [];
  total.value = 0;
  errorMessage.value = '';
  loading.value = true;
  try {
    const [result, employee] = await Promise.all([
      taxRules(scope.value, page.value),
      props.trialId ? taxContext(props.trialId) : Promise.resolve(undefined),
    ]);
    if (seq !== serial) return;
    if (
      employee &&
      (employee.companyId !== props.companyId ||
        employee.deptId !== props.deptId)
    )
      throw new Error('所选试算与当前组织不符');
    rules.value = result.page.list;
    total.value = result.page.total;
    eligible.value = result.eligibleIncomeCodes;
    wide.value = result.canManageCompany;
    context.value = employee;
  } catch (error) {
    if (seq === serial)
      errorMessage.value =
        error instanceof Error ? error.message : '读取工薪核验资料失败';
  } finally {
    if (seq === serial) loading.value = false;
  }
}
watch(
  [() => props.companyId, () => props.deptId, () => props.trialId],
  () => {
    notice.value = '';
    if (page.value === 1) {
      void load();
    } else {
      page.value = 1;
    }
  },
  { immediate: true, flush: 'sync' },
);
watch(page, () => void load(), { flush: 'sync' });
onScopeDispose(() => {
  serial++;
  action++;
});
function saved(info: string) {
  notice.value = info;
  void load();
}
async function startReview(
  kind: 'filings' | 'rules',
  id: number,
  f?: TaxFiling,
) {
  closeForms();
  review.value = { kind, id };
  errorMessage.value = '';
  if (!f) return;
  const token = action;
  busy.value = true;
  try {
    const result = await previewTaxFiling({
      trialId: f.sourceTrialId,
      ruleId: f.ruleId,
      sourceHash: f.sourceHash,
      paidOn: f.paidOn,
      filingRef: f.filingRef,
      ledger: f.ledger,
      requestKey: taxRequestKey(),
    });
    if (token === action) approvalPreview.value = result;
  } catch (error) {
    if (token === action)
      errorMessage.value =
        error instanceof Error
          ? error.message
          : '无法核实原试算来源，可退回后重新登记';
  } finally {
    if (token === action) busy.value = false;
  }
}
async function decide(approve: boolean) {
  if (busy.value || !review.value) return;
  if (!note.value.trim()) {
    errorMessage.value = '请填写核对意见或退回依据';
    return;
  }
  const token = action;
  busy.value = true;
  errorMessage.value = '';
  try {
    await reviewTax(
      review.value.kind,
      review.value.id,
      scope.value,
      approve,
      note.value.trim(),
    );
    if (token === action)
      saved(
        approve
          ? '已独立复核。员工申报核准后，请回到当月快照重新试算，已结算期间通过后期追补入账。'
          : '已退回，请核对依据后另提新版本。',
      );
  } catch (error) {
    if (token === action)
      errorMessage.value =
        error instanceof Error ? error.message : '复核未完成，可重试';
  } finally {
    if (token === action) busy.value = false;
  }
}
</script>
<template>
  <Modal
    open
    :title="trialId ? '登记与复核工薪个税' : '工薪个税规则'"
    :width="850"
    :footer="null"
    @cancel="emit('close')"
  >
    <p>
      {{ scopeLabel
      }}<template v-if="context">
        · 员工档案 #{{ context.employeeId }} · 工资所属
        {{ context.wageMonth }} · 试算 #{{ trialId }}
      </template>
    </p>
    <Alert v-if="notice" type="success" :message="notice" /><Alert
      v-if="errorMessage"
      type="error"
      :message="errorMessage"
    />
    <Space>
      <Button :loading="loading" @click="load">刷新</Button><Button
        v-if="wide"
        @click="
          closeForms();
          ruleForm = true;
        "
      >
        登记扣缴规则版本
      </Button>
    </Space>
    <WageTaxRuleForm
      v-if="ruleForm"
      :scope="scope"
      :income-codes="eligible"
      @close="ruleForm = false"
      @saved="saved('规则已提交，由另一名有公司全范围授权的核薪人员复核。')"
    />
    <h3>扣缴主体与规则版本</h3>
    <p v-if="!rules.length && !loading">
      当前没有可核对的规则。既有试算沿用原工资行个税。
    </p>
    <article v-for="r in rules" :key="r.id">
      <strong>{{ r.payerRef }} · {{ modes[r.mode] }}</strong>
      <Tag>{{ taxStates[r.status] }}</Tag>
      <p>
        规则 #{{ r.id }} · 实际扣缴月 {{ r.startMonth }} 至
        {{ r.endMonth || '长期' }} · 批准档号 {{ r.approvalRef }}。
      </p>
      <details>
        <summary>税档、应税工资项及核准记录</summary>
        <p v-for="(b, i) in r.brackets" :key="i">
          第 {{ i + 1 }} 档 ·
          {{
            b.upperCents === null || b.upperCents === undefined
              ? '无上限'
              : `含上限 ${money(b.upperCents)} 元`
          }}
          · {{ b.ratePercent }}% · 速算扣除 {{ money(b.quickCents) }} 元。
        </p>
        <p>
          收入工资项
          {{
            r.incomeCodes.map((i) => payItems[i] ?? i).join('、') ||
            '使用独立核准的收入凭据'
          }}。提报账号 {{ r.submittedBy
          }}<template v-if="r.reviewedBy">
            ，复核账号 {{ r.reviewedBy }}，{{ r.reviewNote }}
</template><template v-if="r.replacesId">，修订自 #{{ r.replacesId }}</template>。
        </p>
      </details>
      <Space>
        <Button
          v-if="r.status === 'PENDING' && wide && r.submittedBy !== actor"
          size="small"
          @click="startReview('rules', r.id)"
        >
          复核规则
        </Button>
        <Button
          v-if="context && r.status === 'APPROVED'"
          size="small"
          @click="
            closeForms();
            filingRule = r;
          "
        >
          按此规则登记员工扣缴
        </Button>
      </Space>
    </article>
    <Pagination
      v-if="total > 10"
      v-model:current="page"
      :total="total"
      :page-size="10"
      :show-size-changer="false"
    />
    <WageTaxFilingForm
      v-if="trialId && context && filingRule"
      :key="filingRule.id"
      :trial-id="trialId"
      :context="context"
      :rule="filingRule"
      @close="filingRule = undefined"
      @saved="
        saved(
          '本次员工资料已提交，须由另一名核薪人员核对支付日、前期实扣及当期工资来源。',
        )
      "
    />
    <h3>员工扣缴资料</h3>
    <p v-if="!trialId">
      从员工当月的工资试算详情进入「登记与复核工薪个税」，可按实际支付日选择扣缴规则。
    </p>
    <p v-else-if="!loading && context && !context.filings.length">
      此工资期暂无扣缴资料，原工资行个税尚未独立复算。
    </p>
    <article v-for="f in context?.filings" :key="f.id">
      <strong>{{ f.payerRef }} · 申报 #{{ f.id }}</strong>
      <Tag>{{ taxStates[f.status] }}</Tag>
      <p>
        支付日 {{ f.paidOn }}，扣缴月 {{ f.taxMonth }}，工资行
        {{ f.payrollRowId }} v{{ f.payrollVersion }}，试算 #{{
          f.sourceTrialId
        }}，规则 #{{ f.ruleId }}，档号 {{ f.filingRef }}。
      </p>
      <details>
        <summary>计税来源与复核记录</summary>
        <WageTaxLedger :ledger="f.ledger" />
        <p>
          提报账号 {{ f.submittedBy
          }}<template v-if="f.reviewedBy">
            ，复核账号 {{ f.reviewedBy }}，{{ f.reviewNote }}
</template><template v-if="f.replacesId">
            ，修订自申报 #{{ f.replacesId }}
</template>。
        </p>
      </details>
      <Button
        v-if="f.status === 'PENDING' && f.submittedBy !== actor"
        size="small"
        @click="startReview('filings', f.id, f)"
      >
        核对员工申报
      </Button>
    </article>
    <fieldset v-if="review">
      <legend>
        独立复核{{ review.kind === 'rules' ? '规则' : '员工申报' }} #{{
          review.id
        }}
      </legend>
      <WageTaxCalculation
        v-if="approvalPreview"
        :calculation="approvalPreview"
      />
      <Input
        v-model:value="note"
        :maxlength="240"
        placeholder="核验的依据与意见"
      /><Space>
        <Button
          type="primary"
          :disabled="busy || (review.kind === 'filings' && !approvalPreview)"
          @click="decide(true)"
        >
          批准
</Button><Button :disabled="busy" @click="decide(false)">退回</Button><Button @click="closeForms">取消复核</Button>
      </Space>
    </fieldset>
  </Modal>
</template>
<style scoped>
article {
  padding: 8px 0;
  border-bottom: 1px solid var(--ant-color-border-secondary, #ddd);
}

h3,
fieldset {
  margin-top: 16px;
}

p {
  margin: 6px 0;
}

details {
  margin: 5px 0;
}
</style>
