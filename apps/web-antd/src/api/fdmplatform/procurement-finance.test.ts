import { beforeEach, describe, expect, it, vi } from 'vitest';

import { recognizeExpenseInvoices } from './expense';
import {
  createProcurementFinance,
  PaymentApprovalSetupError,
  previewNewProcurementFinanceApproval,
  procurementFinanceAction,
  registerInvoicePayment,
  registerOrderPayment,
  registerOtherPayment,
} from './procurement-finance';

const post = vi.hoisted(() => vi.fn());
vi.mock('#/api/request', () => ({ requestClient: { post } }));
vi.mock('#/components/upload-task', () => ({
  LARGE_FILE_TIMEOUT: 1000,
  withUploadProgress: (_files: File[], upload: () => unknown) => upload(),
}));

const base = '/fdmplatform/v1/procurement-finance';
const submissions = '/fdmplatform/v1/submissions/procurement-finance';
const fields = {
  amount: '50',
  paidAt: '2026-11-20',
  payeeName: '供应商',
  payerAccount: '对公银行账户',
  payerEntityId: 'payer',
};
const order = { ...fields, contractId: '', orderId: 'order-1' };
const file = () => new File(['voucher'], '付款凭证.pdf');

beforeEach(() => post.mockReset());

describe('报销发票原件', () => {
  it('识别按选择顺序发送同名 files，保持服务端结果顺序', async () => {
    const invoices = [file(), new File(['xml'], '发票.xml')];
    const results = [{ recognized: false }, { recognized: true, amount: '2' }];
    post.mockResolvedValueOnce(results);
    const { signal } = new AbortController();

    await expect(recognizeExpenseInvoices(invoices, signal)).resolves.toBe(
      results,
    );

    const [path, form, config] = post.mock.calls[0] as [
      string,
      FormData,
      object,
    ];
    expect(path).toBe('/fdmplatform/v1/expense/invoices/recognize');
    expect([...form.keys()]).toEqual(['files', 'files']);
    expect((form.getAll('files') as File[]).map(({ name }) => name)).toEqual(
      invoices.map(({ name }) => name),
    );
    expect(config).toMatchObject({ signal });
  });

  it('xML 可在新建和修改报销草稿保存，付款附件继续按原格式校验', async () => {
    const invoice = new File(['xml'], '发票.xml');
    const payload = { expenses: [{ evidenceFileIndexes: [0] }] };
    const create = {
      idempotencyKey: 'expense',
      payload,
      type: 'REIMBURSEMENT' as const,
    };
    const update = {
      action: 'UPDATE',
      idempotencyKey: 'edit',
      expectedVersion: 1,
      payload,
    };

    await createProcurementFinance(create, [invoice]);
    await procurementFinanceAction('expense-1', update, [invoice]);

    expect(post.mock.calls.map(([path]) => path)).toEqual([
      submissions,
      `${submissions}/expense-1/actions`,
    ]);
    for (const [, form] of post.mock.calls as [string, FormData][])
      expect((form.get('files') as File).name).toBe('发票.xml');
    expect(() =>
      createProcurementFinance({ ...create, type: 'PAYMENT' }, [invoice]),
    ).toThrow('文件格式');
    expect(() =>
      procurementFinanceAction('payment-1', { ...update, payload: {} }, [
        invoice,
      ]),
    ).toThrow('文件格式');
  });
});

