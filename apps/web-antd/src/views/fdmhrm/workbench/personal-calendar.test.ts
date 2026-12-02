import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { expect, it, vi } from 'vitest';

import PersonalCalendar from './PersonalCalendar.vue';
import WorkbenchWeek from './WorkbenchWeek.vue';
const api = vi.hoisted(() => ({ getCalendar: vi.fn(), markCalendar: vi.fn() }));
vi.mock('#/api/fdmhrm/calendar', () => api);
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  return loaded.testComponents();
});
it('renders a monthly agenda and acknowledges only the selected source event', async () => {
  const item = {
    kind: 'INTERVIEW',
    sourceId: 8,
    at: '2026-12-09T14:00',
    allDay: false,
    acknowledged: false,
  };
  api.getCalendar.mockResolvedValue([item]);
  api.markCalendar.mockResolvedValue(true);
  const host = document.createElement('div');
  const app = createApp(PersonalCalendar);
  app.mount(host);
  try {
    await Promise.resolve();
    await nextTick();
    const button = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('标记已读'),
    );
    expect(host.textContent).toContain('面试安排');
    expect(button).toBeTruthy();
    button!.click();
    await Promise.resolve();
    await nextTick();
    expect(api.markCalendar).toHaveBeenCalledWith({
      kind: 'INTERVIEW',
      sourceId: 8,
      at: item.at,
      acknowledged: true,
    });
  } finally {
    app.unmount();
  }
});

it('opens the selected day across month boundaries and preserves the actual current date marker', async () => {
  api.getCalendar.mockResolvedValue([]);
  const focus = ref<string>();
  const host = document.createElement('div');
  const app = createApp(
    defineComponent(
      () => () =>
        h('div', [
          h(WorkbenchWeek, {
            today: '2026-12-02',
            focus: focus.value,
            onSelect: (day: string) => {
              focus.value = day;
            },
          }),
          h(PersonalCalendar, { selectedDay: focus.value }),
        ]),
    ),
  );
  app.mount(host);
  try {
    for (const [day, month] of [
      ['2026-11-30', '2026-11'],
      ['2026-12-03', '2026-12'],
    ] as const) {
      host
        .querySelector<HTMLButtonElement>(`button[aria-label^="${day} 星期"]`)!
        .click();
      await nextTick();
      expect(api.getCalendar).toHaveBeenCalledWith(month);
      expect(host.querySelector('h3')?.textContent).toContain(day);
      expect(
        host.querySelector('[aria-current="date"]')?.getAttribute('aria-label'),
      ).toContain('2026-12-02');
    }
  } finally {
    app.unmount();
  }
});
