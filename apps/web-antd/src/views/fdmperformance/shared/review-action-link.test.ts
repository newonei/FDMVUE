import type { JixiaoApi } from '#/api/fdmperformance';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ReviewActionLink from './ReviewActionLink.vue';

const access = vi.hoisted(() => ({
  codes: new Set<string>(),
  hasRoute: vi.fn(),
  push: vi.fn(),
}));
vi.mock('vue-router', () => ({ useRouter: () => access }));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: (codes: string[]) =>
      codes.every((c) => access.codes.has(c)),
  }),
}));
vi.mock('@vben/stores', () => ({
  useUserStore: () => ({ userInfo: { id: '7' } }),
}));
vi.mock('ant-design-vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    Button: defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          h('button', slots.default?.()),
    }),
  };
});
const eligible: JixiaoApi.Review = {
  id: 18,
  userId: 7,
  status: 3,
  employeeConfirmedUserId: 7,
  employeeConfirmedTime: '2026-08-01',
  improvementPlan: '复核运营报表',
};
let unmount: (() => void) | undefined;
beforeEach(() => {
  access.codes = new Set([
    'fdmperformance:assessment:query',
    'fdmhrm:growth:self',
  ]);
  access.hasRoute.mockReturnValue(true);
});
afterEach(() => {
  unmount?.();
  vi.clearAllMocks();
});

function mount(initial?: JixiaoApi.Review) {
  const review = ref(initial);
  const container = document.createElement('div');
  const app = createApp(
    defineComponent({
      setup: () => () => h(ReviewActionLink, { review: review.value }),
    }),
  );
  app.mount(container);
  unmount = () => app.unmount();
  return { container, review };
}

it('员工从复盘进入自己的行动，链接只携带复盘编号', () => {
  const { container } = mount(eligible);
  container.querySelector('button')!.click();
  expect(access.push).toHaveBeenCalledWith({
    name: 'FdmHrmGrowth',
    query: { tab: 'self', reviewId: '18' },
  });
});

it('我的复盘页可进入全部行动；切到他人、未签及无有效改进项的明细会收起入口', async () => {
  const { container, review } = mount();
  container.querySelector('button')!.click();
  expect(access.push).toHaveBeenCalledWith({
    name: 'FdmHrmGrowth',
    query: { tab: 'self' },
  });
  for (const patch of [
    { userId: 8 },
    { status: 2 },
    { employeeConfirmedUserId: 9 },
    { employeeConfirmedTime: undefined },
    { improvementPlan: ' ' },
    { id: 0 },
  ]) {
    review.value = { ...eligible, ...patch };
    await nextTick();
    expect(container.querySelector('button')).toBeNull();
  }
});

it.each(['fdmperformance:assessment:query', 'fdmhrm:growth:self', 'route'])(
  '缺少 %s 时不显示跨模块入口',
  (missing) => {
    if (missing === 'route') access.hasRoute.mockReturnValue(false);
    else access.codes.delete(missing);
    expect(mount(eligible).container.querySelector('button')).toBeNull();
  },
);
