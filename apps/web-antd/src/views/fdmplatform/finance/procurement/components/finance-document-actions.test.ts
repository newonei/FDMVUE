/* eslint-disable vue/one-component-per-file -- Minimal controls exercise the live document action flow. */
import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import FinanceDocument from './FinanceDocument.vue';

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  action: vi.fn(),
  create: vi.fn(),
  download: vi.fn(),
  directory: vi.fn(),
  expenseContext: vi.fn(),
  files: vi.fn(),
  counter: 0,
  pending: [] as File[],
  dirty: false,
  markSaved: vi.fn(),
  confirm: vi.fn(),
  success: vi.fn(),
  previewApproval: vi.fn(),
}));
vi.mock('#/api/fdmplatform', () => ({
  newIdempotencyKey: () => `finance-action-${++mocks.counter}`,
  getDirectory: mocks.directory,
}));
vi.mock('#/api/fdmplatform/expense', () => ({
  getExpenseContext: mocks.expenseContext,
}));
vi.mock('#/api/fdmplatform/document-approval', () => ({
  getDocumentApproval: () => Promise.resolve(null),
}));
vi.mock('#/api/fdmplatform/procurement-finance', () => ({
  getProcurementFinance: mocks.read,
  getProcurementFinanceFiles: mocks.files,
  downloadProcurementFinanceFile: mocks.download,
  uploadProcurementFinanceFile: vi.fn(),
  previewNewProcurementFinanceApproval: mocks.previewApproval,
}));
vi.mock('#/api/fdmplatform/submissions', () => ({
  procurementFinanceActionWithAttachments: mocks.action,
  createProcurementFinanceWithAttachments: mocks.create,
}));
vi.mock('#/api/fdmplatform/procurement', () => ({
  getProcurementSettings: vi.fn(),
}));
vi.mock('#/api/fdmplatform/business-documents', () => ({
  downloadBusinessDocumentFile: vi.fn(),
}));
vi.mock('#/views/fdmaicheck/components/AiCheckPanel.vue', () => ({
  default: defineComponent({ render: () => h('div', { 'data-ai-check': '' }) }),
}));
vi.mock('@vben/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@vben/utils')>()),
  formatDate: (value: string) => value,
}));
vi.mock('./FinanceForm.vue', () => ({
  default: defineComponent({
    props: {
      type: { type: String, default: '' },
      context: { type: Object, default: () => ({}) },
    },
    emits: ['save', 'submit'],
    setup(props, { expose, emit }) {
      const payload = () =>
        props.type === 'PAYMENT'
          ? { name: '申请付款', ...props.context }
          : { name: '申请' };
      expose({ payload });
      return () =>
        h(
          'div',
          {
            'data-form-type': props.type,
            'data-form-context': JSON.stringify(props.context),
          },
          [
            h(
              'button',
              {
                'data-save-draft': true,
                onClick: () => emit('save', props.context),
              },
              '保存测试草稿',
            ),
            ['PAYMENT', 'REQUEST'].includes(props.type)
              ? h(
                  'button',
                  {
                    'data-submit-request': true,
                    onClick: () => emit('submit', payload()),
                  },
                  props.type === 'PAYMENT' ? '提交付款审批' : '表单提交生效',
                )
              : null,
          ],
        );
    },
  }),
}));
vi.mock('../../../components/DocumentApprovalCustomizationControl.vue', () => ({
  default: defineComponent({
    props: { preview: { type: Function, required: true } },
    emits: ['update:modelValue'],
    setup(props, { emit }) {
      return () =>
        h(
          'button',
          {
            onClick: async () => {
              if (await props.preview())
                emit('update:modelValue', {
                  baselineToken: 'payment-route',
                  additionalNodes: [
                    {
                      afterIndex: 1,
                      name: '资金复核',
                      actionType: 'AND',
                      userIds: [9],
                    },
                  ],
                });
            },
          },
          '编辑审批流程',
        );
    },
  }),
}));
vi.mock('./ReimbursementForm.vue', () => ({
  default: defineComponent({
    props: { saving: Boolean },
    emits: ['save', 'submit'],
    setup(props, { expose, emit, slots }) {
      const payload = () => ({
        name: '报销申请',
        expenses: [
          {
            sourceKey: 'line-1',
            amount: '100',
            ...(mocks.pending.length > 0
              ? {
                  evidenceRefs: [],
                  evidenceFileIndexes: mocks.pending.map((_, index) => index),
                }
              : { evidenceRefs: ['saved-voucher'] }),
          },
        ],
      });
      expose({
        payload,
        pendingAttachments: () => mocks.pending,
        isDirty: () => mocks.dirty,
        markSaved: () => {
          mocks.markSaved();
          mocks.pending = [];
          mocks.dirty = false;
        },
      });
      return () =>
        h('div', { 'data-reimbursement-form': true }, [
          h('span', '报销申请表单'),
          h(
            'button',
            {
              'data-submit-reimbursement': true,
              disabled: props.saving,
              onClick: () => emit('submit', payload()),
            },
            '提交生效',
          ),
          h(
            'button',
            {
              'data-save-reimbursement': true,
              disabled: props.saving,
              onClick: () => emit('save', payload()),
            },
            '保存报销草稿',
          ),
          slots.approval?.(),
        ]);
    },
  }),
}));
vi.mock('./PaymentReviewDialog.vue', () => ({
  default: defineComponent({
    props: { open: Boolean },
    setup(props) {
      return () =>
        props.open ? h('section', { 'data-review-dialog': true }) : null;
    },
  }),
}));
vi.mock('../../../documents/MigrationSource.vue', () => ({
  default: defineComponent({ render: () => h('div') }),
}));
vi.mock('../../../components/RecordTable.vue', () => ({
  default: defineComponent({
    props: {
      data: { type: Array<Record<string, unknown>>, default: () => [] },
    },
    setup(props, { slots }) {
      return () =>
        h(
          'div',
          props.data.map((record) => [
            typeof record.actor === 'string' ? record.actor : null,
            slots.action?.({ record }),
          ]),
        );
    },
  }),
}));
vi.mock('../../../documents/RelatedLink.vue', () => ({
  default: defineComponent({ render: () => h('span') }),
}));
vi.mock('../../../components/FilePreviewButton.vue', () => ({
  default: defineComponent({
    props: {
      name: { type: String, required: true },
      load: { type: Function, default: undefined },
      showName: Boolean,
    },
    setup: (props) => () =>
      h(
        'button',
        { onClick: () => props.load?.() },
        props.showName ? props.name : `预览 ${props.name}`,
      ),
  }),
}));
vi.mock('../../../components/CreationAttachments.vue', () => ({
  default: defineComponent({
    props: { files: { type: Array, default: () => [] } },
    emits: ['update:files'],
    setup(props, { emit }) {
      return () =>
        h('div', [
          h(
            'button',
            {
              'data-add-evidence': true,
              onClick: () =>
                emit('update:files', [
                  new File(['evidence'], 'payment-evidence.pdf', {
                    type: 'application/pdf',
                  }),
                ]),
            },
            '补充办理凭据',
          ),
          h(
            'span',
            { 'data-files': true },
            ((props.files ?? []) as File[]).map((file) => file.name).join(','),
          ),
        ]);
    },
  }),
}));
vi.mock('../../../components/ActionDialog.vue', () => ({
  default: defineComponent({
    props: {
      open: Boolean,
      definition: { type: Object, default: () => ({ fields: [] }) },
      saving: Boolean,
      error: { type: String, default: '' },
    },
    emits: ['submit', 'close'],
    setup(props, { emit, slots }) {
      return () =>
        props.open
          ? h(
              'section',
              {
                'data-action-dialog': true,
                'data-cash-posting': JSON.stringify(
                  props.definition.cashPosting,
                ),
              },
              [
                h(
                  'div',
                  { 'data-fields': true },
                  JSON.stringify(props.definition.fields),
                ),
                slots.attachments?.(),
                h('div', props.error),
                h(
                  'button',
                  {
                    'data-confirm-action': true,
                    onClick: () =>
                      emit(
                        'submit',
                        { reason: '已核验' },
                        'stable-finance-operation',
                      ),
                  },
                  '确认办理',
                ),
              ],
            )
          : null;
    },
  }),
}));
vi.mock('ant-design-vue', () => {
  const block = defineComponent({
    setup(_, { slots, attrs }) {
      return () => h('div', attrs, slots.default?.());
    },
  });
  const descriptions = Object.assign(block, { Item: block });
  return {
    Alert: defineComponent({
      props: { message: { type: String, default: '' } },
      setup(props) {
        return () => h('div', props.message);
      },
    }),
    Button: defineComponent({
      setup(_, { attrs, slots }) {
        return () => h('button', attrs, slots.default?.());
      },
    }),
    Drawer: defineComponent({
      props: { open: Boolean, title: { type: String, default: '' } },
      emits: ['close'],
      setup(props, { slots, emit }) {
        return () =>
          props.open
            ? h('section', { 'data-drawer': true, 'data-title': props.title }, [
                h(
                  'button',
                  { 'data-close-drawer': true, onClick: () => emit('close') },
                  '关闭单据',
                ),
                slots.default?.(),
              ])
            : null;
      },
    }),
    Card: block,
    Descriptions: descriptions,
    Space: block,
    Steps: block,
    Table: block,
    Tag: block,
    message: { success: mocks.success, warning: vi.fn() },
    Modal: { confirm: mocks.confirm },
  };
});
let unmount: (() => void) | undefined;
function document(status = 'SUBMITTED') {
  let allowedActions: string[] = [];
  if (status === 'DRAFT') allowedActions = ['UPDATE', 'SUBMIT'];
  else if (status === 'SUBMITTED') allowedActions = ['SUBMIT', 'WITHDRAW'];
  return {
    id: 'request',
    version: 4,
    code: 'QK-1',
    name: '申请',
    type: 'REQUEST',
    status,
    allowedActions,
    currency: 'CNY',
    amount: 100,
    summary: {},
    history: [],
    periods: [],
    expenses: [],
    groups: [],
  };
}
async function mount(props: Record<string, unknown> = {}) {
  const host = documentElement();
  const app = createApp(FinanceDocument, {
    open: true,
    type: 'REQUEST',
    recordId: 'request',
    ...props,
  });
  app.mount(host);
  unmount = () => {
    app.unmount();
    host.remove();
  };
  const ready =
    'recordId' in props && !props.recordId
      ? () =>
          Boolean(
            host.querySelector('[data-form-type], [data-reimbursement-form]'),
          )
      : () => host.textContent?.includes('申请');
  await vi.waitFor(() => expect(ready()).toBe(true));
  await nextTick();
  return host;
}
function documentElement() {
  const element = globalThis.document.createElement('div');
  globalThis.document.body.append(element);
  return element;
}
function click(host: Element, text: string) {
  const button = [...host.querySelectorAll('button')].find(
    (node) => node.textContent?.trim() === text,
  );
  expect(button).toBeTruthy();
  button!.click();
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.counter = 0;
  mocks.pending = [];
  mocks.dirty = false;
  mocks.read.mockResolvedValue(document());
  mocks.files.mockResolvedValue({ enabled: true, canUpload: false, items: [] });
  mocks.directory.mockResolvedValue({
    users: [{ id: 8, nickname: '申请人' }],
    departments: [],
    companies: [],
  });
  mocks.expenseContext.mockResolvedValue({
    entities: [
      { id: 'cost', name: '费用公司', usages: ['COST'] },
      { id: 'pay', name: '付款公司', usages: ['PAY'] },
    ],
  });
  mocks.action.mockResolvedValue({
    ...document(),
    version: 6,
    status: 'APPROVED',
    allowedActions: [],
  });
  mocks.create.mockResolvedValue({
    ...document('DRAFT'),
    id: 'payment',
    type: 'PAYMENT',
    code: 'FK-1',
    allowedActions: ['UPDATE', 'CONFIRM'],
  });
});
describe('专用报销表单保存和提交', () => {
  it('仅有员工报销权限时可打开新建表单并预览审批，无需请求通用人员目录', async () => {
    mocks.directory.mockRejectedValueOnce(new Error('没有业务平台的菜单权限'));
    mocks.previewApproval.mockResolvedValueOnce(null);
    const host = await mount({ type: 'REIMBURSEMENT', recordId: undefined });

    expect(mocks.directory).not.toHaveBeenCalled();
    click(host.querySelector('[data-reimbursement-form]')!, '编辑审批流程');

    await vi.waitFor(() =>
      expect(mocks.previewApproval).toHaveBeenCalledWith('REIMBURSEMENT', {
        name: '报销申请',
        expenses: [
          {
            sourceKey: 'line-1',
            amount: '100',
            evidenceRefs: ['saved-voucher'],
          },
        ],
      }),
    );
  });

  it('一次点击保存报销与行凭证后提交，使用保存后的版本并展示生效状态，成功不误报关闭未保存', async () => {
    mocks.pending = [
      new File(['line voucher'], 'taxi.pdf'),
      new File(['pay voucher'], 'payment.png'),
    ];
    mocks.dirty = true;
    const saved = {
      ...document('DRAFT'),
      type: 'REIMBURSEMENT',
      id: 'reimbursement-1',
      name: '报销申请',
      version: 7,
    };
    mocks.create.mockResolvedValue(saved);
    mocks.action.mockResolvedValue({
      ...saved,
      version: 8,
      status: 'APPROVED',
      allowedActions: [],
      summary: {
        complete: true,
        paidAmount: '0',
        availablePaymentAmount: '100',
      },
    });
    const closed = vi.fn();
    const host = await mount({
      type: 'REIMBURSEMENT',
      recordId: undefined,
      onClose: closed,
    });
    click(host, '提交生效');
    await vi.waitFor(() => expect(mocks.action).toHaveBeenCalledTimes(1));
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'REIMBURSEMENT',
        payload: expect.objectContaining({
          expenses: [
            expect.objectContaining({
              evidenceFileIndexes: [0, 1],
              sourceKey: 'line-1',
            }),
          ],
        }),
      }),
      [
        expect.objectContaining({ name: 'taxi.pdf' }),
        expect.objectContaining({ name: 'payment.png' }),
      ],
    );
    expect(mocks.action).toHaveBeenCalledWith(
      'reimbursement-1',
      expect.objectContaining({
        action: 'SUBMIT',
        expectedVersion: 7,
        payload: {},
      }),
      [],
    );
    await vi.waitFor(() => expect(host.textContent).toContain('已通过审核'));
    expect(
      host.querySelector<HTMLElement>('[data-submit-reimbursement]'),
    ).toBeNull();
    await vi.waitFor(() =>
      expect(mocks.success).toHaveBeenCalledWith(
        expect.stringContaining('已提交审批'),
      ),
    );
    (
      host.querySelector<HTMLElement>(
        '[data-close-drawer]',
      ) as HTMLButtonElement
    ).click();
    expect(closed).toHaveBeenCalledTimes(1);
    expect(mocks.confirm).not.toHaveBeenCalled();
  });
  it('保存失败保留行附件与幂等键，重复点击只提交一次，重试不会跳过保存直接生效', async () => {
    const attachment = new File(['voucher'], 'invoice.pdf');
    mocks.pending = [attachment];
    mocks.dirty = true;
    let rejectSave!: (reason: Error) => void;
    mocks.create.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectSave = reject;
        }),
    );
    const host = await mount({ type: 'REIMBURSEMENT', recordId: undefined });
    click(host, '提交生效');
    await nextTick();
    click(host, '提交生效');
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.action).not.toHaveBeenCalled();
    rejectSave(new Error('附件存储暂时不可用'));
    await vi.waitFor(() =>
      expect(host.textContent).toContain('附件存储暂时不可用'),
    );
    expect(mocks.pending).toEqual([attachment]);
    expect(mocks.markSaved).not.toHaveBeenCalled();
    mocks.create.mockRejectedValueOnce(new Error('仍不可用'));
    click(host, '提交生效');
    await vi.waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(2));
    expect(mocks.create.mock.calls[1]).toEqual(mocks.create.mock.calls[0]);
    expect(mocks.action).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(host.textContent).toContain('仍不可用'));
    (
      host.querySelector<HTMLElement>(
        '[data-close-drawer]',
      ) as HTMLButtonElement
    ).click();
    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.stringContaining('尚未保存') }),
    );
  });
  it('详情逐份展示凭证，预览按各自文件编号读取，付款信息缺失时禁用付款', async () => {
    mocks.read.mockResolvedValue({
      ...document('SUBMITTED'),
      type: 'REIMBURSEMENT',
      allowedActions: [],
      applicantName: '费用申请员工',
      actorNames: { 8: '报销审核员工' },
      history: [{ actorId: 8, action: 'APPROVE' }],
      expenses: [{ id: 'expense', evidenceRefs: ['receipt', 'payment'] }],
      summary: {
        complete: false,
        paidAmount: null,
        availablePaymentAmount: null,
      },
      name: '报销申请',
    });
    mocks.files.mockResolvedValue({
      enabled: true,
      canUpload: false,
      items: [
        { id: 'receipt', name: 'receipt.pdf' },
        { id: 'payment', name: 'payment.png' },
      ],
    });
    const host = await mount({ type: 'REIMBURSEMENT' });
    expect(mocks.directory).not.toHaveBeenCalled();
    expect(host.textContent).toContain('费用申请员工');
    expect(host.textContent).toContain('报销审核员工');
    expect(host.textContent).toContain('付款资料待核实');
    expect(host.textContent).toContain('待核实');
    expect(host.textContent).not.toContain('登记本次付款');
    expect(host.textContent).not.toContain('审核通过');
    click(host, 'receipt.pdf');
    click(host, 'payment.png');
    expect(mocks.download.mock.calls).toEqual([
      ['request', 'receipt'],
      ['request', 'payment'],
    ]);
  });
  it('保存成功但提交失败时保留最新草稿，重试复用已上传凭据并使用新保存版本', async () => {
    mocks.pending = [new File(['voucher'], 'taxi.pdf')];
    mocks.dirty = true;
    const saved = {
      ...document('DRAFT'),
      type: 'REIMBURSEMENT',
      id: 'reimbursement-1',
      name: '报销申请',
      version: 7,
      expenses: [{ evidenceRefs: ['saved-voucher'] }],
    };
    mocks.create.mockResolvedValue(saved);
    mocks.action.mockRejectedValueOnce(new Error('服务暂时不可用，请重试'));
    const host = await mount({ type: 'REIMBURSEMENT', recordId: undefined });
    click(host, '提交生效');
    await vi.waitFor(() =>
      expect(host.textContent).toContain('服务暂时不可用，请重试'),
    );
    expect(mocks.markSaved).toHaveBeenCalledTimes(1);
    expect(mocks.pending).toEqual([]);
    expect(
      host.querySelector<HTMLElement>('[data-reimbursement-form]'),
    ).toBeTruthy();
    mocks.action.mockImplementation(async (_id, body) => ({
      ...saved,
      version: body.action === 'UPDATE' ? 8 : 9,
      status: body.action === 'UPDATE' ? 'DRAFT' : 'APPROVED',
      allowedActions: body.action === 'UPDATE' ? ['UPDATE', 'SUBMIT'] : [],
    }));
    click(host, '提交生效');
    await vi.waitFor(() => expect(mocks.action).toHaveBeenCalledTimes(3));
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.action.mock.calls[1]).toEqual([
      'reimbursement-1',
      expect.objectContaining({
        action: 'UPDATE',
        expectedVersion: 7,
        payload: expect.objectContaining({
          expenses: [
            expect.objectContaining({ evidenceRefs: ['saved-voucher'] }),
          ],
        }),
      }),
      [],
    ]);
    expect(mocks.action.mock.calls[2]).toEqual([
      'reimbursement-1',
      expect.objectContaining({
        action: 'SUBMIT',
        expectedVersion: 8,
        payload: {},
      }),
      [],
    ]);
  });
  it('切换单据后迟到的保存和生效响应不会覆盖当前详情或继续提交旧单', async () => {
    let finishSave!: (value: ReturnType<typeof document>) => void;
    let finishSubmit!: (value: ReturnType<typeof document>) => void;
    mocks.create.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishSave = resolve;
        }),
    );
    const selected = ref<string>();
    const updated = vi.fn();
    const host = documentElement();
    const app = createApp(
      defineComponent({
        setup: () => () =>
          h(FinanceDocument, {
            open: true,
            type: 'REIMBURSEMENT',
            recordId: selected.value,
            onUpdated: updated,
          }),
      }),
    );
    app.mount(host);
    unmount = () => {
      app.unmount();
      host.remove();
    };
    await nextTick();
    click(host, '提交生效');
    await nextTick();
    mocks.read.mockResolvedValue({
      ...document(),
      type: 'REIMBURSEMENT',
      id: 'second',
      name: '另一张报销',
    });
    selected.value = 'second';
    await vi.waitFor(() => expect(host.textContent).toContain('另一张报销'));
    finishSave({
      ...document('DRAFT'),
      id: 'old-created',
      name: '旧草稿',
      type: 'REIMBURSEMENT',
    });
    await nextTick();
    await nextTick();
    expect(host.textContent).toContain('另一张报销');
    expect(host.textContent).not.toContain('旧草稿');
    expect(mocks.action).not.toHaveBeenCalled();
    expect(updated).not.toHaveBeenCalled();
    await vi.waitFor(() =>
      expect(
        [...host.querySelectorAll('button')].find(
          (button) => button.textContent?.trim() === '提交审批',
        )?.disabled,
      ).toBe(false),
    );
    mocks.action.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishSubmit = resolve;
        }),
    );
    click(host, '提交审批');
    await nextTick();
    mocks.read.mockResolvedValue({
      ...document(),
      type: 'REIMBURSEMENT',
      id: 'third',
      name: '当前报销',
    });
    selected.value = 'third';
    await vi.waitFor(() => expect(host.textContent).toContain('当前报销'));
    finishSubmit({
      ...document('APPROVED'),
      type: 'REIMBURSEMENT',
      id: 'second',
      name: '已完成的上一张',
    });
    await nextTick();
    await nextTick();
    expect(host.textContent).toContain('当前报销');
    expect(host.textContent).not.toContain('已完成的上一张');
    expect(updated).not.toHaveBeenCalled();
  });
});

