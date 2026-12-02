import { createApp, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import DirectTeamInbox from './DirectTeamInbox.vue';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('ant-design-vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    Alert: defineComponent({
      props: ['message'],
      setup(p) {
        return () => h('p', p.message);
      },
    }),
    Empty: defineComponent({
      props: ['description'],
      setup(p) {
        return () => h('p', p.description);
      },
    }),
    Button: defineComponent({
      setup(_, { slots }) {
        return () => h('button', {}, slots.default?.());
      },
    }),
    Space: defineComponent({
      setup(_, { slots }) {
        return () => h('div', {}, slots.default?.());
      },
    }),
    Pagination: defineComponent({
      setup() {
        return () => h('div');
      },
    }),
    Select: defineComponent({
      props: ['value', 'options'],
      emits: ['update:value', 'change'],
      setup(p, { emit }) {
        return () =>
          h(
            'select',
            {
              value: p.value,
              onChange: (event: Event) => {
                const value = (event.target as HTMLSelectElement).value;
                emit('update:value', value);
                emit('change');
              },
            },
            p.options.map((o: { label: string; value: string }) =>
              h('option', { value: o.value }, o.label),
            ),
          );
      },
    }),
    Textarea: defineComponent({
      props: ['value'],
      emits: ['update:value'],
      setup(p, { emit }) {
        return () =>
          h('textarea', {
            value: p.value,
            onInput: (event: Event) =>
              emit('update:value', (event.target as HTMLTextAreaElement).value),
          });
      },
    }),
    Modal: defineComponent({
      props: ['open', 'title', 'okButtonProps'],
      emits: ['ok', 'cancel'],
      setup(p, { slots, emit }) {
        return () =>
          p.open
            ? h('section', [
                h('h3', p.title),
                slots.default?.(),
                h(
                  'button',
                  {
                    disabled: p.okButtonProps.disabled,
                    onClick: () => emit('ok'),
                  },
                  '确认办理',
                ),
                h('button', { onClick: () => emit('cancel') }, '关闭'),
              ])
            : null;
      },
    }),
  };
});
const item = {
  id: 7,
  employeeName: '试点员工',
  deptName: '运营部',
  postName: '运营',
  category: 'OVERTIME',
  dateFrom: '2026-11-01',
  dateTo: '2026-11-01',
  minutes: 90,
  detail: '盘点',
  status: 'PENDING',
  reviewKey: 'a'.repeat(64),
};
const response = { list: [item], total: 1 };
let unmount: () => void;
async function tick() {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}
async function mount() {
  const root = document.createElement('div');
  const app = createApp(DirectTeamInbox);
  app.mount(root);
  unmount = () => app.unmount();
  await tick();
  return root;
}
const button = (root: HTMLElement, text: string) =>
  [...root.querySelectorAll('button')].find((el) => el.textContent === text)!;
beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
});
afterEach(() => unmount());
it('主管看清员工、任职、时长后才能提交当前审批凭据，经办改用主管专属接口', async () => {
  api.get
    .mockResolvedValueOnce(response)
    .mockResolvedValue({ list: [], total: 0 });
  api.post.mockResolvedValue(true);
  const root = await mount();
  expect(api.get).toHaveBeenCalledWith('/fdmhrm/workbench/team-inbox', {
    params: { pageNo: 1, pageSize: 15, status: 'PENDING' },
  });
  expect(root.textContent).toContain('试点员工');
  expect(root.textContent).toContain('90 分钟');
  button(root, '批准').click();
  await tick();
  expect(button(root, '确认办理').disabled).toBe(true);
  const el = root.querySelector('textarea')!;
  el.value = ' 已与本人核对 ';
  el.dispatchEvent(new Event('input'));
  await tick();
  button(root, '确认办理').click();
  await tick();
  expect(api.post).toHaveBeenCalledWith('/fdmhrm/workbench/team-decision', {
    id: 7,
    reviewKey: item.reviewKey,
    approve: true,
    resolution: '已与本人核对',
  });
  expect(root.textContent).toContain('没有直属员工');
});
it('关系变更后展示重核提示，重新筛选后本人已退回记录不提供重复审批操作', async () => {
  api.get.mockResolvedValueOnce(response).mockResolvedValueOnce({
    list: [
      {
        ...item,
        status: 'DECLINED',
        resolution: '需补班表',
        reviewKey: null,
      },
    ],
    total: 1,
  });
  api.post.mockRejectedValue(new Error('申请或主管关系版本已变化'));
  const root = await mount();
  button(root, '退回').click();
  await tick();
  const el = root.querySelector('textarea')!;
  el.value = '需补班表';
  el.dispatchEvent(new Event('input'));
  await tick();
  button(root, '确认办理').click();
  await tick();
  expect(root.textContent).toContain('主管关系版本已变化');
  button(root, '关闭').click();
  await tick();
  const status = root.querySelector('select')!;
  status.value = 'DECLINED';
  status.dispatchEvent(new Event('change'));
  await tick();
  expect(api.get).toHaveBeenLastCalledWith('/fdmhrm/workbench/team-inbox', {
    params: { pageNo: 1, pageSize: 15, status: 'DECLINED' },
  });
  expect(root.textContent).toContain('需补班表');
  expect(button(root, '批准')).toBeUndefined();
  expect(button(root, '退回')).toBeUndefined();
});
