/* eslint-disable vue/one-component-per-file -- Minimal control adapters exercise the real reimbursement editor. */
import type { PropType } from 'vue';

import type { ProcurementFinanceRecord } from '#/api/fdmplatform/procurement-finance';

import { createApp, defineComponent, h, nextTick, reactive, ref } from 'vue';

import { afterEach, describe, expect, it, vi } from 'vitest';

import ReimbursementForm from './ReimbursementForm.vue';

const mocks = vi.hoisted(() => ({ counter: 0 }));
vi.mock('#/api/fdmplatform', () => ({
  newIdempotencyKey: () => `line-${++mocks.counter}`,
}));
vi.mock('#/api/fdmplatform/expense', () => ({
  getExpenseContext: vi.fn().mockResolvedValue({
    userId: 1,
    userName: '申请人',
    departmentName: '行政部',
    reimbursementGroup: 'GENERAL',
    visibleReimbursementGroups: ['GENERAL'],
    lastPayee: { payeeName: '申请人', payeeAccount: '招行 6222' },
  }),
  getExpenseSource: vi.fn().mockResolvedValue({
    contractId: 'c',
    label: 'HT-1',
    products: [{ label: '样品', value: 'sku' }],
  }),
}));
vi.mock('#/api/fdmplatform/procurement-finance', () => ({
  downloadProcurementFinanceFile: vi.fn(),
}));
vi.mock('../../../data', () => ({
  expenseCategories: [{ value: 'TRANSPORT', label: '运输' }],
  errorText: (error: Error) => error.message,
  rows: (value: unknown) => (Array.isArray(value) ? value : []),
}));
vi.mock('../../../products/model', () => ({
  currencyOptions: [{ value: 'CNY', label: '人民币' }],
}));
vi.mock('../../../purchase/manage/model', () => ({ downloadBlob: vi.fn() }));
vi.mock('./ExpenseSourcePicker.vue', () => ({
  default: defineComponent({
    props: { open: Boolean },
    emits: ['select'],
    setup:
      (props, { emit }) =>
      () =>
        props.open
          ? h(
              'button',
              { onClick: () => emit('select', { contractId: 'c' }) },
              '选择样品合同',
            )
          : null,
  }),
}));
vi.mock('../../../components/FilePreviewButton.vue', () => ({
  default: defineComponent({
    props: { name: String, showName: Boolean },
    setup: (props) => () => h('button', props.showName ? props.name : '预览'),
  }),
}));
vi.mock('ant-design-vue', () => {
  const block = defineComponent({
    props: { message: { type: String, default: '' } },
    setup: (props, context) => () =>
      h('div', context.attrs, [props.message, context.slots.default?.()]),
  });
  const button = defineComponent({
    props: { disabled: Boolean },
    setup: (props, context) => () =>
      h(
        'button',
        { ...context.attrs, disabled: props.disabled },
        context.slots.default?.(),
      ),
  });
  const input = defineComponent({
    props: {
      value: { type: [String, Number], default: '' },
      disabled: Boolean,
    },
    emits: ['update:value'],
    setup: (props, context) => () =>
      h('input', {
        ...context.attrs,
        value: props.value,
        disabled: props.disabled,
        onInput: (event: Event) =>
          context.emit(
            'update:value',
            (event.target as HTMLInputElement).value,
          ),
      }),
  });
  const select = defineComponent({
    props: {
      value: { type: [String, Number, Array], default: '' },
      disabled: Boolean,
      options: {
        type: Array as PropType<{ label: string; value: number | string }[]>,
        default: () => [],
      },
    },
    emits: ['update:value', 'change', 'select'],
    setup: (props, context) => () =>
      h(
        'select',
        {
          ...context.attrs,
          value: props.value,
          disabled: props.disabled,
          onChange: (event: Event) => {
            const raw = (event.target as HTMLSelectElement).value;
            const value = props.options.find(
              (entry) => String(entry.value) === raw,
            )?.value;
            context.emit('update:value', value);
            context.emit('change', value);
            if (value !== undefined) context.emit('select', value);
          },
        },
        [
          h('option', { value: '' }, '请选择'),
          ...props.options.map((entry) =>
            h('option', { value: entry.value }, entry.label),
          ),
        ],
      ),
  });
  return {
    Alert: block,
    Button: button,
    Form: Object.assign(block, { Item: block }),
    Input: input,
    InputNumber: input,
    Select: select,
    Tag: block,
    Textarea: input,
  };
});
const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
});
async function mountEditor(context: Record<string, unknown> = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  const props = reactive({
    context,
    files: [] as { id: string; name: string; size: number }[],
    saving: false,
    record: undefined as ProcurementFinanceRecord | undefined,
  });
  const saved = vi.fn();
  const submitted = vi.fn();
  const editor = ref<InstanceType<typeof ReimbursementForm>>();
  const app = createApp({
    setup: () => () =>
      h(ReimbursementForm, {
        ...props,
        ref: editor,
        onSave: saved,
        onSubmit: submitted,
      }),
  });
  app.mount(host);
  cleanups.push(() => {
    app.unmount();
    host.remove();
  });
  await vi.waitFor(() => expect(host.textContent).toContain('申请人'));
  return { host, props, saved, submitted, editor };
}
function button(host: HTMLElement, text: string) {
  return [...host.querySelectorAll('button')].find(
    (entry) => entry.textContent?.trim() === text,
  )!;
}
async function input(host: HTMLElement, field: string, value: string) {
  const element = host.querySelector<HTMLInputElement>(
    `[data-field="${field}"] input`,
  )!;
  element.value = value;
  element.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
}
async function chooseFiles(host: HTMLElement, files: File[]) {
  button(host, '添加凭证').click();
  await nextTick();
  const element = host.querySelector<HTMLInputElement>('input[type="file"]')!;
  expect(element.multiple).toBe(true);
  Object.defineProperty(element, 'files', { configurable: true, value: files });
  element.dispatchEvent(new Event('change', { bubbles: true }));
  await nextTick();
}
describe('专用报销编辑器实际交互', () => {
  it('同一费用可多选、粘贴追加和单独移除凭证，保存失败保留待上传文件', async () => {
    const { host, saved, editor, props } = await mountEditor();
    expect(editor.value!.isDirty()).toBe(false);
    await input(host, 'name', '运输报销');
    props.files = [{ id: 'saved', name: 'saved.pdf', size: 10 }];
    const bill = new File(['bill'], 'bill.pdf');
    const receipt = new File(['receipt'], 'receipt.pdf');
    const payment = new File(['payment'], 'payment.png');
    await chooseFiles(host, [bill, receipt]);
    const paste = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(paste, 'clipboardData', {
      value: { files: [bill, payment] },
    });
    host.querySelector('.voucher-heading')!.dispatchEvent(paste);
    await nextTick();
    expect(paste.defaultPrevented).toBe(true);
    expect(editor.value!.pendingAttachments()).toEqual([
      bill,
      receipt,
      payment,
    ]);
    const existing =
      host.querySelector<HTMLSelectElement>('.existing-voucher')!;
    existing.value = 'saved';
    existing.dispatchEvent(new Event('change', { bubbles: true }));
    host
      .querySelector<HTMLButtonElement>('[aria-label="移除凭证 bill.pdf"]')!
      .click();
    await nextTick();
    expect(host.textContent).toContain('3 份凭证');
    button(host, '保存草稿').click();
    expect(saved).toHaveBeenCalledWith(
      expect.objectContaining({
        name: '运输报销',
        expenses: [
          expect.objectContaining({
            evidenceFileIndexes: [0, 1],
            evidenceRefs: ['saved'],
          }),
        ],
      }),
    );
    expect(editor.value!.pendingAttachments()).toEqual([receipt, payment]);
    props.saving = true;
    await nextTick();
    props.saving = false;
    await nextTick();
    expect(editor.value!.isDirty()).toBe(true);
    expect(host.textContent).toContain('receipt.pdf');
    expect(editor.value!.pendingAttachments()).toEqual([receipt, payment]);
  });
  it('无需选择处理人即可携带已有凭据提交审批', async () => {
    const { host, submitted } = await mountEditor({
      name: '费用',
      currency: 'CNY',
      expenseEntityId: 'cost',
      payerEntityId: 'pay',
      advanceUserName: '垫付人',
      payeeName: '收款人',
      payeeAccount: 'account',
      expenses: [
        {
          amount: '10.20',
          category: 'TRANSPORT',
          expenseDate: '2026-09-18',
          evidenceRef: 'saved-file',
        },
      ],
    });
    expect(host.querySelector('[data-field="handlerUserId"]')).toBeNull();
    button(host, '提交审批').click();
    expect(submitted).toHaveBeenCalledWith(
      expect.objectContaining({
        expenseEntityId: 'cost',
        payerEntityId: 'pay',
        expenses: [
          expect.objectContaining({
            evidenceRefs: ['saved-file'],
            amount: '10.20',
          }),
        ],
      }),
    );
  });
  it('新单带出申请人和上次收款信息，员工不用选公司主体', async () => {
    const { host, editor } = await mountEditor({});
    await nextTick();
    await nextTick();
    expect(editor.value!.payload()).toMatchObject({
      advanceUserName: '申请人',
      payeeAccount: '招行 6222',
      payeeName: '申请人',
    });
    expect(editor.value!.isDirty()).toBe(false);
    const payment = host.querySelector('[data-expense-section="payment"]');
    expect(payment?.textContent).toContain('待财务确认');
    expect(
      payment?.querySelector<HTMLInputElement>(
        '[data-field="payeeAccount"] input',
      )?.value,
    ).toBe('招行 6222');
    expect(host.querySelector('[data-field="payerEntityId"]')).toBeNull();
    expect(host.querySelector('[data-field="expenseEntityId"]')).toBeNull();
  });
  it('选择单据来源时带入未关联的费用行，保留已有产品归属', async () => {
    const { host, editor } = await mountEditor({
      expenses: [
        { contractId: 'existing', contractItemId: 'original-sku' },
        {},
      ],
    });
    const basic = host.querySelector<HTMLElement>(
      '[data-expense-section="basic"]',
    )!;
    button(basic, '选择合同').click();
    await nextTick();
    button(host, '选择样品合同').click();
    await vi.waitFor(() =>
      expect(editor.value!.payload()).toMatchObject({
        contractId: 'c',
        expenses: [
          { contractId: 'existing', contractItemId: 'original-sku' },
          { contractId: 'c', contractItemId: 'sku' },
        ],
      }),
    );
  });
  it('复制费用立即清空凭证且保留金额，移除后总额恢复', async () => {
    const { host, editor } = await mountEditor({
      expenses: [{ amount: '0.10', evidenceRef: 'saved-file' }],
    });
    button(host, '复制').click();
    await nextTick();
    const expenses = editor.value!.payload().expenses as Record<
      string,
      unknown
    >[];
    expect(expenses).toHaveLength(2);
    expect(expenses[1]).toMatchObject({ amount: '0.10', evidenceRefs: [] });
    expect(host.textContent).toContain('0.20');
    button(host, '删除').click();
    await nextTick();
    expect(host.textContent).toContain('0.10');
    expect(editor.value!.isDirty()).toBe(true);
  });
  it('从收款区域提交时定位缺少凭证的费用行并展开上传区', async () => {
    const { host, submitted } = await mountEditor({
      name: '差旅报销',
      currency: 'CNY',
      expenses: [
        {
          amount: '12',
          category: 'TRANSPORT',
          expenseDate: '2026-09-18',
          evidenceRef: 'saved-file',
        },
        { amount: '20', category: 'TRANSPORT', expenseDate: '2026-09-18' },
      ],
    });
    button(host, '收款与说明').click();
    await nextTick();
    expect(document.activeElement).toBe(
      host.querySelector('[data-expense-section="payment"]'),
    );
    button(host, '提交审批').click();
    await nextTick();
    await nextTick();
    expect(submitted).not.toHaveBeenCalled();
    const target = host.querySelector('[aria-label="第 2 项费用"]')!;
    expect(
      target.querySelector('.line-voucher')?.getAttribute('aria-expanded'),
    ).toBe('true');
    expect(target.querySelector('input[type="file"]')).toBe(
      document.activeElement,
    );
    expect(host.querySelectorAll('.expense-voucher')).toHaveLength(1);
  });
  it('首次保存成功后以服务端凭据替换File，提交失败重试不再上传', async () => {
    const context = {
      name: '费用',
      currency: 'CNY',
      expenseEntityId: 'cost',
      payerEntityId: 'pay',
      advanceUserName: '垫付人',
      payeeName: '收款人',
      payeeAccount: 'account',
      expenses: [
        {
          amount: '10.20',
          category: 'TRANSPORT',
          expenseDate: '2026-09-18',
          evidenceRef: '',
        },
      ],
    };
    const { host, props, submitted, editor } = await mountEditor(context);
    await chooseFiles(host, [
      new File(['receipt'], 'receipt.pdf'),
      new File(['bill'], 'bill.pdf'),
    ]);
    button(host, '提交审批').click();
    expect(submitted).toHaveBeenCalledTimes(1);
    props.record = {
      ...context,
      id: 'saved',
      version: 1,
      code: 'BX-1',
      type: 'REIMBURSEMENT',
      status: 'DRAFT',
      allowedActions: ['UPDATE', 'SUBMIT'],
      contractId: '',
      orderId: '',
      amount: '10.20',
      expenses: [
        {
          ...context.expenses[0],
          id: 'line-on-server',
          sourceKey: 'source-on-server',
          evidenceRef: 'uploaded',
          evidenceRefs: ['uploaded', 'second'],
        },
      ],
    };
    props.files = [
      { id: 'uploaded', name: 'receipt.pdf', size: 7 },
      { id: 'second', name: 'bill.pdf', size: 4 },
    ];
    await nextTick();
    editor.value!.markSaved();
    expect(editor.value!.pendingAttachments()).toEqual([]);
    expect(editor.value!.isDirty()).toBe(false);
    const line = (
      editor.value!.payload().expenses as Record<string, unknown>[]
    )[0]!;
    expect(line).toMatchObject({
      id: 'line-on-server',
      evidenceRefs: ['uploaded', 'second'],
    });
    expect(line).not.toHaveProperty('evidenceFileIndexes');
    button(host, '提交审批').click();
    expect(submitted).toHaveBeenLastCalledWith(
      expect.objectContaining({
        expenses: [
          expect.objectContaining({ evidenceRefs: ['uploaded', 'second'] }),
        ],
      }),
    );
  });
});
