/* eslint-disable vue/one-component-per-file -- UI adapters expose confirmation and navigation without overlays. */
import type { JinzhiContinuation as ContinuationData } from '#/api/fdmplatform/jinzhi-continuation';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import JinzhiContinuation from './JinzhiContinuation.vue';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  approve: vi.fn(),
  coverage: vi.fn(),
  key: vi.fn(),
  openOrder: vi.fn(),
  openTab: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock('#/api/fdmplatform', () => ({ newIdempotencyKey: mocks.key }));
vi.mock('#/api/fdmplatform/jinzhi-continuation', () => ({
  getJinzhiContinuation: mocks.get,
  submitJinzhiHistoricalApproval: mocks.approve,
  confirmJinzhiPurchaseCoverage: mocks.coverage,
}));
vi.mock('../legacy/LegacyDetail.vue', () => ({
  default: defineComponent({
    props: ['nativeSource', 'relatedRecordId'],
    setup: (props) => () =>
      h(
        'div',
        { 'data-source-preview': '' },
        `${props.nativeSource.kind}:${props.nativeSource.nativeId}:${props.relatedRecordId}`,
      ),
  }),
}));
vi.mock('./DocumentApprovalPanel.vue', () => ({
  default: defineComponent({
    props: ['target'],
    setup: (props) => () =>
      h(
        'div',
        { 'data-approval-target': '' },
        `${props.target.docType}:${props.target.contractId}:${props.target.id}`,
      ),
  }),
}));
vi.mock('ant-design-vue', () => {
  const Container = defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h('div', slots.default?.()),
  });
  return {
    Alert: defineComponent({
      props: ['message'],
      setup:
        (props, { slots }) =>
        () =>
          h('div', [String(props.message), slots.description?.()]),
    }),
    Card: defineComponent({
      props: ['title'],
      setup:
        (props, { slots }) =>
        () =>
          h('div', [String(props.title), slots.extra?.(), slots.default?.()]),
    }),
    Button: defineComponent({
      props: { disabled: Boolean },
      emits: ['click'],
      setup:
        (props, { emit, slots }) =>
        () =>
          h(
            'button',
            { disabled: props.disabled, onClick: () => emit('click') },
            slots.default?.(),
          ),
    }),
    Checkbox: defineComponent({
      props: { checked: Boolean },
      emits: ['update:checked'],
      setup:
        (props, { emit, slots }) =>
        () =>
          h('label', [
            h('input', {
              type: 'checkbox',
              checked: props.checked,
              onChange: (event: Event) =>
                emit(
                  'update:checked',
                  (event.target as HTMLInputElement).checked,
                ),
            }),
            slots.default?.(),
          ]),
    }),
    Descriptions: Object.assign(Container, { Item: Container }),
    Modal: defineComponent({
      props: ['open', 'okText', 'okButtonProps'],
      emits: ['ok', 'cancel'],
      setup:
        (props, { emit, slots }) =>
        () =>
          props.open
            ? h('div', [
                slots.default?.(),
                props.okText &&
                  h(
                    'button',
                    {
                      disabled: props.okButtonProps?.disabled,
                      onClick: () => emit('ok'),
                    },
                    props.okText,
                  ),
                h('button', { onClick: () => emit('cancel') }, '关闭弹窗'),
              ])
            : null,
    }),
    message: { success: vi.fn() },
    Space: Container,
    Tag: Container,
    Table: Container,
  };
});

const request = {
  sourceRecordId: 'jz-request',
  sourceNumber: 'CGSQ-20261028',
  sourceStatus: '审核中',
  sourceSha256: 'original-sha',
  canSubmit: true,
};
const coverage = {
  canConfirm: true,
  confirmed: false,
  lines: [
    {
      contractItemId: 'mat',
      requestId: 'request-native',
      requestCode: 'PR-20261203',
      requestItemId: 'request-line',
      purchaseOrderId: 'purchase-native',
      purchaseOrderCode: 'PO-20261203',
      purchaseOrderLineId: 'purchase-line',
      quantity: 1,
    },
  ],
};
const continuation: ContinuationData = {
  contractVersion: 4,
  sourceContract: { recordId: 'jz-contract', documentNo: 'SOURCE-NO' },
  issues: ['按合同产品核对'],
  historicalRequests: [request],
  finance: {
    currency: 'USD',
    confirmedReceipts: 0,
    pendingReceipts: '12.40',
    unpaidAmount: '135.10',
    effectiveInvoices: null,
  },
  items: [
    {
      contractItemId: 'mat',
      productName: '印花垫',
      unit: '条',
      contractQuantity: 1,
      orderedQuantity: 1,
      arrivedQuantity: 1,
      shippedQuantity: 0,
      remainingToPurchase: 0,
      remainingToReceive: 0,
      remainingToShip: 1,
      issues: [],
    },
  ],
  purchaseCoverage: coverage,
};

