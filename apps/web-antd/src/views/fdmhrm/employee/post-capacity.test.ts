import { createApp, defineComponent, h, nextTick, reactive } from 'vue';

import { expect, it, vi } from 'vitest';

import PostCapacity from './PostCapacity.vue';

const get = vi.hoisted(() => vi.fn());
vi.mock('#/api/fdmhrm/post-plan', () => ({ getPostCapacity: get }));
vi.mock('ant-design-vue', async () => {
  const { defineComponent, h } = await import('vue');
  const Box = defineComponent({
    props: ['label', 'title'],
    setup:
      (props, { slots }) =>
      () =>
        h('div', [props.label, props.title, slots.default?.()]),
  });
  return { Alert: Box, Button: Box, Descriptions: Box, DescriptionsItem: Box };
});

it('切换部门时清除旧编制，区分尚未核准与零编制', async () => {
  let previous!: (result: unknown) => void;
  get.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        previous = resolve;
      }),
  );
  get.mockResolvedValueOnce({
    plan: null,
    primaryCount: 0,
    secondaryCount: 1,
    balance: null,
  });
  get.mockResolvedValueOnce({
    plan: {
      positions: 0,
      grade: 'P2',
      duties: '复核',
      qualifications: '掌握对账',
    },
    primaryCount: 1,
    secondaryCount: 0,
    balance: -1,
  });
  const filter = reactive({
    companyId: 1,
    deptId: 3,
    postId: 8,
    asOf: '2026-12-02',
  });
  const node = document.createElement('div');
  const app = createApp(
    defineComponent({ setup: () => () => h(PostCapacity, filter) }),
  );
  app.mount(node);
  try {
    filter.deptId = 9;
    await nextTick();
    await vi.waitFor(() => expect(node.textContent).toContain('尚未核准'));
    previous({
      plan: { positions: 99, grade: '旧部门' },
      primaryCount: 50,
      secondaryCount: 3,
      balance: 49,
    });
    await nextTick();
    await nextTick();
    expect(node.textContent).not.toContain('旧部门');
    filter.asOf = '2026-12-03';
    await nextTick();
    await vi.waitFor(() => expect(node.textContent).toContain('余额-1'));
    expect(node.textContent).not.toContain('尚未核准');
  } finally {
    app.unmount();
  }
});
