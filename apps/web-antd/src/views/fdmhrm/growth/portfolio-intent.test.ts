import type { Self } from '#/api/fdmhrm/portfolio';

import { createApp, defineComponent, h, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Portfolio from './Portfolio.vue';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/access', () => ({
  useAccess: () => ({ hasAccessByCodes: () => false }),
}));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const shared = loaded.testComponents();
  return {
    ...shared,
    Divider: shared.Space,
    InputNumber: defineComponent({
      props: ['value'],
      emits: ['update:value'],
      setup:
        (p, { emit }) =>
        () =>
          h('input', {
            type: 'number',
            value: p.value,
            onInput: (event: Event) => {
              const raw = (event.target as HTMLInputElement).value;
              emit('update:value', raw === '' ? null : Number(raw));
            },
          }),
    }),
  };
});
const base = '/fdmhrm/growth/portfolio/self';
const pause = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await nextTick();
};
const root = document.createElement('div');
let app: ReturnType<typeof createApp>;
async function mount(data: Partial<Self> = {}) {
  const response: Self = {
    currentJob: {},
    profileAccess: 'AWAITING_FIRST_POST',
    profile: { revision: 0 },
    posts: [{ id: 7, name: '设计师' }],
    items: [],
    shares: [],
    ...data,
  };
  api.get.mockImplementation(async (path) => {
    expect(path).toBe(base);
    return response;
  });
  api.post.mockImplementation(async (_, body) => {
    response.profile = { ...body, revision: body.revision + 1 };
    return true;
  });
  app = createApp(Portfolio, { self: true });
  app.mount(root);
  await pause();
  return response;
}
const button = (name: string) =>
  [...root.querySelectorAll('button')].find(
    (el) => el.textContent?.trim() === name,
  )!;
const field = <T extends HTMLElement>(label: string, kind: string) =>
  root.querySelector<T>(`[data-field="${label}"] ${kind}`)!;
function input(label: string, value: string) {
  const el = field<HTMLInputElement>(label, 'input');
  el.value = value;
  el.dispatchEvent(new Event('input'));
}
function choosePost(value: string) {
  const select = field<HTMLSelectElement>('意向岗位', 'select');
  select.value = value;
  select.dispatchEvent(new Event('change'));
}
beforeEach(() => vi.resetAllMocks());
afterEach(() => app?.unmount());

it('首次分岗前可从目录选岗、填写兴趣和每周时间，保存后回读版本，作品入口仍受原任职限制', async () => {
  await mount();
  expect(root.textContent).toContain('意向不写入正式任职');
  expect(button('登记私人资料').disabled).toBe(true);
  expect(field<HTMLSelectElement>('意向岗位', 'select').textContent).toContain(
    '设计师',
  );
  choosePost('7');
  input('自愿填写的兴趣方向', '产品造型');
  input('每周可投入分钟数', '90');
  button('保存本人发展画像').click();
  await pause();
  expect(api.post).toHaveBeenCalledWith(`${base}/profile`, {
    revision: 0,
    targetPostId: 7,
    interest: '产品造型',
    minutesPerWeek: 90,
  });
  expect(api.get).toHaveBeenCalledTimes(2);
  expect(field<HTMLSelectElement>('意向岗位', 'select').value).toBe('7');
  expect(button('登记私人资料').disabled).toBe(true);
});

it('目录为空且历史意向已失效时必须主动清除，可只保存新的兴趣、保留历史投入时间', async () => {
  await mount({
    posts: [],
    profile: {
      revision: 4,
      targetPostId: 61,
      interest: '生产',
      minutesPerWeek: 30,
    },
  });
  expect(root.textContent).toContain('当前没有可选的意向岗位');
  expect(root.textContent).toContain('已不在当前可选范围');
  input('自愿填写的兴趣方向', '设计');
  button('保存本人发展画像').click();
  expect(api.post).not.toHaveBeenCalled();
  button('清除原意向岗位').click();
  await nextTick();
  button('保存本人发展画像').click();
  await pause();
  expect(api.post).toHaveBeenCalledWith(`${base}/profile`, {
    revision: 4,
    targetPostId: undefined,
    interest: '设计',
    minutesPerWeek: 30,
  });
  expect(root.textContent).not.toContain('清除原意向岗位');
});

it('首次实际分岗后目录发生变化时，允许用当前范围的意向岗位替换旧意向', async () => {
  await mount({
    profileAccess: 'ASSIGNED',
    currentJob: { postId: 7, postName: '设计师' },
    profile: { revision: 2, targetPostId: 61 },
  });
  expect(button('登记私人资料').disabled).toBe(false);
  expect(button('保存本人发展画像').disabled).toBe(true);
  choosePost('7');
  await nextTick();
  button('保存本人发展画像').click();
  await pause();
  expect(api.post).toHaveBeenCalledWith(
    `${base}/profile`,
    expect.objectContaining({ revision: 2, targetPostId: 7 }),
  );
});

it.each([
  ['UNAVAILABLE', 7, false],
  ['UNAVAILABLE', undefined, false],
  [undefined, undefined, false],
  [undefined, 7, true],
] as const)(
  '依据服务端授权 %s 和旧版主岗 %s 判断本人发展画像是否可编辑',
  async (access, postId, editable) => {
    await mount({ profileAccess: access, currentJob: { postId } });
    expect(field<HTMLSelectElement>('意向岗位', 'select').disabled).toBe(
      !editable,
    );
    expect(
      field<HTMLInputElement>('自愿填写的兴趣方向', 'input').disabled,
    ).toBe(!editable);
    expect(field<HTMLInputElement>('每周可投入分钟数', 'input').disabled).toBe(
      !editable,
    );
    expect(button('保存本人发展画像').disabled).toBe(!editable);
    expect(button('登记私人资料').disabled).toBe(!editable);
    if (!editable) {
      button('保存本人发展画像').click();
    }
    expect(api.post).not.toHaveBeenCalled();
  },
);
