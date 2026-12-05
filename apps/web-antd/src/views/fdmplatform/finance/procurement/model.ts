import type {
  ProcurementFinanceRecord,
  ProcurementFinanceType,
} from '#/api/fdmplatform/procurement-finance';

import BigNumber from 'bignumber.js';

import { documentLabel } from '../../document-label';

export const financeTitles: Record<ProcurementFinanceType, string> = {
  PAYMENT_PLAN: '付款计划',
  REQUEST: '采购请款单',
  PAYMENT: '采购付款记录',
  REIMBURSEMENT: '费用报销单',
  COST_ALLOCATION: '采购成本归集',
};
export const financeRoutes: Record<ProcurementFinanceType, string> = {
  PAYMENT_PLAN: '/caiwu/platform-procurement-requests',
  REQUEST: '/caiwu/platform-procurement-requests',
  PAYMENT: '/caiwu/platform-procurement-payments',
  REIMBURSEMENT: '/caiwu/platform-procurement-reimbursements',
  COST_ALLOCATION: '/caiwu/platform-procurement-costs',
};
export const actionNames: Record<string, string> = {
  ATTACHMENT_DELETE: '删除凭证',
  COMPLETE_MIGRATED_PAYMENT: '补齐原付款资料',
  UPDATE: '保存草稿',
  SUBMIT: '提交生效',
  ACTIVATE: '提交生效',
  APPROVE: '历史批准',
  REJECT: '历史退回',
  WITHDRAW: '撤回并编辑',
  CANCEL: '取消单据',
  CONFIRM: '确认',
  REVERSE: '退款 / 冲销',
  REDUCE_REMAINING: '调整未付款余额',
  SET_NO_INVOICE: '设置无需发票',
};
export interface PeriodDraft {
  id?: string;
  name: string;
  payerEntityId: string;
  amount: string;
  dueDate: string;
  condition: string;
}
export interface ExpenseDraft {
  id?: string;
  sourceKey?: string;
  contractId: string;
  orderId: string;
  contractItemId: string;
  category: string;
  amount: string;
  expenseDate: string;
  evidenceRefs: string[];
  remark: string;
}
export interface AllocationDraft {
  entityId: string;
  amount: string;
  percentage: string;
}
export interface GroupDraft {
  sourceLineId: string;
  mode: 'AMOUNT' | 'PERCENT';
  baseAmount?: string;
  allocations: AllocationDraft[];
}
export interface FinanceDraft {
  name: string;
  contractId: string;
  orderId: string;
  currency: string;
  amount: string;
  payerEntityId: string;
  remark: string;
  evidenceRefs: string[];
  planId: string;
  periodId: string;
  dueDate: string;
  payeeName: string;
  payeeAccount: string;
  agencyReason: string;
  advanceUserName: string;
  sourceDocumentId: string;
  paidAt: string;
  payerAccount: string;
  payerBankAccountId?: number;
  existingJournalEntryId?: number;
  sourceType: 'PURCHASE_ORDER' | 'REIMBURSEMENT';
  costScope: 'ORDER' | 'PRODUCT';
  costDate: string;
  taxTreatment: string;
  policyVersion: string;
  periods: PeriodDraft[];
  expenses: ExpenseDraft[];
  groups: GroupDraft[];
}
const strings = [
  'name',
  'contractId',
  'orderId',
  'currency',
  'amount',
  'payerEntityId',
  'remark',
  'planId',
  'periodId',
  'dueDate',
  'payeeName',
  'payeeAccount',
  'agencyReason',
  'advanceUserName',
  'sourceDocumentId',
  'paidAt',
  'payerAccount',
  'costDate',
  'taxTreatment',
  'policyVersion',
] as const;
export function newExpense(): ExpenseDraft {
  return {
    contractId: '',
    orderId: '',
    contractItemId: '',
    category: 'TRANSPORT',
    amount: '',
    expenseDate: '',
    evidenceRefs: [],
    remark: '',
  };
}
export function expenseEvidenceRefs(
  expense: Record<string, unknown>,
): string[] {
  const refs = Array.isArray(expense.evidenceRefs)
    ? expense.evidenceRefs
    : [expense.evidenceRef];
  return [
    ...new Set(
      refs.filter(
        (ref): ref is string => typeof ref === 'string' && ref.trim() !== '',
      ),
    ),
  ];
}
export function newGroup(): GroupDraft {
  return {
    sourceLineId: '',
    mode: 'AMOUNT',
    allocations: [{ entityId: '', amount: '', percentage: '' }],
  };
}
export function financeDraft(
  value: Record<string, unknown> = {},
): FinanceDraft {
  const result = Object.fromEntries(
    strings.map((key) => [key, String(value[key] ?? '')]),
  ) as unknown as FinanceDraft;
  result.currency ||= 'CNY';
  result.payerBankAccountId =
    typeof value.payerBankAccountId === 'number'
      ? value.payerBankAccountId
      : undefined;
  result.existingJournalEntryId =
    typeof value.existingJournalEntryId === 'number'
      ? value.existingJournalEntryId
      : undefined;
  result.sourceType =
    value.sourceType === 'REIMBURSEMENT' ? 'REIMBURSEMENT' : 'PURCHASE_ORDER';
  result.costScope = value.costScope === 'PRODUCT' ? 'PRODUCT' : 'ORDER';
  result.evidenceRefs = Array.isArray(value.evidenceRefs)
    ? value.evidenceRefs.map(String)
    : [];
  result.periods = (Array.isArray(value.periods) ? value.periods : []).map(
    (row) => ({
      ...row,
      amount: String(row.amount ?? ''),
      dueDate: row.dueDate ?? '',
      condition: row.condition ?? '',
    }),
  );
  result.expenses = (Array.isArray(value.expenses) ? value.expenses : []).map(
    (row) => ({
      ...newExpense(),
      ...row,
      amount: String(row.amount ?? ''),
      evidenceRefs: expenseEvidenceRefs(row),
    }),
  );
  result.groups = (Array.isArray(value.groups) ? value.groups : []).map(
    (row) => ({
      ...newGroup(),
      ...row,
      baseAmount:
        row.baseAmount === undefined ? undefined : String(row.baseAmount),
      allocations: (row.allocations ?? []).map(
        (entry: Record<string, unknown>) => ({
          entityId: String(entry.entityId ?? ''),
          amount: String(entry.amount ?? ''),
          percentage: String(entry.percentage ?? ''),
        }),
      ),
    }),
  );
  return result;
}
export function financePayload(
  type: ProcurementFinanceType,
  value: FinanceDraft,
): Record<string, unknown> {
  const base = {
    name: value.name,
    contractId: value.contractId || undefined,
    orderId: value.orderId || undefined,
    currency: value.currency,
    payerEntityId: value.payerEntityId || undefined,
    remark: value.remark,
    evidenceRefs: value.evidenceRefs,
  };
  if (type === 'PAYMENT_PLAN')
    return {
      ...base,
      periods: value.periods.map((period) => ({
        id: period.id,
        name: period.name,
        condition: period.condition,
        amount: period.amount || undefined,
        dueDate: period.dueDate || undefined,
        payerEntityId: period.payerEntityId || undefined,
      })),
    };
  if (type === 'REQUEST')
    return {
      ...base,
      planId: value.planId || undefined,
      periodId: value.periodId || undefined,
      amount: value.amount || undefined,
      dueDate: value.dueDate || undefined,
      payeeName: value.payeeName,
      payeeAccount: value.payeeAccount,
      agencyReason: value.agencyReason,
    };
  if (type === 'PAYMENT')
    return {
      ...base,
      sourceDocumentId: value.sourceDocumentId,
      amount: value.amount || undefined,
      paidAt: value.paidAt || undefined,
      payerAccount: value.payerAccount,
      payerBankAccountId: value.payerBankAccountId,
      existingJournalEntryId: value.payerBankAccountId
        ? value.existingJournalEntryId
        : undefined,
      payeeName: value.payeeName,
      payeeAccount: value.payeeAccount,
    };
  if (type === 'REIMBURSEMENT')
    return {
      ...base,
      advanceUserName: value.advanceUserName,
      payerBankAccountId: value.payerEntityId
        ? value.payerBankAccountId
        : undefined,
      payeeName: value.payeeName,
      payeeAccount: value.payeeAccount,
      expenses: value.expenses.map((row) => ({
        id: row.id,
        sourceKey: row.sourceKey,
        category: row.category || undefined,
        evidenceRefs: [...row.evidenceRefs],
        remark: row.remark,
        amount: row.amount || undefined,
        contractId: row.contractId || undefined,
        orderId: row.orderId || undefined,
        contractItemId: row.contractItemId || undefined,
        expenseDate: row.expenseDate || undefined,
      })),
    };
  return {
    ...base,
    sourceType: value.sourceType,
    sourceDocumentId: value.sourceDocumentId || undefined,
    costScope: value.costScope,
    costDate: value.costDate || undefined,
    taxTreatment: value.taxTreatment,
    policyVersion: value.policyVersion,
    groups: value.groups.map((group) => ({
      sourceLineId: group.sourceLineId || undefined,
      mode: group.mode,
      allocations: group.allocations.map((row) => ({
        entityId: row.entityId,
        ...(group.mode === 'AMOUNT'
          ? { amount: row.amount || undefined }
          : { percentage: row.percentage || undefined }),
      })),
    })),
  };
}
export function allocationDifference(group: GroupDraft, baseAmount?: unknown) {
  const base = new BigNumber(String(baseAmount ?? group.baseAmount ?? 0));
  let total = new BigNumber(0);
  for (const row of group.allocations)
    total = total.plus(
      group.mode === 'AMOUNT' ? row.amount || 0 : row.percentage || 0,
    );
  const difference = (
    group.mode === 'AMOUNT' ? base : new BigNumber(100)
  ).minus(total);
  return difference.isFinite()
    ? difference.toFixed(difference.decimalPlaces() ?? 0)
    : '无效数字';
}
export function payableBalance(record: ProcurementFinanceRecord) {
  return String(record.summary?.availablePaymentAmount ?? '未计算');
}
export function financeRecordRoute(record: ProcurementFinanceRecord) {
  return {
    path: financeRoutes[record.type],
    query: {
      financeId: record.id,
      ...(record.type === 'PAYMENT_PLAN' ? { type: 'PAYMENT_PLAN' } : {}),
      ...(record.contractId ? { contractId: record.contractId } : {}),
      ...(record.orderId ? { orderId: record.orderId } : {}),
    },
  };
}

