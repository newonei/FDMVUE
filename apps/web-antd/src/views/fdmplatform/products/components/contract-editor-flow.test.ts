/* eslint-disable vue/one-component-per-file -- Small controls exercise the actual editor without overlay animations. */
import type { PropType } from 'vue';

import type { Contract } from '#/api/fdmplatform';

import { createApp, defineComponent, h, nextTick, reactive, ref } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ContractEditor from './ContractEditor.vue';

const api = vi.hoisted(() => ({
  access: vi.fn(),
  confirm: vi.fn(),
  customers: vi.fn(),
  saveCustomer: vi.fn(),
  resolve: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  counter: 0,
}));
vi.mock('#/api/fdmplatform', () => ({
  contractAction: api.confirm,
  getAccess: api.access,
  getAttachments: vi.fn().mockResolvedValue({ items: [] }),
  getContract: vi.fn(),
  newIdempotencyKey: () => `operation-${++api.counter}`,
}));
vi.mock('#/api/fdmplatform/customers', () => ({
  getCustomers: api.customers,
  getCustomer: vi.fn(),
  saveCustomer: api.saveCustomer,
  getCustomerOptions: vi.fn().mockResolvedValue({
    countries: [{ code: 'CN', nameZh: '中国', nameEn: 'China', iso3: 'CHN' }],
    customerSources: ['展会'],
    productCategories: [{ value: 'YOGA', label: '瑜伽系列产品' }],
  }),
}));
vi.mock('#/api/system/area', () => ({
  getAreaTree: vi
    .fn()
    .mockResolvedValue([{ name: '上海市', children: [{ name: '上海市' }] }]),
}));
vi.mock('#/api/fdmplatform/products', () => ({ resolveProducts: api.resolve }));
vi.mock('#/api/fdmplatform/contract-review', () => ({
  submitContractReview: vi.fn(),
}));
vi.mock('#/api/fdmplatform/document-approval', () => ({
  previewContractDocumentApproval: vi.fn().mockResolvedValue(null),
}));
vi.mock('#/api/fdmplatform/submissions', () => ({
  createContractWithAttachments: api.create,
  contractActionWithAttachments: api.update,
}));
vi.mock('../../components/RemoteMasterSelect.vue', () => ({
  default: defineComponent({ render: () => null }),
}));
vi.mock('../../trade/customers/CustomerSourceOptions.vue', () => ({
  default: defineComponent({ render: () => null }),
}));
vi.mock('../../components/CreationAttachments.vue', () => ({
  default: defineComponent({ render: () => null }),
}));
vi.mock('./ProductPicker.vue', () => ({
  default: defineComponent({
    props: { open: Boolean, busy: Boolean },
    emits: ['selected', 'close'],
    setup(props, { emit }) {
      return () =>
        props.open
          ? h('div', { 'data-picker': true }, [
              h(
                'button',
                {
                  disabled: props.busy,
                  onClick: () => emit('selected', [{ id: 'sku', version: 0 }]),
                },
                '选入测试规格',
              ),
              h('button', { onClick: () => emit('close') }, '关闭选品'),
            ])
          : null;
    },
  }),
}));
vi.mock('./ContractProductConfigurationModal.vue', () => ({
  default: defineComponent({
    props: {
      items: {
        type: Array as PropType<Record<string, unknown>[]>,
        default: () => [],
      },
    },
    emits: ['resolved', 'close'],
    setup:
      (props, { emit }) =>
      () =>
        h(
          'button',
          {
            onClick: () =>
              emit(
                'resolved',
                props.items.map((item) => ({
                  lineId: item.id,
                  snapshot: {
                    ...item,
                    skuId: 'configured-sku',
                    skuCode: 'NEW-SKU',
                    skuName: '新配置产品',
                    productVersion: 4,
                    specVersion: 'new-spec',
                    quantity: 1,
                    unitPrice: 99,
                    priceSourceId: 'different-price',
                    frontColor: 'PU',
                    backColor: 'PU',
                    colorMode: 'SINGLE',
                  },
                })),
              ),
          },
          '采用测试配置',
        ),
  }),
}));
vi.mock('ant-design-vue', () => {
  const block = defineComponent({
    setup: (_, ctx) => () => h('div', ctx.attrs, ctx.slots.default?.()),
  });
  const input = defineComponent({
    props: {
      value: { type: [String, Number, Boolean], default: undefined },
      disabled: Boolean,
    },
    emits: ['update:value', 'pressEnter'],
    setup(props, ctx) {
      const control = ref<HTMLInputElement>();
      ctx.expose({ focus: () => control.value?.focus() });
      return () =>
        h('input', {
          ...ctx.attrs,
          ref: control,
          value: props.value,
          disabled: props.disabled,
          onInput: (event: Event) =>
            ctx.emit('update:value', (event.target as HTMLInputElement).value),
          onKeydown: (event: KeyboardEvent) => {
            if (event.key === 'Enter') ctx.emit('pressEnter');
          },
        });
    },
  });
  const select = defineComponent({
    props: {
      value: { type: [String, Number, Array], default: undefined },
      options: {
        type: Array as PropType<{ label: string; value: number | string }[]>,
        default: () => [],
      },
    },
    emits: ['update:value', 'search'],
    setup(props, ctx) {
      return () =>
        h('div', {}, [
          h(
            'select',
            {
              value: props.value,
              onChange: (event: Event) => {
                const value = (event.target as HTMLSelectElement).value;
                ctx.emit(
                  'update:value',
                  props.options.find((entry) => String(entry.value) === value)
                    ?.value ?? value,
                );
              },
            },
            [
              h('option', { value: '' }, ''),
              ...props.options.map((option) =>
                h('option', { value: option.value }, option.label),
              ),
            ],
          ),
          h('input', {
            'data-search': true,
            onInput: (event: Event) =>
              ctx.emit('search', (event.target as HTMLInputElement).value),
          }),
        ]);
    },
  });
  const item = defineComponent({
    props: { label: { type: String, default: '' } },
    setup: (props, ctx) => () =>
      h('label', { 'data-label': props.label }, ctx.slots.default?.()),
  });
  const drawer = defineComponent({
    props: {
      open: Boolean,
      title: { type: String, default: '' },
      closable: Boolean,
    },
    emits: ['close'],
    setup: (props, ctx) => () =>
      props.open
        ? h('section', { 'data-drawer': props.title }, [
            h(
              'button',
              {
                'data-close': true,
                disabled: !props.closable,
                onClick: () => ctx.emit('close'),
              },
              '关闭',
            ),
            ctx.slots.default?.(),
            ctx.slots.footer?.(),
          ])
        : null,
  });
  const table = defineComponent({
    props: {
      dataSource: {
        type: Array as PropType<Record<string, unknown>[]>,
        default: () => [],
      },
      columns: {
        type: Array as PropType<{ key: string }[]>,
        default: () => [],
      },
      customRow: Function as PropType<
        (
          record: Record<string, unknown>,
          index: number,
        ) => Record<string, unknown>
      >,
    },
    setup: (props, ctx) => () =>
      h(
        'div',
        {},
        props.dataSource.map((record, index) =>
          h(
            'div',
            {
              ...props.customRow?.(record, index),
              'data-row': record.id,
              key: String(record.id),
            },
            props.columns.map((column) =>
              h(
                'div',
                { 'data-column': column.key },
                ctx.slots.bodyCell?.({ column, index, record }),
              ),
            ),
          ),
        ),
      ),
  });
  return {
    Alert: defineComponent({
      props: { message: { type: String, default: '' } },
      setup: (props) => () => h('div', {}, props.message),
    }),
    AutoComplete: input,
    Button: defineComponent({
      props: { disabled: Boolean, loading: Boolean },
      setup: (props, ctx) => () =>
        h(
          'button',
          { ...ctx.attrs, disabled: props.disabled || props.loading },
          ctx.slots.default?.(),
        ),
    }),
    Card: block,
    Checkbox: input,
    Collapse: Object.assign(block, { Panel: block }),
    Drawer: drawer,
    Empty: block,
    Form: Object.assign(block, { Item: item }),
    Input: Object.assign(input, { TextArea: input }),
    InputNumber: input,
    Select: select,
    Space: block,
    Switch: input,
    Table: table,
    Tag: block,
    Modal: Object.assign(
      defineComponent({
        props: {
          open: Boolean,
          okText: { type: String, default: '' },
          title: { type: String, default: '' },
        },
        emits: ['ok'],
        setup:
          (props, { emit, slots }) =>
          () =>
            props.open
              ? h('dialog', { open: true }, [
                  props.title,
                  slots.default?.(),
                  h('button', { onClick: () => emit('ok') }, props.okText),
                ])
              : null,
      }),
      { confirm: vi.fn() },
    ),
    message: { success: vi.fn(), warning: vi.fn(), info: vi.fn() },
  };
});

