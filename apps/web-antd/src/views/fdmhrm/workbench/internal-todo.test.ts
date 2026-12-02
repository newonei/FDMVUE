import { createApp, defineComponent, h, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import InternalTodo from './InternalTodo.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const s = loaded.testComponents();
  const box = defineComponent(
    (_, { slots }) =>
      () =>
        h('div', slots.default?.()),
  );
  return {
    ...s,
    Modal: box,
    Select: defineComponent({
      props: ['value', 'options'],
      emits: ['update:value'],
      setup:
        (p, { emit }) =>
        () =>
          h(
            'select',
            {
              onChange: (e: Event) =>
                emit(
                  'update:value',
                  Number((e.target as HTMLSelectElement).value),
                ),
            },
            p.options.map((o: { label: string; value: number }) =>
              h('option', { value: o.value }, o.label),
            ),
          ),
    }),
  };
});
let unmount: () => void;
const ready = {
  enabled: true,
  open: true,
  status: 'NONE',
  handlers: [{ id: 7, name: '经办员' }],
};
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount() {
  const el = document.createElement('div');
  const app = createApp(InternalTodo, { kind: 'CASE', id: 15 });
  app.mount(el);
  unmount = () => app.unmount();
  await tick();
  return el;
}
beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
});
afterEach(() => unmount());
it('只有经办人选择后才提交，重试复用事项和已绑定的受理人', async () => {
  api.get.mockResolvedValue(ready);
  api.post
    .mockResolvedValueOnce({ ...ready, status: 'FAILED', executorId: 7 })
    .mockResolvedValueOnce({ ...ready, status: 'OPEN', executorId: 7 });
  const el = await mount();
  const select = el.querySelector('select')!;
  expect(api.post).not.toHaveBeenCalled();
  expect(el.querySelector('button')?.disabled).toBe(true);
  select.value = '7';
  select.dispatchEvent(new Event('change'));
  await tick();
  el.querySelector('button')!.click();
  await tick();
  expect(api.post).toHaveBeenCalledWith(
    '/fdmhrm/internal-todo/CASE/15',
    undefined,
    { params: { executor: 7 } },
  );
  expect(el.textContent).toContain('重试同步');
  el.querySelector('button')!.click();
  await tick();
  expect(el.textContent).toContain('已生成');
  expect(api.post.mock.calls[1]).toEqual([
    '/fdmhrm/internal-todo/CASE/15',
    undefined,
    { params: { executor: undefined } },
  ]);
});
it('办结仅手动同步一次，企业关闭时无同步入口', async () => {
  api.get.mockResolvedValue({ ...ready, enabled: false });
  let el = await mount();
  expect(el.querySelector('button')).toBeNull();
  unmount();
  api.get.mockResolvedValue({
    ...ready,
    open: false,
    status: 'OPEN',
    executorId: 7,
  });
  api.post.mockResolvedValue({
    ...ready,
    open: false,
    status: 'DONE',
    executorId: 7,
  });
  el = await mount();
  expect(el.textContent).toContain('同步为已完成');
  el.querySelector('button')!.click();
  await tick();
  expect(el.textContent).toContain('已完成');
  expect(el.querySelector('button')).toBeNull();
});
