/* eslint-disable vue/one-component-per-file -- UI adapters exercise the real purchase editor. */
import type { PropType } from 'vue';

import { createApp, defineComponent, h, nextTick } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PurchaseOrderEditor from './components/PurchaseOrderEditor.vue';

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  contract: vi.fn(),
  order: vi.fn(),
  auxiliary: vi.fn(),
  approvalPreview: vi.fn(),
}));
vi.mock('#/api/fdmplatform', () => ({
  newIdempotencyKey: () => 'auxiliary-key',
  getDirectory: async () => ({
    companies: [
      { companyId: 1, companyName: '原公司' },
      { companyId: 2, companyName: '新公司' },
    ],
  }),
  getContract: mocks.contract,
}));
vi.mock('#/api/fdmplatform/contract-board', () => ({
  getContractBoard: async () => ({ list: [] }),
}));
vi.mock('#/api/fdmplatform/masters', () => ({
  getMasterPage: async () => ({ list: [] }),
}));
vi.mock('#/api/fdmplatform/products', () => ({
  createPurchaseAuxiliaryProduct: mocks.auxiliary,
  getProductCategoryList: async () => [
    { id: 'raw', name: '原材料', active: true },
    { id: 'inactive', name: '其他辅料', active: false },
    { id: 'aux', name: '包装辅料', active: true },
  ],
  getProducts: async () => ({ list: [] }),
}));
vi.mock('#/api/fdmplatform/procurement', () => ({
  createProcurementOrder: mocks.create,
  previewProcurementOrderApproval: mocks.approvalPreview,
  updateProcurementOrder: mocks.update,
  getProcurementSettings: async () => [],
  getReceiveFactories: async () => [],
  getProcurementOrder: mocks.order,
}));
vi.mock('#/api/system/user', () => ({
  getSimpleUserList: async () => [{ id: 3, nickname: '采购主管' }],
}));
vi.mock('../../components/RemoteMasterSelect.vue', () => ({
  default: defineComponent({
    props: { value: { type: String, default: '' } },
    emits: ['update:value'],
    setup: (props, ctx) => () =>
      h('input', {
        'data-supplier': true,
        value: props.value,
        onInput: (event: Event) =>
          ctx.emit('update:value', (event.target as HTMLInputElement).value),
      }),
  }),
}));
vi.mock('../../products/components/ProductStructureDetails.vue', () => ({
  default: defineComponent({ render: () => null }),
}));
vi.mock('ant-design-vue', () => {
  const Wrap = defineComponent({
    setup: (_, ctx) => () => h('div', ctx.slots.default?.()),
  });
  const Input = defineComponent({
    props: {
      value: { type: [String, Number, Array], default: '' },
      disabled: Boolean,
      mode: { type: String, default: undefined },
      options: {
        type: Array as PropType<{ value: number | string }[]>,
        default: () => [],
      },
    },
    emits: ['update:value'],
    setup: (props, ctx) => () =>
      h('input', {
        ...ctx.attrs,
        value: props.value ?? '',
        disabled: props.disabled,
        onInput: (event: Event) => {
          const value = (event.target as HTMLInputElement).value;
          if (props.mode === 'multiple') {
            ctx.emit('update:value', value ? value.split(',').map(Number) : []);
            return;
          }
          const option = props.options.find(
            (item) => String(item.value) === value,
          );
          ctx.emit('update:value', option?.value ?? value);
        },
      }),
  });
  return {
    Alert: defineComponent({
      props: { message: { type: String, default: '' } },
      setup: (props) => () => h('p', props.message),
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
    Modal: defineComponent({
      props: {
        open: Boolean,
        closable: Boolean,
        keyboard: Boolean,
        okText: { type: String, default: '' },
        okButtonProps: { type: Object, default: undefined },
      },
      emits: ['cancel', 'ok'],
      setup: (props, ctx) => () =>
        props.open
          ? h(
              'section',
              {
                'data-closable': String(props.closable),
                'data-keyboard': String(props.keyboard),
              },
              [
                ctx.slots.default?.(),
                ctx.slots.footer?.(),
                props.okText &&
                  h(
                    'button',
                    {
                      disabled: props.okButtonProps?.disabled,
                      onClick: () => ctx.emit('ok'),
                    },
                    props.okText,
                  ),
                h(
                  'button',
                  {
                    'data-modal-cancel': true,
                    onClick: () => ctx.emit('cancel'),
                  },
                  '模拟关闭',
                ),
              ],
            )
          : null,
    }),
    Checkbox: Wrap,
    Drawer: defineComponent({
      props: { open: Boolean },
      emits: ['close'],
      setup: (props, ctx) => () =>
        props.open
          ? h('aside', [ctx.slots.default?.(), ctx.slots.footer?.()])
          : null,
    }),
    Form: Object.assign(Wrap, { Item: Wrap }),
    Input,
    InputNumber: Input,
    Select: Input,
    Radio: { Group: Input },
    Space: Wrap,
    Spin: Wrap,
    Table: defineComponent({
      props: { dataSource: { type: Array, default: () => [] } },
      setup: (props) => () => h('div', JSON.stringify(props.dataSource)),
    }),
    Textarea: Input,
    Tag: Wrap,
  };
});
const result = { contractId: '', orderId: 'new-order', code: 'CG001' };
const cleanup: (() => void)[] = [];
beforeEach(() => {
  vi.clearAllMocks();
  mocks.create.mockResolvedValue(result);
  mocks.update.mockResolvedValue(result);
  mocks.order.mockResolvedValue({
    contractId: '',
    companyId: 1,
    details: { subject: '待完善采购', status: 'DRAFT' },
    order: {
      id: 'source-order',
      supplierId: 'supplier-1',
      lines: [
        {
          id: 'line-1',
          skuId: 'product-1',
          quantity: 10,
          unitPrice: 2,
          specificationSnapshot: { skuName: '瑜伽垫' },
        },
      ],
    },
  });
  mocks.contract.mockResolvedValue({
    id: 'contract-1',
    companyId: 1,
    businessType: 'FOREIGN',
    code: 'HT001',
    name: '  WB-20261124-01  ',
    items: [{ id: 'item-1', skuName: '瑜伽垫', quantity: 10 }],
    requests: [
      {
        id: 'request-1',
        name: '外贸瑜伽垫采购',
        items: [
          {
            id: 'request-line-1',
            contractItemId: 'item-1',
            quantity: 10,
            availableQuantity: '10',
          },
        ],
      },
    ],
  });
});
afterEach(() => cleanup.splice(0).forEach((dispose) => dispose()));
async function settle() {
  for (let i = 0; i < 12; i++) {
    await Promise.resolve();
    await nextTick();
  }
}
async function mount(props?: Record<string, unknown>, contractRoute = false) {
  const editorProps = props ?? {
    copyFrom: { contractId: '', orderId: 'source-order' },
  };
  const saved = vi.fn();
  const close = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    render: () =>
      h(PurchaseOrderEditor, {
        open: true,
        ...editorProps,
        onSaved: saved,
        onClose: close,
      }),
  });
  const page = { render: () => null };
  const routePath = '/fdmprocurement/platform-orders';
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: routePath, component: page },
      ...(contractRoute
        ? [{ path: '/neixiao/platform-contracts', component: page }]
        : []),
      { path: '/:pathMatch(.*)*', component: page },
    ],
  });
  await router.push(routePath);
  app.use(router);
  app.mount(host);
  cleanup.push(() => {
    app.unmount();
    host.remove();
  });
  await settle();
  return { host, saved, close, router };
}
function button(host: HTMLElement, text: string) {
  const result = [...host.querySelectorAll('button')].find(
    (item) => item.textContent?.trim() === text,
  );
  expect(result).toBeDefined();
  return result!;
}
async function fill(input: HTMLInputElement, value: string) {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await settle();
}