export function financeStatus(value: unknown) {
  return (
    (
      {
        DRAFT: '草稿',
        SUBMITTED: '待生效',
        APPROVED: '已生效',
        REJECTED: '待补充',
        CONFIRMED: '已确认',
        CANCELLED: '已取消',
        REVERSED: '已冲销',
        PARTIALLY_REVERSED: '部分退款 / 冲销',
      } as Record<string, string>
    )[String(value)] ?? String(value ?? '—')
  );
}
/** 钉钉审批中的单据只能在钉钉里同意或拒绝。 */
export const DINGTALK_STAGE = 'DINGTALK';
/** 采购付款审核和退回的按钮权限。 */
export const PAYMENT_AUDIT = 'fdmplatform:procurement-payments:audit';
/** 采购登记的付款等财务审核时的 approvalStage。 */
export const FINANCE_STAGE = 'FINANCE';
export function financeRecordStatus(record: {
  approvalStage?: unknown;
  migration?: unknown;
  sourceType?: unknown;
  status?: unknown;
  type?: unknown;
}) {
  if (record.status === 'SUBMITTED' && record.approvalStage === DINGTALK_STAGE)
    return '钉钉审批中';
  if (reviewedPayment(record)) return paymentStatus(record).label;
  return financeStatus(record.status);
}
/** 使用专用付款登记表单的单据。请款或报销生成的付款沿用包含来源的表单。 */
export function reviewedPayment(record: {
  migration?: unknown;
  sourceType?: unknown;
  type?: unknown;
}) {
  return (
    record.type === 'PAYMENT' &&
    !record.migration &&
    ['OTHER', 'PURCHASE_INVOICE', 'PURCHASE_ORDER'].includes(
      String(record.sourceType),
    )
  );
}
export type PaymentStep = 'DONE' | 'REGISTER' | 'REVIEW';
/** 付款记录的状态标签、颜色和走到哪一步（采购登记 → 财务审核 → 已付款）。 */
export function paymentStatus(record: {
  approvalStage?: unknown;
  status?: unknown;
}): { color: string; label: string; step: PaymentStep } {
  switch (record.status) {
    case 'CANCELLED': {
      return { color: 'default', label: '已取消', step: 'REGISTER' };
    }
    case 'CONFIRMED': {
      return { color: 'success', label: '已付款', step: 'DONE' };
    }
    case 'PARTIALLY_REVERSED': {
      return { color: 'orange', label: '部分退款', step: 'DONE' };
    }
    case 'REJECTED': {
      return { color: 'error', label: '财务退回', step: 'REGISTER' };
    }
    case 'REVERSED': {
      return { color: 'default', label: '已全额退款', step: 'DONE' };
    }
    case 'SUBMITTED': {
      return record.approvalStage === DINGTALK_STAGE
        ? { color: 'processing', label: '钉钉审批中', step: 'REVIEW' }
        : { color: 'processing', label: '待财务审核', step: 'REVIEW' };
    }
    default: {
      return { color: 'default', label: '草稿', step: 'REGISTER' };
    }
  }
}
/** 付款记录操作记录里的动作名。 */
export const paymentActionNames: Record<string, string> = {
  APPROVAL_TERMINATED: '钉钉审批已撤销',
  APPROVE: '财务确认付款',
  CANCEL: '取消',
  CONFIRM: '确认付款',
  CREATE: '登记',
  REJECT: '财务退回',
  REVERSE: '退款 / 冲销',
  SET_NO_INVOICE: '设置收票',
  SUBMIT: '提交付款审批',
  UPDATE: '修改',
  UPLOAD: '上传回单',
  WITHDRAW: '撤回',
};
/** 登记付款之后按实际状态提示。 */
export function paymentSavedMessage(record: {
  approvalStage?: unknown;
  code?: string;
  name?: string;
  status?: unknown;
}) {
  const subject = documentLabel(record, '');
  const name = subject ? `付款「${subject}」` : '付款';
  if (record.status === 'SUBMITTED' && record.approvalStage === DINGTALK_STAGE)
    return `${name}已提交钉钉审批，通过后计入已付`;
  if (record.status === 'SUBMITTED')
    return `${name}已提交财务审核，财务确认付款后计入已付`;
  if (record.status === 'CONFIRMED')
    return subject ? `已确认付款「${subject}」` : '已确认付款';
  if (record.status === 'DRAFT') return `${name}草稿已保存`;
  return `${name}已更新`;
}
/** 钉钉审批中的提示；发起失败时说明原因和处理办法。 */
export function dingTalkApprovalMessage(record: { approval?: unknown }) {
  const approval = record.approval as
    | null
    | undefined
    | { lastError?: string; processInstanceId?: string };
  if (approval?.lastError && !approval.processInstanceId)
    return `发起钉钉审批失败：${approval.lastError}。系统会自动重试，也可以撤回后重新提交。`;
  if (!approval?.processInstanceId) return '正在发起钉钉审批…';
  return '已提交钉钉审批，审批人可以在钉钉或本页「审批流程」里处理。';
}
/** 报销单的状态按审批走到哪一步显示。 */
export function expenseStatus(record: {
  approvalStage?: unknown;
  status?: unknown;
}) {
  if (record.status === 'SUBMITTED' && record.approvalStage === DINGTALK_STAGE)
    return '钉钉审批中';
  if (record.status === 'SUBMITTED')
    return record.approvalStage === 'MANAGER' ? '待负责人审批' : '待财务审核';
  if (record.status === 'APPROVED') return '已通过';
  if (record.status === 'REJECTED') return '已退回';
  return financeStatus(record.status);
}
export const expenseActionNames: Record<string, string> = {
  APPROVAL_TERMINATED: '钉钉审批已撤销',
  APPROVE: '同意',
  CREATE: '创建',
  REJECT: '退回',
  SUBMIT: '提交审批',
  UPDATE: '修改',
  UPLOAD: '上传凭证',
  WITHDRAW: '撤回',
  CANCEL: '取消单据',
  ACTIVATE: '提交生效',
  REDUCE_REMAINING: '调整未付款余额',
};
export function allocationPreview(
  group: GroupDraft,
  baseValue: unknown,
  currency: string,
) {
  const base = new BigNumber(String(baseValue ?? group.baseAmount ?? 0));
  let scale = 2;
  try {
    scale =
      new Intl.NumberFormat('zh-CN', {
        style: 'currency',
        currency,
      }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    scale = 2;
  }
  let sum = new BigNumber(0);
  let percentages = new BigNumber(0);
  for (const entry of group.allocations)
    percentages = percentages.plus(entry.percentage || 0);
  return group.allocations.map((entry, index) => {
    const raw =
      group.mode === 'PERCENT'
        ? base
            .multipliedBy(entry.percentage || 0)
            .dividedBy(100)
            .decimalPlaces(scale, BigNumber.ROUND_HALF_UP)
        : new BigNumber(entry.amount || 0);
    const amount =
      group.mode === 'PERCENT' &&
      index === group.allocations.length - 1 &&
      percentages.eq(100)
        ? base.minus(sum)
        : raw;
    sum = sum.plus(amount);
    let percentage: BigNumber;
    if (group.mode === 'PERCENT')
      percentage = new BigNumber(entry.percentage || 0);
    else if (base.isZero()) percentage = new BigNumber(0);
    else percentage = amount.multipliedBy(100).dividedBy(base).decimalPlaces(8);
    return {
      amount: amount.isFinite() ? amount.toFixed(scale) : '—',
      percentage: percentage.isFinite()
        ? percentage.toFixed(percentage.decimalPlaces() ?? 0)
        : '—',
      roundingAdjustment: amount.minus(raw).isFinite()
        ? amount.minus(raw).toFixed(scale)
        : '—',
    };
  });
}
export function currencyScale(currency: string) {
  try {
    return (
      new Intl.NumberFormat('zh-CN', {
        style: 'currency',
        currency,
      }).resolvedOptions().maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}
export function procurementLineAmount(
  line: Record<string, unknown>,
  currency = 'CNY',
) {
  return procurementLineValue(line, currency).toFixed(
    currencyScale(currency),
    BigNumber.ROUND_HALF_UP,
  );
}
export function procurementLineValue(
  line: Record<string, unknown>,
  currency = 'CNY',
) {
  const ordered = new BigNumber(String(line.quantity ?? 0));
  const effective = ordered.minus(String(line.cancelledQuantity ?? 0));
  if (line.agreedAmount === null || line.agreedAmount === undefined)
    return effective.multipliedBy(String(line.unitPrice ?? 0));
  if (!ordered.gt(0) || !effective.gt(0)) return new BigNumber(0);

  // 按原行总价和剩余数量分摊，金额按币种四舍五入一次。
  const scale = currencyScale(currency);
  const numerator = new BigNumber(String(line.agreedAmount))
    .shiftedBy(scale)
    .multipliedBy(effective);
  const units = numerator.dividedToIntegerBy(ordered);
  const roundUp = numerator.modulo(ordered).multipliedBy(2).gte(ordered);
  return units.plus(roundUp ? 1 : 0).shiftedBy(-scale);
}

export function procurementUnitPrice(value: unknown) {
  const price = new BigNumber(String(value ?? ''));
  return price.isFinite()
    ? price.toFormat(Math.max(2, price.decimalPlaces() ?? 0))
    : '—';
}
export function procurementOrderAmount(
  lines: Record<string, unknown>[],
  currency: string,
  additionalAmount?: unknown,
) {
  let total = new BigNumber(0);
  for (const line of lines)
    total = total.plus(procurementLineAmount(line, currency));
  const adjustment = new BigNumber(String(additionalAmount ?? 0));
  if (adjustment.isFinite()) total = total.plus(adjustment);
  return total.toFixed(currencyScale(currency));
}
export function hasPayableBalance(value: unknown) {
  const amount = new BigNumber(String(value ?? 0));
  return amount.isFinite() && amount.gt(0);
}

export function allocationGroupsAfterSourceChange(
  groups: GroupDraft[],
  previousId: string,
  nextId: string,
) {
  return previousId === nextId ? groups : [newGroup()];
}

/** 付款分类（金智「付款分类」）；可手填其他。 */
export const paymentMethods = [
  '公对公转账',
  '现金',
  '个人账户转账',
  '承兑汇票',
];

/** 付款记录下属付款发票的收票状态。 */
export const invoiceStates: Record<string, { color: string; label: string }> = {
  INVOICED: { color: 'success', label: '已收票' },
  PARTIAL: { color: 'processing', label: '部分收票' },
  PENDING: { color: 'warning', label: '未收票' },
  NOT_REQUIRED: { color: 'default', label: '无需发票' },
};

export interface PaymentForm {
  amount?: string;
  paidAt?: string;
  payerEntityId?: string;
  payerAccount?: string;
  payerBankAccountId?: number;
  existingJournalEntryId?: number;
  paymentMethod?: string;
  payeeName?: string;
  payeeAccount?: string;
  remark?: string;
  noInvoice?: boolean;
}

/** 登记付款记录前的必填检查；available 为本单最多还能登记的金额（未读到时不限制）。 */
export function paymentFormProblem(
  form: PaymentForm,
  today: string,
  available?: unknown,
) {
  const amount = new BigNumber(form.amount ?? '');
  if (!amount.isFinite() || !amount.gt(0)) return '请填写付款金额';
  const limit = new BigNumber(String(available ?? ''));
  if (limit.isFinite() && amount.gt(limit))
    return `付款金额超过未付金额，最多还可登记 ${limit.toFormat(2)}`;
  if (!form.paidAt) return '请选择付款日期';
  if (form.paidAt > today) return '付款日期不能晚于今天';
  if (!form.payerEntityId) return '请选择所属公司（付款公司）';
  if (!form.payerBankAccountId && !form.payerAccount?.trim())
    return '请填写付款方式（付款账户）';
  if (!form.payeeName?.trim()) return '请填写收款方';
  return '';
}

/** 付款主体的默认付款账户：开户行 + 账号末四位，和金智「付款方式」一样好认。 */
export function payerAccountLabel(entity?: {
  bankAccount?: string;
  bankName?: string;
}) {
  if (!entity?.bankName && !entity?.bankAccount) return '';
  const account = (entity.bankAccount ?? '').replaceAll(/\s/g, '');
  const tail = account.length > 4 ? account.slice(-4) : account;
  return tail
    ? `${entity.bankName ?? ''}（${tail}）`.trim()
    : (entity.bankName ?? '');
}

/** 新付款带入上一笔的付款公司、账户和收款方，分期付款不用每次重填。 */
export function paymentDefaults(
  previous: Array<Record<string, unknown>>,
  supplierName?: string,
): PaymentForm {
  const last = previous
    .filter((row) => row.sourceType === 'PURCHASE_ORDER')
    .toSorted((a, b) =>
      String(b.paidAt ?? '').localeCompare(String(a.paidAt ?? '')),
    )[0];
  const text = (value: unknown) =>
    typeof value === 'string' && value ? value : undefined;
  return {
    payerEntityId: text(last?.payerEntityId),
    payerAccount: text(last?.payerAccount),
    paymentMethod: text(last?.paymentMethod) ?? '公对公转账',
    payeeName: text(last?.payeeName) ?? supplierName,
    payeeAccount: text(last?.payeeAccount),
  };
}
