import { createApp, nextTick } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PaymentRecordDialog from './PaymentRecordDialog.vue';

const {
  getProcurementSettings,
  listCashAccountOptions,
  listCashPostingMatches,
  previewApproval,
  registerOrderPayment,
} = vi.hoisted(() => ({
  getProcurementSettings: vi.fn(),
  listCashAccountOptions: vi.fn(),
  listCashPostingMatches: vi.fn(),
  previewApproval: vi.fn(),
  registerOrderPayment: vi.fn(),
}));
vi.mock('@vben/access', () => ({
  useAccess: () => ({ hasAccessByCodes: () => false }),
}));
vi.mock('#/api/fdmcaiwu/bank-account', () => ({
  listCashAccountOptions,
  listCashPostingMatches,
}));
vi.mock('#/api/fdmplatform/procurement', () => ({
  getProcurementSettings,
}));
vi.mock('#/api/fdmplatform/procurement-finance', () => ({
  registerOrderPayment,
  previewNewProcurementFinanceApproval: previewApproval,
  PaymentApprovalSetupError: class extends Error {},
  PaymentRegistrationCancelledError: class extends Error {},
}));

let cleanup: (() => void) | undefined;
beforeEach(() => {
  vi.resetAllMocks();
  getProcurementSettings.mockResolvedValue([
    { id: 'payer-1', companyId: 11, name: '付款公司', bankName: '开户银行' },
  ]);
  listCashAccountOptions.mockResolvedValue([]);
  listCashPostingMatches.mockResolvedValue([]);
});
afterEach(() => cleanup?.());

function mountDialog(
  props: Partial<InstanceType<typeof PaymentRecordDialog>['$props']> = {},
) {
  const app = createApp(PaymentRecordDialog, {
    open: true,
    available: '150',
    contractId: 'contract-1',
    orderId: 'order-1',
    supplierName: '供应商',
    ...props,
  });
  const host = document.createElement('div');
  document.body.append(host);
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
}

function button(text: string) {
  const result = [...document.querySelectorAll('button')].find(
    (entry) => entry.textContent?.trim() === text,
  );
  expect(result).toBeDefined();
  return result!;
}

describe('登记付款弹窗', () => {
  it('其他付款按自选币种预览采购付款审批', async () => {
    previewApproval.mockResolvedValueOnce({
      baselineToken: 'default-payment-route',
      maxAdditionalNodes: 19,
      nodes: [
        {
          name: '默认审批',
          actionType: 'NONE',
          users: [{ name: '财务', userId: 2 }],
        },
      ],
    });
    mountDialog({
      contractId: '',
      orderId: '',
      other: true,
      supplierName: '收款人',
    });
    await vi.waitFor(() =>
      expect(
        [...document.querySelectorAll('input')].some(
          (input) => input.value === '开户银行',
        ),
      ).toBe(true),
    );
    button('编辑审批流程').click();
    await vi.waitFor(() =>
      expect(previewApproval).toHaveBeenCalledWith(
        'PAYMENT',
        expect.objectContaining({
          sourceType: 'OTHER',
          amount: '150',
          currency: 'CNY',
          payeeName: '收款人',
        }),
      ),
    );
    expect(document.body.textContent).not.toContain('直接确认已付款');
  });

  it('可选择其他公司的付款账户，显示归属提醒并正常提交', async () => {
    listCashAccountOptions.mockResolvedValue([
      { id: 18, companyId: 22, currency: 'CNY', name: '其他公司付款账户' },
    ]);
    registerOrderPayment.mockResolvedValue({ id: 'payment-2' });
    mountDialog();

    await vi.waitFor(() =>
      expect(listCashAccountOptions).toHaveBeenCalledWith(undefined, true),
    );
    const accountSelect = document.querySelector(
      '.cash-account-field .ant-select-selector',
    );
    expect(accountSelect).not.toBeNull();
    accountSelect!.dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true }),
    );
    await vi.waitFor(() => {
      const option = [
        ...document.querySelectorAll<HTMLElement>('.ant-select-item-option'),
      ].find((item) => item.textContent?.includes('其他公司付款账户'));
      expect(option).toBeDefined();
      option!.click();
    });
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain('所属不一致');
      expect(listCashPostingMatches).toHaveBeenCalledWith(
        expect.objectContaining({
          accountId: 18,
          companyId: 11,
          useAccountCompany: true,
        }),
      );
    });

    button('提交付款审批').click();
    await vi.waitFor(() =>
      expect(registerOrderPayment).toHaveBeenCalledWith(
        expect.objectContaining({
          payerEntityId: 'payer-1',
          payerBankAccountId: 18,
        }),
        expect.any(String),
        'SUBMIT',
        [],
      ),
    );
  });

  it('可在提交前选择附件，上传失败后保留文件并用同一幂等键重试', async () => {
    const saved = { id: 'payment-1', status: 'SUBMITTED', version: 3 };
    registerOrderPayment
      .mockRejectedValueOnce(new Error('付款凭证上传失败'))
      .mockResolvedValueOnce(saved);
    const onSaved = vi.fn();
    mountDialog({ onSaved });
    await vi.waitFor(() =>
      expect(
        [...document.querySelectorAll('input')].some(
          (input) => input.value === '开户银行',
        ),
      ).toBe(true),
    );
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
    const pick = vi.spyOn(input, 'click').mockImplementation(() => {});
    button('选择附件').click();
    expect(pick).toHaveBeenCalledOnce();
    const file = new File(['voucher'], '打款凭证.pdf');
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change'));
    await nextTick();
    expect(document.body.textContent).toContain(file.name);
    expect(registerOrderPayment).not.toHaveBeenCalled();

    button('提交付款审批').click();
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('付款凭证上传失败'),
    );
    expect(document.body.textContent).toContain(file.name);
    expect(onSaved).not.toHaveBeenCalled();

    button('提交付款审批').click();
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
    expect(registerOrderPayment).toHaveBeenCalledTimes(2);
    expect(registerOrderPayment.mock.calls[1]).toEqual(
      registerOrderPayment.mock.calls[0],
    );
    expect(registerOrderPayment).toHaveBeenLastCalledWith(
      expect.objectContaining({ orderId: 'order-1' }),
      expect.any(String),
      'SUBMIT',
      [file],
    );
  });
});
