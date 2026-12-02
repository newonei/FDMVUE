<script setup lang="ts">
import type { EmployeePick, Filing, Rule } from '#/api/fdmhrm/pay-contribution';

import { computed, onScopeDispose, ref, watch } from 'vue';

import { useUserStore } from '@vben/stores';

import {
  Alert,
  Button,
  Input,
  Modal,
  Pagination,
  Select,
  Space,
  Tag,
} from 'ant-design-vue';

import {
  contributionEmployees,
  contributionFilings,
  contributionRules,
  reviewContribution,
} from '#/api/fdmhrm/pay-contribution';

import ContributionFilingForm from './ContributionFilingForm.vue';
import ContributionRuleForm from './ContributionRuleForm.vue';
import { money, payItems } from './format';
const props = defineProps<{
  companyId: number;
  deptId: number;
  initialMonth?: string;
  scopeLabel: string;
}>();
const emit = defineEmits<{ close: [] }>();
const scope = computed(() => ({
  companyId: props.companyId,
  deptId: props.deptId,
}));
const chosen = ref<EmployeePick>();
const filings = ref<Filing[]>([]);
const month = ref(props.initialMonth || '');
const people = ref<EmployeePick[]>([]);
const rules = ref<Rule[]>([]);
const wide = ref(false);
const busy = ref(false);
const errorMessage = ref('');
const fp = ref(1);
const ft = ref(0);
const loading = ref(false);
const newFiling = ref<Rule>();
const newRule = ref(false);
const note = ref('');
const notice = ref('');
const review = ref<{ id: number; kind: 'filings' | 'rules' }>();
const rp = ref(1);
const rt = ref(0);
const user = useUserStore();
const actor = computed(() =>
  Number(user.userInfo?.id ?? user.userInfo?.userId),
);
const status = { PENDING: '待复核', APPROVED: '已批准', REJECTED: '已退回' };
let alive = true;
let loadSeq = 0;
let searchSeq = 0;
function resetForms() {
  newRule.value = false;
  newFiling.value = undefined;
  review.value = undefined;
  note.value = '';
  notice.value = '';
}
async function load() {
  const seq = ++loadSeq;
  rules.value = [];
  filings.value = [];
  wide.value = false;
  errorMessage.value = '';
  rt.value = 0;
  ft.value = 0;
  loading.value = true;
  try {
    const [r, f] = await Promise.all([
      contributionRules(scope.value, rp.value),
      chosen.value && month.value
        ? contributionFilings(
            scope.value,
            chosen.value.id,
            month.value,
            fp.value,
          )
        : undefined,
    ]);
    if (seq !== loadSeq) return;
    rules.value = r.page.list;
    rt.value = r.page.total;
    wide.value = r.canMaintainRules;
    if (f) {
      filings.value = f.list;
      ft.value = f.total;
    }
  } catch (error) {
    if (seq === loadSeq)
      errorMessage.value =
        error instanceof Error ? error.message : '读取失败，请重试。';
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
}
async function search(q: string) {
  const seq = ++searchSeq;
  people.value = [];
  if (!month.value) return;
  try {
    const list = await contributionEmployees(scope.value, month.value, q);
    if (seq === searchSeq) people.value = list;
  } catch (error) {
    if (seq === searchSeq)
      errorMessage.value =
        error instanceof Error ? error.message : '当月员工读取失败';
  }
}
watch(
  [() => props.companyId, () => props.deptId, month],
  () => {
    resetForms();
    chosen.value = undefined;
    people.value = [];
    fp.value = 1;
    rp.value = 1;
    void search('');
  },
  { immediate: true, flush: 'sync' },
);
watch(
  [scope, rp, fp, chosen, month],
  () => {
    resetForms();
    void load();
  },
  { immediate: true, flush: 'sync' },
);
onScopeDispose(() => {
  alive = false;
  loadSeq++;
  searchSeq++;
});
function pick(id?: number) {
  chosen.value = people.value.find((x) => x.id === id);
  fp.value = 1;
}
function startReview(kind: 'filings' | 'rules', id: number) {
  resetForms();
  review.value = { kind, id };
}
function applicable(r: Rule) {
  return (
    r.status === 'APPROVED' &&
    !!month.value &&
    r.start_month <= month.value &&
    (!r.end_month || r.end_month >= month.value)
  );
}
async function saved(msg: string) {
  resetForms();
  notice.value = msg;
  await load();
}
async function decide(approve: boolean) {
  const target = review.value;
  if (!target || busy.value) return;
  if (!note.value.trim()) {
    errorMessage.value = '请填写本次复核的处理意见。';
    return;
  }
  const context = loadSeq;
  busy.value = true;
  try {
    await reviewContribution(
      scope.value,
      target.kind,
      target.id,
      approve,
      note.value.trim(),
    );
    if (alive && context === loadSeq) await saved('复核结果已保存');
  } catch (error) {
    if (alive && context === loadSeq)
      errorMessage.value =
        error instanceof Error ? error.message : '未能保存复核结果';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Modal
    open
    title="社保与公积金核对"
    width="1040px"
    :footer="null"
    @cancel="emit('close')"
  >
    <p>
      {{
        scopeLabel
      }}。每个地区规则分别计算单位和个人金额。未登记已批准的缴费资料时，原工资表仍可核对。
    </p>
    <Space wrap>
      <label>工资月份 <Input v-model:value="month" type="month" /></label>
      <Select
        :value="chosen?.id"
        show-search
        allow-clear
        :filter-option="false"
        :disabled="!month"
        placeholder="搜索当月在岗姓名或工号"
        style="width: 230px"
        :options="
          people.map((p) => ({
            value: p.id,
            label: `${p.name} · ${p.employee_no}`,
          }))
        "
        @search="search"
        @change="
          (v) => pick(v === null || v === undefined ? undefined : Number(v))
        "
      />
      <Button :loading="loading" @click="load">刷新</Button>
    </Space>
    <Alert v-if="errorMessage" type="error" :message="errorMessage" /><Alert
      v-if="notice"
      type="success"
      :message="notice"
    />
    <h3>公司地区规则</h3>
    <Button
      v-if="wide"
      @click="
        resetForms();
        newRule = true;
      "
    >
      提报规则版本
    </Button>
    <ContributionRuleForm
      v-if="newRule && wide"
      :scope="scope"
      :month="month"
      @close="newRule = false"
      @saved="saved('规则已提交，需另一位有全公司授权的核薪人员复核')"
    />
    <p v-if="!rules.length && !loading">当前未查到公司缴费规则。</p>
    <article v-for="r in rules" :key="r.id">
      <strong>{{ r.region }} · {{ r.family === 'FUND' ? '公积金' : '社保' }} #{{
          r.id
        }}</strong>&emsp;{{ r.start_month }} 至 {{ r.end_month || '后续换版' }}&emsp;<Tag>
        {{ status[r.status] }}
      </Tag>
      <details>
        <summary>核对险种、比例及凭据</summary>
        <p>
          批准依据 {{ r.approval_ref }}；提报账号 {{ r.submitted_by
          }}<template v-if="r.reviewed_by">
            ；复核账号 {{ r.reviewed_by }}，{{ r.review_note }}
</template><template v-if="r.replaces_id">
            ；修订自 #{{ r.replaces_id }}
</template>。
        </p>
        <p v-for="l in r.rates" :key="l.code">
          {{ l.label }}（{{ l.code }}）&emsp;基数 {{ money(l.minCents) }} 至
          {{
            l.maxCents === null || l.maxCents === undefined
              ? '未设上限'
              : money(l.maxCents)
          }}
          元；单位 {{ l.employerPercent }}%，个人 {{ l.personalPercent }}%。
        </p>
      </details>
      <Space>
        <Button
          v-if="r.status === 'PENDING' && wide && actor !== r.submitted_by"
          size="small"
          @click="startReview('rules', r.id)"
        >
          复核规则
        </Button>
        <Button
          v-if="chosen && applicable(r)"
          size="small"
          @click="
            resetForms();
            newFiling = r;
          "
        >
          按此规则申报员工基数
        </Button>
      </Space>
    </article>
    <Pagination
      v-if="rt > 10"
      v-model:current="rp"
      :total="rt"
      :page-size="10"
      :show-size-changer="false"
    />
    <h3>员工当月缴费申报</h3>
    <p v-if="!chosen">
      选择工资月份和员工后，查看或申报本月的参保地区、实际基数与确认版本。
    </p>
    <template v-else>
      <p>{{ chosen.name }} · {{ chosen.employee_no }} · {{ month }}</p>
      <ContributionFilingForm
        v-if="newFiling"
        :key="newFiling.id"
        :employee="chosen"
        :month="month"
        :scope="scope"
        :rule="newFiling"
        @close="newFiling = undefined"
        @saved="saved('员工申报已提交，需另一名核薪人员复核')"
      />
      <p v-if="!filings.length && !loading">此员工当月暂无缴费申报。</p>
      <article v-for="f in filings" :key="f.id">
        <strong>{{ f.region }} · {{ f.family === 'FUND' ? '公积金' : '社保' }} · 申报
          #{{ f.id }}</strong>&emsp;规则 #{{ f.rule_id }}&emsp;<Tag>{{ status[f.status] }}</Tag>
        <p>
          {{
            f.rates
              .map((l) => `${l.label} ${money(f.bases[l.code])} 元`)
              .join(' · ')
          }}；依据 {{ f.approval_ref }}。
        </p>
        <p v-for="(decision, item) in f.resolutions" :key="item">
          {{ payItems[String(item)] ?? item }} 定薪 #{{ decision.planId }} ·
          {{ decision.basis === 'REGIONAL' ? '采用地区复算' : '采用个人定薪' }}
          · {{ decision.approvalRef }}
        </p>
        <p>
          提报账号 {{ f.submitted_by
          }}<template v-if="f.reviewed_by">
            ；复核账号 {{ f.reviewed_by }}，{{ f.review_note }}
</template><template v-if="f.replaces_id">
            ；修订自 #{{ f.replaces_id }}
</template>。
        </p>
        <Button
          v-if="f.status === 'PENDING' && actor !== f.submitted_by"
          size="small"
          @click="startReview('filings', f.id)"
        >
          复核申报
        </Button>
      </article>
      <Pagination
        v-if="ft > 10"
        v-model:current="fp"
        :total="ft"
        :page-size="10"
        :show-size-changer="false"
      />
    </template>
    <fieldset v-if="review">
      <legend>
        复核{{ review.kind === 'rules' ? '规则' : '员工申报' }} #{{ review.id }}
      </legend>
      <Input
        v-model:value="note"
        placeholder="核对依据与处理意见"
        :maxlength="240"
      />
      <Space>
        <Button type="primary" :loading="busy" @click="decide(true)">
          批准
</Button><Button :disabled="busy" @click="decide(false)">退回</Button><Button @click="review = undefined">取消</Button>
      </Space>
    </fieldset>
  </Modal>
</template>
<style scoped>
h3,
fieldset {
  margin-top: 16px;
}

article {
  padding: 10px 0;
  border-bottom: 1px solid var(--ant-color-border-secondary, #ddd);
}

article p {
  margin: 5px 0;
}

details {
  margin: 4px 0;
}
</style>
