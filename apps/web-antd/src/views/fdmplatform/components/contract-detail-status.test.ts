import type { Contract } from '#/api/fdmplatform';

import { describe, expect, it } from 'vitest';

import { contractDetailStatus } from './contract-detail-status';

function contract(overrides: Partial<Contract> = {}): Contract {
  return {
    allowedActions: [],
    amount: 760,
    businessType: 'SAMPLE',
    businessVersion: 1,
    code: '2026-12-49',
    companyId: 1,
    currency: 'CNY',
    customerId: 'customer',
    customerName: '样品客户',
    departmentId: 1,
    financeSummary: {
      complete: true,
      confirmedReceipts: 760,
      pendingReceipts: 0,
      unpaidAmount: 0,
    },
    id: 'contract',
    items: [
      {
        id: 'rolls',
        openingShippedQuantity: '0',
        quantity: '10',
        unit: '卷',
        skuId: 'rolls-sku',
        skuName: '麂皮绒卷材',
        specVersion: 'rolls-v1',
        specification: '30 m',
      },
    ],
    name: '样品订单',
    ownerUserId: 1,
    shipments: [
      { contractItemId: 'rolls', id: 'out', kind: 'OUTBOUND', quantity: 10 },
    ],
    status: 'CLOSED',
    version: 0,
    ...overrides,
  };
}

describe('contractDetailStatus', () => {
  it('labels a fully delivered and paid historical contract as completed', () => {
    expect(contractDetailStatus(contract())).toEqual({
      label: '已完结',
      tone: 'success',
      details: ['已发齐 10 卷', '回款已收齐 CNY 760.00'],
    });
  });

  it('keeps cancellation distinct even when quantities and receipts look complete', () => {
    expect(contractDetailStatus(contract({ status: 'CANCELLED' }))).toEqual({
      label: '已取消',
      tone: 'error',
      details: [],
    });
  });

  it('keeps a source closure with returns and pending receipts visibly unverified', () => {
    const example = contract();
    expect(
      contractDetailStatus(
        contract({
          financeSummary: {
            confirmedReceipts: 0,
            pendingReceipts: 760,
            unpaidAmount: 760,
          },
          shipments: [
            ...(example.shipments ?? []),
            {
              contractItemId: 'rolls',
              id: 'return',
              kind: 'RETURN',
              quantity: 1,
            },
          ],
        }),
      ),
    ).toEqual({
      label: '已关闭',
      tone: 'warning',
      details: ['发货未齐', '待确认回款 CNY 760.00'],
    });
  });

  it('does not infer completion from missing or inconsistent shipping and ledger data', () => {
    expect(
      contractDetailStatus(
        contract({ shipments: undefined, financeSummary: undefined }),
      ),
    ).toEqual({
      label: '已关闭',
      tone: 'warning',
      details: ['发货待核对', '回款待核对'],
    });
    const overShipped = contractDetailStatus(
      contract({
        shipments: [
          {
            contractItemId: 'rolls',
            id: 'out',
            kind: 'OUTBOUND',
            quantity: 11,
          },
        ],
      }),
    );
    expect(overShipped).toMatchObject({ label: '已关闭', tone: 'warning' });
    expect(overShipped.details).toContain('发货数量待核对');
    expect(
      contractDetailStatus(
        contract({
          financeSummary: {
            complete: false,
            confirmedReceipts: 760,
            pendingReceipts: 0,
            unpaidAmount: 0,
          },
        }),
      ).label,
    ).toBe('已关闭');
  });

  it('recognizes a native closing action even when the viewer does not receive finance details', () => {
    expect(
      contractDetailStatus(
        contract({
          financeSummary: undefined,
          termination: { action: 'CLOSE_CONTRACT' },
        }),
      ),
    ).toEqual({
      label: '已完结',
      tone: 'success',
      details: ['已发齐 10 卷'],
    });
  });

  it('can complete a delivered free sample without reporting a payment', () => {
    expect(
      contractDetailStatus(
        contract({
          amount: 0,
          financeSummary: {
            confirmedReceipts: 0,
            pendingReceipts: 0,
            unpaidAmount: 0,
          },
        }),
      ),
    ).toEqual({
      label: '已完结',
      tone: 'success',
      details: ['已发齐 10 卷', '无需回款'],
    });
  });

  it('keeps the executing state and does not claim a finished contract prematurely', () => {
    expect(contractDetailStatus(contract({ status: 'EXECUTING' }))).toEqual({
      label: '执行中',
      tone: 'blue',
      details: [],
    });
  });
});
