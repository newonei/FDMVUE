import { createApp, nextTick, reactive, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Growth from './index.vue';

const route = reactive({ query: { tab: undefined as string | undefined } });
const self = ref(true);
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ getRoutes: () => [] }),
}));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: ([code]: string[]) =>
      code === 'fdmhrm:growth:query' ||
      (code === 'fdmhrm:growth:self' && self.value),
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
  const { defineComponent, h } = await import('vue');
  const empty = defineComponent(() => () => h('span'));
  return {
    Button: empty,
    Empty: empty,
    TabPane: empty,
    Tabs: defineComponent({
      props: { activeKey: String },
      setup: (props) => () =>
        h('section', { 'data-active-pane': '' }, props.activeKey),
    }),
  };
});
vi.mock('./Catalog.vue', () => ({ default: {} }));
vi.mock('./Plans.vue', () => ({ default: {} }));
vi.mock('./Portfolio.vue', () => ({ default: {} }));
vi.mock('../learning/Classes.vue', () => ({ default: {} }));

let unmount = () => {};
beforeEach(() => {
  self.value = true;
  route.query.tab = undefined;
});
afterEach(() => unmount());
function mount() {
  const app = createApp(Growth);
  const el = document.createElement('div');
  app.mount(el);
  unmount = () => app.unmount();
  return el;
}
it('从试用单定位到本人的学习班，撤销自助权限后回到可见栏目', async () => {
  route.query.tab = 'learning-self';
  const el = mount();
  expect(el.querySelector('[data-active-pane]')?.textContent).toBe(
    'learning-self',
  );
  self.value = false;
  await nextTick();
  expect(el.querySelector('[data-active-pane]')?.textContent).toBe('plans');
});
it('忽略任意传入的管理栏目，复用页面时响应有效的学习班链接', async () => {
  route.query.tab = 'learning-admin';
  const el = mount();
  expect(el.querySelector('[data-active-pane]')?.textContent).toBe('self');
  route.query.tab = 'learning-self';
  await nextTick();
  expect(el.querySelector('[data-active-pane]')?.textContent).toBe(
    'learning-self',
  );
});
