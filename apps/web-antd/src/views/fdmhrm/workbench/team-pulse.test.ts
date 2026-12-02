import { createApp, nextTick } from 'vue';

import { expect, it, vi } from 'vitest';

import MyTeamPulse from './MyTeamPulse.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const stubs = loaded.testComponents();
  return { ...stubs, message: { success: vi.fn(), warning: vi.fn() } };
});
it('同意前不提交，提交后只显示完成状态', async () => {
  const invite = {
    id: 16,
    department: '运营部',
    period: '2026-12',
    closesOn: '2026-12-31',
    responded: false,
  };
  api.get
    .mockResolvedValueOnce([invite])
    .mockResolvedValueOnce([{ ...invite, responded: true }]);
  api.post.mockResolvedValue(true);
  const el = document.createElement('div');
  const app = createApp(MyTeamPulse);
  app.mount(el);
  try {
    const click = async (text: string) => {
      const button = [...el.querySelectorAll('button')].find(
        (b) => b.textContent === text,
      )!;
      button.click();
      await nextTick();
    };
    await vi.waitFor(() => expect(el.textContent).toContain('自愿填写'));
    await click('自愿填写');
    for (const select of el.querySelectorAll('select')) {
      select.value = '4';
      select.dispatchEvent(new Event('change'));
      await nextTick();
    }
    await click('确认保存');
    expect(api.post).not.toHaveBeenCalled();
    const check = el.querySelector<HTMLInputElement>('input[type=checkbox]')!;
    check.checked = true;
    check.dispatchEvent(new Event('change'));
    await nextTick();
    await click('确认保存');
    await vi.waitFor(() => expect(el.textContent).toContain('已提交'));
    expect(api.post).toHaveBeenCalledExactlyOnceWith('/fdmhrm/pulse/respond', {
      pollId: 16,
      consent: true,
      workload: 4,
      handover: 4,
      growth: 4,
    });
    expect(el.textContent).not.toContain('自愿填写');
  } finally {
    app.unmount();
  }
});
