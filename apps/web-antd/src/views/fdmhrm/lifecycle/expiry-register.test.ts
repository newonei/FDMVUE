import { createApp, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import ExpiryRegister from './ExpiryRegister.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const stubs = loaded.testComponents();
  const { defineComponent, h } = await import('vue');
  return {
    ...stubs,
    Pagination: stubs.Space,
    Select: defineComponent({
      props: ['value', 'options', 'disabled'],
      emits: ['update:value'],
      setup:
        (p, { emit }) =>
        () =>
          h(
            'select',
            {
              value: p.value,
              disabled: p.disabled,
              onChange: (e: Event) => {
                const v = (e.target as HTMLSelectElement).value;
                emit(
                  'update:value',
                  p.options.find(
                    (o: { value: unknown }) => String(o.value) === v,
                  )?.value,
                );
              },
            },
            p.options?.map((o: { label: string; value: unknown }) =>
              h('option', { value: o.value }, o.label),
            ),
          ),
    }),
  };
});
const item = {
  id: 4,
  kind: 'CONTRACT',
  employeeId: 9,
  employeeNo: 'E9',
  employeeName: '陈文',
  companyId: 1,
  deptId: 2,
  title: '固定期限',
  referenceNo: 'HT-OLD',
  sourceRef: '档案01',
  initialDue: '2025-09-30',
  dueDate: '2025-09-30',
  ownerId: 70,
  ownerName: '经办',
  status: 'IN_PROGRESS',
  revision: 1,
};
let dispose: () => void;
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount(canManage: boolean) {
  const el = document.createElement('div');
  const app = createApp(ExpiryRegister, { canManage, refreshKey: 0 });
  app.mount(el);
  dispose = () => app.unmount();
  await tick();
  return {
    el,
    click: async (label: string) => {
      const b = [...el.querySelectorAll('button')].find(
        (x) => x.textContent?.trim() === label,
      )!;
      b.click();
      await tick();
    },
    set: async (label: string, value: string, index = 0) => {
      const x = el.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
        `[data-field="${label}"] input,[data-field="${label}"] select`,
      )[index]!;
      x.value = value;
      x.dispatchEvent(new Event(x.tagName === 'SELECT' ? 'change' : 'input'));
      await tick();
    },
  };
}
beforeEach(() => {
  api.get
    .mockReset()
    .mockImplementation((url: string) =>
      url.endsWith('/page')
        ? Promise.resolve({ list: [item], total: 1 })
        : Promise.resolve({ item, history: [] }),
    );
  api.post.mockReset();
});
afterEach(() => dispose());
it('默认显示未来30日及全部逾期的未办结档案，只读经办可核对历史', async () => {
  const { el, click } = await mount(false);
  expect(api.get.mock.calls[0]![1].params).toMatchObject({
    status: 'PENDING',
    from: undefined,
    to: expect.any(String),
  });
  expect(el.textContent).toContain('已逾期');
  expect(el.textContent).not.toContain('登记证照或缺件');
  await click('查看办理');
  expect(api.get).toHaveBeenCalledWith('/fdmhrm/lifecycle/documents/get', {
    params: { kind: 'CONTRACT', id: 4 },
  });
  expect(el.textContent).toContain('HT-OLD');
  expect(el.textContent).not.toContain('保存办理记录');
});
it('续签使用原合同和员工，保留版本责任人并可原请求重试', async () => {
  const { click, set, el } = await mount(true);
  await click('查看办理');
  await set('操作', 'RENEW');
  await set('新合同编号与类型', 'HT-NEW');
  await set('新合同起止日期', '2025-10-01');
  await set('办理记录', '已核对续签原件');
  api.post
    .mockRejectedValueOnce(new Error('临时中断'))
    .mockResolvedValueOnce(2);
  await click('保存办理记录');
  expect(el.textContent).toContain('临时中断');
  await click('保存办理记录');
  expect(api.post.mock.calls[0]).toEqual(api.post.mock.calls[1]);
  expect(api.post.mock.calls[1]![1]).toMatchObject({
    kind: 'CONTRACT',
    id: 4,
    expectedRevision: 1,
    ownerId: 70,
    action: 'RENEW',
    renewal: {
      employeeId: 9,
      contractNo: 'HT-NEW',
      type: '固定期限',
      startDate: '2025-10-01',
    },
  });
});
