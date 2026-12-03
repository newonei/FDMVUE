/* eslint-disable vue/one-component-per-file -- Child adapters expose real ContractDetail launch events without overlay animations. */
import type { PropType } from 'vue';

import type { DocumentKind } from '../documents/model';
import type { WorkboardLaunch } from './contract-workboard';

import type { getAiCheckResult } from '#/api/fdmaicheck';
import type { Contract, DocumentRow } from '#/api/fdmplatform';

import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  reactive,
} from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { documentDefinitions } from '../documents/model';
import ContractDetail from './ContractDetail.vue';

const mocks = vi.hoisted(() => ({
  activate: vi.fn(),
  previewApproval: vi.fn(),
  aiCheckResult: vi.fn<typeof getAiCheckResult>(),
  attachments: vi.fn(),
  relatedDocs: vi.fn(),
  summary: vi.fn(),
  customs: vi.fn(),
  convertToRmb: vi.fn(),
  launch: undefined as undefined | WorkboardLaunch,
  saved: undefined as Contract | undefined,
  reviewPrimaryAction: vi.fn(),
  reviewSubmit: vi.fn(),
}));
const reviewState = reactive({
  busy: false,
  loading: false,
  byContract: {} as Record<
    string,
    { primaryLabel: string; status: string; statusLabel: string }
  >,
});
vi.mock('#/api/fdmaicheck', () => ({
  getAiCheckResult: mocks.aiCheckResult,
  getAiReviewStatuses: vi.fn().mockResolvedValue({}),
  handleAiCheckFinding: vi.fn(),
  recheckAiCheck: vi.fn(),
}));
vi.mock('#/api/fdmplatform', () => ({
  contractAction: mocks.activate,
  newIdempotencyKey: () => 'activation-key',
  getContractAudit: vi.fn().mockResolvedValue([]),
}));
vi.mock('#/api/fdmplatform/contract-files', () => ({
  getContractFiles: mocks.attachments,
}));
vi.mock('#/api/fdmplatform/document-approval', () => ({
  previewContractDocumentApproval: mocks.previewApproval,
}));
vi.mock('./DocumentApprovalCustomizationControl.vue', () => ({
  default: defineComponent({
    emits: ['update:modelValue'],
    setup:
      (_, { emit }) =>
      () =>
        h(
          'button',
          {
            onClick: () =>
              emit('update:modelValue', {
                baselineToken: 'contract-route',
                additionalNodes: [
                  {
                    actionType: 'AND',
                    afterIndex: 1,
                    name: '成本复核',
                    userIds: [12],
                  },
                ],
              }),
          },
          '应用新增审批节点',
        ),
  }),
}));
vi.mock('#/api/fdmplatform/contract-progress', () => ({
  getContractRelatedSummary: mocks.summary,
}));
vi.mock('#/api/fdmplatform/customs', () => ({
  getCustomsSummary: mocks.customs,
}));
vi.mock('#/api/fdmplatform/exchange-rates', () => ({
  convertToRmb: mocks.convertToRmb,
}));
vi.mock('#/api/fdmplatform/products', () => ({
  downloadContractProductAttachment: vi.fn(),
}));
vi.mock('./contract-progress', () => ({
  contractItemProgress: () => [],
  contractRelatedStages: () => [],
  contractItemPipeline: () => [],
}));
vi.mock('./contract-related-docs', () => ({
  loadContractRelatedDocs: mocks.relatedDocs,
}));
vi.mock('./ContractWorkboard.vue', () => ({
  default: defineComponent({
    props: {
      contract: { type: Object as PropType<Contract>, required: true },
      disabled: Boolean,
      loading: Boolean,
    },
    emits: ['launch'],
    setup: (props, ctx) => () =>
      h(
        'button',
        {
          'data-workboard': props.contract.id,
          disabled: props.disabled || props.loading,
          onClick: () => ctx.emit('launch', mocks.launch),
        },
        '办理工作台事项',
      ),
  }),
}));
vi.mock('../documents/DocumentAction.vue', () => ({
  default: defineComponent({
    props: {
      open: Boolean,
      lockContract: Boolean,
      contractId: { type: String, default: undefined },
      kind: { type: String, default: undefined },
      action: { type: String, default: undefined },
      source: {
        type: Object as PropType<WorkboardLaunch['source']>,
        default: undefined,
      },
      row: { type: Object as PropType<DocumentRow>, default: undefined },
    },
    emits: ['close', 'updated'],
    setup: (props, ctx) => () =>
      props.open
        ? h(
            'section',
            {
              'data-action': props.action,
              'data-kind': props.kind,
              'data-contract': props.contractId,
              'data-locked': String(props.lockContract),
              'data-source': JSON.stringify(props.source),
              'data-row': props.row?.id,
            },
            [
              h('button', { onClick: () => ctx.emit('close') }, '取消当前建单'),
              h(
                'button',
                {
                  onClick: () => {
                    ctx.emit('updated', mocks.saved);
                    ctx.emit('close');
                  },
                },
                '保存当前建单',
              ),
            ],
          )
        : null,
  }),
}));
vi.mock('../documents/RecordDetail.vue', () => ({
  default: defineComponent({
    props: {
      open: Boolean,
      embedded: Boolean,
      kind: { type: String, default: undefined },
      row: { type: Object as PropType<DocumentRow>, default: undefined },
    },
    emits: ['close', 'updated'],
    setup: (props, ctx) => () =>
      props.open
        ? h(
            'section',
            {
              'data-record': props.row?.id,
              'data-record-kind': props.kind,
              'data-record-contract': props.row?.contractId,
              'data-embedded': String(props.embedded),
            },
            [
              h(
                'button',
                { onClick: () => ctx.emit('close') },
                '关闭待核对单据',
              ),
              h('button', { onClick: () => ctx.emit('updated') }, '单据已办理'),
            ],
          )
        : null,
  }),
}));
vi.mock('./ContractDocumentDialog.vue', () => ({
  default: defineComponent({
    props: {
      open: Boolean,
      kind: { type: String, default: undefined },
      mode: { type: String, default: undefined },
      contract: { type: Object as PropType<Contract>, default: undefined },
    },
    emits: ['close', 'updated'],
    setup: (props, ctx) => () =>
      props.open
        ? h(
            'section',
            {
              'data-list': props.kind,
              'data-mode': props.mode,
              'data-list-contract': props.contract?.id,
            },
            [h('button', { onClick: () => ctx.emit('close') }, '关闭关联列表')],
          )
        : null,
  }),
}));
vi.mock('../products/components/ContractEditor.vue', () => ({
  default: defineComponent({
    props: {
      contract: { type: Object as PropType<Contract>, required: true },
      open: Boolean,
    },
    emits: ['companyChanged'],
    setup:
      (props, { emit }) =>
      () =>
        props.open
          ? h(
              'button',
              {
                onClick: () =>
                  emit('companyChanged', {
                    ...props.contract,
                    companyId: 2,
                    version: props.contract.version + 1,
                  }),
              },
              '更正测试合同主体',
            )
          : null,
  }),
}));
vi.mock('../documents/ImportedContractCompletion.vue', () => ({
  default: defineComponent({ render: () => null }),
}));
vi.mock('../documents/LinkedRecordTable.vue', () => ({
  default: defineComponent({ render: () => null }),
}));
vi.mock('../documents/MigrationSource.vue', () => ({
  default: defineComponent({ render: () => null }),
}));
vi.mock('../documents/RelatedLink.vue', () => ({
  default: defineComponent({
    setup: (_, ctx) => () => h('span', {}, ctx.slots.default?.()),
  }),
}));
vi.mock('../finance/procurement/components/FinanceDocument.vue', () => ({
  default: defineComponent({ render: () => null }),
}));
vi.mock('./ContractFilesPanel.vue', () => ({
  default: defineComponent({
    emits: ['refresh'],
    setup:
      (_, { emit }) =>
      () =>
        h('button', { onClick: () => emit('refresh') }, '刷新测试附件'),
  }),
}));
vi.mock('./LineTable.vue', () => ({
  default: defineComponent({ render: () => null }),
}));
vi.mock('./ContractReviewPanel.vue', () => ({
  default: defineComponent({
    props: {
      contract: { type: Object as PropType<Contract>, default: undefined },
    },
    setup(props, { expose }) {
      const current = computed(
        () => reviewState.byContract[props.contract?.id ?? ''],
      );
      expose({
        busy: computed(() => reviewState.busy),
        current,
        loading: computed(() => reviewState.loading),
        primaryLabel: computed(() => current.value?.primaryLabel ?? '提交审核'),
        statusLabel: computed(() => current.value?.statusLabel ?? '草稿'),
        primaryAction: () => mocks.reviewPrimaryAction(props.contract?.id),
        submit: mocks.reviewSubmit,
      });
      return () => null;
    },
  }),
}));
vi.mock('./RecordTable.vue', () => ({
  default: defineComponent({ render: () => null }),
}));
vi.mock('../purchase/manage/components/OrderSubDocMenu.vue', () => ({
  default: defineComponent({
    props: {
      items: { type: Array, default: () => [] },
      disabled: Boolean,
    },
    emits: ['pick'],
    setup: (props, ctx) => () =>
      h(
        'div',
        (
          props.items as Array<{
            disabled?: boolean;
            key: string;
            label: string;
          }>
        ).map((item) =>
          h(
            'button',
            {
              disabled: props.disabled || item.disabled,
              onClick: () => ctx.emit('pick', item.key),
            },
            item.label,
          ),
        ),
      ),
  }),
}));
vi.mock('../purchase/manage/components/PurchaseOrderEditor.vue', () => ({
  [Symbol.toStringTag]: 'Module',
  default: defineComponent({
    props: {
      contractId: { type: String, default: undefined },
      open: Boolean,
      requestId: { type: String, default: undefined },
    },
    emits: ['saved'],
    setup:
      (props, { emit }) =>
      () =>
        props.open &&
        h(
          'button',
          {
            'data-entry-contract': props.contractId,
            'data-entry-request': props.requestId,
            onClick: () =>
              emit('saved', {
                contractId: props.contractId,
                orderId: 'aux-order',
                code: 'CG001',
              }),
          },
          '保存辅料采购草稿',
        ),
  }),
}));
vi.mock('../purchase/manage/index.vue', () => ({
  [Symbol.toStringTag]: 'Module',
  default: defineComponent({
    props: { embeddedOrder: { type: Object, required: true } },
    setup: (props) => () =>
      h('div', { 'data-purchase-order': props.embeddedOrder.orderId }),
  }),
}));
vi.mock('#/api/fdmplatform/procurement', () => ({
  createdOrdersText: () => '已生成采购草稿 CG001',
}));
vi.mock('ant-design-vue', () => {
  const block = defineComponent({
    setup: (_, ctx) => () => h('div', ctx.attrs, ctx.slots.default?.()),
  });
  return {
    Alert: block,
    Card: block,
    Input: { TextArea: block },
    Modal: defineComponent({
      props: { open: Boolean, okText: { type: String, default: undefined } },
      emits: ['ok'],
      setup: (props, ctx) => () =>
        props.open
          ? h('div', { 'data-modal': true }, [
              ctx.slots.default?.(),
              props.okText &&
                h('button', { onClick: () => ctx.emit('ok') }, props.okText),
            ])
          : null,
    }),
    Descriptions: Object.assign(block, { Item: block }),
    Space: block,
    Table: block,
    Tabs: block,
    Tooltip: block,
    Tag: defineComponent({
      setup: (_, ctx) => () =>
        h('span', { 'data-status-tag': true }, ctx.slots.default?.()),
    }),
    Dropdown: defineComponent({
      setup: (_, ctx) => () =>
        h('div', [ctx.slots.default?.(), ctx.slots.overlay?.()]),
    }),
    Menu: defineComponent({
      props: { items: { type: Array, default: () => [] } },
      emits: ['click'],
      setup: (props, ctx) => () =>
        h(
          'div',
          (
            props.items as Array<{
              disabled?: boolean;
              key: string;
              label: string;
            }>
          ).map((item) =>
            h(
              'button',
              {
                disabled: item.disabled,
                onClick: () => ctx.emit('click', { key: item.key }),
              },
              item.label,
            ),
          ),
        ),
    }),
    TabPane: defineComponent({
      props: { tab: { type: String, default: '' } },
      setup: (props, ctx) => () =>
        h('div', { 'data-tab': props.tab }, ctx.slots.default?.()),
    }),
    Button: defineComponent({
      props: { disabled: Boolean, loading: Boolean },
      setup: (props, ctx) => () =>
        h(
          'button',
          { ...ctx.attrs, disabled: props.disabled || props.loading },
          ctx.slots.default?.(),
        ),
    }),
    Drawer: defineComponent({
      props: {
        open: Boolean,
        closable: Boolean,
        keyboard: Boolean,
        maskClosable: Boolean,
        title: { type: String, default: '' },
      },
      emits: ['close'],
      setup: (props, ctx) => () =>
        props.open
          ? h(
              'section',
              {
                'data-order': props.title,
                'data-keyboard': String(props.keyboard),
                'data-mask-closable': String(props.maskClosable),
                onKeydown: (event: KeyboardEvent) => {
                  if (event.key === 'Escape') ctx.emit('close');
                },
              },
              [
                h(
                  'button',
                  {
                    'data-close-order': true,
                    disabled: !props.closable,
                    onClick: () => ctx.emit('close'),
                  },
                  '关闭订单',
                ),
                ctx.slots.extra?.(),
                ctx.slots.default?.(),
              ],
            )
          : null,
    }),
    message: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
  };
});

