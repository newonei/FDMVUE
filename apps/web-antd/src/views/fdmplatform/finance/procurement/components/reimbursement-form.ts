import type { ExpenseDraft, FinanceDraft } from '../model';

import type {
  ExpenseInvoiceRecognition,
  ReimbursementGroup,
} from '#/api/fdmplatform/expense';

import BigNumber from 'bignumber.js';

import { submissionFilesError } from '#/api/fdmplatform/submission-files';

import {
  currencyScale,
  financeDraft,
  financePayload,
  newExpense,
} from '../model';

export interface ReimbursementLine extends ExpenseDraft {
  localKey: string;
  pendingFiles: File[];
}
export interface ReimbursementDraft extends FinanceDraft {
  expenseEntityId: string;
  expenses: ReimbursementLine[];
}
export interface ReimbursementError {
  field: string;
  message: string;
}
export const EXPENSE_INVOICE_ACCEPT = '.pdf,.xml';
const MAX_EXPENSE_INVOICE_BYTES = 20 * 1024 * 1024;
const MAX_EXPENSE_INVOICE_FILES = 10;

export function pendingFileKey(file: File) {
  return JSON.stringify([file.name, file.size, file.lastModified, file.type]);
}

export function expenseInvoiceFilesError(
  files: readonly File[],
  pending: readonly File[],
) {
  if (files.length > MAX_EXPENSE_INVOICE_FILES) return '每次最多识别 10 张发票';
  for (const file of files) {
    if (!/\.(pdf|xml)$/i.test(file.name))
      return `${file.name} 不支持识别，请选择带文字层的 PDF 或数电 XML 发票`;
    if (file.size <= 0 || file.size > MAX_EXPENSE_INVOICE_BYTES)
      return `${file.name} 大小须大于 0 且不超过 20 MB`;
  }
  return submissionFilesError([...pending, ...files], true);
}

export function localDate() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function reimbursementLine(
  key: string,
  source: Partial<ExpenseDraft> = {},
): ReimbursementLine {
  return {
    ...newExpense(),
    // 全公司都用，不预选类别，免得行政的办公用品被默认记成运输。
    category: '',
    expenseDate: localDate(),
    ...source,
    localKey: key,
    pendingFiles: [],
  };
}
export function reimbursementDraft(
  source: Record<string, unknown>,
  nextKey: () => string,
): ReimbursementDraft {
  const expenses = Array.isArray(source.expenses)
    ? source.expenses.map((line) => ({
        ...line,
        category: line.category ?? '',
      }))
    : [];
  const draft = financeDraft({ ...source, expenses });
  return {
    ...draft,
    expenseEntityId: String(source.expenseEntityId ?? ''),
    expenses:
      draft.expenses.length > 0
        ? draft.expenses.map((line) => reimbursementLine(nextKey(), line))
        : [
            reimbursementLine(nextKey(), {
              contractId: draft.contractId,
              orderId: draft.orderId,
            }),
          ],
  };
}
export function copyReimbursementLine(
  line: ReimbursementLine,
  key: string,
): ReimbursementLine {
  return {
    ...line,
    localKey: key,
    id: undefined,
    sourceKey: undefined,
    evidenceRefs: [],
    pendingFiles: [],
  };
}
export function reimbursementFiles(draft: ReimbursementDraft) {
  return draft.expenses.flatMap((line) => line.pendingFiles);
}

function isPlaceholder(line: ReimbursementLine, draft: ReimbursementDraft) {
  return (
    !line.id &&
    !line.sourceKey &&
    !line.category &&
    !line.amount &&
    (!line.expenseDate || line.expenseDate === localDate()) &&
    !line.remark &&
    line.contractId === draft.contractId &&
    line.orderId === draft.orderId &&
    !line.contractItemId &&
    line.evidenceRefs.length === 0 &&
    line.pendingFiles.length === 0
  );
}

function invoiceFields(
  recognition: ExpenseInvoiceRecognition | undefined,
  currency: string,
  categories: ReadonlySet<unknown>,
) {
  const invoiceNo = recognition?.invoiceNo?.trim();
  const date = recognition?.invoiceDate ?? '';
  const amount = new BigNumber(recognition?.amount ?? '');
  const category = recognition?.category;
  return {
    amount:
      currency.trim().toUpperCase() === 'CNY' &&
      amount.isFinite() &&
      amount.gt(0) &&
      (amount.decimalPlaces() ?? 0) <= 2
        ? amount.toFixed(amount.decimalPlaces() ?? 0)
        : '',
    category: category && categories.has(category) ? category : '',
    expenseDate:
      /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= localDate() ? date : '',
    remark: [
      recognition?.itemName?.trim(),
      recognition?.sellerName?.trim(),
      invoiceNo ? `发票号 ${invoiceNo}` : '',
    ]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 1000),
    sourceKey: invoiceNo ? `reimbursement-invoice:${invoiceNo}` : undefined,
  };
}

