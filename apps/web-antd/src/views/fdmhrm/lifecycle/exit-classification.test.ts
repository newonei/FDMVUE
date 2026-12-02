import { createApp, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import ExitClassification from './ExitClassification.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const s = loaded.testComponents();
  const { defineComponent, h } = await import('vue');
  return {
    ...s,
    Select: defineComponent({
      props: ['value', 'options'],
      emits: ['update:value'],
      setup:
        (p, { emit }) =>
        () =>
          h(
            'select',
            {
              value: p.value,
              onChange: (e: Event) =>
                emit('update:value', (e.target as HTMLSelectElement).value),
            },
            p.options.map((o: { label: string; value: string }) =>
              h('option', { value: o.value }, o.label),
            ),
          ),
    }),
  };
});
let dispose: () => void;
const existing = {
  revision: 1,
  category: 'UNKNOWN',
  sourceRef: '登记表 E1',
  correctionReason: '',
  actorId: 7,
  createdAt: '2025-03-01',
};
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount(canManage: boolean) {
  const el = document.createElement('div');
  const app = createApp(ExitClassification, { caseId: 11, canManage });
  app.mount(el);
  dispose = () => app.unmount();
  await tick();
  return {
    el,
    click: async (label: string) => {
      const b = [...el.querySelectorAll('button')].find(
        (x) => x.textContent === label,
      )!;
      b.click();
      await tick();
    },
    set: async (label: string, value: string) => {
      const x = el.querySelector<HTMLInputElement | HTMLSelectElement>(
        `[data-field="${label}"] input,[data-field="${label}"] select`,
      )!;
      x.value = value;
      x.dispatchEvent(new Event(x.tagName === 'SELECT' ? 'change' : 'input'));
      await tick();
    },
  };
}
beforeEach(() => {
  api.get.mockReset().mockResolvedValue([existing]);
  api.post.mockReset();
});
afterEach(() => dispose());
it('有查询权可回看版本与来源，只有经办人看到更正表单', async () => {
  const { el } = await mount(false);
  expect(el.textContent).toContain('原因未知');
  expect(el.textContent).toContain('登记表 E1');
  expect(el.querySelector('select')).toBeNull();
  expect(api.post).not.toHaveBeenCalled();
});
it('更正必须提供依据和说明，网络重试复用同一版本与请求号', async () => {
  const { el, click, set } = await mount(true);
  await set('离职类型', 'CONTRACT_END');
  await set('原始依据', '合同档案 B');
  await click('保存更正版本');
  expect(api.post).not.toHaveBeenCalled();
  expect(el.textContent).toContain('更正记录须说明原因');
  await set('更正说明', '查到到期材料');
  api.post
    .mockRejectedValueOnce(new Error('临时中断'))
    .mockResolvedValueOnce(2);
  await click('保存更正版本');
  await click('保存更正版本');
  expect(api.post.mock.calls[0]).toEqual(api.post.mock.calls[1]);
  expect(api.post).toHaveBeenCalledWith(
    '/fdmhrm/lifecycle/exit-classification',
    {
      caseId: 11,
      expectedRevision: 1,
      category: 'CONTRACT_END',
      sourceRef: '合同档案 B',
      correctionReason: '查到到期材料',
      requestId: expect.any(String),
    },
  );
});
