/* eslint-disable vue/one-component-per-file -- UI adapters exercise the real approval workbench without external writes. */
import type { PropType } from 'vue';

import type {
  DocumentApprovalTarget,
  DocumentApprovalView,
} from '#/api/fdmplatform/document-approval';
import type {
  MyApprovalRow,
  MyApprovalScope,
} from '#/api/fdmplatform/my-approvals';

import { createApp, defineComponent, h, nextTick, watch } from 'vue';

import { afterEach, describe, expect, it, vi } from 'vitest';

import MyApprovals from './index.vue';

const mocks = vi.hoisted(() => ({
  contract: vi.fn(),
  invoice: vi.fn(),
  page: vi.fn(),
  purchaseRequest: vi.fn(),
  refund: vi.fn(),
  warehouse: vi.fn(),
  approval: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  reloadApproval: vi.fn(),
  remainsActionable: vi.fn<() => boolean>(),
  reviewStatuses: vi.fn(),
  routeQuery: {} as Record<string, string | undefined>,
  synchronizedOriginal: vi.fn<() => DocumentApprovalView>(),
}));

vi.mock('vue-router', () => ({
  useRoute: () => ({
    path: '/dashboard/my-approvals',
    query: mocks.routeQuery,
  }),
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
}));
vi.mock('#/api/fdmplatform/my-approvals', () => ({
  getMyApprovals: mocks.page,
}));
vi.mock('#/api/fdmplatform/document-approval', () => ({
  getDocumentApproval: mocks.approval,
  getInvoiceApprovalDocument: mocks.invoice,
  getPurchaseRequestApprovalDocument: mocks.purchaseRequest,
  getRefundApprovalDocument: mocks.refund,
  getWarehouseApprovalDocument: mocks.warehouse,
}));
vi.mock('#/api/fdmaicheck', () => ({
  getAiReviewStatuses: mocks.reviewStatuses,
}));
vi.mock('#/api/fdmplatform', () => ({
  getContract: mocks.contract,
  getDirectory: async () => undefined,
}));
vi.mock('../data', () => ({
  errorText: (error: Error) => error.message,
  rows: (value: unknown) => (Array.isArray(value) ? value : []),
}));
vi.mock('@vben/common-ui', () => ({
  Page: defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h('main', slots.default?.()),
  }),
}));
vi.mock('@vben/icons', () =>
  Object.fromEntries(
    [
      'BookOpenText',
      'ChevronLeft',
      'ChevronRight',
      'CircleCheckBig',
      'Inbox',
      'InspectionPanel',
      'ListOrdered',
      'RefreshCw',
      'Search',
      'SquareCheckBig',
      'SvgWalletIcon',
    ].map((name) => [name, () => null]),
  ),
);
vi.mock('#/components/fdm-resizable-drawer', () => ({
  FdmResizableDrawer: defineComponent({
    props: { open: Boolean },
    setup:
      (props, { slots }) =>
      () =>
        props.open &&
        h('div', { role: 'dialog' }, [
          slots.title?.(),
          slots.extra?.(),
          slots.default?.(),
          slots.footer?.(),
        ]),
  }),
}));
vi.mock('../components/DocumentApprovalPanel.vue', () => ({
  default: defineComponent({
    props: {
      initialView: Object as PropType<DocumentApprovalView>,
      target: {
        type: Object as PropType<DocumentApprovalTarget>,
        required: true,
      },
    },
    emits: ['changed'],
    setup(props, { emit, expose }) {
      expose({ reload: mocks.reloadApproval });
      watch(
        () => props.initialView,
        (view) => {
          if (view?.synchronized) emit('changed', props.target, view);
        },
        { immediate: true },
      );
      return () =>
        h(
          'button',
          {
            'data-contract-id': props.target.contractId,
            'data-document-type': props.target.docType,
            'data-initial-approval-id': props.initialView?.approvalId,
            onClick: () => {
              const canAction = Boolean(mocks.remainsActionable());
              const state = canAction ? 'RUNNING' : 'AGREED';
              emit('changed', props.target, {
                canAction,
                nodes: [],
                originator: { name: '测试申请人', userId: 1 },
                records: [],
                state,
                status: state,
              } satisfies DocumentApprovalView);
            },
          },
          props.target.approvalId,
        );
    },
  }),
}));
function originalDrawer(
  kind: string,
  props: string[],
  identity: (props: any) => string,
) {
  return defineComponent({
    props,
    emits: ['close', 'updated'],
    setup:
      (props, { emit }) =>
      () =>
        h(
          'aside',
          {
            role: 'dialog',
            'aria-label': kind,
            'data-source': identity(props),
          },
          [
            h('button', { onClick: () => emit('close') }, '关闭原单'),
            ...(kind === '合同订单详情'
              ? [
                  h(
                    'button',
                    {
                      onClick: () =>
                        emit(
                          'updated',
                          'contract' in props ? props.contract : undefined,
                          mocks.synchronizedOriginal(),
                        ),
                    },
                    '同步原单',
                  ),
                ]
              : []),
          ],
        ),
  });
}
vi.mock('../purchase/manage/index.vue', () => ({
  default: originalDrawer(
    '采购单详情',
    ['embeddedOrder'],
    ({ embeddedOrder }) =>
      [embeddedOrder.contractId, embeddedOrder.orderId].join(':'),
  ),
}));
vi.mock('../finance/procurement/components/FinanceDocument.vue', () => ({
  default: originalDrawer(
    '财务单据详情',
    ['recordId', 'type'],
    ({ recordId, type }) => [type, recordId].join(':'),
  ),
}));
vi.mock('../components/ContractDetail.vue', () => ({
  default: originalDrawer(
    '合同订单详情',
    ['contract'],
    ({ contract }) => contract.id,
  ),
}));
vi.mock('../documents/RecordDetail.vue', () => ({
  default: originalDrawer(
    '回款详情',
    ['initialContract', 'row', 'kind'],
    ({ initialContract, row, kind }) =>
      [initialContract.id, kind, row.id].join(':'),
  ),
}));
vi.mock('./OriginalDocumentPreview.vue', () => ({
  default: defineComponent({
    props: {
      target: {
        type: Object as PropType<MyApprovalRow>,
        required: true,
      },
    },
    setup: (props) => () =>
      h(
        'section',
        {
          'aria-label': '原单预览',
          'data-approval-id': props.target.approvalId,
        },
        props.target.id,
      ),
  }),
}));
vi.mock('ant-design-vue', () => {
  const block = defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h('div', slots.default?.()),
  });
  return {
    Alert: block,
    Button: defineComponent({
      setup:
        (_, { attrs, slots }) =>
        () =>
          h('button', attrs, slots.default?.()),
    }),
    Input: { Search: block },
    Select: block,
    Spin: block,
    Table: defineComponent({
      props: {
        dataSource: {
          type: Array as PropType<MyApprovalRow[]>,
          default: () => [],
        },
        columns: {
          type: Array as PropType<{ key: string; title: string }[]>,
          default: () => [],
        },
      },
      setup:
        (props, { slots }) =>
        () =>
          h('section', [
            h('header', props.columns.map((column) => column.title).join(' ')),
            ...props.dataSource.map((record) =>
              h(
                'div',
                props.columns.map((column) =>
                  slots.bodyCell?.({ column, record }),
                ),
              ),
            ),
          ]),
    }),
    Tag: block,
  };
});

