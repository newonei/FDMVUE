import { createApp } from 'vue';

import { expect, it, vi } from 'vitest';

import MyProfile from './MyProfile.vue';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('ant-design-vue', async () => {
  const { defineComponent, h } = await import('vue');
  const box = defineComponent({
    setup(_, { slots, attrs }) {
      return () =>
        h('div', [
          String(attrs.title ?? ''),
          String(attrs.message ?? ''),
          slots.default?.(),
          slots.action?.(),
        ]);
    },
  });
  return {
    Card: box,
    Alert: box,
    Button: 'button',
    Table: Object.assign({}, box, { Column: box }),
    Spin: box,
  };
});

it('岗位画像加载失败可重试，个人定级展示主岗、批准记录与生效日期', async () => {
  api.get
    .mockRejectedValueOnce(new Error('绩效结果读取失败'))
    .mockResolvedValueOnce({
      currentGrade: {
        status: 'GRADED',
        postName: '运营',
        asOf: '2026-12-02',
        decision: {
          eventId: 21,
          code: 'OPS2',
          label: '运营二级',
          effectiveDate: '2026-11-01',
        },
      },
      workingTime: [],
      performance: [],
      learning: [],
    });
  const root = document.createElement('div');
  const app = createApp(MyProfile);
  app.mount(root);
  try {
    await vi.waitFor(() => expect(root.textContent).toContain('加载失败'));
    expect(root.textContent).not.toContain('尚无');
    root.querySelector('button')!.click();
    await vi.waitFor(() => expect(root.textContent).toContain('运营二级'));
    for (const label of [
      '我的正式职级',
      'OPS2',
      '2026-11-01',
      '#21',
      '绩效等级',
    ]) {
      expect(root.textContent).toContain(label);
    }
    expect(api.get).toHaveBeenCalledWith('/fdmhrm/workbench/profile');
  } finally {
    app.unmount();
  }
});