const disposals: (() => void)[] = [];
function button(host: ParentNode, title: string) {
  const result = [...host.querySelectorAll('button')].find(
    (entry) => entry.textContent?.trim() === title,
  );
  expect(result).toBeTruthy();
  return result!;
}
async function fill(
  host: ParentNode,
  label: string,
  value: string,
  tag = 'input',
) {
  const control = host.querySelector<HTMLInputElement>(
    `[data-label="${label}"] ${tag}`,
  )!;
  control.value = value;
  control.dispatchEvent(
    new Event(tag === 'select' ? 'change' : 'input', { bubbles: true }),
  );
  await nextTick();
}
async function mountEditor(
  defaultBusinessType: 'DOMESTIC' | 'FOREIGN' = 'FOREIGN',
  contract?: Contract,
) {
  const host = document.createElement('div');
  document.body.append(host);
  const onCompanyChanged = vi.fn();
  const props = reactive({
    contract,
    defaultBusinessType,
    onCompanyChanged,
    open: false,
    master: [],
    directory: {
      users: [{ id: 7, nickname: '经办人' }],
      departments: [],
      companies: [],
    },
  });
  const app = createApp({ render: () => h(ContractEditor, props) });
  app.mount(host);
  disposals.push(() => {
    app.unmount();
    host.remove();
  });
  props.open = true;
  await vi.waitFor(() =>
    expect(
      host.querySelector('[data-label="合同主体"] option[value="1"]'),
    ).toBeTruthy(),
  );
  return { host, onCompanyChanged, props };
}
async function addProduct(host: HTMLElement) {
  button(host, '从产品中心选择').click();
  await nextTick();
  button(host, '选入测试规格').click();
  await vi.waitFor(() =>
    expect(host.querySelector('[data-picker]')).toBeNull(),
  );
  await nextTick();
}
beforeEach(() => {
  vi.clearAllMocks();
  api.counter = 0;
  api.access.mockReset().mockResolvedValue({
    userId: 7,
    companies: [{ companyId: 1, companyName: '测试公司' }],
  });
  api.customers.mockReset().mockResolvedValue({ list: [], total: 0 });
  api.confirm.mockReset();
  api.create.mockReset();
  api.update.mockReset();
  api.saveCustomer.mockReset();
  api.resolve.mockReset().mockResolvedValue([
    {
      skuId: 'sku',
      skuName: '测试规格',
      productVersion: 0,
      quantity: '1',
      unitPrice: '10',
      unit: '件',
    },
  ]);
});
afterEach(() => {
  while (disposals.length > 0) disposals.pop()!();
});

