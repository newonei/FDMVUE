import { createApp, defineComponent, h, nextTick } from 'vue';

import { afterEach, expect, it, vi } from 'vitest';

import OpportunityCapacity from './OpportunityCapacity.vue';
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  return {
    ...loaded.testComponents(),
    InputNumber: defineComponent({
      props: ['value'],
      emits: ['update:value'],
      setup:
        (p, { emit }) =>
        () =>
          h('input', {
            type: 'number',
            value: p.value,
            onInput: (e: Event) =>
              emit(
                'update:value',
                Number((e.target as HTMLInputElement).value),
              ),
          }),
    }),
  };
});
let finish = () => {};
afterEach(() => finish());
async function flush() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
it('先载入原机会容量与版本，保存核对名额、每周分钟和能力标签', async () => {
  http.get.mockResolvedValue({
    capacity: 3,
    weeklyMinutes: 70,
    revision: 4,
    skill: '周报',
  });
  http.post.mockResolvedValue(true);
  const close = vi.fn();
  const el = document.createElement('div');
  const app = createApp(OpportunityCapacity, { id: 8, onClose: close });
  app.mount(el);
  finish = () => app.unmount();
  await flush();
  const inputs = el.querySelectorAll('input');
  expect(inputs[2]?.value).toBe('周报');
  inputs[0]!.value = '5';
  inputs[0]!.dispatchEvent(new Event('input'));
  await flush();
  el.querySelector('button')!.click();
  await flush();
  expect(http.post).toHaveBeenCalledWith('/fdmhrm/talent/opportunity-limit', {
    opportunityId: 8,
    capacity: 5,
    weeklyMinutes: 70,
    skill: '周报',
    expectedRevision: 4,
  });
  expect(close).toHaveBeenCalledOnce();
});
it('登记实际活动期间时同时校验首末日期', async () => {
  http.get.mockResolvedValue({
    capacity: 3,
    weeklyMinutes: 70,
    revision: 5,
    skill: '周报',
  });
  http.post.mockClear();
  http.post.mockResolvedValue(true);
  const host = document.createElement('div');
  const app = createApp(OpportunityCapacity, { id: 8 });
  app.mount(host);
  finish = () => app.unmount();
  await flush();
  const dates = host.querySelectorAll<HTMLInputElement>('input[type=date]');
  const change = (i: number, value: string) => {
    dates[i]!.value = value;
    dates[i]!.dispatchEvent(new Event('input'));
  };
  change(0, '2030-01-16');
  await flush();
  host.querySelector('button')!.click();
  await flush();
  expect(http.post).not.toHaveBeenCalled();
  change(1, '2030-01-12');
  await flush();
  expect(host.textContent).toContain('结束日不早于开始日');
  change(1, '2030-01-20');
  await flush();
  host.querySelector('button')!.click();
  await flush();
  expect(http.post).toHaveBeenCalledWith(
    '/fdmhrm/talent/opportunity-limit',
    expect.objectContaining({
      startsOn: '2030-01-16',
      endsOn: '2030-01-20',
      expectedRevision: 5,
    }),
  );
});