describe('财务关联单据在原详情内办理', () => {
  it.each([
    { payerEntityId: 'selected-by-applicant', payerFields: 0 },
    { payerEntityId: undefined, payerFields: 1 },
  ])(
    '旧财务审核仅在原单缺付款公司时补选（$payerFields）',
    async ({ payerEntityId, payerFields }) => {
      mocks.read.mockResolvedValue({
        ...document('SUBMITTED'),
        type: 'REIMBURSEMENT',
        allowedActions: ['APPROVE'],
        approvalStage: 'FINANCE',
        payerEntityId,
      });
      const host = await mount({ type: 'REIMBURSEMENT' });
      click(host, '同意');
      await vi.waitFor(() => {
        const fields = JSON.parse(
          host.querySelector('[data-fields]')!.textContent!,
        ) as { key: string }[];
        expect(fields.some(({ key }) => key === 'expenseEntityId')).toBe(true);
        expect(
          fields.filter(({ key }) => key === 'payerEntityId'),
        ).toHaveLength(payerFields);
      });
    },
  );

  it('采购请款直接打开付款子弹窗，带入来源与余额，保存刷新父单而不覆盖为付款记录', async () => {
    const source = {
      ...document('APPROVED'),
      allowedActions: [],
      contractId: 'contract-1',
      orderId: 'order-1',
      payerEntityId: 'payer-1',
      payeeName: '工厂',
      payeeAccount: '账户',
      summary: { availablePaymentAmount: '80.50' },
    };
    mocks.read.mockResolvedValue(source);
    const updated = vi.fn();
    const host = await mount({ onUpdated: updated });
    click(host, '登记本次付款');
    await nextTick();
    expect(host.querySelectorAll('[data-drawer]')).toHaveLength(2);
    const form = host.querySelector<HTMLElement>('[data-form-type="PAYMENT"]')!;
    expect(JSON.parse(form.dataset.formContext!)).toEqual({
      sourceDocumentId: 'request',
      contractId: 'contract-1',
      orderId: 'order-1',
      payerEntityId: 'payer-1',
      currency: 'CNY',
      amount: '80.50',
      payeeName: '工厂',
      payeeAccount: '账户',
    });
    mocks.read.mockResolvedValue({
      ...source,
      summary: { availablePaymentAmount: '0' },
    });
    (
      form.querySelector<HTMLElement>('[data-save-draft]') as HTMLButtonElement
    ).click();
    await vi.waitFor(() =>
      expect(updated).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'request' }),
      ),
    );
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'PAYMENT',
        payload: expect.objectContaining({ sourceDocumentId: 'request' }),
      }),
      [],
    );
    expect(updated).not.toHaveBeenCalledWith(
      expect.objectContaining({ id: 'payment' }),
    );
    expect(
      host.querySelector<HTMLElement>('[data-title="采购请款单 · 申请"]'),
    ).toBeTruthy();
    const child = host.querySelector<HTMLElement>(
      '[data-title="采购付款记录 · 申请"]',
    )!;
    (
      child.querySelector<HTMLElement>(
        '[data-close-drawer]',
      ) as HTMLButtonElement
    ).click();
    await nextTick();
    expect(host.querySelectorAll('[data-drawer]')).toHaveLength(1);
    expect(host.textContent).not.toContain('登记本次付款');
  });

  it('报销详情带入已选公司及账户登记付款，保留成本分配入口', async () => {
    mocks.read.mockResolvedValue({
      ...document('APPROVED'),
      type: 'REIMBURSEMENT',
      allowedActions: [],
      contractId: 'contract-1',
      orderId: '',
      payerEntityId: 'payer-1',
      payerSnapshot: { name: '甲公司' },
      payerAccount: '甲公司基本户（尾号 9876）',
      payerBankAccountId: 42,
      summary: {
        complete: true,
        paidAmount: '0',
        availablePaymentAmount: '100',
      },
    });
    const host = await mount({ type: 'REIMBURSEMENT' });
    expect(host.textContent).toContain('甲公司基本户（尾号 9876）');
    click(host, '登记本次付款');
    await nextTick();
    const payment = host.querySelector<HTMLElement>(
      '[data-form-type="PAYMENT"]',
    )!;
    expect(JSON.parse(payment.dataset.formContext!)).toMatchObject({
      payerEntityId: 'payer-1',
      payerBankAccountId: 42,
      payerAccount: '甲公司基本户（尾号 9876）',
    });
    (
      host.querySelectorAll('[data-close-drawer]')[1] as HTMLButtonElement
    ).click();
    await nextTick();
    click(host, '新建报销成本分配');
    await nextTick();
    const form = host.querySelector<HTMLElement>(
      '[data-form-type="COST_ALLOCATION"]',
    )!;
    expect(JSON.parse(form.dataset.formContext!)).toEqual({
      sourceType: 'REIMBURSEMENT',
      sourceDocumentId: 'request',
      contractId: 'contract-1',
      orderId: '',
      currency: 'CNY',
      costScope: 'ORDER',
    });
    expect(
      host.querySelector<HTMLElement>('[data-title="费用报销单 · 申请"]'),
    ).toBeTruthy();
  });

  it('已确认付款计划发起本期请款，保留期次与尚可请款金额', async () => {
    mocks.read.mockResolvedValue({
      ...document('CONFIRMED'),
      type: 'PAYMENT_PLAN',
      allowedActions: [],
      contractId: 'contract-1',
      orderId: 'order-1',
      periods: [
        {
          id: 'period-2',
          name: '尾款',
          payerEntityId: 'payer-2',
          amount: '100',
          availableRequestAmount: '35',
        },
      ],
    });
    const host = await mount({ type: 'PAYMENT_PLAN' });
    click(host, '发起本期请款');
    await nextTick();
    const form = host.querySelector<HTMLElement>('[data-form-type="REQUEST"]')!;
    expect(JSON.parse(form.dataset.formContext!)).toEqual({
      contractId: 'contract-1',
      orderId: 'order-1',
      currency: 'CNY',
      planId: 'request',
      periodId: 'period-2',
      payerEntityId: 'payer-2',
      amount: '35',
      name: '尾款',
    });
    expect(host.querySelectorAll('[data-drawer]')).toHaveLength(2);
    expect(
      host.querySelector<HTMLElement>('[data-title="付款计划 · 申请"]'),
    ).toBeTruthy();
  });
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
});
describe('采购财务直接生效与历史单据兼容', () => {
  it('旧待审请款直接提交生效，不打开审核弹窗或请求处理人', async () => {
    const host = await mount();
    click(host, '提交生效');
    await vi.waitFor(() => expect(mocks.action).toHaveBeenCalledTimes(1));
    expect(mocks.action).toHaveBeenCalledWith(
      'request',
      expect.objectContaining({
        action: 'SUBMIT',
        expectedVersion: 4,
        payload: {},
      }),
      [],
    );
    expect(host.querySelector<HTMLElement>('[data-action-dialog]')).toBeNull();
    expect(mocks.directory).not.toHaveBeenCalled();
    await vi.waitFor(() =>
      expect(mocks.success).toHaveBeenCalledWith(
        expect.stringContaining('单据已生效'),
      ),
    );
  });
  it('请款草稿提交先保存最新资料，再直接生效，不传递处理人', async () => {
    mocks.read.mockResolvedValue(document('DRAFT'));
    mocks.action.mockImplementation(async (_id, body) => ({
      ...document('DRAFT'),
      version: body.action === 'UPDATE' ? 5 : 6,
      status: body.action === 'UPDATE' ? 'DRAFT' : 'APPROVED',
      allowedActions: body.action === 'UPDATE' ? ['UPDATE', 'SUBMIT'] : [],
    }));
    const host = await mount();
    click(host, '提交生效');
    await vi.waitFor(() => expect(mocks.action).toHaveBeenCalledTimes(2));
    expect(mocks.action.mock.calls[0]![1].action).toBe('UPDATE');
    expect(mocks.action.mock.calls[1]![1]).toMatchObject({
      action: 'SUBMIT',
      expectedVersion: 5,
      payload: {},
    });
    expect(mocks.action.mock.calls[1]![1].payload).not.toHaveProperty(
      'handlerUserId',
    );
    expect(mocks.directory).not.toHaveBeenCalled();
    expect(host.querySelector<HTMLElement>('[data-action-dialog]')).toBeNull();
  });
  it('请款表单的提交生效入口复用保存与流转，无审核弹窗', async () => {
    mocks.read.mockResolvedValue(document('DRAFT'));
    mocks.action.mockImplementation(async (_id, body) => ({
      ...document('DRAFT'),
      version: body.action === 'UPDATE' ? 5 : 6,
      status: body.action === 'UPDATE' ? 'DRAFT' : 'APPROVED',
      allowedActions: body.action === 'UPDATE' ? ['UPDATE', 'SUBMIT'] : [],
    }));
    const host = await mount();
    click(host, '表单提交生效');
    await vi.waitFor(() => expect(mocks.action).toHaveBeenCalledTimes(2));
    expect(mocks.action.mock.calls[0]![1]).toMatchObject({
      action: 'UPDATE',
      payload: { name: '申请' },
    });
    expect(mocks.action.mock.calls[1]![1]).toMatchObject({
      action: 'SUBMIT',
      expectedVersion: 5,
      payload: {},
    });
    expect(mocks.directory).not.toHaveBeenCalled();
    expect(host.querySelector<HTMLElement>('[data-action-dialog]')).toBeNull();
  });
  it('旧服务端返回的审核动作不再显示，付款确认仍保留办理凭证与失败重试', async () => {
    mocks.read.mockResolvedValue({
      ...document('CONFIRMED'),
      type: 'PAYMENT',
      allowedActions: ['APPROVE', 'REJECT', 'REVERSE'],
    });
    const host = await mount({ type: 'PAYMENT' });
    expect(host.textContent).not.toContain('历史批准');
    expect(host.textContent).not.toContain('历史退回');
    click(host, '退款 / 冲销');
    await nextTick();
    expect(
      host.querySelector<HTMLElement>('[data-action-dialog]'),
    ).toBeTruthy();
    (
      host.querySelector<HTMLElement>(
        '[data-add-evidence]',
      ) as HTMLButtonElement
    ).click();
    await nextTick();
    mocks.action.mockRejectedValueOnce(new Error('临时失败'));
    (
      host.querySelector<HTMLElement>(
        '[data-confirm-action]',
      ) as HTMLButtonElement
    ).click();
    await vi.waitFor(() => expect(host.textContent).toContain('临时失败'));
    expect(host.textContent).toContain('payment-evidence.pdf');
    (
      host.querySelector<HTMLElement>(
        '[data-confirm-action]',
      ) as HTMLButtonElement
    ).click();
    await vi.waitFor(() => expect(mocks.action).toHaveBeenCalledTimes(2));
    const first = mocks.action.mock.calls[0]!;
    const retry = mocks.action.mock.calls[1]!;
    expect(first[1]).toMatchObject({
      action: 'REVERSE',
      expectedVersion: 4,
      idempotencyKey: 'stable-finance-operation',
    });
    expect(first[2][0].name).toBe('payment-evidence.pdf');
    expect(retry[1]).toEqual(first[1]);
    expect(retry[2]).toEqual(first[2]);
  });

  it('采购退款按原付款账户与实际退款日期匹配日记账', async () => {
    mocks.read.mockResolvedValue({
      ...document('CONFIRMED'),
      type: 'PAYMENT',
      allowedActions: ['REVERSE'],
      payerBankAccountId: 18,
      payerBankAccountCompanyId: 21,
      payerSnapshot: { companyId: 37 },
    });
    const host = await mount({ type: 'PAYMENT' });
    click(host, '退款 / 冲销');
    await nextTick();
    const dialog = host.querySelector<HTMLElement>('[data-action-dialog]');
    expect(JSON.parse(dialog!.dataset.cashPosting!)).toEqual({
      accountId: 18,
      amountField: 'amount',
      companyId: 21,
      currency: 'CNY',
      dateField: 'occurredDate',
      direction: 'INCOME',
    });
  });

  it('存量财务审核付款可发起审批或填写原因退回', async () => {
    const payment = {
      ...document(),
      id: 'payment',
      code: 'CGFK-1',
      name: '付款申请',
      type: 'PAYMENT',
      sourceType: 'PURCHASE_ORDER',
      contractId: 'c1',
      orderId: 'o1',
      approvalStage: 'FINANCE',
      allowedActions: ['APPROVE', 'REJECT', 'WITHDRAW'],
      payeeName: '申请付款的供应商',
      createdByName: '采购甲',
    };
    mocks.read.mockResolvedValue(payment);
    mocks.action.mockResolvedValue({
      ...payment,
      status: 'REJECTED',
      approvalStage: undefined,
      allowedActions: ['UPDATE', 'SUBMIT', 'CANCEL'],
    });
    const host = await mount({ type: 'PAYMENT', recordId: 'payment' });
    expect(
      host.querySelector(
        '[data-ai-check][doc-type="PAYMENT"][doc-id="payment"]',
      ),
    ).toBeTruthy();
    expect(host.textContent).toContain('待财务审核');
    expect(host.textContent).toContain('财务审核');
    expect(host.textContent).not.toContain('确认实际付款');
    click(host, '提交付款审批');
    await nextTick();
    expect(host.querySelector('[data-review-dialog]')).toBeTruthy();
    expect(mocks.action).not.toHaveBeenCalled();
  });

  it('来源请款或报销的付款可预览、增签并在建草稿后立即提交审批', async () => {
    const context = {
      amount: '25',
      currency: 'CNY',
      sourceDocumentId: 'source-expense',
    };
    const draft = {
      ...document('DRAFT'),
      id: 'payment',
      type: 'PAYMENT',
      version: 2,
      allowedActions: ['UPDATE', 'SUBMIT'],
      ...context,
    };
    mocks.previewApproval.mockResolvedValue({ baselineToken: 'payment-route' });
    mocks.create.mockResolvedValueOnce(draft);
    mocks.action.mockResolvedValueOnce({
      ...draft,
      status: 'SUBMITTED',
      approvalStage: 'DINGTALK',
      version: 3,
      allowedActions: ['WITHDRAW'],
    });
    const host = await mount({ type: 'PAYMENT', recordId: undefined, context });

    click(host, '编辑审批流程');
    await vi.waitFor(() =>
      expect(mocks.previewApproval).toHaveBeenCalledWith('PAYMENT', {
        name: '申请付款',
        ...context,
      }),
    );
    click(host, '提交付款审批');
    await vi.waitFor(() =>
      expect(mocks.action).toHaveBeenCalledWith(
        'payment',
        expect.objectContaining({
          action: 'SUBMIT',
          expectedVersion: 2,
          payload: {},
        }),
        [],
      ),
    );
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'PAYMENT',
        payload: { name: '申请付款', ...context },
        approvalCustomization: {
          baselineToken: 'payment-route',
          additionalNodes: [
            {
              afterIndex: 1,
              name: '资金复核',
              actionType: 'AND',
              userIds: [9],
            },
          ],
        },
      }),
      [],
    );
    await vi.waitFor(() =>
      expect(mocks.success).toHaveBeenCalledWith(
        expect.stringContaining('已提交钉钉审批'),
      ),
    );
  });
  it('财务退回必须写原因，退回后显示可修改重新提交', async () => {
    const payment = {
      ...document(),
      id: 'payment',
      code: 'CGFK-1',
      name: '付款申请',
      type: 'PAYMENT',
      sourceType: 'PURCHASE_ORDER',
      approvalStage: 'FINANCE',
      allowedActions: ['APPROVE', 'REJECT', 'WITHDRAW'],
      payeeName: '申请付款的供应商',
    };
    mocks.read.mockResolvedValue(payment);
    mocks.action.mockResolvedValue({
      ...payment,
      status: 'REJECTED',
      approvalStage: undefined,
      allowedActions: ['UPDATE', 'SUBMIT', 'CANCEL'],
      history: [{ action: 'REJECT', reason: '已核验', actorId: 9 }],
    });
    const host = await mount({ type: 'PAYMENT', recordId: 'payment' });
    click(host, '退回采购');
    await nextTick();
    expect(host.querySelector('[data-fields]')?.textContent).toContain(
      '退回原因',
    );
    (
      host.querySelector<HTMLElement>(
        '[data-confirm-action]',
      ) as HTMLButtonElement
    ).click();
    await vi.waitFor(() =>
      expect(mocks.success).toHaveBeenCalledWith('已退回采购'),
    );
    expect(mocks.action.mock.calls[0]![1]).toMatchObject({
      action: 'REJECT',
      expectedVersion: 4,
      payload: { reason: '已核验' },
    });
    expect(host.textContent).toContain('财务退回：已核验');
    expect(host.textContent).toContain('修改并提交审批');
  });
});
