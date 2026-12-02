import { createApp, nextTick } from 'vue';

import { expect, it, vi } from 'vitest';

import Care from './index.vue';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  warning: vi.fn(),
}));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: (c: string[]) => c[0] === 'fdmhrm:care:self',
  }),
}));
vi.mock('@vben/common-ui', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    Page: defineComponent(
      (_, { slots }) =>
        () =>
          h('main', slots.default?.()),
    ),
  };
});
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const shared = loaded.testComponents();
  return {
    ...shared,
    Popconfirm: shared.Space,
    message: { ...shared.message, warning: api.warning },
  };
});

it('本人明确选择并确认接收人后才发送意向，打开的记录仅来自本人接口', async () => {
  const row = {
    id: 1,
    status: 'OPEN',
    employeeName: '员工甲',
    recipientName: '经办甲',
    intent: '想了解轮岗',
  };
  api.get.mockImplementation(async (url: string) => {
    if (url.endsWith('/self/page')) return { list: [], total: 0 };
    if (url.endsWith('/self/recipients')) return [{ id: 5, name: '经办甲' }];
    if (url.endsWith('/self/detail')) return row;
    throw new Error(url);
  });
  api.post.mockResolvedValue(1);
  const app = createApp(Care);
  const root = document.createElement('div');
  const tick = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
  };
  const button = (label: string) =>
    [...root.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === label,
    )!;
  try {
    app.mount(root);
    await tick();
    button('自愿发起沟通').click();
    await tick();
    const dialog = root.querySelector('[role=dialog]')!;
    const [query, text] = dialog.querySelectorAll<HTMLInputElement>(
      'input:not([type=checkbox])',
    );
    query!.value = '经办甲';
    query!.dispatchEvent(new Event('input'));
    await nextTick();
    button('查找').click();
    await tick();
    const choice = dialog.querySelector('select')!;
    choice.value = '5';
    choice.dispatchEvent(new Event('change'));
    text!.value = '想了解轮岗';
    text!.dispatchEvent(new Event('input'));
    await nextTick();
    button('确认保存').click();
    await tick();
    expect(api.post).not.toHaveBeenCalled();
    const checkbox = dialog.querySelector<HTMLInputElement>(
      'input[type=checkbox]',
    )!;
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change'));
    await nextTick();
    button('确认保存').click();
    await tick();
    expect(api.post).toHaveBeenCalledWith(
      '/fdmhrm/care/self/open',
      expect.objectContaining({
        recipientId: 5,
        intent: '想了解轮岗',
        consent: true,
      }),
    );
    expect(api.get).toHaveBeenCalledWith('/fdmhrm/care/self/detail', {
      params: { id: 1 },
    });
    expect(root.textContent).not.toContain('登记行动与复访');
  } finally {
    app.unmount();
  }
});
