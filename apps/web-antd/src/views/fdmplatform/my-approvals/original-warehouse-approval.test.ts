/* eslint-disable vue/one-component-per-file -- Local controls exercise the real original-document preview. */
import { createApp, defineComponent, h } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import OriginalDocumentPreview from './OriginalDocumentPreview.vue';

const mocks = vi.hoisted(() => ({ load: vi.fn(), withdraw: vi.fn() }));

vi.mock('#/api/fdmplatform/document-approval', () => ({
  getWarehouseApprovalDocument: mocks.load,
}));
vi.mock('#/api/fdmplatform/warehouse', () => ({
  withdrawWarehouseApprovalRequest: mocks.withdraw,
}));
vi.mock('../components/FilePreviewButton.vue', () => ({
  default: defineComponent({ render: () => null }),
}));
vi.mock('ant-design-vue', () => ({
  Alert: defineComponent({ render: () => null }),
  Button: defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h('span', slots.default?.()),
  }),
  Popconfirm: defineComponent({
    emits: ['confirm'],
    setup:
      (_, { emit, slots }) =>
      () =>
        h('button', { onClick: () => emit('confirm') }, slots.default?.()),
  }),
  Spin: defineComponent({ render: () => null }),
  message: { success: vi.fn() },
}));

describe('warehouse approval original document', () => {
  it.each([
    { canWithdraw: false, status: '审批中', withdrawCalls: 0 },
    { canWithdraw: true, status: '审批已撤回', withdrawCalls: 1 },
  ])(
    'respects canWithdraw=$canWithdraw and reports $status',
    async ({ canWithdraw, status, withdrawCalls }) => {
      mocks.load.mockReset();
      mocks.withdraw.mockReset();
      const document = {
        id: 'request-1',
        docType: 'STOCK_IN',
        title: '采购入库',
        status: 'PENDING_APPROVAL',
        canWithdraw,
      };
      mocks.load.mockResolvedValueOnce(document).mockResolvedValueOnce({
        ...document,
        canWithdraw: false,
        status: 'WITHDRAWN',
      });
      const updated = vi.fn();
      const root = window.document.createElement('div');
      const app = createApp(OriginalDocumentPreview, {
        target: {
          approvalId: 'instance-1',
          docType: 'STOCK_IN',
          id: document.id,
        },
        onUpdated: updated,
      });
      app.mount(root);
      try {
        await vi.waitFor(() => expect(root.textContent).toContain('审批中'));
        const button = root.querySelector('button');
        expect(Boolean(button)).toBe(canWithdraw);
        button?.click();
        await vi.waitFor(() => expect(root.textContent).toContain(status));
        expect(mocks.withdraw.mock.calls).toEqual(
          canWithdraw ? [[document.id]] : [],
        );
        expect(mocks.load).toHaveBeenCalledTimes(1 + withdrawCalls);
        expect(mocks.load).toHaveBeenLastCalledWith('instance-1');
        expect(updated).toHaveBeenCalledTimes(withdrawCalls);
        expect(root.querySelector('button')).toBeNull();
      } finally {
        app.unmount();
      }
    },
  );
});
