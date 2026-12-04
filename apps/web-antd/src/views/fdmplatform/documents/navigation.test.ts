import type { Contract } from '#/api/fdmplatform';

import { createMemoryHistory, createRouter } from 'vue-router';

import { describe, expect, it } from 'vitest';

import {
  businessDocumentTarget,
  businessRecordTarget,
  contractTarget,
  customsDocumentLinks,
  detailLocation,
  documentTarget,
  entityTarget,
  lineTarget,
  navigationRoute,
  relatedDocumentLinks,
  resolveDocumentRow,
  standaloneLocation,
  withoutDetailQuery,
} from './navigation';
const contract = {
  id: 'contract-a',
  code: 'HT-001',
  name: '合同甲',
  companyId: 2,
  version: 8,
  status: 'CONFIRMED',
  customerId: 'customer-a',
  customerName: '客户甲',
  allowedActions: [],
  items: [{ id: 'item-a', skuId: 'product-a', skuName: '产品甲' }],
  requests: [
    { id: 'request-a', name: '申请甲' },
    { id: 'request-b', name: '申请乙' },
  ],
  assignments: [
    {
      id: 'task-a',
      requestId: 'request-a',
      contractItemId: 'item-a',
      quantity: 10,
      method: 'BUY',
    },
  ],
  quotes: [
    {
      id: 'quote-a',
      assignmentId: 'task-a',
      supplierId: 'supplier-a',
      supplierName: '供应商甲',
      currency: 'CNY',
      unitPrice: 10,
    },
  ],
  plans: [{ id: 'plan-a', requestId: 'request-a', name: '方案甲' }],
  purchaseOrders: [
    {
      id: 'order-a',
      planId: 'plan-a',
      supplierId: 'supplier-a',
      supplierName: '供应商甲',
      lines: [
        {
          id: 'line-a',
          assignmentId: 'task-a',
          contractItemId: 'item-a',
          quoteId: 'quote-a',
        },
      ],
    },
  ],
  shipments: [
    { id: 'shipment-a', eventId: 'event-a', quantity: 10 },
    {
      id: 'return-a',
      eventId: 'event-return',
      originalShipmentId: 'shipment-a',
      quantity: 2,
    },
  ],
  finance: {
    receipts: [
      { id: 'receipt-a', amount: 100 },
      { id: 'refund-a', amount: -20, originalReceiptId: 'receipt-a' },
    ],
    invoices: [{ id: 'invoice-a', invoiceNumber: 'INV-01' }],
  },
} as unknown as Contract;
describe('stable related-document navigation', () => {
  it('申请详情可打开分批生成的多张采购单，并显示各自主题', () => {
    const current = {
      ...contract,
      purchaseOrders: [
        {
          id: 'first',
          requestId: 'request-a',
          code: 'CG001',
          subject: '瑜伽砖首批',
          supplierName: '同一供应商',
        },
        {
          id: 'second',
          requestId: 'request-a',
          code: 'CG002',
          subject: '瑜伽砖补单',
          supplierName: '同一供应商',
        },
        { id: 'other', requestId: 'request-b', code: 'CG003' },
      ],
    } as unknown as Contract;
    const links = relatedDocumentLinks(
      current,
      'requests',
      current.requests![0]!,
    );
    expect(
      links
        .filter((link) => link.label === '来源采购单')
        .map((link) => link.value),
    ).toEqual(['瑜伽砖首批 · 同一供应商', '瑜伽砖补单 · 同一供应商']);
  });
  it('routes independent native invoice and stock records to their actual business type and clears stale identities', () => {
    expect(
      navigationRoute(businessRecordTarget('PURCHASE_INVOICE', 'invoice/a')!),
    ).toEqual({
      path: '/caiwu/platform-invoices',
      query: { invoiceType: 'PURCHASE', standaloneId: 'invoice/a' },
    });
    // 履约库存已下线：金智迁移的出入库单只展示，不再提供跳转
    expect(businessRecordTarget('STOCK_OUT', 'stock-out')).toBeUndefined();
    expect(businessRecordTarget('UNSUPPORTED', 'a')).toBeUndefined();
    expect(businessRecordTarget('RECEIPT', '')).toBeUndefined();
    expect(
      withoutDetailQuery({
        standaloneId: 'old',
        documentId: 'old-child',
        keyword: 'SIM',
      }),
    ).toEqual({ keyword: 'SIM' });
  });
  it('locates a standalone native document without inventing a contract', async () => {
    const target = businessDocumentTarget('orders', '采购 / A?1')!;
    const location = navigationRoute(target);
    expect(location).toEqual({
      path: '/fdmprocurement/platform-orders',
      query: { standaloneId: '采购 / A?1' },
    });
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: location.path, component: {} }],
    });
    await router.push(location);
    expect(standaloneLocation(router.currentRoute.value.query)).toBe(
      '采购 / A?1',
    );
    expect(router.currentRoute.value.fullPath).toContain('%E9%87%87');
    expect(
      withoutDetailQuery({
        standaloneId: 'old',
        contractId: 'real',
        keyword: '供应商',
      }),
    ).toEqual({ contractId: 'real', keyword: '供应商' });
    expect(businessDocumentTarget('orders', ['bad'])).toBeUndefined();
    expect(() => standaloneLocation({ standaloneId: ['a', 'b'] })).toThrow(
      '单据链接无效',
    );
    expect(() =>
      standaloneLocation({ standaloneId: 'a', documentId: 'b' }),
    ).toThrow('冲突');
  });
  it('uses exact document identity and opens tasks in the execution queue', () => {
    expect(
      navigationRoute(documentTarget('tasks', 'contract-a', 'task-a')!),
    ).toEqual({
      path: '/fdmprocurement/platform-tasks',
      query: { contractId: 'contract-a', documentId: 'task-a', queue: 'tasks' },
    });
  });
  it('uses the sales department receipt workspace for links from sales pages', () => {
    const receipt = documentTarget('receipts', 'contract-a', 'receipt-a')!;
    expect(navigationRoute(receipt, '/neixiao/platform-customers')).toEqual({
      path: '/neixiao/platform-receipts',
      query: { contractId: 'contract-a', documentId: 'receipt-a' },
    });
    expect(navigationRoute(receipt, '/fdmwaimao/platform-contracts').path).toBe(
      '/fdmwaimao/platform-receipts',
    );
    expect(navigationRoute(receipt, '/caiwu/platform-receipts').path).toBe(
      '/caiwu/platform-receipts',
    );
  });
  it('supports contract and all real master detail routes', () => {
    expect(navigationRoute(contractTarget('contract-a')!).query).toEqual({
      contractId: 'contract-a',
    });
    for (const type of ['customer', 'supplier', 'product'] as const)
      expect(navigationRoute(entityTarget(type, 'identity')!).query).toEqual({
        [`${type}Id`]: 'identity',
      });
    expect(entityTarget('product', undefined)).toBeUndefined();
    expect(contractTarget(12)).toBeUndefined();
  });
  it('keeps links opened from the domestic menu inside the domestic pages', () => {
    const from = '/neixiao/platform-contracts';
    expect(
      navigationRoute(entityTarget('customer', 'customer-a')!, from),
    ).toEqual({
      path: '/neixiao/platform-customers',
      query: { customerId: 'customer-a' },
    });
    expect(navigationRoute(contractTarget('contract-a')!, from).path).toBe(
      '/neixiao/platform-contracts',
    );
    expect(
      navigationRoute(documentTarget('requests', 'contract-a', 'r1')!, from)
        .path,
    ).toBe('/neixiao/platform-requests');
    // 采购、财务页面两条业务线共用，外贸菜单下仍去外贸页面
    expect(
      navigationRoute(documentTarget('orders', 'contract-a', 'o1')!, from).path,
    ).toBe('/fdmprocurement/platform-orders');
    expect(
      navigationRoute(
        entityTarget('customer', 'customer-a')!,
        '/fdmwaimao/platform-contracts',
      ).path,
    ).toBe('/fdmwaimao/platform-customers');
  });
  it('rejects malformed, repeated, and parentless document links', () => {
    expect(detailLocation({})).toBeUndefined();
    expect(() =>
      detailLocation({ documentId: ['a', 'b'], contractId: 'a' }),
    ).toThrow('单据链接无效');
    expect(() => detailLocation({ documentId: 'a' })).toThrow(
      '单据链接缺少关联合同',
    );
    expect(
      detailLocation({ contractId: 'contract-a', documentId: 'request-b' }),
    ).toEqual({ contractId: 'contract-a', documentId: 'request-b' });
  });
  it('resolves exact target from full contract independently of page and search results', () => {
    const row = resolveDocumentRow(contract, 'requests', 'request-b');
    expect(row.record.name).toBe('申请乙');
    expect(row.contractVersion).toBe(8);
    expect(row.contractId).toBe('contract-a');
    expect(() => resolveDocumentRow(contract, 'orders', 'request-b')).toThrow(
      '当前单据已变化或不属于此类型',
    );
    expect(() =>
      resolveDocumentRow(contract, 'requests', 'foreign-id'),
    ).toThrow('当前单据已变化或不属于此类型');
  });
  it('closing a detail preserves existing list context without changing history object', () => {
    const before = {
      contractId: 'contract-a',
      documentId: 'request-b',
      queue: 'tasks',
    };
    expect(withoutDetailQuery(before)).toEqual({
      contractId: 'contract-a',
      queue: 'tasks',
    });
    expect(before.documentId).toBe('request-b');
  });
  it('links purchase order through actual plan request quote supplier and product relationships', () => {
    const links = relatedDocumentLinks(
      contract,
      'orders',
      contract.purchaseOrders![0]!,
    );
    expect(links.map((link) => link.target)).toEqual(
      expect.arrayContaining([
        documentTarget('plans', 'contract-a', 'plan-a'),
        documentTarget('requests', 'contract-a', 'request-a'),
        documentTarget('quotes', 'contract-a', 'quote-a'),
        entityTarget('supplier', 'supplier-a'),
        entityTarget('product', 'product-a'),
      ]),
    );
    expect(
      links.some(
        (link) =>
          link.target.type === 'document' &&
          link.target.documentId === 'request-b',
      ),
    ).toBe(false);
    expect(new Set(links.map((link) => JSON.stringify(link.target))).size).toBe(
      links.length,
    );
  });
  it('resolves legacy returns and allocations to the correct source type', () => {
    expect(resolveDocumentRow(contract, 'salesReturns', 'return-a').id).toBe(
      'return-a',
    );
    expect(
      relatedDocumentLinks(contract, 'allocations', {
        id: 'allocation-a',
        receiptId: 'refund-a',
        invoiceId: 'invoice-a',
      }).map((link) => link.target),
    ).toEqual(
      expect.arrayContaining([
        documentTarget('refunds', 'contract-a', 'refund-a'),
        documentTarget('invoices', 'contract-a', 'invoice-a'),
      ]),
    );
  });
  it('maps customs shipment event references to actual record IDs', () => {
    const links = customsDocumentLinks(contract, {
      id: 'customs-a',
      purchaseOrderIds: ['order-a'],
      shipments: [{ eventId: 'event-a' }, { eventId: 'missing' }],
    });
    expect(links.map((link) => link.target)).toEqual([
      documentTarget('orders', 'contract-a', 'order-a'),
      documentTarget('shipments', 'contract-a', 'shipment-a'),
    ]);
  });
  it('makes product and supplier cells clickable only when a real ID exists', () => {
    expect(
      lineTarget(contract, 'productName', { contractItemId: 'item-a' }),
    ).toEqual(entityTarget('product', 'product-a'));
    expect(
      lineTarget(contract, 'supplierName', { quoteId: 'quote-a' }),
    ).toEqual(entityTarget('supplier', 'supplier-a'));
    expect(
      lineTarget(contract, 'productName', { contractItemId: 'missing' }),
    ).toBeUndefined();
  });
});