function contract(id = 'contract-1'): Contract {
  return {
    id,
    code: `HT-${id}`,
    name: '测试订单',
    companyId: 1,
    departmentId: 1,
    ownerUserId: 7,
    customerId: 'customer',
    customerName: '测试客户',
    businessType: 'FOREIGN',
    currency: 'USD',
    amount: '100',
    status: 'CONFIRMED',
    version: 1,
    businessVersion: 1,
    items: [],
    requests: [],
    assignments: [
      { id: 'task-1', method: 'BUY', status: 'ASSIGNED', quantity: '10' },
    ],
    plans: [{ id: 'plan-1', status: 'SUBMITTED', name: '待审核方案' }],
    finance: {
      receipts: [
        { id: 'receipt-1', status: 'PENDING', kind: 'PAYMENT', amount: '100' },
      ],
    },
    allowedActions: [
      'CREATE_RECEIPT',
      'STOCK_RESERVE',
      'CREATE_REQUEST',
      'STOCK_SHIP',
      'CREATE_INVOICE',
      'CREATE_QUOTE',
      'DECIDE_PLAN',
      'CONFIRM_RECEIPT',
    ],
  };
}
const disposals: (() => void)[] = [];
function button(host: ParentNode, title: string) {
  const result = [...host.querySelectorAll('button')].find(
    (entry) => entry.textContent?.trim() === title,
  );
  expect(result).toBeTruthy();
  return result!;
}
async function mountDetail() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/fdmwaimao/platform-contracts',
        component: { render: () => null },
      },
    ],
  });
  await router.push('/fdmwaimao/platform-contracts');
  await router.isReady();
  const host = document.createElement('div');
  document.body.append(host);
  const updated = vi.fn();
  const close = vi.fn();
  const refresh = vi.fn();
  const props = reactive({
    contract: contract(),
    initialTab: 'products' as const,
    loading: false,
    master: [],
    open: true,
    pools: [],
    workspace: 'trade-contracts' as const,
  });
  const app = createApp({
    render: () =>
      h(ContractDetail, {
        ...props,
        onUpdated: updated,
        onClose: close,
        onRefresh: refresh,
      }),
  });
  app.use(router);
  disposals.push(() => {
    app.unmount();
    host.remove();
  });
  app.mount(host);
  await nextTick();
  await nextTick();
  return { host, props, updated, close, refresh };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.previewApproval.mockResolvedValue(null);
  mocks.aiCheckResult.mockImplementation(async (docType, docId) => ({
    docId,
    docType,
    findings: [],
    running: false,
  }));
  mocks.launch = undefined;
  reviewState.busy = false;
  reviewState.loading = false;
  reviewState.byContract = {};
  mocks.saved = { ...contract(), version: 2 };
  mocks.activate.mockResolvedValue({ ...contract(), version: 2 });
  mocks.attachments.mockResolvedValue({ items: [] });
  mocks.relatedDocs.mockResolvedValue([]);
  mocks.summary.mockResolvedValue({});
  mocks.customs.mockResolvedValue({ completed: 0, total: 0 });
});
afterEach(() => {
  while (disposals.length > 0) disposals.pop()!();
});