let app: ReturnType<typeof createApp> | undefined;
let root: HTMLDivElement | undefined;
afterEach(() => {
  app?.unmount();
  root?.remove();
  vi.resetAllMocks();
  delete mocks.routeQuery.approvalId;
  delete mocks.routeQuery.docType;
});

function row(approvalId: string, canAction: boolean): MyApprovalRow {
  return {
    approvalId,
    canAction,
    createTime: 1,
    currentApproverNames: [],
    detailPath: '/neixiao/platform-contracts?contractId=contract-1',
    docType: 'SALES_CONTRACT',
    id: 'contract-1',
    originatorName: '测试申请人',
    status: canAction ? 'RUNNING' : 'REFUSED',
    title: '测试合同',
  };
}

function mountWorkbench() {
  root = document.createElement('div');
  document.body.append(root);
  app = createApp(MyApprovals);
  app.mount(root);
}

function findButton(text: string) {
  return [...(root?.querySelectorAll('button') ?? [])].find(
    (item) => item.textContent?.trim() === text,
  );
}

function approvalDialog() {
  return root?.querySelector('[role="dialog"]');
}

async function click(text: string) {
  const button = findButton(text);
  expect(button?.textContent?.trim()).toBe(text);
  button?.click();
  await nextTick();
}

describe('my approvals', () => {
  it.each([
    { docType: 'SALES_INVOICE', title: '订单开票', contractId: 'contract-1' },
    { docType: 'STOCK_IN', title: '采购入库', contractId: undefined },
    { docType: 'STOCK_OUT', title: '其他出库', contractId: undefined },
  ])(
    'opens a linked $docType instance and its original document',
    async ({ docType, title, contractId }) => {
      mocks.routeQuery.approvalId = 'approval-1';
      mocks.routeQuery.docType = docType;
      mocks.page.mockResolvedValue({ list: [], partial: false, total: 0 });
      mocks.invoice.mockResolvedValue({
        contractId,
        content: title,
        id: 'doc-1',
      });
      mocks.warehouse.mockResolvedValue({ docType, id: 'doc-1', title });
      mocks.approval.mockResolvedValue({
        canAction: true,
        nodes: [],
        originator: { name: '测试申请人' },
        state: 'RUNNING',
        status: 'RUNNING',
      });
      mountWorkbench();
      await vi.waitFor(() =>
        expect(approvalDialog()?.textContent).toContain(title),
      );
      expect(
        approvalDialog()?.querySelector(`[data-document-type="${docType}"]`)
          ?.textContent,
      ).toBe('approval-1');
      expect(
        approvalDialog()?.querySelector(
          '[data-initial-approval-id="approval-1"]',
        ),
      ).toBeTruthy();
      expect(mocks.approval).toHaveBeenCalledTimes(1);
      await click('打开原单');
      expect(
        root?.querySelector('[data-approval-id="approval-1"]')?.textContent,
      ).toBe('doc-1');
      expect(mocks.contract).not.toHaveBeenCalled();
    },
  );

  it('refreshes the list when a linked approval is synchronized on opening', async () => {
    mocks.routeQuery.approvalId = 'approval-1';
    mocks.routeQuery.docType = 'SALES_CONTRACT';
    mocks.page.mockResolvedValue({ list: [], partial: false, total: 0 });
    mocks.approval.mockResolvedValue({
      approvalId: 'approval-1',
      canAction: false,
      docType: 'SALES_CONTRACT',
      documentId: 'contract-1',
      documentTitle: '已通过的合同',
      nodes: [],
      originator: { name: '测试申请人' },
      state: 'AGREED',
      status: 'AGREED',
      synchronized: true,
    });

    mountWorkbench();

    await vi.waitFor(() =>
      expect(approvalDialog()?.textContent).toContain('已通过的合同'),
    );
    expect(mocks.approval).toHaveBeenCalledTimes(1);
    expect(mocks.page).toHaveBeenCalledTimes(2);
  });

  it('reuses the original document synchronization for the open approval', async () => {
    const approval = row('contract-attempt', true);
    mocks.page.mockResolvedValue({
      list: [approval],
      partial: false,
      total: 1,
    });
    mocks.contract.mockResolvedValue({ id: approval.id });
    mocks.synchronizedOriginal.mockReturnValue({
      approvalId: approval.approvalId,
      canAction: false,
      nodes: [],
      originator: { name: '测试申请人', userId: 1 },
      records: [],
      state: 'AGREED',
      status: 'AGREED',
      synchronized: true,
    });
    mountWorkbench();
    await vi.waitFor(() => expect(findButton(approval.title)).toBeTruthy());
    await click(approval.title);
    await click('打开原单');
    await vi.waitFor(() => expect(findButton('同步原单')).toBeTruthy());

    await click('同步原单');

    expect(mocks.reloadApproval).not.toHaveBeenCalled();
    expect(mocks.page).toHaveBeenCalledTimes(2);
    expect(
      approvalDialog()?.querySelector(
        '[data-initial-approval-id="contract-attempt"]',
      ),
    ).toBeTruthy();
  });

  it('opens a linked purchase request instance and its read-only source without contract access', async () => {
    mocks.routeQuery.approvalId = 'purchase-approval-1';
    mocks.routeQuery.docType = 'PURCHASE_REQUEST';
    mocks.page.mockResolvedValue({ list: [], partial: false, total: 0 });
    mocks.purchaseRequest.mockResolvedValue({
      contractId: 'contract-1',
      id: 'purchase-request-1',
      name: '关联采购申请',
    });
    mocks.approval.mockResolvedValue({
      canAction: true,
      nodes: [],
      originator: { name: '测试申请人' },
      state: 'RUNNING',
      status: 'RUNNING',
    });
    mountWorkbench();
    await vi.waitFor(() =>
      expect(approvalDialog()?.textContent).toContain('关联采购申请'),
    );
    expect(mocks.contract).not.toHaveBeenCalled();
    expect(
      approvalDialog()?.querySelector('[data-document-type="PURCHASE_REQUEST"]')
        ?.textContent,
    ).toBe('purchase-approval-1');
    await click('打开原单');
    expect(
      root?.querySelector('[data-approval-id="purchase-approval-1"]')
        ?.textContent,
    ).toBe('purchase-request-1');
    expect(mocks.contract).not.toHaveBeenCalled();
  });

  it('shows the approval summary regardless of original document access', async () => {
    const contract: MyApprovalRow = {
      ...row('contract-attempt', true),
      aiReview: {
        counts: { FAIL: 2, WARN: 1, UNKNOWN: 2, PASS: 7 },
        state: 'COMPLETED',
      },
    };
    const list: MyApprovalRow[] = [
      contract,
      {
        ...row('receipt-attempt', true),
        aiReview: { counts: { PASS: 5 }, state: 'RUNNING' },
        contractId: 'contract-1',
        docType: 'CUSTOMER_RECEIPT',
        id: 'receipt-1',
        title: '测试回款记录',
      },
      {
        ...row('payment-attempt', true),
        aiReview: { counts: {}, state: 'NOT_REVIEWED' },
        docType: 'PAYMENT',
        id: 'payment-1',
        title: '测试采购付款',
      },
      {
        ...row('expense-attempt', true),
        aiReview: null,
        docType: 'REIMBURSEMENT',
        id: 'expense-1',
        title: '测试费用报销',
      },
    ];
    mocks.page.mockResolvedValue({ list, partial: false, total: list.length });
    mocks.contract.mockRejectedValue(new Error('没有读取合同的权限'));

    mountWorkbench();

    await vi.waitFor(() =>
      expect(
        root?.querySelectorAll('.ai-review-status')[0]?.textContent,
      ).toMatch(/不通过 2\s*提醒 1\s*缺资料 2\s*通过 7/),
    );
    expect(root?.textContent).toContain('AI 审核');
    const summaries = root?.querySelectorAll('.ai-review-status');
    expect(summaries?.[1]?.textContent).toMatch(
      /不通过 0\s*提醒 0\s*缺资料 0\s*通过 5/,
    );
    expect(summaries?.[2]?.textContent).toBe('未审核');
    expect(summaries?.[3]?.textContent).toBe('读取失败');
    expect(mocks.reviewStatuses).not.toHaveBeenCalled();
    expect(mocks.contract).not.toHaveBeenCalled();

    await click(contract.title);
    await click('打开原单');
    await vi.waitFor(() =>
      expect(root?.querySelector('[message="暂时无法打开原单"]')).toBeTruthy(),
    );
    expect(mocks.contract).toHaveBeenCalledExactlyOnceWith(contract.id);
    expect(summaries?.[0]?.textContent).toContain('不通过 2');
  });

  it('filters the workbench by document type and keeps the category when the scope changes', async () => {
    const contract = row('contract-attempt', true);
    const purchase: MyApprovalRow = {
      ...row('purchase-attempt', true),
      contractId: 'standalone',
      detailPath: '/fdmprocurement/platform-orders?documentId=purchase-1',
      docType: 'PURCHASE_ORDER',
      id: 'purchase-1',
      title: '测试采购单',
    };
    mocks.page.mockImplementation(
      async ({
        docType,
        scope,
      }: {
        docType?: MyApprovalRow['docType'];
        scope: MyApprovalScope;
      }) => {
        const list = [contract, purchase]
          .filter((row) => !docType || row.docType === docType)
          .map((row) => ({ ...row, canAction: scope === 'TODO' }));
        return { list, partial: false, total: list.length };
      },
    );

    mountWorkbench();
    await vi.waitFor(() => expect(root?.textContent).toContain(contract.title));
    await click('采购单');
    expect(findButton('采购单')?.getAttribute('aria-pressed')).toBe('true');
    expect(mocks.page).toHaveBeenLastCalledWith(
      expect.objectContaining({
        docType: 'PURCHASE_ORDER',
        pageNo: 1,
        scope: 'TODO',
      }),
    );
    await vi.waitFor(() =>
      expect(root?.textContent).not.toContain(contract.title),
    );
    expect(root?.textContent).toContain(purchase.title);

    await click('我已处理');
    expect(mocks.page).toHaveBeenLastCalledWith(
      expect.objectContaining({
        docType: 'PURCHASE_ORDER',
        pageNo: 1,
        scope: 'DONE',
      }),
    );
    expect(findButton('采购单')?.getAttribute('aria-pressed')).toBe('true');
    await click('全部单据');
    expect(findButton('全部单据')?.getAttribute('aria-pressed')).toBe('true');
    expect(mocks.page.mock.lastCall?.[0].docType).toBeUndefined();
    expect(mocks.page).toHaveBeenLastCalledWith(
      expect.objectContaining({ pageNo: 1, scope: 'DONE' }),
    );
    await vi.waitFor(() => expect(root?.textContent).toContain(contract.title));
  });

  it('opens a receipt approval under its own document type and instance', async () => {
    const receipt: MyApprovalRow = {
      ...row('receipt-attempt', true),
      contractId: 'contract-1',
      detailPath:
        '/caiwu/platform-receipts?contractId=contract-1&documentId=receipt-1',
      docType: 'CUSTOMER_RECEIPT',
      id: 'receipt-1',
      title: '测试客户回款',
    };
    mocks.page.mockResolvedValue({ list: [receipt], partial: false, total: 1 });
    mocks.contract.mockResolvedValue({
      id: 'contract-1',
      finance: {
        receipts: [{ amount: 100, id: 'receipt-1', kind: 'PAYMENT' }],
      },
    });

    mountWorkbench();
    await click('回款记录');
    expect(mocks.page).toHaveBeenLastCalledWith(
      expect.objectContaining({ docType: 'CUSTOMER_RECEIPT', scope: 'TODO' }),
    );
    await vi.waitFor(() => expect(root?.textContent).toContain(receipt.title));
    await click('办理审批');
    const approval = findButton(receipt.approvalId);
    expect(approval?.dataset.documentType).toBe('CUSTOMER_RECEIPT');
    expect(approval?.dataset.contractId).toBe('contract-1');
    await click('打开原单');
    await vi.waitFor(() =>
      expect(
        approvalDialog()?.querySelector<HTMLElement>('[aria-label="回款详情"]')
          ?.dataset.source,
      ).toBe('contract-1:receipts:receipt-1'),
    );
    await click('关闭原单');
    expect(approvalDialog()?.textContent).toContain(receipt.approvalId);
  });

  it('opens the exact receipt approval when the contract details are unavailable', async () => {
    const receipt: MyApprovalRow = {
      ...row('receipt-scope', false),
      contractId: 'contract-1',
      docType: 'CUSTOMER_RECEIPT',
      id: 'receipt-1',
    };
    mocks.page.mockResolvedValue({ list: [receipt], partial: false, total: 1 });
    mocks.contract.mockRejectedValue(new Error('没有读取合同的权限'));

    mountWorkbench();
    await vi.waitFor(() => expect(root?.textContent).toContain('查看审批'));
    await click('查看审批');
    await click('打开原单');
    await vi.waitFor(() =>
      expect(
        approvalDialog()?.querySelector<HTMLElement>('[aria-label="原单预览"]')
          ?.dataset.approvalId,
      ).toBe(receipt.approvalId),
    );
    await click('返回审批');
    expect(approvalDialog()?.textContent).toContain(receipt.approvalId);
  });

  it('opens the linked refund and its actionable original record when contract access allows', async () => {
    mocks.routeQuery.approvalId = 'refund-instance';
    mocks.routeQuery.docType = 'CUSTOMER_REFUND';
    mocks.page.mockResolvedValue({ list: [], partial: false, total: 0 });
    mocks.refund.mockResolvedValue({
      contractId: 'contract-1',
      customerName: '测试客户',
      id: 'refund-1',
    });
    mocks.approval.mockResolvedValue({
      canAction: false,
      nodes: [],
      originator: { name: '测试申请人' },
      state: 'RUNNING',
      status: 'RUNNING',
    });
    mocks.contract.mockResolvedValue({
      id: 'contract-1',
      finance: { receipts: [{ id: 'refund-1', kind: 'REFUND' }] },
    });
    mountWorkbench();
    await vi.waitFor(() =>
      expect(approvalDialog()?.textContent).toContain('测试客户退款'),
    );
    await click('打开原单');
    await vi.waitFor(() =>
      expect(
        approvalDialog()?.querySelector<HTMLElement>('[data-source]')?.dataset
          .source,
      ).toBe('contract-1:refunds:refund-1'),
    );
  });

  it('opens the matching approval round, then refreshes the active scope after a decision', async () => {
    const current = row('current-attempt', true);
    const previous = row('previous-attempt', false);
    mocks.page.mockImplementation(
      async ({ scope }: { scope: MyApprovalScope }) => {
        const list = scope === 'TODO' ? [current] : [previous];
        return { list, partial: false, total: list.length };
      },
    );
    mountWorkbench();
    await vi.waitFor(() => expect(root?.textContent).toContain('办理审批'));
    await click('办理审批');
    await click('current-attempt');
    await vi.waitFor(() => expect(mocks.page).toHaveBeenCalledTimes(2));
    expect(mocks.page).toHaveBeenLastCalledWith(
      expect.objectContaining({ scope: 'TODO' }),
    );

    await click('我已处理');
    await vi.waitFor(() => expect(root?.textContent).toContain('查看审批'));
    await click('查看审批');
    expect(approvalDialog()?.textContent).toContain('previous-attempt');
    expect(approvalDialog()?.textContent).not.toContain('current-attempt');
    expect(mocks.page).toHaveBeenLastCalledWith(
      expect.objectContaining({ pageNo: 1, scope: 'DONE' }),
    );
  });

  it('keeps the processed approval open until the user chooses the next current task', async () => {
    const current = row('current-attempt', true);
    const outdated = row('outdated-attempt', true);
    const next = row('next-attempt', true);
    mocks.page
      .mockResolvedValueOnce({
        list: [current, outdated],
        partial: false,
        total: 2,
      })
      .mockResolvedValueOnce({
        list: [current, next],
        partial: false,
        total: 2,
      });

    mountWorkbench();
    await vi.waitFor(() => expect(root?.textContent).toContain('办理审批'));
    await click('办理审批');
    await click('current-attempt');
    await vi.waitFor(() =>
      expect(approvalDialog()?.textContent).toContain('本条已办理'),
    );
    expect(approvalDialog()?.textContent).toContain('current-attempt');

    await vi.waitFor(() =>
      expect(findButton('下一条待办')?.disabled).toBe(false),
    );
    await click('下一条待办');
    expect(approvalDialog()?.textContent).toContain('next-attempt');
    expect(approvalDialog()?.textContent).not.toContain('本条已办理');
    expect(mocks.page.mock.calls.map(([query]) => query.scope)).toEqual([
      'TODO',
      'TODO',
    ]);
  });

  it('leaves the current task open when the same approver can act at the next node', async () => {
    const current = row('multi-node-attempt', true);
    const next = row('next-attempt', true);
    mocks.remainsActionable.mockReturnValue(true);
    mocks.page.mockResolvedValue({
      list: [current, next],
      partial: false,
      total: 2,
    });

    mountWorkbench();
    await vi.waitFor(() => expect(root?.textContent).toContain('办理审批'));
    await click('办理审批');
    await click(current.approvalId);
    await vi.waitFor(() => expect(mocks.page).toHaveBeenCalledTimes(2));
    expect(approvalDialog()?.textContent).toContain(current.approvalId);
    expect(approvalDialog()?.textContent).not.toContain('本条已办理');
    expect(findButton('下一条待办')).toBeUndefined();
  });

  it.each([
    ['PURCHASE_ORDER', 'contract-1', '采购单详情', 'contract-1:source-1'],
    ['PURCHASE_ORDER', undefined, '采购单详情', 'standalone:source-1'],
    ['SALES_CONTRACT', undefined, '合同订单详情', 'source-1'],
    ['REIMBURSEMENT', undefined, '财务单据详情', 'REIMBURSEMENT:source-1'],
    ['PAYMENT', undefined, '财务单据详情', 'PAYMENT:source-1'],
  ] as const)(
    'opens the %s source drawer without leaving the approval',
    async (docType, contractId, heading, source) => {
      const current: MyApprovalRow = {
        ...row('original-attempt', true),
        contractId,
        docType,
        id: 'source-1',
      };
      mocks.page.mockResolvedValue({
        list: [current],
        partial: false,
        total: 1,
      });
      mocks.contract.mockResolvedValue({ id: current.id });

      mountWorkbench();
      await vi.waitFor(() => expect(root?.textContent).toContain('办理审批'));
      await click('办理审批');
      const approval = findButton(current.approvalId);
      await click('打开原单');
      const sourceDrawer = () =>
        approvalDialog()?.querySelector<HTMLElement>(
          `[aria-label="${heading}"]`,
        );
      await vi.waitFor(() =>
        expect(sourceDrawer()?.dataset.source).toBe(source),
      );
      expect(findButton(current.approvalId)).toBe(approval);

      await click('关闭原单');
      expect(sourceDrawer()).toBeNull();
      expect(findButton(current.approvalId)).toBe(approval);
      expect(mocks.page).toHaveBeenCalledTimes(1);
      expect(mocks.push).not.toHaveBeenCalled();
      expect(mocks.replace).not.toHaveBeenCalled();
    },
  );
});