async function pressKey(host: HTMLElement, label: string, key: string) {
  const handle = host.querySelector(`[aria-label="${label}"]`);
  expect(handle).not.toBeNull();
  handle!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key }));
  await settle();
}

describe('采购开单先保存草稿', () => {
  it('按固定节点之间和末尾插入审批，并仅随当前采购草稿保存增量', async () => {
    mocks.approvalPreview.mockResolvedValueOnce({
      baselineToken: 'fixed-route',
      nodes: [
        {
          name: '部门复核',
          actionType: 'AND',
          users: [{ name: '负责人甲', userId: 1 }],
        },
        {
          name: '财务复核',
          actionType: 'OR',
          users: [{ name: '负责人乙', userId: 2 }],
        },
      ],
      maxAdditionalNodes: 2,
    });
    const { host } = await mount();
    button(host, '编辑审批流程').click();
    await settle();
    expect(mocks.approvalPreview).toHaveBeenCalledWith(
      expect.objectContaining({
        supplierId: 'supplier-1',
        lines: [expect.objectContaining({ quantity: '10' })],
      }),
      undefined,
    );

    const fixed = [...host.querySelectorAll('.flow-card')];
    expect(
      fixed.map((card) => card.querySelector('strong')?.textContent),
    ).toEqual(['部门复核', '财务复核']);
    expect(fixed.every((card) => !card.querySelector('input, button'))).toBe(
      true,
    );

    host
      .querySelector<HTMLButtonElement>(
        '[aria-label="在财务复核之后添加审批节点"]',
      )!
      .click();
    await settle();
    host
      .querySelector<HTMLButtonElement>(
        '[aria-label="在部门复核之后添加审批节点"]',
      )!
      .click();
    await settle();
    expect(button(host, '保存流程').disabled).toBe(true);
    const names = host.querySelectorAll<HTMLInputElement>(
      'input[id^="approval-name-"]',
    );
    const approvers = host.querySelectorAll<HTMLInputElement>(
      'input[id^="approval-users-"]',
    );
    await fill(names[0]!, ' 交叉核对 ');
    await fill(names[1]!, '归档复核');
    await fill(approvers[0]!, '3');
    await fill(approvers[1]!, '3');
    button(host, '保存流程').click();
    await settle();

    expect(host.textContent).toContain('本单新增 2 个节点');
    expect(mocks.create).not.toHaveBeenCalled();
    button(host, '保存草稿并完善资料').click();
    await settle();
    expect(mocks.create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        approvalCustomization: {
          baselineToken: 'fixed-route',
          additionalNodes: [
            {
              afterIndex: 1,
              name: '交叉核对',
              actionType: 'AND',
              userIds: [3],
            },
            {
              afterIndex: 2,
              name: '归档复核',
              actionType: 'AND',
              userIds: [3],
            },
          ],
        },
        submit: false,
      }),
    );
  });

  it.each(['无需审批', '预览失败'])(
    '%s时可清除已存新增节点并提交',
    async (reason) => {
      const order = await mocks.order();
      order.order.approvalCustomization = {
        baselineToken: 'old-route',
        additionalNodes: [
          { afterIndex: 1, name: '附加复核', actionType: 'OR', userIds: [3] },
        ],
      };
      if (reason === '无需审批')
        mocks.approvalPreview.mockResolvedValueOnce(null);
      else mocks.approvalPreview.mockRejectedValueOnce(new Error('预览失败'));
      const { host } = await mount({
        editOf: { contractId: '', orderId: 'source-order' },
      });
      expect(host.textContent).toContain('本单新增 1 个节点');
      button(host, '编辑审批流程').click();
      await settle();
      button(host, '清除本单新增节点').click();
      await settle();
      button(host, '提交审核').click();
      await settle();
      expect(mocks.update).toHaveBeenCalledExactlyOnceWith(
        '',
        'source-order',
        expect.objectContaining({
          approvalCustomization: { baselineToken: '', additionalNodes: [] },
        }),
        true,
      );
    },
  );

  it('按总价计价时独立保存实物数量和成交金额', async () => {
    const { host } = await mount();
    const input = (label: string) =>
      host.querySelector<HTMLInputElement>(`[aria-label="第1行${label}"]`)!;

    await fill(input('计价方式'), 'TOTAL');
    await fill(input('总价'), '1057.91');
    await fill(input('数量'), '30000');

    expect(input('总价').value).toBe('1057.91');
    expect(input('单价').value).toBe('0.035263666667');
    expect(input('单价').disabled).toBe(true);
    expect(host.querySelector('.formula')?.textContent).toContain('¥1057.91');

    button(host, '保存草稿并完善资料').click();
    await settle();
    expect(mocks.create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        lines: [
          expect.objectContaining({
            agreedAmount: '1057.91',
            pricingMode: 'TOTAL',
            quantity: '30000',
          }),
        ],
      }),
    );
  });

  it('实时汇总采购明细数量', async () => {
    const { host } = await mount();
    const summary = () =>
      host.querySelector('.formula > span')?.textContent?.trim();
    const quantityInput = (row: number) =>
      host.querySelector<HTMLInputElement>(`[aria-label="第${row}行数量"]`)!;

    expect(summary()).toBe('总数量 10');
    button(host, '添加一行').click();
    await settle();
    expect(summary()).toBe('总数量 10');

    await fill(quantityInput(1), '10.1');
    await fill(quantityInput(2), '0.2');
    expect(summary()).toBe('总数量 10.3');

    button(quantityInput(2).closest('tr')!, '删除').click();
    await settle();
    expect(summary()).toBe('总数量 10.1');

    await fill(quantityInput(1), '');
    expect(summary()).toBe('总数量 0');
  });

  it('quickly creates an auxiliary SKU, fills it into the locked contract and saves without a request source', async () => {
    mocks.auxiliary.mockResolvedValue({
      id: 'sku-label',
      code: 'LABEL-01',
      name: '条码标签',
      category: '包装辅料',
      specification: '40×25 mm',
      unit: '张',
    });
    const { host } = await mount({ contractId: 'contract-1' });
    expect(
      host.querySelector<HTMLInputElement>('#purchase-order-entry-contract')
        ?.disabled,
    ).toBe(true);
    await fill(
      host.querySelector<HTMLInputElement>('[data-supplier]')!,
      'supplier-1',
    );
    await fill(
      host.querySelector<HTMLInputElement>('[aria-label="第1行数量"]')!,
      '100',
    );

    button(host, '新建辅料').click();
    await settle();
    for (const [field, value] of Object.entries({
      code: 'LABEL-01',
      name: '条码标签',
      specification: '40×25 mm',
      unit: '张',
    })) {
      await fill(
        host.querySelector<HTMLInputElement>(`#purchase-auxiliary-${field}`)!,
        value,
      );
    }
    button(host, '保存并带入采购单').click();
    await settle();
    expect(mocks.auxiliary).toHaveBeenCalledExactlyOnceWith({
      categoryId: 'aux',
      code: 'LABEL-01',
      idempotencyKey: 'auxiliary-key',
      name: '条码标签',
      specification: '40×25 mm',
      unit: '张',
    });
    await fill(
      host.querySelector<HTMLInputElement>('[aria-label="第1行单价"]')!,
      '0.2',
    );
    button(host, '保存草稿并完善资料').click();
    await settle();
    expect(mocks.create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        contractId: 'contract-1',
        requestId: undefined,
        subject: undefined,
        submit: false,
        lines: [
          expect.objectContaining({
            productId: 'sku-label',
            contractItemId: undefined,
            requestItemId: undefined,
            quantity: '100',
            unitPrice: '0.2',
          }),
        ],
      }),
    );
  });

  it('编辑同一申请明细的多个任务来源时，各任务只加回本单自己的占用', async () => {
    mocks.contract.mockResolvedValue({
      id: 'contract-1',
      companyId: 1,
      code: 'HT001',
      items: [{ id: 'item-1', skuName: '瑜伽垫', quantity: 60 }],
      requests: [
        {
          id: 'request-1',
          items: [
            {
              id: 'ri',
              contractItemId: 'item-1',
              quantity: 60,
              availableQuantity: 40,
            },
          ],
        },
      ],
      assignments: ['a', 'b'].map((id) => ({
        id,
        requestId: 'request-1',
        requestItemId: 'ri',
        method: 'BUY',
        availableQuantity: 20,
      })),
    });
    mocks.order.mockResolvedValue({
      contractId: 'contract-1',
      companyId: 1,
      details: { status: 'DRAFT' },
      order: {
        id: 'source-order',
        requestId: 'request-1',
        supplierId: 'supplier-1',
        lines: ['a', 'b'].map((assignmentId) => ({
          id: assignmentId,
          requestItemId: 'ri',
          assignmentId,
          contractItemId: 'item-1',
          quantity: 10,
          unitPrice: 2,
          specificationSnapshot: { skuName: '瑜伽垫' },
        })),
      },
    });
    const { host } = await mount({
      editOf: { contractId: 'contract-1', orderId: 'source-order' },
    });
    expect(host.textContent).toContain('本次最多可转 30');
    await fill(
      host.querySelector<HTMLInputElement>('[aria-label="第1行数量"]')!,
      '30',
    );
    await fill(
      host.querySelector<HTMLInputElement>('[aria-label="第2行数量"]')!,
      '30',
    );
    button(host, '保存草稿').click();
    await settle();
    expect(mocks.update).toHaveBeenCalledWith(
      'contract-1',
      'source-order',
      expect.objectContaining({
        lines: [
          expect.objectContaining({
            requestItemId: 'ri',
            assignmentId: 'a',
            quantity: '30',
          }),
          expect.objectContaining({
            requestItemId: 'ri',
            assignmentId: 'b',
            quantity: '30',
          }),
        ],
      }),
      false,
    );
  });
  it('复制采购单只保存为草稿，留到资料完善后下单', async () => {
    const { host, saved } = await mount();
    expect(
      [...host.querySelectorAll('button')].some(
        (item) => item.textContent?.trim() === '提交审核',
      ),
    ).toBe(false);
    button(host, '保存草稿并完善资料').click();
    await settle();
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        submit: false,
        sourceOrderId: 'source-order',
        supplierId: 'supplier-1',
      }),
    );
    expect(saved).toHaveBeenCalledWith(result, 'draft');
  });
  it('编辑草稿时可以更换来源申请明细，按新明细额度保存', async () => {
    mocks.contract.mockResolvedValue({
      id: 'contract-1',
      companyId: 1,
      name: 'WB-20261124-01',
      items: [
        { id: 'item-1', skuName: '瑜伽垫' },
        { id: 'item-2', skuName: '外箱' },
      ],
      requests: [
        {
          id: 'request-1',
          items: [
            { id: 'ri-1', contractItemId: 'item-1', availableQuantity: 0 },
            { id: 'ri-2', contractItemId: 'item-2', availableQuantity: 6 },
          ],
        },
      ],
    });
    mocks.order.mockResolvedValue({
      contractId: 'contract-1',
      companyId: 1,
      details: { subject: '已经调整的采购主题', status: 'DRAFT' },
      order: {
        id: 'source-order',
        requestId: 'request-1',
        supplierId: 'supplier-1',
        lines: [
          {
            id: 'old-line',
            requestItemId: 'ri-1',
            assignmentId: 'old-task',
            contractItemId: 'item-1',
            quantity: 10,
            unitPrice: 2,
            specificationSnapshot: { skuName: '瑜伽垫' },
          },
        ],
      },
    });
    const { host } = await mount({
      editOf: { contractId: 'contract-1', orderId: 'source-order' },
    });
    expect(
      host.querySelector<HTMLInputElement>('.entry-head input')!.value,
    ).toBe('已经调整的采购主题');
    const product = host.querySelector<HTMLInputElement>(
      'tbody .product-pick input',
    )!;
    expect(product.disabled).toBe(false);
    await fill(product, 'request:ri-2');
    button(host, '保存草稿').click();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(host.textContent).toContain('本次最多可转 6');
    await fill(
      host.querySelector<HTMLInputElement>('[aria-label="第1行数量"]')!,
      '6',
    );
    button(host, '保存草稿').click();
    await settle();
    expect(mocks.update).toHaveBeenCalledWith(
      'contract-1',
      'source-order',
      expect.objectContaining({
        subject: '已经调整的采购主题',
        lines: [
          expect.objectContaining({
            contractItemId: 'item-2',
            requestItemId: 'ri-2',
            assignmentId: undefined,
            id: undefined,
            quantity: '6',
          }),
        ],
      }),
      false,
    );
  });

  it('外贸转单带出合同内部单号，采购员改写主题后保存草稿', async () => {
    const { host, saved } = await mount({
      contractId: 'contract-1',
      requestId: 'request-1',
    });
    const subject = host.querySelector<HTMLInputElement>('.entry-head input')!;
    expect(subject.value).toBe('WB-20261124-01');
    await fill(subject, 'WB-20261124-01 瑜伽垫采购');
    await fill(
      host.querySelector<HTMLInputElement>('[data-supplier]')!,
      'supplier-1',
    );
    await fill(
      host.querySelector<HTMLInputElement>('[aria-label="第1行单价"]')!,
      '2',
    );
    button(host, '保存草稿并完善资料').click();
    await settle();
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        submit: false,
        requestId: 'request-1',
        contractId: 'contract-1',
        subject: 'WB-20261124-01 瑜伽垫采购',
        lines: [
          expect.objectContaining({
            contractItemId: 'item-1',
            requestItemId: 'request-line-1',
            quantity: '10',
          }),
        ],
      }),
    );
    expect(saved).toHaveBeenCalledWith(result, 'draft');
  });
  it('内贸转单带出合同内部单号和预计采购价，新标签打开同一内贸合同', async () => {
    mocks.contract.mockResolvedValue({
      id: 'contract-1',
      companyId: 1,
      businessType: 'DOMESTIC',
      code: 'HT001',
      name: 'NX-20261124-02',
      items: [{ id: 'item-1', skuName: '瑜伽垫', unitPrice: '999' }],
      requests: [
        {
          id: 'request-1',
          name: '内贸瑜伽垫采购',
          items: [
            {
              id: 'ri-1',
              contractItemId: 'item-1',
              availableQuantity: 5,
              unitPrice: '12.345678',
            },
            {
              id: 'ri-2',
              contractItemId: 'item-1',
              availableQuantity: 2,
              unitPrice: 0,
            },
            { id: 'ri-3', contractItemId: 'item-1', availableQuantity: 1 },
          ],
        },
      ],
    });
    const { host, router } = await mount(
      { contractId: 'contract-1', requestId: 'request-1' },
      true,
    );
    const link = host.querySelector<HTMLAnchorElement>('a[target="_blank"]')!;
    expect(link.getAttribute('href')).toBe(
      '/neixiao/platform-contracts?contractId=contract-1',
    );
    expect(router.currentRoute.value.path).toBe(
      '/fdmprocurement/platform-orders',
    );
    expect(
      host.querySelector<HTMLInputElement>('.entry-head input')!.value,
    ).toBe('NX-20261124-02');
    const prices = [
      ...host.querySelectorAll<HTMLInputElement>('input[aria-label$="行单价"]'),
    ];
    expect(prices.map((input) => input.value)).toEqual(['12.345678', '0', '']);
    expect(host.textContent).toContain('1 行采购单价待核对填写');
    expect(
      host.querySelector<HTMLInputElement>('[aria-label="第1行总价"]')!.value,
    ).toBe('61.73');
    await fill(
      host.querySelector<HTMLInputElement>('[data-supplier]')!,
      'supplier-1',
    );
    await fill(prices[2]!, '3');
    expect(host.textContent).not.toContain('采购单价待核对填写');
    button(host, '保存草稿并完善资料').click();
    await settle();
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: 'NX-20261124-02',
        lines: ['12.345678', '0', '3'].map((unitPrice) =>
          expect.objectContaining({ unitPrice }),
        ),
      }),
    );
  });
  it('没有合同菜单时可就地核对合同，关闭核对窗口保留表单输入', async () => {
    const { host } = await mount({
      contractId: 'contract-1',
      requestId: 'request-1',
    });
    const subject = host.querySelector<HTMLInputElement>('.entry-head input')!;
    await fill(subject, '核对前填写的采购主题');
    button(host, '查看合同订单').click();
    await settle();
    expect(host.textContent).toContain('"skuName":"瑜伽垫"');
    const cancels = host.querySelectorAll<HTMLButtonElement>(
      '[data-modal-cancel]',
    );
    expect(cancels).toHaveLength(2);
    cancels[1]!.click();
    await settle();
    expect(subject.value).toBe('核对前填写的采购主题');
    expect(host.querySelectorAll('[data-modal-cancel]')).toHaveLength(1);
  });
  it('只带出可转明细，数量按草稿占用后的余额，超量时不能保存', async () => {
    mocks.contract.mockResolvedValue({
      id: 'contract-1',
      companyId: 1,
      code: 'HT001',
      items: [{ id: 'item-1', skuName: '瑜伽垫', quantity: 100 }],
      requests: [
        {
          id: 'request-1',
          items: [
            {
              id: 'done',
              contractItemId: 'item-1',
              quantity: 100,
              orderedQuantity: 100,
              availableQuantity: 0,
            },
            {
              id: 'partial',
              contractItemId: 'item-1',
              quantity: 100,
              draftReservedQuantity: 40,
              availableQuantity: 60,
            },
          ],
        },
      ],
    });
    const { host } = await mount({
      contractId: 'contract-1',
      requestId: 'request-1',
    });
    expect(host.querySelectorAll('tbody tr')).toHaveLength(1);
    const quantity = host.querySelector<HTMLInputElement>(
      '[aria-label="第1行数量"]',
    )!;
    expect(quantity.value).toBe('60');
    expect(host.textContent).toContain('本次最多可转 60');
    await fill(
      host.querySelector<HTMLInputElement>('[data-supplier]')!,
      'supplier-1',
    );
    await fill(
      host.querySelector<HTMLInputElement>('[aria-label="第1行单价"]')!,
      '2',
    );
    await fill(quantity, '61');
    button(host, '保存草稿并完善资料').click();
    await settle();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(host.textContent).toContain('本次最多可转 60');
    await fill(quantity, '60');
    button(host, '保存草稿并完善资料').click();
    await settle();
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: 'request-1',
        lines: [
          expect.objectContaining({ requestItemId: 'partial', quantity: '60' }),
        ],
      }),
    );
  });
  it('保存期间阻止重复操作和关闭，失败后保留输入及幂等键供重试', async () => {
    let reject!: (error: Error) => void;
    mocks.create.mockImplementationOnce(
      () =>
        new Promise((_, fail) => {
          reject = fail;
        }),
    );
    const { host, saved, close } = await mount();
    const save = button(host, '保存草稿并完善资料');
    save.click();
    save.click();
    await settle();
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(button(host, '取消').disabled).toBe(true);
    expect(host.querySelector('section')?.dataset.closable).toBe('false');
    host.querySelector<HTMLButtonElement>('[data-modal-cancel]')!.click();
    await settle();
    expect(close).not.toHaveBeenCalled();
    reject(new Error('保存失败，请重试'));
    await settle();
    expect(saved).not.toHaveBeenCalled();
    expect(host.textContent).toContain('保存失败，请重试');
    expect(
      host.querySelector<HTMLInputElement>('input[maxlength="200"]')?.value,
    ).toBe('待完善采购');
    save.click();
    await settle();
    expect(mocks.create).toHaveBeenCalledTimes(2);
    expect(mocks.create.mock.calls[1]![0]).toEqual(
      mocks.create.mock.calls[0]![0],
    );
    expect(saved).toHaveBeenCalledWith(result, 'draft');
  });
  it.each([
    [false, '保存草稿', 'draft'],
    [true, '提交审核', 'submitted'],
  ] as const)(
    '编辑草稿更换所属公司，submit=%s 使用明确操作',
    async (submit, label, mode) => {
      const { host, saved } = await mount({
        editOf: { contractId: '', orderId: 'source-order' },
      });
      const company = host.querySelector<HTMLInputElement>(
        '#purchase-order-entry-company',
      )!;
      expect(company.disabled).toBe(false);
      expect(company.value).toBe('1');
      await fill(company, '2');
      button(host, label).click();
      await settle();
      expect(mocks.create).not.toHaveBeenCalled();
      expect(mocks.update).toHaveBeenCalledWith(
        '',
        'source-order',
        expect.objectContaining({
          companyId: 2,
          purchaseDate: expect.any(String),
          deliveryDate: null,
          lines: [expect.objectContaining({ arrivalDate: undefined })],
        }),
        submit,
      );
      expect(mocks.update.mock.calls[0]![2]).not.toHaveProperty('documentDate');
      expect(saved).toHaveBeenCalledWith(result, mode);
    },
  );
  it('清空采购日期后无法保存草稿或提交，补齐日期后可提交', async () => {
    const { host } = await mount({
      editOf: { contractId: '', orderId: 'source-order' },
    });
    const requiredDates = host.querySelectorAll<HTMLInputElement>(
      'input[type="date"][aria-required="true"]',
    );
    expect(requiredDates).toHaveLength(1);
    const [purchaseDate] = requiredDates;
    await fill(purchaseDate!, '');
    button(host, '保存草稿').click();
    await settle();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(host.textContent).toContain('请填写有效的采购日期');

    button(host, '提交审核').click();
    await settle();
    expect(mocks.update).not.toHaveBeenCalled();

    await fill(purchaseDate!, '2026-11-15');
    button(host, '提交审核').click();
    await settle();
    expect(mocks.update).toHaveBeenCalledWith(
      '',
      'source-order',
      expect.objectContaining({
        purchaseDate: '2026-11-15',
        deliveryDate: null,
      }),
      true,
    );
  });
});

