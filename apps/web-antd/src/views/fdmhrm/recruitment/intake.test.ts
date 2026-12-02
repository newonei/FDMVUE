import { createApp, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import InterviewDelivery from './InterviewDelivery.vue';
import ResumeTextEditor from './ResumeTextEditor.vue';
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  return testComponents();
});
vi.mock('@vben/utils', () => ({ buildUUID: () => 'replay-key' }));
let unmount = () => {};
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function mount(v: any, p: Record<string, unknown>) {
  const el = document.createElement('div');
  const app = createApp(v, p);
  app.mount(el);
  unmount = () => app.unmount();
  await tick();
  return el;
}
function input(el: Element, label: string, value: string) {
  const c = el.querySelector<HTMLInputElement>(
    `[data-field="${label}"] input`,
  )!;
  c.value = value;
  c.dispatchEvent(new Event('input'));
}
async function click(el: Element, label: string) {
  const b = [...el.querySelectorAll('button')].find(
    (k) => k.textContent?.trim() === label,
  )!;
  expect(b).toBeTruthy();
  b.click();
  await tick();
}
beforeEach(() => {
  http.get.mockReset();
  http.post.mockReset();
});
afterEach(() => unmount());
it('只向已有候选人导入文本草稿，网络重试沿用请求编号', async () => {
  http.post
    .mockRejectedValueOnce(new Error('断线'))
    .mockResolvedValue({ versionNo: 1 });
  const el = await mount(ResumeTextEditor, {
    candidate: 8,
    until: '2027-01-01',
  });
  input(el, '受控档案编号', 'SRC1');
  input(el, '简历文本', '技能：SQL');
  await tick();
  await click(el, '提取待核对草稿');
  await click(el, '提取待核对草稿');
  expect(http.post).toHaveBeenCalledWith(
    '/fdmhrm/recruitment/candidates/8/dossier/extract',
    {
      source: 'CANDIDATE',
      archiveRef: 'SRC1',
      retainUntil: '2027-01-01',
      text: '技能：SQL',
      requestKey: 'replay-key',
    },
  );
  expect(http.post.mock.calls[0]).toEqual(http.post.mock.calls[1]);
});
it('校正展示实际证据行并保留父版本', async () => {
  http.post.mockResolvedValue({ versionNo: 2 });
  const el = await mount(ResumeTextEditor, {
    candidate: 8,
    versionId: 11,
    until: '2027-01-01',
    intake: {
      rootId: 11,
      latest: true,
      items: [{ kind: 'SKILL', line: 4, description: 'SQL' }],
      evidence: [{ line: 4, text: 'SQL、Excel' }],
    },
  });
  expect(el.textContent).toContain('SQL、Excel');
  input(el, '更正凭证编号', 'R7');
  await tick();
  await click(el, '保存更正版本');
  expect(http.post).toHaveBeenCalledWith(
    '/fdmhrm/recruitment/candidates/8/dossier/correct',
    expect.objectContaining({
      versionId: 11,
      evidenceRef: 'R7',
      items: [{ kind: 'SKILL', line: 4, description: 'SQL' }],
    }),
  );
});
it('只读角色仅查时区与交付凭据，没有外发或办理操作', async () => {
  http.get.mockResolvedValue({
    zone: 'Asia/Shanghai',
    localStart: '2027-01-08 09:00 +08:00',
    localEnd: '2027-01-08 10:00 +08:00',
    entries: [],
  });
  const el = await mount(InterviewDelivery, { id: 4, manage: false });
  expect(el.textContent).toContain('+08:00');
  expect(el.textContent).not.toContain('保存人工记录');
  expect(http.get).toHaveBeenCalledWith(
    '/fdmhrm/recruitment/interviews/4/delivery',
    { params: { zone: 'Asia/Shanghai' } },
  );
  expect(http.post).not.toHaveBeenCalled();
});