describe('付款登记附件', () => {
  it.each([
    {
      register: (files: File[]) =>
        registerOrderPayment(order, 'payment', 'SUBMIT', files),
      sourceType: 'PURCHASE_ORDER',
      action: 'SUBMIT',
    },
    {
      register: (files: File[]) =>
        registerInvoicePayment(
          { ...fields, invoiceId: 'invoice-1' },
          'payment',
          'CONFIRM',
          files,
        ),
      sourceType: 'PURCHASE_INVOICE',
      action: 'CONFIRM',
    },
    {
      register: (files: File[]) =>
        registerOtherPayment({ ...fields, currency: 'CNY' }, 'payment', files),
      sourceType: 'OTHER',
      action: 'SUBMIT',
    },
  ])(
    '先为 $sourceType 保存附件，再执行 $action',
    async ({ register, sourceType, action }) => {
      const saved = { id: 'payment-1', version: 4, status: 'SUBMITTED' };
      post
        .mockResolvedValueOnce({ ...saved, version: 3, status: 'DRAFT' })
        .mockResolvedValueOnce(saved);
      const attachment = file();

      await expect(register([attachment])).resolves.toBe(saved);

      expect(post).toHaveBeenCalledTimes(2);
      const [url, form] = post.mock.calls[0] as [string, FormData];
      expect(url).toBe(submissions);
      expect(
        JSON.parse(await (form.get('request') as Blob).text()),
      ).toMatchObject({
        type: 'PAYMENT',
        idempotencyKey: 'payment:create',
        payload: { ...fields, sourceType },
      });
      expect((form.getAll('files') as File[]).map(({ name }) => name)).toEqual([
        attachment.name,
      ]);
      expect(post).toHaveBeenNthCalledWith(2, `${base}/payment-1/actions`, {
        action,
        expectedVersion: 3,
        idempotencyKey: `payment:${action.toLowerCase()}`,
        payload: {},
      });
    },
  );

  it('附件保存失败时直接返回错误，不提交付款', async () => {
    const error = new Error('凭证上传失败');
    post.mockRejectedValueOnce(error);
    await expect(
      registerOrderPayment(order, 'payment', 'SUBMIT', [file()]),
    ).rejects.toBe(error);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('无附件时沿用 JSON 登记接口', async () => {
    post
      .mockResolvedValueOnce({ id: 'payment-1', version: 0, status: 'DRAFT' })
      .mockResolvedValueOnce({
        id: 'payment-1',
        version: 1,
        status: 'SUBMITTED',
      });
    await registerOrderPayment(order, 'payment');
    expect(post).toHaveBeenNthCalledWith(1, base, {
      type: 'PAYMENT',
      idempotencyKey: 'payment:create',
      payload: {
        ...order,
        contractId: undefined,
        sourceType: 'PURCHASE_ORDER',
      },
    });
  });

  it('把新增审批节点随付款草稿及附件一并保存，提交时沿用草稿', async () => {
    post
      .mockResolvedValueOnce({ id: 'payment-1', version: 0, status: 'DRAFT' })
      .mockResolvedValueOnce({
        id: 'payment-1',
        version: 1,
        status: 'SUBMITTED',
      });
    const approvalCustomization = {
      baselineToken: 'order-payment-route',
      additionalNodes: [
        {
          actionType: 'OR' as const,
          afterIndex: 1,
          name: '额外复核',
          userIds: [5],
        },
      ],
    };
    await registerOrderPayment(
      order,
      'payment',
      'SUBMIT',
      [file()],
      approvalCustomization,
    );
    const [, form] = post.mock.calls[0] as [string, FormData];
    expect(
      JSON.parse(await (form.get('request') as Blob).text()),
    ).toMatchObject({
      type: 'PAYMENT',
      approvalCustomization,
    });
    expect(post).toHaveBeenNthCalledWith(2, `${base}/payment-1/actions`, {
      action: 'SUBMIT',
      expectedVersion: 0,
      idempotencyKey: 'payment:submit',
      payload: {},
    });
  });

  it('报销只预览业务字段，保留原提交内容的附件索引', async () => {
    const payload = {
      expenses: [{ amount: '10', evidenceFileIndexes: [0, 1] }],
    };
    await previewNewProcurementFinanceApproval('REIMBURSEMENT', payload);
    expect(post).toHaveBeenCalledWith(
      `${base}/approval-preview`,
      {
        type: 'REIMBURSEMENT',
        payload: { expenses: [{ amount: '10' }] },
      },
      { silent: true },
    );
    expect(payload.expenses[0]?.evidenceFileIndexes).toEqual([0, 1]);
  });

  it('其他付款缺少生效审批配置时保留草稿和已上传回单', async () => {
    const draft = { id: 'payment-2', version: 2, status: 'DRAFT' };
    post.mockResolvedValueOnce(draft).mockRejectedValueOnce({
      code: 400,
      msg: '付款必须走审批，请在单据审批配置中启用采购付款并配置适用的审批节点',
    });

    const result = registerOtherPayment(
      { ...fields, currency: 'CNY' },
      'payment',
      [file()],
    );
    await expect(result).rejects.toBeInstanceOf(PaymentApprovalSetupError);
    await expect(result).rejects.toMatchObject({ draft });
    expect(post).toHaveBeenCalledTimes(2);
    expect(post).toHaveBeenLastCalledWith(`${base}/payment-2/actions`, {
      action: 'SUBMIT',
      expectedVersion: 2,
      idempotencyKey: 'payment:submit',
      payload: {},
    });
  });

  it('修改付款时将表单与新附件一并提交', async () => {
    const saved = { id: 'payment-1', version: 5, status: 'REJECTED' };
    const command = {
      action: 'UPDATE',
      expectedVersion: 3,
      idempotencyKey: 'payment:update',
      payload: { ...fields, evidenceRefs: ['original-proof'] },
    };
    post.mockResolvedValueOnce(saved);

    await expect(
      procurementFinanceAction(saved.id, command, [file()]),
    ).resolves.toBe(saved);
    const [url, form] = post.mock.calls[0] as [string, FormData];
    expect(url).toBe(`${submissions}/payment-1/actions`);
    expect(JSON.parse(await (form.get('request') as Blob).text())).toEqual(
      command,
    );
    expect(form.getAll('files')).toHaveLength(1);
  });
});