describe('contractDetail workboard integration', () => {
  it('renders different identity badges for native completion, unverified closure, and cancellation', async () => {
    const { host, props } = await mountDetail();
    const badge = () =>
      host.querySelector('.contract-status-strip .contract-status-badge');
    props.contract = {
      ...contract(),
      status: 'CLOSED',
      termination: { action: 'CLOSE_CONTRACT' },
    };
    await nextTick();
    expect(badge()?.textContent?.trim()).toBe('已完结');
    expect(badge()?.classList.contains('contract-status-badge--success')).toBe(
      true,
    );

    props.contract = { ...contract(), status: 'CLOSED' };
    await nextTick();
    expect(badge()?.textContent?.trim()).toBe('已关闭');
    expect(badge()?.classList.contains('contract-status-badge--warning')).toBe(
      true,
    );

    props.contract = { ...contract(), status: 'CANCELLED' };
    await nextTick();
    expect(badge()?.textContent?.trim()).toBe('已取消');
    expect(badge()?.classList.contains('contract-status-badge--error')).toBe(
      true,
    );
  });

  it('shows the signed-date RMB equivalent beside the original foreign total', async () => {
    const { host, props } = await mountDetail();
    mocks.convertToRmb.mockResolvedValueOnce({
      rmbAmount: '612.34',
      fallback: true,
      rateDate: '2026-11-27',
      requestedDate: '2026-11-29',
    });
    props.contract = {
      ...contract(),
      currency: 'EUR',
      signedDate: '2026-11-29',
    };

    await vi.waitFor(() => {
      const total = host.querySelector('.contract-total');
      expect(total?.textContent).toContain('EUR 100.00');
      const equivalent = total?.querySelector('.contract-total-cny');
      expect(equivalent?.textContent).toContain('≈ CNY 612.34');
      expect(equivalent?.getAttribute('title')).toContain('2026-11-27');
    });
    expect(mocks.convertToRmb).toHaveBeenCalledExactlyOnceWith(
      { amount: '100', currency: 'EUR', date: '2026-11-29' },
      { signal: expect.any(AbortSignal), silent: true },
    );

    props.contract = { ...props.contract, currency: 'CNY' };
    await nextTick();
    expect(host.querySelector('.contract-total')?.textContent).toBe(
      'CNY 100.00',
    );
    expect(host.querySelector('.contract-total-cny')).toBeNull();
    expect(mocks.convertToRmb).toHaveBeenCalledTimes(1);
  });

  it('keeps the original total when the new contract has no rate and an old response finishes', async () => {
    const { host, props } = await mountDetail();
    let finishPrevious!: (result: { rmbAmount: string }) => void;
    mocks.convertToRmb
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishPrevious = resolve;
          }),
      )
      .mockRejectedValueOnce(new Error('汇率不可用'));

    props.contract = { ...contract(), signedDate: '2026-11-27' };
    await nextTick();
    const previousSignal = mocks.convertToRmb.mock.calls[0]?.[1].signal;

    props.contract = {
      ...contract('contract-2'),
      amount: 0,
      currency: 'JPY',
      signedDate: '2026-11-30',
    };
    await vi.waitFor(() => {
      expect(host.querySelector('.contract-total')?.textContent).toContain(
        '签单日汇率暂无可用值',
      );
    });
    expect(previousSignal.aborted).toBe(true);
    expect(mocks.convertToRmb).toHaveBeenLastCalledWith(
      { amount: 0, currency: 'JPY', date: '2026-11-30' },
      { signal: expect.any(AbortSignal), silent: true },
    );

    finishPrevious({ rmbAmount: '700.00' });
    await Promise.resolve();
    await nextTick();
    expect(host.querySelector('.contract-total')?.textContent).toContain(
      'JPY 0.00',
    );
    expect(host.querySelector('.contract-total-cny')).toBeNull();
  });

  it('opens AI checks collapsed and retains manual expansion only while the drawer stays open', async () => {
    localStorage.setItem('fdmaicheck.expanded.CONTRACT_FOREIGN', '1');
    disposals.push(() =>
      localStorage.removeItem('fdmaicheck.expanded.CONTRACT_FOREIGN'),
    );
    mocks.aiCheckResult.mockImplementation(async (docType, docId) => ({
      docId,
      docType,
      findings: [],
      items: [{ checkCode: 'ATTACHMENT', name: '合同附件', source: 'AI' }],
      running: false,
    }));
    const { host, props } = await mountDetail();
    const checkList = () => host.querySelector('.ai-check-list');

    expect(checkList()).toBeNull();
    button(host, '展开').click();
    await nextTick();
    expect(checkList()).not.toBeNull();

    props.contract = { ...props.contract, version: 2 };
    await nextTick();
    await nextTick();
    expect(checkList()).not.toBeNull();

    props.open = false;
    await nextTick();
    props.open = true;
    await nextTick();
    await nextTick();
    expect(button(host, '展开')).toBeTruthy();
    expect(checkList()).toBeNull();
  });

  it('places attachments and priority documents after the timeline and refreshes the attachment count', async () => {
    mocks.relatedDocs.mockResolvedValue(
      (['requests', 'tasks', 'orders', 'receipts'] as const).map((kind) => ({
        key: kind,
        kind,
        title: documentDefinitions[kind].title,
        total: 1,
        columns: [],
        rows: [],
      })),
    );
    const { host } = await mountDetail();
    const tabs = () =>
      [...host.querySelectorAll<HTMLElement>('[data-tab]')].map(
        (entry) => entry.dataset.tab,
      );
    expect(tabs().slice(0, 5)).toEqual([
      '时间线 (1)',
      '合同附件',
      '采购单 1',
      '采购申请 1',
      '回款记录 1',
    ]);

    mocks.attachments.mockResolvedValueOnce({
      items: [
        { group: 'CONTRACT', superseded: false },
        { group: 'PURCHASE', superseded: false },
        { group: 'CUSTOMS', superseded: true },
      ],
    });
    button(host, '刷新测试附件').click();
    await vi.waitFor(() => expect(tabs()[1]).toBe('合同附件 (2)'));

    button(host, '刷新测试附件').click();
    await vi.waitFor(() => expect(tabs()[1]).toBe('合同附件'));
  });

  it('refreshes the existing contract after a company correction and keeps its editor open', async () => {
    const { host, props, updated } = await mountDetail();
    props.contract = {
      ...contract(),
      allowedActions: ['UPDATE_CONTRACT', 'CHANGE_CONTRACT_COMPANY'],
    };
    updated.mockImplementation((value: Contract) => {
      props.contract = value;
    });
    await nextTick();
    button(host, '编辑').click();
    await nextTick();
    button(host, '更正测试合同主体').click();
    await nextTick();
    expect(updated).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: 'contract-1', companyId: 2, version: 2 }),
    );
    expect(button(host, '更正测试合同主体')).toBeTruthy();
  });

  it('opens a contract-locked purchase editor without a request and then opens the saved draft', async () => {
    const { host, props, refresh } = await mountDetail();
    expect(host.textContent).not.toContain('新建采购单');
    props.contract = {
      ...contract(),
      allowedActions: ['CREATE_PURCHASE_ORDER', 'GENERATE_ORDERS'],
    };
    await nextTick();

    expect(host.textContent).not.toContain('采购单（按采购方案生成）');
    button(host, '新建采购单').click();
    await vi.waitFor(() => {
      expect(
        host.querySelector('[data-entry-contract="contract-1"]'),
      ).toBeTruthy();
    });
    expect(host.querySelector('[data-entry-request]')).toBeNull();
    button(host, '保存辅料采购草稿').click();
    await vi.waitFor(() => {
      expect(
        host.querySelector('[data-purchase-order="aux-order"]'),
      ).toBeTruthy();
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('activates a saved draft directly and refreshes with the returned contract', async () => {
    const { host, props, updated } = await mountDetail();
    props.contract = {
      ...contract(),
      status: 'DRAFT',
      allowedActions: ['CONFIRM_CONTRACT'],
    };
    await nextTick();
    button(host, '合同生效').click();
    await vi.waitFor(() =>
      expect(updated).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'CONFIRMED', version: 2 }),
      ),
    );
    expect(mocks.activate).toHaveBeenCalledExactlyOnceWith(
      'contract-1',
      'CONFIRM_CONTRACT',
      1,
      expect.any(String),
      {},
    );
    expect(mocks.reviewPrimaryAction).not.toHaveBeenCalled();
    expect(mocks.reviewSubmit).not.toHaveBeenCalled();
    expect(host.textContent).not.toContain('提交审核');
    expect(host.textContent).not.toContain('合同审核');
  });

  it('prevents duplicate activation and drawer dismissal while activation is pending', async () => {
    let finish!: (value: Contract) => void;
    mocks.activate.mockImplementationOnce(
      () =>
        new Promise<Contract>((resolve) => {
          finish = resolve;
        }),
    );
    const { host, props, close } = await mountDetail();
    props.contract = {
      ...contract(),
      status: 'DRAFT',
      allowedActions: ['CONFIRM_CONTRACT', 'UPDATE_CONTRACT'],
    };
    await nextTick();
    button(host, '合同生效').click();
    await vi.waitFor(() => expect(mocks.activate).toHaveBeenCalledOnce());
    expect(button(host, '合同生效').disabled).toBe(true);
    expect(button(host, '编辑').disabled).toBe(true);
    expect(button(host, '刷新合同').disabled).toBe(true);
    const drawer = host.querySelector<HTMLElement>('[data-order]')!;
    expect(drawer.dataset.keyboard).toBe('false');
    drawer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(close).not.toHaveBeenCalled();
    button(host, '合同生效').click();
    expect(mocks.activate).toHaveBeenCalledOnce();
    finish({ ...contract(), version: 2 });
    await vi.waitFor(() =>
      expect(button(host, '刷新合同').disabled).toBe(false),
    );
  });

  it('previews configured contract approval and submits the document-only additions', async () => {
    mocks.previewApproval.mockResolvedValueOnce({
      baselineToken: 'contract-route',
    });
    const { host, props } = await mountDetail();
    props.contract = {
      ...contract(),
      status: 'DRAFT',
      allowedActions: ['CONFIRM_CONTRACT'],
    };
    await nextTick();
    button(host, '合同生效').click();
    await vi.waitFor(() =>
      expect(button(host, '应用新增审批节点')).toBeTruthy(),
    );
    expect(mocks.previewApproval).toHaveBeenCalledExactlyOnceWith(
      'contract-1',
      {
        action: 'CONFIRM_CONTRACT',
        expectedVersion: 1,
        payload: {},
      },
    );
    expect(mocks.activate).not.toHaveBeenCalled();
    button(host, '应用新增审批节点').click();
    await nextTick();
    button(host, '提交合同审批').click();
    await vi.waitFor(() =>
      expect(mocks.activate).toHaveBeenCalledExactlyOnceWith(
        'contract-1',
        'CONFIRM_CONTRACT',
        1,
        expect.any(String),
        {
          approvalCustomization: {
            baselineToken: 'contract-route',
            additionalNodes: [
              {
                actionType: 'AND',
                afterIndex: 1,
                name: '成本复核',
                userIds: [12],
              },
            ],
          },
        },
      ),
    );
  });

  it('retains the draft on activation validation failure and does not use the review API', async () => {
    mocks.activate.mockRejectedValueOnce(new Error('请补齐产品价格'));
    const { host, props, updated } = await mountDetail();
    props.contract = {
      ...contract(),
      status: 'DRAFT',
      allowedActions: ['CONFIRM_CONTRACT'],
    };
    await nextTick();
    button(host, '合同生效').click();
    await vi.waitFor(() =>
      expect(button(host, '合同生效').disabled).toBe(false),
    );
    expect(updated).not.toHaveBeenCalled();
    expect(
      host.querySelector<HTMLElement>('[data-status-tag]')?.textContent,
    ).toBe('草稿');
    expect(mocks.reviewSubmit).not.toHaveBeenCalled();
  });

  it('opens the purchase request from a contract that is still in approval', async () => {
    const { host, props } = await mountDetail();
    props.contract = {
      ...contract(),
      status: 'DRAFT',
      approvalStage: 'DINGTALK',
      allowedActions: ['CREATE_REQUEST', 'WITHDRAW_CONTRACT_APPROVAL'],
    };
    await nextTick();
    button(host, '采购申请单').click();
    await nextTick();
    const dialog = host.querySelector<HTMLElement>(
      '[data-action="CREATE_REQUEST"]',
    );
    expect(dialog?.dataset.contract).toBe('contract-1');
    expect(dialog?.dataset.locked).toBe('true');
  });

  it.each([
    ['登记回款', 'receipts', 'CREATE_RECEIPT'],
    // 「下属单据新建」（金智式）里的同一批办理
    ['回款记录', 'receipts', 'CREATE_RECEIPT'],
    ['开票记录', 'invoices', 'CREATE_INVOICE'],
    ['采购申请单', 'requests', 'CREATE_REQUEST'],
  ])(
    'opens %s directly as a contract-locked action and keeps the order when cancelled',
    async (title, kind, action) => {
      const { host, close } = await mountDetail();
      button(host, title).click();
      await nextTick();
      const dialog = host.querySelector<HTMLElement>('[data-action]')!;
      expect(dialog.dataset.kind).toBe(kind);
      expect(dialog.dataset.action).toBe(action);
      expect(dialog.dataset.contract).toBe('contract-1');
      expect(dialog.dataset.locked).toBe('true');
      expect(host.querySelector<HTMLElement>('[data-list]')).toBeNull();
      expect(
        host.querySelector<HTMLButtonElement>('[data-close-order]')?.disabled,
      ).toBe(true);
      button(host, '取消当前建单').click();
      await nextTick();
      expect(host.querySelector<HTMLElement>('[data-action]')).toBeNull();
      expect(host.querySelector<HTMLElement>('[data-order]')).not.toBeNull();
      expect(
        host.querySelector<HTMLButtonElement>('[data-close-order]')?.disabled,
      ).toBe(false);
      expect(close).not.toHaveBeenCalled();
    },
  );

  it('passes a task source through to the action and updates the order after the child saves', async () => {
    const { host, updated, close } = await mountDetail();
    mocks.launch = {
      kind: 'quotes',
      action: 'CREATE_QUOTE',
      source: { kind: 'tasks', id: 'task-1' },
    };
    button(host, '办理工作台事项').click();
    await nextTick();
    const dialog = host.querySelector<HTMLElement>('[data-action]')!;
    expect(dialog.dataset.kind).toBe('quotes');
    expect(dialog.dataset.source).toBe(JSON.stringify(mocks.launch.source));
    expect(Object.hasOwn(dialog.dataset, 'row')).toBe(false);
    button(host, '保存当前建单').click();
    await nextTick();
    expect(updated).toHaveBeenCalledExactlyOnceWith(mocks.saved);
    expect(mocks.attachments).toHaveBeenCalledTimes(2);
    expect(host.querySelector<HTMLElement>('[data-action]')).toBeNull();
    expect(host.querySelector<HTMLElement>('[data-order]')).not.toBeNull();
    expect(close).not.toHaveBeenCalled();
  });

  it.each([
    ['plans', 'plan-1'],
    ['receipts', 'receipt-1'],
  ] as const)(
    'opens %s for review before an approval action when the workboard supplies only a record',
    async (kind, recordId) => {
      const { host, refresh } = await mountDetail();
      mocks.launch = { kind, recordId };
      button(host, '办理工作台事项').click();
      await nextTick();
      const detail = host.querySelector<HTMLElement>('[data-record]')!;
      expect(detail.dataset.record).toBe(recordId);
      expect(detail.dataset.recordKind).toBe(kind);
      expect(detail.dataset.recordContract).toBe('contract-1');
      expect(detail.dataset.embedded).toBe('true');
      expect(host.querySelector<HTMLElement>('[data-action]')).toBeNull();
      button(host, '单据已办理').click();
      expect(refresh).toHaveBeenCalledOnce();
      button(host, '关闭待核对单据').click();
      await nextTick();
      expect(host.querySelector<HTMLElement>('[data-record]')).toBeNull();
      expect(host.querySelector<HTMLElement>('[data-order]')).not.toBeNull();
    },
  );

  it('opens every department list in list mode from its own tab, without retired stock documents', async () => {
    const { host } = await mountDetail();
    const tabs: [string, DocumentKind[]][] = [
      ['采购', ['requests', 'tasks', 'quotes', 'plans', 'orders']],
      ['发货与报关', ['shipments', 'salesReturns']],
      [
        '收款与开票',
        ['receipts', 'refunds', 'invoices', 'allocations', 'costs'],
      ],
    ];
    for (const [title, kinds] of tabs) {
      const pane = [...host.querySelectorAll<HTMLElement>('[data-tab]')].find(
        (entry) => entry.dataset.tab?.startsWith(title),
      )!;
      expect(pane).toBeTruthy();
      for (const kind of kinds) {
        button(pane, documentDefinitions[kind].title).click();
        await nextTick();
        const list = host.querySelector<HTMLElement>('[data-list]')!;
        expect(list.dataset.list).toBe(kind);
        expect(list.dataset.mode).toBe('list');
        expect(list.dataset.listContract).toBe('contract-1');
        expect(host.querySelector<HTMLElement>('[data-action]')).toBeNull();
        button(host, '关闭关联列表').click();
        await nextTick();
      }
    }
    for (const retired of [
      'arrivals',
      'purchaseReturns',
      'production',
    ] as DocumentKind[])
      expect(
        [...host.querySelectorAll('button')].some(
          (entry) =>
            entry.textContent?.trim() === documentDefinitions[retired].title,
        ),
      ).toBe(false);
    const delivery = [...host.querySelectorAll<HTMLElement>('[data-tab]')].find(
      (entry) => entry.dataset.tab === '发货与报关',
    )!;
    button(delivery, '报关跟进').click();
    await nextTick();
    expect(
      host.querySelector<HTMLElement>('[data-list="customs"]')?.dataset.mode,
    ).toBe('list');
  });

  it('asks for a reason before cancelling a contract', async () => {
    const { host, props } = await mountDetail();
    props.contract = {
      ...contract(),
      allowedActions: [...contract().allowedActions, 'CANCEL_CONTRACT'],
    };
    await nextTick();
    button(host, '取消合同').click();
    await nextTick();
    expect(host.querySelector('[data-modal]')).not.toBeNull();
    expect(mocks.activate).not.toHaveBeenCalled();
  });

  it('clears both active forms and related lists when switching contracts', async () => {
    const { host, props } = await mountDetail();
    button(host, '登记回款').click();
    await nextTick();
    props.contract = contract('contract-2');
    await nextTick();
    expect(host.querySelector<HTMLElement>('[data-action]')).toBeNull();
    expect(
      host.querySelector<HTMLElement>('[data-workboard]')?.dataset.workboard,
    ).toBe('contract-2');
    const purchase = [...host.querySelectorAll<HTMLElement>('[data-tab]')].find(
      (entry) => entry.dataset.tab?.startsWith('采购'),
    )!;
    button(purchase, documentDefinitions.orders.title).click();
    await nextTick();
    expect(
      host.querySelector<HTMLElement>('[data-list]')?.dataset.listContract,
    ).toBe('contract-2');
    props.contract = contract('contract-3');
    await nextTick();
    expect(host.querySelector<HTMLElement>('[data-list]')).toBeNull();
    button(host, '登记回款').click();
    await nextTick();
    expect(
      host.querySelector<HTMLElement>('[data-action]')?.dataset.contract,
    ).toBe('contract-3');
  });
});