describe('order entry without changing menus', () => {
  it('hides a legacy generated name and preserves it until a business number is entered', async () => {
    const generated = 'HT-20261125-000004';
    const contract: Contract = {
      id: 'contract',
      code: generated,
      name: generated,
      companyId: 1,
      departmentId: 8,
      ownerUserId: 7,
      customerId: 'customer',
      customerName: '客户甲',
      businessType: 'FOREIGN',
      productCategory: 'YOGA',
      currency: 'CNY',
      status: 'EXECUTING',
      version: 12,
      businessVersion: 2,
      signedDate: '2026-05-28',
      items: [
        {
          id: 'item',
          skuId: 'sku',
          skuName: '规格',
          specVersion: 'V1',
          specification: '规格',
          unit: '件',
          quantity: '2',
          unitPrice: '10',
        },
      ],
      allowedActions: ['UPDATE_CONTRACT'],
    };
    api.customers.mockResolvedValue({
      list: [
        { id: 'customer', name: '客户甲', type: 'CUSTOMER', active: true },
      ],
      total: 1,
    });
    api.update
      .mockRejectedValueOnce(new Error('请重试'))
      .mockResolvedValue(contract);
    const { host } = await mountEditor('FOREIGN', contract);
    expect(host.textContent).not.toContain(generated);
    expect(
      host.querySelector<HTMLInputElement>('[data-label="内部单号"] input')
        ?.value,
    ).toBe('');
    button(host, '保存合同修订').click();
    await vi.waitFor(() => expect(host.textContent).toContain('请重试'));
    expect(api.update.mock.calls[0]?.[4]).toMatchObject({ name: generated });

    await fill(host, '内部单号', 'FYY18020261123-1Y');
    button(host, '保存合同修订').click();
    await vi.waitFor(() => expect(api.update).toHaveBeenCalledTimes(2));
    expect(api.update.mock.calls[1]?.[4]).toMatchObject({
      name: 'FYY18020261123-1Y',
    });
  });

  it('corrects the subject on the existing contract and keeps unsaved edits for the next revision', async () => {
    const contract: Contract = {
      id: 'contract',
      code: 'HT-001',
      name: 'WM-001',
      companyId: 1,
      departmentId: 8,
      ownerUserId: 7,
      customerId: 'customer',
      customerName: '客户甲',
      businessType: 'FOREIGN',
      productCategory: 'YOGA',
      currency: 'CNY',
      status: 'EXECUTING',
      version: 12,
      businessVersion: 2,
      signedDate: '2026-05-28',
      items: [
        {
          id: 'item',
          skuId: 'sku',
          skuName: '规格',
          specVersion: 'spec-1',
          specification: '测试规格',
          quantity: '2',
          unitPrice: '10',
          unit: '件',
        },
      ],
      purchaseOrders: [{ id: 'purchase-order', companyId: 1 }],
      allowedActions: ['UPDATE_CONTRACT', 'CHANGE_CONTRACT_COMPANY'],
    };
    api.access.mockResolvedValue({
      userId: 7,
      companies: [
        { companyId: 1, companyName: '原公司' },
        { companyId: 2, companyName: '正确公司' },
      ],
    });
    api.customers.mockResolvedValue({
      list: [
        { id: 'customer', name: '客户甲', type: 'CUSTOMER', active: true },
      ],
      total: 1,
    });
    const corrected = { ...contract, companyId: 2, version: 13 };
    api.confirm
      .mockRejectedValueOnce(new Error('请重新校验后提交'))
      .mockResolvedValueOnce(corrected);
    api.update.mockResolvedValue(corrected);
    const { host, onCompanyChanged } = await mountEditor('FOREIGN', contract);
    await fill(host, '内部单号', 'WM-001-新备注');
    button(host, '更正主体').click();
    await nextTick();
    const modal = host.querySelector('dialog')!;
    expect(modal.textContent).toContain('更正合同主体');
    expect(modal.querySelector('option[value="1"]')).toBeNull();
    await fill(modal, '新的合同主体', '2', 'select');
    button(modal, '确认更正').click();
    await nextTick();
    expect(modal.textContent).toContain('请填写更正原因');
    expect(api.confirm).not.toHaveBeenCalled();
    await fill(modal, '更正原因', '  原主体录入有误  ');
    button(modal, '确认更正').click();
    await vi.waitFor(() =>
      expect(modal.textContent).toContain('请重新校验后提交'),
    );
    expect(button(host, '保存合同修订').disabled).toBe(true);
    button(modal, '确认更正').click();
    await vi.waitFor(() =>
      expect(onCompanyChanged).toHaveBeenCalledWith(corrected),
    );
    expect(api.confirm).toHaveBeenLastCalledWith(
      'contract',
      'CHANGE_CONTRACT_COMPANY',
      12,
      expect.any(String),
      { companyId: 2, reason: '原主体录入有误' },
    );
    expect(api.confirm.mock.calls[1]).toEqual(api.confirm.mock.calls[0]);
    expect(host.querySelector('dialog')).toBeNull();
    expect(
      host.querySelector<HTMLSelectElement>('[data-label="合同主体"] select')
        ?.value,
    ).toBe('2');
    button(host, '保存合同修订').click();
    await vi.waitFor(() =>
      expect(api.update).toHaveBeenCalledWith(
        'contract',
        'UPDATE_CONTRACT',
        13,
        expect.any(String),
        expect.objectContaining({ companyId: 2, name: 'WM-001-新备注' }),
        [],
      ),
    );
  });
  it('saves the adopted SKU identity while retaining the contract quantity, price and note and clearing price provenance', async () => {
    api.customers.mockResolvedValue({
      list: [
        { id: 'customer', name: '客户甲', type: 'CUSTOMER', active: true },
      ],
      total: 1,
    });
    api.resolve.mockResolvedValue([
      {
        skuId: 'sku',
        skuName: '测试规格',
        productVersion: 0,
        specVersion: 'old-spec',
        quantity: '8',
        unitPrice: '10',
        remark: '保留备注',
        unit: '件',
        priceSourceId: 'old-price',
      },
    ]);
    const { host } = await mountEditor();
    await vi.waitFor(() =>
      expect(
        host.querySelector('[data-label="客户"] option[value="customer"]'),
      ).toBeTruthy(),
    );
    await fill(host, '客户', 'customer', 'select');
    await fill(host, '合同主体', '1', 'select');
    await fill(host, '产品分类', 'YOGA', 'select');
    await fill(host, '内部单号', 'WM-001');
    await addProduct(host);
    const id = host.querySelector<HTMLElement>('[data-row]')!.dataset.row;
    button(host, '本单配置').click();
    await nextTick();
    expect(button(host, '保存草稿').disabled).toBe(true);
    button(host, '采用测试配置').click();
    await nextTick();
    expect(host.textContent).toContain('NEW-SKU');
    api.create.mockRejectedValueOnce(new Error('保留草稿用于测试'));
    button(host, '保存草稿').click();
    await vi.waitFor(() =>
      expect(api.create).toHaveBeenCalledWith(
        expect.objectContaining({
          items: [
            expect.objectContaining({
              id,
              skuId: 'configured-sku',
              productVersion: 4,
              specVersion: 'new-spec',
              quantity: '8',
              unitPrice: '10',
              remark: '保留备注',
              priceSourceId: undefined,
              priceSourceVersion: undefined,
            }),
          ],
        }),
        [],
      ),
    );
  });
  it('requires a foreign internal order number for a draft and activation', async () => {
    api.customers.mockResolvedValue({
      list: [
        { id: 'customer', name: '客户甲', type: 'CUSTOMER', active: true },
      ],
      total: 1,
    });
    const { host } = await mountEditor();
    await vi.waitFor(() =>
      expect(
        host.querySelector('[data-label="客户"] option[value="customer"]'),
      ).toBeTruthy(),
    );
    await fill(host, '客户', 'customer', 'select');
    await fill(host, '合同主体', '1', 'select');
    await fill(host, '产品分类', 'YOGA', 'select');
    await addProduct(host);
    expect(host.querySelector('[data-label="订单号"]')).toBeNull();
    await fill(host, '内部单号', '   ');
    button(host, '保存草稿').click();
    await nextTick();
    expect(host.textContent).toContain('请填写内部单号');
    button(host, '保存并生效').click();
    await nextTick();
    expect(api.create).not.toHaveBeenCalled();

    await fill(host, '内部单号', ' WM-002 ');
    api.create.mockResolvedValueOnce({ id: 'contract-1', version: 1 });
    api.confirm.mockResolvedValueOnce({ id: 'contract-1', version: 2 });
    button(host, '保存并生效').click();
    await vi.waitFor(() =>
      expect(api.confirm).toHaveBeenCalledWith(
        'contract-1',
        'CONFIRM_CONTRACT',
        1,
        expect.any(String),
        {},
      ),
    );
    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'WM-002',
        deliveryRequirement: '',
        items: [expect.objectContaining({ requiredDate: null })],
      }),
      [],
    );
    expect(api.create.mock.calls[0]?.[0]).not.toHaveProperty('code');
  });

  it('submits the agreed delivery condition when activating a foreign contract', async () => {
    api.customers.mockResolvedValue({
      list: [
        { id: 'customer', name: '客户甲', type: 'CUSTOMER', active: true },
      ],
      total: 1,
    });
    const { host } = await mountEditor();
    await vi.waitFor(() =>
      expect(
        host.querySelector('[data-label="客户"] option[value="customer"]'),
      ).toBeTruthy(),
    );
    await fill(host, '客户', 'customer', 'select');
    await fill(host, '合同主体', '1', 'select');
    await fill(host, '产品分类', 'YOGA', 'select');
    await fill(host, '内部单号', 'WM-003');
    await fill(host, '交付要求', '收定金后30天交货');
    await addProduct(host);
    api.create.mockRejectedValueOnce(new Error('保留表单用于测试'));
    button(host, '保存并生效').click();
    await vi.waitFor(() =>
      expect(api.create).toHaveBeenCalledWith(
        expect.objectContaining({ deliveryRequirement: '收定金后30天交货' }),
        [],
      ),
    );
  });

  it('seeds an inline customer from the search, selects it after save and preserves order fields and product lines', async () => {
    const { host } = await mountEditor();
    await fill(host, '内部单号', 'WM-004');
    await addProduct(host);
    const lineId = host.querySelector<HTMLElement>('[data-row]')?.dataset.row;
    await fill(host, '客户', '新客户全称', '[data-search]');
    button(host, '新增客户并选用').click();
    await nextTick();
    const customer = host.querySelector<HTMLElement>(
      '[data-drawer="新建客户"]',
    )!;
    expect(
      customer.querySelector<HTMLInputElement>('[data-label="客户全称"] input')
        ?.value,
    ).toBe('新客户全称');
    expect(button(host, '保存草稿').disabled).toBe(true);
    await vi.waitFor(() =>
      expect(customer.querySelector('option[value="CN"]')).toBeTruthy(),
    );
    await fill(customer, '国家 / 地区', 'CN', 'select');
    api.saveCustomer.mockResolvedValueOnce({
      id: 'created-customer',
      name: '新客户全称',
      active: true,
      type: 'CUSTOMER',
      code: 'KH-1',
      version: 0,
    });
    button(customer, '保存并选用').click();
    await vi.waitFor(() =>
      expect(host.querySelector('[data-drawer="新建客户"]')).toBeNull(),
    );
    expect(
      host.querySelector<HTMLSelectElement>('[data-label="客户"] select')
        ?.value,
    ).toBe('created-customer');
    expect(
      host.querySelector<HTMLInputElement>('[data-label="内部单号"] input')
        ?.value,
    ).toBe('WM-004');
    expect(host.querySelector<HTMLElement>('[data-row]')?.dataset.row).toBe(
      lineId,
    );
    expect(api.create).not.toHaveBeenCalled();
  });

  it('keeps a failed customer form open and cancels back to the unchanged order', async () => {
    const { host } = await mountEditor();
    await fill(host, '内部单号', 'WM-005');
    button(host, '新增客户并选用').click();
    await nextTick();
    const customer = host.querySelector<HTMLElement>(
      '[data-drawer="新建客户"]',
    )!;
    await fill(customer, '客户全称', '客户甲');
    await fill(customer, '国家 / 地区', 'CN', 'select');
    api.saveCustomer.mockRejectedValueOnce(new Error('暂时无法保存'));
    button(customer, '保存并选用').click();
    await vi.waitFor(() =>
      expect(customer.textContent).toContain('暂时无法保存'),
    );
    expect(
      customer.querySelector<HTMLInputElement>('[data-label="客户全称"] input')
        ?.value,
    ).toBe('客户甲');
    button(customer, '取消').click();
    await nextTick();
    expect(host.querySelector('dialog')?.textContent).toContain(
      '放弃未保存的客户资料',
    );
    button(host, '放弃修改').click();
    await nextTick();
    expect(
      host.querySelector<HTMLInputElement>('[data-label="内部单号"] input')
        ?.value,
    ).toBe('WM-005');
    expect(button(host, '保存草稿').disabled).toBe(false);
  });

  it('opens a domestic order in RMB with only domestic customers and no trade-only fields', async () => {
    const { host } = await mountEditor('DOMESTIC');
    await vi.waitFor(() =>
      expect(api.customers).toHaveBeenCalledWith(
        expect.objectContaining({ salesChannel: 'DOMESTIC' }),
      ),
    );
    expect(
      host.querySelector<HTMLInputElement>('[data-label="合同币种"] input')
        ?.value,
    ).toBe('人民币（CNY）');
    expect(host.querySelector('[data-label="合同币种"] select')).toBeNull();
    for (const label of ['阿里信保订单', '业务部门（可选）', '业务类型'])
      expect(host.querySelector(`[data-label="${label}"]`)).toBeNull();
    expect(host.querySelector('[data-label="样品单"]')).toBeTruthy();
    button(host, '新增客户并选用').click();
    await nextTick();
    const customer = host.querySelector<HTMLElement>(
      '[data-drawer="新建内销客户"]',
    )!;
    expect(customer).toBeTruthy();
    expect(customer.querySelector('[data-label="国家 / 地区"]')).toBeNull();
    expect(customer.querySelector('[data-label="省份"]')).toBeTruthy();
    await fill(customer, '客户全称', '内销客户甲');
    await fill(customer, '纳税人识别号', '91310000AB1234567X');
    await vi.waitFor(() =>
      expect(
        customer.querySelector('[data-label="省份"] option[value="上海市"]'),
      ).toBeTruthy(),
    );
    await fill(customer, '省份', '上海市', 'select');
    await fill(customer, '城市', '上海市', 'select');
    await fill(customer, '详细地址', '浦东新区某路 1 号');
    await fill(customer, '联系人', '张三');
    await fill(customer, '联系电话', '13800000000');
    await fill(customer, '客户来源', '展会', 'select');
    await fill(customer, '产品种类', 'YOGA', 'select');
    api.saveCustomer.mockResolvedValueOnce({
      id: 'domestic-customer',
      name: '内销客户甲',
      active: true,
      type: 'CUSTOMER',
      code: 'KH-2',
      version: 0,
      salesChannel: 'DOMESTIC',
    });
    await vi.waitFor(() =>
      expect(button(customer, '保存并选用').disabled).toBe(false),
    );
    button(customer, '保存并选用').click();
    await vi.waitFor(() =>
      expect(api.saveCustomer).toHaveBeenCalledWith(
        expect.objectContaining({
          salesChannel: 'DOMESTIC',
          country: 'CN',
          province: '上海市',
          city: '上海市',
          contactName: '张三',
          productCategories: expect.anything(),
          invoice: expect.objectContaining({ taxNo: '91310000AB1234567X' }),
        }),
      ),
    );
  });

  it('keeps foreign currency choice and offers a sample switch instead of business types', async () => {
    const { host } = await mountEditor('FOREIGN');
    await vi.waitFor(() =>
      expect(api.customers).toHaveBeenCalledWith(
        expect.objectContaining({ salesChannel: 'FOREIGN' }),
      ),
    );
    expect(host.querySelector('[data-label="合同币种"] select')).toBeTruthy();
    expect(host.querySelector('[data-label="样品单"]')).toBeTruthy();
    expect(host.querySelector('[data-label="业务类型"]')).toBeNull();
    expect(host.querySelector('[data-label="业务部门（可选）"]')).toBeNull();
  });

  it('focuses the newly added duplicate and copied row, and Enter moves quantity to price to the next line', async () => {
    const { host } = await mountEditor();
    await addProduct(host);
    await addProduct(host);
    let rows = [...host.querySelectorAll('[data-row]')];
    expect(document.activeElement).toBe(
      rows[1]!.querySelector('[data-column="quantity"] input'),
    );
    const quantity = rows[0]!.querySelector<HTMLInputElement>(
      '[data-column="quantity"] input',
    )!;
    quantity.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await nextTick();
    const price = rows[0]!.querySelector<HTMLInputElement>(
      '[data-column="unitPrice"] input',
    )!;
    expect(document.activeElement).toBe(price);
    price.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await nextTick();
    expect(document.activeElement).toBe(
      rows[1]!.querySelector('[data-column="quantity"] input'),
    );
    button(rows[0]!, '复制行').click();
    await nextTick();
    await nextTick();
    rows = [...host.querySelectorAll('[data-row]')];
    expect(rows).toHaveLength(3);
    expect(document.activeElement).toBe(
      rows[2]!.querySelector('[data-column="quantity"] input'),
    );
  });

  it('moves whole product rows and reopens the draft in the saved order', async () => {
    api.customers.mockResolvedValue({
      list: [
        { id: 'customer', name: '客户甲', type: 'CUSTOMER', active: true },
      ],
      total: 1,
    });
    const { host } = await mountEditor();
    await vi.waitFor(() =>
      expect(
        host.querySelector('[data-label="客户"] option[value="customer"]'),
      ).toBeTruthy(),
    );
    await fill(host, '客户', 'customer', 'select');
    await fill(host, '合同主体', '1', 'select');
    await fill(host, '产品分类', 'YOGA', 'select');
    await fill(host, '内部单号', 'WM-SORT');
    await addProduct(host);
    await addProduct(host);
    await addProduct(host);

    const rowIds = (root: HTMLElement) =>
      [...root.querySelectorAll<HTMLElement>('[data-row]')].map(
        (row) => row.dataset.row,
      );
    const [first, , third] = host.querySelectorAll<HTMLElement>('[data-row]');
    const [firstId, secondId, thirdId] = rowIds(host);
    const orderButton = (row: HTMLElement, title: '上移' | '下移') =>
      row.querySelector<HTMLButtonElement>(`button[title="${title}"]`)!;
    const quantity = third!.querySelector<HTMLInputElement>(
      '[data-column="quantity"] input',
    )!;
    quantity.value = '25';
    quantity.dispatchEvent(new Event('input', { bubbles: true }));
    expect(orderButton(first!, '上移').disabled).toBe(true);
    expect(orderButton(third!, '下移').disabled).toBe(true);
    orderButton(third!, '上移').click();
    await nextTick();
    expect(rowIds(host)).toEqual([firstId, thirdId, secondId]);
    orderButton(third!, '下移').click();
    await nextTick();
    expect(rowIds(host)).toEqual([firstId, secondId, thirdId]);

    const dataTransfer = new DataTransfer();
    const dragEvent = (type: string) => {
      const event = new DragEvent(type, { bubbles: true, cancelable: true });
      // Happy DOM does not populate dataTransfer from DragEventInit.
      Object.defineProperty(event, 'dataTransfer', { value: dataTransfer });
      return event;
    };
    third!
      .querySelector('[draggable="true"]')!
      .dispatchEvent(dragEvent('dragstart'));
    await nextTick();
    const over = dragEvent('dragover');
    first!.dispatchEvent(over);
    await nextTick();
    expect(over.defaultPrevented).toBe(true);
    expect(first!.classList.contains('line-drop-above')).toBe(true);
    first!.dispatchEvent(dragEvent('drop'));
    await nextTick();
    const expected = [thirdId, firstId, secondId];
    expect(rowIds(host)).toEqual(expected);
    expect(first!.classList.contains('line-drop-above')).toBe(false);

    api.create.mockImplementation(async (payload) => ({
      ...payload,
      id: 'contract-sort',
      code: 'WM-SORT',
      status: 'DRAFT',
      version: 1,
    }));
    button(host, '保存草稿').click();
    await vi.waitFor(() => expect(api.create).toHaveBeenCalledTimes(1));
    const saved = (await api.create.mock.results[0]!.value) as Contract;
    expect(saved.items.map((item) => item.id)).toEqual(expected);
    expect(saved.items[0]).toMatchObject({
      id: thirdId,
      quantity: '25',
      unitPrice: '10',
    });

    const { host: reopened } = await mountEditor('FOREIGN', saved);
    expect(rowIds(reopened)).toEqual(expected);
    expect(
      reopened.querySelector<HTMLInputElement>('[data-column="quantity"] input')
        ?.value,
    ).toBe('25');
  });

  it('updates product quantity totals by unit independently of pricing', async () => {
    const { host } = await mountEditor();
    const footer = host.querySelector('.total-line')!;
    expect(footer.textContent).toContain('产品数量合计 0');

    api.resolve.mockResolvedValueOnce([
      {
        skuId: 'a',
        skuName: '规格 A',
        productVersion: 0,
        quantity: '0.1',
        unit: '条',
        unitPrice: '10',
      },
      {
        skuId: 'b',
        skuName: '规格 B',
        productVersion: 0,
        quantity: '0.2',
        unit: '条',
      },
      {
        skuId: 'c',
        skuName: '规格 C',
        productVersion: 0,
        quantity: 1500,
        unit: '个',
      },
    ]);
    await addProduct(host);
    expect(footer.textContent).toContain('产品数量合计 0.3 条 / 1,500 个');
    expect(footer.textContent).toContain('已定价小计 CNY 1.00');

    const unpricedRow = host.querySelectorAll<HTMLElement>('[data-row]')[1]!;
    const quantity = unpricedRow.querySelector<HTMLInputElement>(
      '[data-column="quantity"] input',
    )!;
    quantity.value = '0.4';
    quantity.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    expect(footer.textContent).toContain('产品数量合计 0.5 条 / 1,500 个');
    expect(footer.textContent).toContain('已定价小计 CNY 1.00');

    button(unpricedRow, '复制行').click();
    await nextTick();
    expect(footer.textContent).toContain('产品数量合计 0.9 条 / 1,500 个');

    quantity.value = '';
    quantity.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    expect(footer.textContent).toContain('产品数量合计 0.5 条 / 1,500 个');

    const otherUnitRow = host.querySelectorAll<HTMLElement>('[data-row]')[2]!;
    button(otherUnitRow, '移除').click();
    await nextTick();
    expect(footer.textContent).toContain('产品数量合计 0.5 条');
    expect(footer.textContent).not.toContain('1,500 个');
  });

  it('links domestic unit price and line total, and hides the contract number', async () => {
    const { host } = await mountEditor('DOMESTIC');
    expect(host.querySelector('[data-label="订单号"]')).toBeNull();
    expect(host.querySelector('[data-label="内部单号"]')).toBeTruthy();
    await addProduct(host);
    const row = host.querySelector<HTMLElement>('[data-row]')!;
    const input = (key: string) =>
      row.querySelector<HTMLInputElement>(`[data-column="${key}"] input`)!;
    const type = async (key: string, value: string) => {
      input(key).value = value;
      input(key).dispatchEvent(new Event('input', { bubbles: true }));
      await nextTick();
    };
    await type('quantity', '3');
    await type('unitPrice', '12.5');
    expect(input('amount').value).toBe('37.50');
    await type('amount', '100');
    expect(input('unitPrice').value).toBe('33.333333');
    input('amount').dispatchEvent(new Event('blur'));
    await nextTick();
    expect(input('amount').value).toBe('100.00');
    await type('quantity', '4');
    expect(input('amount').value).toBe('133.33');
  });

  it('ignores delayed product resolution after the editor is closed and reopened', async () => {
    let finish!: (value: unknown) => void;
    api.resolve.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { host, props } = await mountEditor();
    button(host, '从产品中心选择').click();
    await nextTick();
    button(host, '选入测试规格').click();
    await nextTick();
    expect(button(host, '保存草稿').disabled).toBe(true);
    props.open = false;
    await nextTick();
    props.open = true;
    await nextTick();
    finish([
      { skuId: 'old', skuName: '过期选品', productVersion: 0, quantity: '1' },
    ]);
    await nextTick();
    await nextTick();
    expect(host.querySelector('[data-row]')).toBeNull();
    expect(host.textContent).not.toContain('过期选品');
    await addProduct(host);
    expect(host.querySelectorAll('[data-row]')).toHaveLength(1);
  });
});