describe('采购单产品明细排列', () => {
  it('调整产品列的位置和单价列的宽度后，表头与输入列对齐且重新打开时保留设置', async () => {
    localStorage.clear();
    cleanup.push(() => localStorage.clear());
    const columnOrder = (host: HTMLElement, selector: string) =>
      [...host.querySelectorAll<HTMLElement>(selector)].map(
        (element) => element.dataset.column,
      );
    const priceWidth = (host: HTMLElement) =>
      Number.parseFloat(
        host.querySelector<HTMLTableColElement>('col[data-column="unitPrice"]')!
          .style.width,
      );

    const { host } = await mount();
    const original = columnOrder(host, 'thead th[data-column]');
    const productIndex = original.indexOf('product');
    expect(productIndex).toBeGreaterThanOrEqual(0);
    expect(original[productIndex + 1]).toBe('supplier');
    const originalWidth = priceWidth(host);

    const updated = [...original];
    updated.splice(productIndex, 2, 'supplier', 'product');
    const productHandle = host.querySelector('[aria-label="移动产品列"]')!;
    const supplierHeader = host.querySelector('th[data-column="supplier"]')!;
    productHandle.dispatchEvent(new DragEvent('dragstart', { bubbles: true }));
    const dragOver = new DragEvent('dragover', {
      bubbles: true,
      cancelable: true,
    });
    supplierHeader.dispatchEvent(dragOver);
    expect(dragOver.defaultPrevented).toBe(true);
    supplierHeader.dispatchEvent(new DragEvent('drop', { bubbles: true }));
    await settle();
    expect(columnOrder(host, 'thead th[data-column]')).toEqual(updated);

    await pressKey(host, '移动产品列', 'ArrowLeft');
    expect(columnOrder(host, 'thead th[data-column]')).toEqual(original);
    await pressKey(host, '移动产品列', 'ArrowRight');
    expect(columnOrder(host, 'thead th[data-column]')).toEqual(updated);
    expect(columnOrder(host, 'tbody tr:first-child td[data-column]')).toEqual(
      updated,
    );
    expect(columnOrder(host, 'col[data-column]')).toEqual(updated);
    const resizeHandle = host.querySelector('[aria-label="调整单价列宽"]')!;
    for (const [event, clientX] of [
      ['pointerdown', 100],
      ['pointermove', 124],
      ['pointerup', 124],
    ] as const) {
      resizeHandle.dispatchEvent(
        new PointerEvent(event, { bubbles: true, clientX, pointerId: 1 }),
      );
    }
    await settle();
    expect(priceWidth(host)).toBe(originalWidth + 24);
    await pressKey(host, '调整单价列宽', 'ArrowRight');
    expect(priceWidth(host)).toBe(originalWidth + 40);

    const reopened = await mount();
    expect(columnOrder(reopened.host, 'thead th[data-column]')).toEqual(
      updated,
    );
    expect(priceWidth(reopened.host)).toBe(originalWidth + 40);
  });

  it('把同色号的明细排到一起，手动调整行序后按实际顺序保存草稿', async () => {
    const products = [
      { id: 'blue-1', colorCode: 'BL01', name: '蓝色内箱', quantity: 10 },
      { id: 'red-1', colorCode: 'RD02', name: '红色包装', quantity: 20 },
      { id: 'blue-2', colorCode: 'BL01', name: '蓝色外箱', quantity: 30 },
    ];
    mocks.order.mockResolvedValue({
      contractId: '',
      companyId: 1,
      details: {
        status: 'DRAFT',
        lineNotes: Object.fromEntries(
          products.map(({ id, name }) => [id, { remark: `${name}备注` }]),
        ),
      },
      order: {
        id: 'source-order',
        supplierId: 'supplier-1',
        lines: products.map(({ id, colorCode, name, quantity }) => ({
          id,
          skuId: `sku-${id}`,
          quantity,
          unitPrice: 2,
          specificationSnapshot: {
            colorCode,
            colorMode: 'SINGLE',
            skuName: name,
          },
        })),
      },
    });
    const { host } = await mount({
      editOf: { contractId: '', orderId: 'source-order' },
    });
    const quantityInputs = () => [
      ...host.querySelectorAll<HTMLInputElement>('input[aria-label$="行数量"]'),
    ];
    const quantities = () => quantityInputs().map(({ value }) => value);
    await fill(quantityInputs()[2]!, '35');

    expect(quantities()).toEqual(['10', '20', '35']);
    button(host, '按色号排列').click();
    await settle();
    expect(quantities()).toEqual(['10', '35', '20']);
    await pressKey(host, '移动第2行', 'ArrowUp');
    expect(quantities()).toEqual(['35', '10', '20']);

    button(host, '保存草稿').click();
    await settle();
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith(
      '',
      'source-order',
      expect.objectContaining({
        lines: [
          {
            id: 'blue-2',
            productId: 'sku-blue-2',
            quantity: '35',
            remark: '蓝色外箱备注',
          },
          {
            id: 'blue-1',
            productId: 'sku-blue-1',
            quantity: '10',
            remark: '蓝色内箱备注',
          },
          {
            id: 'red-1',
            productId: 'sku-red-1',
            quantity: '20',
            remark: '红色包装备注',
          },
        ].map((line) => expect.objectContaining(line)),
      }),
      false,
    );
  });
});