let host: HTMLDivElement;
let dispose: () => void;
const version = ref(4);
function button(text: string) {
  const match = [...host.querySelectorAll('button')].find(
    (item) => item.textContent?.trim() === text,
  );
  if (!match) throw new Error(`缺少按钮 ${text}`);
  return match;
}
async function settle() {
  for (let index = 0; index < 4; index += 1) await nextTick();
}
async function expand() {
  button('检查未办余额与历史补审').click();
  await settle();
}
async function confirmHandoff() {
  host.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
  await settle();
}

beforeEach(() => {
  vi.resetAllMocks();
  version.value = 4;
  mocks.get.mockResolvedValue(continuation);
  mocks.key.mockReturnValue('idempotency-key');
  host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    render: () =>
      h(JinzhiContinuation, {
        contractId: 'fdm-contract',
        version: version.value,
        onOpenOrder: mocks.openOrder,
        onOpenTab: mocks.openTab,
        onRefresh: mocks.refresh,
      }),
  });
  app.mount(host);
  dispose = () => app.unmount();
});
afterEach(() => {
  dispose();
  host.remove();
});

describe('金智合同接续', () => {
  it('opens the exact original record and submits historical approval only after handoff confirmation', async () => {
    expect(mocks.get).not.toHaveBeenCalled();
    await expand();
    expect(host.textContent).toContain('USD 12.40');
    expect(host.textContent).toContain('USD 0.00');
    button('查看金智原单').click();
    await settle();
    expect(host.querySelector('[data-source-preview]')?.textContent).toBe(
      'CONTRACT:fdm-contract:jz-request',
    );
    button('发起历史补审').click();
    await settle();
    expect(button('确认提交审批').disabled).toBe(true);
    expect(mocks.approve).not.toHaveBeenCalled();
    expect(host.textContent).toContain('避免两端同时审核');
    await confirmHandoff();
    mocks.approve.mockResolvedValueOnce({});
    mocks.get.mockResolvedValueOnce({
      ...continuation,
      historicalRequests: [
        {
          ...request,
          canSubmit: false,
          approvalInstanceKey: 'instance',
          requestId: 'historical-native',
          approvalStatus: 'AGREED',
        },
      ],
    });
    button('确认提交审批').click();
    await settle();
    expect(mocks.approve).toHaveBeenCalledExactlyOnceWith('fdm-contract', {
      sourceRecordId: 'jz-request',
      sourceSha256: 'original-sha',
      expectedContractVersion: 4,
      idempotencyKey: 'idempotency-key',
      sourceHandoffConfirmed: true,
    });
    expect(mocks.refresh).toHaveBeenCalledOnce();
    expect(host.textContent).toContain('已通过');
    button('查看审批流程').click();
    await settle();
    expect(host.querySelector('[data-approval-target]')?.textContent).toBe(
      'PURCHASE_REQUEST:fdm-contract:historical-native',
    );
  });

  it('blocks a stale handoff confirmation after the contract changes', async () => {
    await expand();
    button('发起历史补审').click();
    await settle();
    await confirmHandoff();
    expect(button('确认提交审批').disabled).toBe(false);
    version.value = 5;
    await settle();
    expect(button('确认提交审批').disabled).toBe(true);
    expect(host.textContent).toContain('合同或原采购申请已更新');
    button('确认提交审批').click();
    expect(mocks.approve).not.toHaveBeenCalled();
  });

  it('confirms linked quantities and opens the exact existing purchase order', async () => {
    await expand();
    expect(host.textContent).toContain('PR-20261203');
    button('查看出库发货').click();
    expect(mocks.openTab).toHaveBeenCalledExactlyOnceWith('delivery');
    button('确认已购数量').click();
    await settle();
    expect(button('确认关联').disabled).toBe(true);
    await confirmHandoff();
    mocks.coverage.mockResolvedValueOnce({});
    mocks.get.mockResolvedValueOnce({
      ...continuation,
      purchaseCoverage: { ...coverage, confirmed: true, canConfirm: false },
    });
    button('确认关联').click();
    await settle();
    expect(mocks.coverage).toHaveBeenCalledExactlyOnceWith('fdm-contract', {
      expectedContractVersion: 4,
      idempotencyKey: 'idempotency-key',
      sourceHandoffConfirmed: true,
    });
    expect(mocks.approve).not.toHaveBeenCalled();
    expect(host.textContent).toContain('已关联');
    button('PO-20261203').click();
    expect(mocks.openOrder).toHaveBeenCalledExactlyOnceWith('purchase-native');
  });
});
