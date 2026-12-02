import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import JobInterviewOutline from './JobInterviewOutline.vue';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const sample = ref(true);
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: ([code]: string[]) =>
      code !== 'fdmhrm:assessment:query' || sample.value,
  }),
}));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  return {
    ...testComponents(),
    Select: defineComponent({
      props: ['value', 'options'],
      emits: ['update:value'],
      setup(p, { emit }) {
        return () =>
          h(
            'select',
            {
              value: p.value,
              onChange: (e: Event) =>
                emit('update:value', (e.target as HTMLSelectElement).value),
            },
            [
              h('option'),
              ...p.options.map((o: { label: string; value: string }) =>
                h('option', { value: o.value }, o.label),
              ),
            ],
          );
      },
    }),
  };
});
const src = {
  type: 'WORK_SAMPLE',
  versionId: 11,
  itemKey: 'qA',
  stamp: 'abcd',
  title: '工作样本 V2 · qA',
  requirement: '本地样本要求',
  basis: '内部依据34',
};
const options = {
  postId: 3,
  asOf: '2025-03-10',
  sources: [src],
  history: [{ id: 88, createdAt: '2025-03-09' }],
};
const draft = {
  id: 88,
  status: 'MANUAL',
  citations: [
    {
      alias: 'I1',
      competency: 'QUALITY',
      source: src,
      question: '怎样复核质量？',
    },
  ],
  observations: [],
  actions: [],
};
const base = '/fdmhrm/recruitment/interviews/24/job-outline';
let app: ReturnType<typeof createApp>, el: HTMLElement;
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function click(s: string) {
  [...el.querySelectorAll('button')]
    .find((b) => b.textContent?.trim() === s)!
    .click();
  await tick();
}
async function pick(label: string, value: string) {
  const sel = el.querySelector<HTMLSelectElement>(`[aria-label="${label}"]`)!;
  sel.value = value;
  sel.dispatchEvent(new Event('change'));
  await tick();
}
async function add() {
  await click('读取岗位依据与我的提纲');
  await pick('岗位依据', src.stamp);
  await pick('核对的能力', 'QUALITY');
  await click('加入已核对条目');
}
beforeEach(() => {
  sample.value = true;
  api.get
    .mockReset()
    .mockImplementation(async (url: string) =>
      url.endsWith('options') ? options : draft,
    );
  api.post.mockReset().mockResolvedValue(draft);
  el = document.createElement('div');
  app = createApp(JobInterviewOutline, { interviewId: 24, state: 'CONFIRMED' });
  app.mount(el);
});
afterEach(() => app.unmount());
it('核对工作样本版本与能力后可保存人工提纲，服务请求只发送版本依据和能力', async () => {
  expect(api.get).not.toHaveBeenCalled();
  await add();
  await click('保存人工提纲');
  expect(api.post).toHaveBeenCalledWith(base, {
    selections: [
      {
        type: 'WORK_SAMPLE',
        versionId: 11,
        itemKey: 'qA',
        stamp: 'abcd',
        competency: 'QUALITY',
      },
    ],
    generate: false,
  });
  expect(el.textContent).toContain('I1');
  expect(el.textContent).toContain('怎样复核质量？');
  expect(el.textContent).toContain('内部依据34');
  await click('生成带依据的 AI 提问');
  expect(api.post.mock.lastCall?.[1].generate).toBe(true);
});
it('看过的草稿重开时重新校验，失效清除关联原文和既有提问', async () => {
  await add();
  await click('保存人工提纲');
  api.get.mockResolvedValueOnce({ ...draft, status: 'STALE', citations: [] });
  await click('重新核验并读取');
  expect(api.get).toHaveBeenCalledWith(`${base}/88`);
  expect(el.textContent).toContain('依据或权限已变化');
  expect(el.textContent).not.toContain('本地样本要求');
  expect(el.textContent).not.toContain('怎样复核质量？');
});
it('撤销题本权限时清空依据，迟到的生成返回不重新显示受限题目或旧草稿', async () => {
  await add();
  let resolve!: (v: unknown) => void;
  api.post.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
  await click('生成带依据的 AI 提问');
  sample.value = false;
  await tick();
  resolve(draft);
  await tick();
  expect(el.textContent).not.toContain('本地样本要求');
  expect(el.textContent).not.toContain('怎样复核质量？');
  await click('读取岗位依据与我的提纲');
  expect(el.textContent).toContain('没有获准读取的适用版本');
});
