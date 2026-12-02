import type {
  StaffPracticeSource,
  StaffStandardItem,
  StaffStandardPage,
} from '#/api/fdmhrm/workbench';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import MyProfile from './MyProfile.vue';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const test = loaded.testComponents();
  const box = defineComponent({
    setup(_, { attrs, slots }) {
      return () => h('div', [String(attrs.title ?? ''), slots.default?.()]);
    },
  });
  return {
    ...test,
    Card: box,
    Spin: box,
    Table: Object.assign({}, box, { Column: box }),
  };
});
const base = '/fdmhrm/workbench/profile';
const target = (id: number): StaffStandardItem => ({
  standardId: id,
  skill: `能力${id}`,
  targetLevel: 3,
  criterion: `行为${id}`,
  evidenceStatus: 'UNOBSERVED',
  evidenceId: null,
  reviewedAt: null,
});
const verified: StaffStandardItem = {
  ...target(2),
  evidenceStatus: 'VERIFIED',
  evidenceId: 181,
  reviewedAt: '2026-01-10',
};
const material: StaffPracticeSource = {
  standardId: 2,
  planId: 55,
  submissionId: 180,
  submittedAt: '2026-01-09',
  submission: '本人留存的实践成果',
  evidenceId: 181,
  reviewedAt: '2026-01-10',
  conclusion: '主管核对后的意见',
  evidenceStatus: 'VERIFIED',
};
const result = (
  items: StaffStandardItem[],
  total = items.length,
): StaffStandardPage => ({
  status: 'READY',
  postName: '实任岗位',
  asOf: '2026-12-01',
  total,
  items,
});
const allowed = ref(true);
let dispose = () => {};
async function flush() {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
    await nextTick();
  }
}
async function open() {
  const app = createApp(
    defineComponent(() => () => h(MyProfile, { canReadGrowth: allowed.value })),
  );
  const el = document.createElement('div');
  app.mount(el);
  dispose = () => app.unmount();
  await flush();
  return el;
}
async function click(el: Element, text: string) {
  const button = [...el.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === text,
  );
  expect(button).toBeDefined();
  button!.click();
  await flush();
}
beforeEach(() => {
  allowed.value = true;
  api.get.mockReset();
  api.get.mockImplementation(
    async (url: string, opt?: { params?: { pageNo?: number } }) => {
      if (url === base)
        return { workingTime: [], performance: [], learning: [] };
      if (url === `${base}/standard-evidence`) return material;
      return opt?.params?.pageNo === 2
        ? result([target(11)], 11)
        : result([target(1), verified], 11);
    },
  );
});
afterEach(() => dispose());
it('已有主岗且没有课程或计划时可查完整目标、行为标准，按两份来源验证通过', async () => {
  const el = await open();
  expect(el.textContent).toContain('实任岗位');
  expect(el.textContent).toContain('能力1');
  expect(el.textContent).toContain('行为1');
  expect(el.textContent).toContain('待观察');
  expect(el.textContent).toContain('独立复评通过');
  expect(el.textContent).not.toContain(material.submission);
  await click(el, '查看本次实践与复评');
  expect(api.get).toHaveBeenCalledWith(`${base}/standard-evidence`, {
    params: { standardId: 2, evidenceId: 181 },
  });
  expect(el.textContent).toContain('本人提交 #180');
  expect(el.textContent).toContain(material.submission);
  expect(el.textContent).toContain(material.conclusion);
  await click(el, '下一页');
  expect(api.get).toHaveBeenCalledWith(`${base}/standards`, {
    params: { pageNo: 2, pageSize: 10 },
  });
  expect(el.textContent).toContain('能力11');
  expect(el.textContent).not.toContain(material.submission);
});
it('撤销成长自助权限会清除目标及展开中的材料，迟到的取证结果不恢复', async () => {
  const el = await open();
  let finish!: (v: StaffPracticeSource) => void;
  api.get.mockImplementationOnce(
    () =>
      new Promise<StaffPracticeSource>((r) => {
        finish = r;
      }),
  );
  await click(el, '查看本次实践与复评');
  allowed.value = false;
  await flush();
  finish(material);
  await flush();
  expect(el.textContent).not.toContain('能力1');
  expect(el.textContent).not.toContain(material.submission);
  allowed.value = true;
  await flush();
  expect(el.textContent).toContain('能力1');
  expect(el.textContent).not.toContain(material.submission);
});
it('主岗变动后读取旧材料失败，回到新岗位标准，不再显示旧证据', async () => {
  const el = await open();
  api.get
    .mockRejectedValueOnce(new Error('岗位标准读取失败'))
    .mockResolvedValueOnce({
      ...result([]),
      status: 'NEEDS_VERIFICATION',
      postName: null,
    });
  await click(el, '查看本次实践与复评');
  expect(el.textContent).toContain('当前主岗需要人事核实');
  expect(el.textContent).not.toContain('独立复评通过');
  expect(el.textContent).not.toContain(material.submission);
});
it('没有成长权限时不发岗位标准或取证请求', async () => {
  allowed.value = false;
  const el = await open();
  expect(el.textContent).not.toContain('当前主岗能力要求');
  expect(api.get.mock.calls.map((c) => c[0])).toEqual([base]);
});