export function appendReimbursementInvoices(
  draft: ReimbursementDraft,
  invoices: readonly { file: File; recognition?: ExpenseInvoiceRecognition }[],
  categories: ReadonlySet<unknown>,
  savedFiles: ReadonlyMap<string, Pick<File, 'name' | 'size'>>,
  nextKey: () => string,
) {
  const original = draft.expenses[0];
  const placeholder =
    draft.expenses.length === 1 && original && isPlaceholder(original, draft)
      ? original
      : undefined;
  const invoiceLines = new Map(
    draft.expenses.map((line) => [line.sourceKey, line]),
  );
  const newLines = new Set<string>();
  const reviewFiles: string[] = [];
  let attached = 0;
  let duplicates = 0;

  for (const { file, recognition } of invoices) {
    const fields = invoiceFields(recognition, draft.currency, categories);
    let line = fields.sourceKey
      ? invoiceLines.get(fields.sourceKey)
      : undefined;
    if (line) {
      const matchingPending = line.pendingFiles.some(
        (pending) => pendingFileKey(pending) === pendingFileKey(file),
      );
      const matchingSaved = line.evidenceRefs.some((reference) => {
        const saved = savedFiles.get(reference);
        return saved?.name === file.name && saved.size === file.size;
      });
      if (matchingPending || matchingSaved) {
        duplicates++;
        continue;
      }
      if (newLines.has(line.localKey)) {
        line.amount ||= fields.amount;
        line.category ||= fields.category;
        line.expenseDate ||= fields.expenseDate;
      }
    } else {
      line = reimbursementLine(nextKey(), {
        contractId: draft.contractId,
        orderId: draft.orderId,
        ...fields,
      });
      if (placeholder && newLines.size === 0) draft.expenses.splice(0, 1, line);
      else draft.expenses.push(line);
      newLines.add(line.localKey);
      if (fields.sourceKey) invoiceLines.set(fields.sourceKey, line);
    }
    line.pendingFiles.push(file);
    attached++;
    if (
      !recognition?.recognized ||
      !line.amount ||
      !line.category ||
      !line.expenseDate
    )
      reviewFiles.push(file.name);
  }
  return { attached, duplicates, lines: newLines.size, reviewFiles };
}

export function reimbursementPayload(
  draft: ReimbursementDraft,
): Record<string, unknown> {
  const payload = financePayload('REIMBURSEMENT', draft);
  let fileIndex = 0;
  return {
    ...payload,
    currency: draft.currency.trim().toUpperCase(),
    expenseEntityId: draft.expenseEntityId || undefined,
    expenses: (payload.expenses as Record<string, unknown>[]).map(
      (line, index) => {
        const files = draft.expenses[index]!.pendingFiles;
        return files.length > 0
          ? { ...line, evidenceFileIndexes: files.map(() => fileIndex++) }
          : line;
      },
    ),
  };
}
export function reimbursementTotal(draft: ReimbursementDraft) {
  let total = new BigNumber(0);
  for (const line of draft.expenses) {
    const amount = new BigNumber(line.amount || 0);
    if (
      !amount.isFinite() ||
      amount.isNegative() ||
      (amount.decimalPlaces() ?? 0) > currencyScale(draft.currency)
    )
      return '—';
    total = total.plus(amount);
  }
  return total.toFixed(currencyScale(draft.currency));
}
export function validateReimbursement(
  draft: ReimbursementDraft,
  submit: boolean,
  today = localDate(),
  group: ReimbursementGroup = 'GENERAL',
): ReimbursementError | undefined {
  const missing = (field: string, message: string) => ({ field, message });
  if (!/^[A-Z]{3}$/.test(draft.currency.trim().toUpperCase()))
    return missing('currency', '请选择报销币种');
  if (submit) {
    if (!draft.name.trim()) return missing('name', '请填写报销主题');
    if (!draft.payerEntityId) return missing('payerEntityId', '请选择付款公司');
    if (draft.expenses.length === 0)
      return missing('expenses', '请添加至少一项费用');
  }
  for (const [index, line] of draft.expenses.entries()) {
    const fail = (field: string, text: string) =>
      missing(
        `line-${line.localKey}-${field}`,
        `第 ${index + 1} 项费用：${text}`,
      );
    const amount = new BigNumber(line.amount);
    if ((submit || line.amount) && (!amount.isFinite() || !amount.gt(0)))
      return fail('amount', '金额须大于零');
    if (
      amount.isFinite() &&
      (amount.decimalPlaces() ?? 0) > currencyScale(draft.currency)
    )
      return fail(
        'amount',
        `${draft.currency} 金额最多保留 ${currencyScale(draft.currency)} 位小数`,
      );
    if (submit && !line.expenseDate) return fail('date', '请选择费用日期');
    if (line.expenseDate && line.expenseDate > today)
      return fail('date', '费用日期不能晚于今天');
    if (submit && line.category === 'PURCHASE')
      return fail('category', '采购货款请使用采购请款');
    if (submit && !line.category) return fail('category', '请选择费用类别');
    if (submit && line.category === 'OTHER' && !line.remark?.trim())
      return fail('remark', '选「其他」时请写清用途');
    if (submit && group === 'CONTRACT' && !line.contractId?.trim())
      return fail('source', '请选择合同或关联合同的采购单');
    if (submit && line.contractId && !line.contractItemId)
      return fail('product', '关联合同时请选择归属产品');
    if (
      submit &&
      line.evidenceRefs.length === 0 &&
      line.pendingFiles.length === 0
    )
      return fail('file', '请上传或选择至少一份报销凭证');
  }
  if (submit) {
    if (!draft.advanceUserName.trim())
      return missing('advanceUserName', '请填写实际垫付人');
    if (!draft.payeeName.trim()) return missing('payeeName', '请填写收款人');
    if (!draft.payeeAccount.trim())
      return missing('payeeAccount', '请填写收款账户');
  }
}
