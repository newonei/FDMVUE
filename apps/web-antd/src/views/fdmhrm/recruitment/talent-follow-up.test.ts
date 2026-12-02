import type { ContactFile, FollowUp } from '#/api/fdmhrm/recruitment-follow-up';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import TalentFollowUp from './TalentFollowUp.vue';
import TalentPanel from './TalentPanel.vue';

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/stores', () => ({
  useUserStore: () => ({ userInfo: { id: 7 } }),
}));
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('../employee/test-components');
  const shared = testComponents();
  return {
    ...shared,
    Divider: shared.Space,
    InputNumber: shared.Input,
    Select: defineComponent({
      props: ['value', 'options', 'disabled'],
      emits: ['update:value'],
      setup:
        (p, { emit }) =>
        () =>
          h(
            'select',
            {
              value: p.value ?? '',
              disabled: p.disabled,
              onChange: (e: Event) =>
                emit('update:value', (e.target as HTMLSelectElement).value),
            },
            [
              h('option', { value: '' }),
              ...(p.options ?? []).map((o: { label: string; value: string }) =>
                h('option', { value: o.value }, o.label),
              ),
            ],
          ),
    }),
  };
});
const base = '/fdmhrm/recruitment/candidates/11';
const root = document.createElement('div');
let app: ReturnType<typeof createApp>;
let data: ContactFile;
const history: FollowUp[] = [];
const receipts = new Map<string, number>();
const row = {
  id: 88,
  candidate_id: 11,
  name: '候选甲',
  company_id: 2,
  dept_id: 3,
};
const directory = { companies: [], departments: [], posts: [], scopes: [] };
const settle = async () => {
  await new Promise((r) => setTimeout(r, 0));
  await nextTick();
};
const button = (caption: string) =>
  [...root.querySelectorAll('button')].find((el) =>
    el.textContent?.includes(caption),
  );
async function input(label: string, value: string) {
  const el = root.querySelector<HTMLInputElement | HTMLSelectElement>(
    `[data-field="${label}"] input,[data-field="${label}"] select`,
  )!;
  el.value = value;
  el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input'));
  await nextTick();
}
async function mount(manage = true) {
  app = createApp(TalentPanel, { mode: 'reserve', row, directory, manage });
  app.mount(root);
  await settle();
}
beforeEach(() => {
  vi.resetAllMocks();
  receipts.clear();
  history.length = 0;
  data = {
    consentKey: 'grant-A',
    fromDate: '2020-01-01',
    availableWindow: '',
    windowRevision: 0,
    latest: null,
    items: [],
    total: 0,
  };
  api.get.mockImplementation(async (url) => {
    if (url === `${base}/reserve`)
      return {
        id: 88,
        notes: '旧备注：计划回访',
        consent_ref: '同意档',
        consent_until: '2030-01-01',
      };
    if (url === `${base}/follow-ups`)
      return structuredClone({
        ...data,
        latest: history[0] ?? null,
        items: [...history],
        total: history.length,
      });
    throw new Error(`意外请求 ${url}`);
  });
  api.put.mockImplementation(async (_, body) => {
    data.availableWindow = body.availableWindow;
    data.windowRevision++;
    return true;
  });
  api.post.mockImplementation(async (_, body) => {
    if (receipts.has(body.requestKey)) return receipts.get(body.requestKey);
    const id = history.length + 1;
    history.push({
      id,
      actorId: id + 6,
      actorName: `经办${id}`,
      channel: body.channel,
      occurredAt: body.occurredAt,
      outcome: body.outcome,
      recordedAt: '2025-04-02 12:00:00',
    });
    history.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
    receipts.set(body.requestKey, id);
    return id;
  });
});
afterEach(() => app?.unmount());

it('在原储备面板分别保存可联系时段及两次实际沟通，旧备注留存，最近按发生时间展示', async () => {
  await mount();
  expect(
    root.querySelector<HTMLInputElement>(
      '[data-field="储备备注（含历史跟进备注）"] input',
    )?.value,
  ).toBe('旧备注：计划回访');
  expect(root.textContent).toContain('本轮储备授权内尚无实际沟通记录');
  await input('候选人方便联系的时段（选填）', '北京时间周五晚');
  button('保存联系时段')!.click();
  await settle();
  expect(api.put).toHaveBeenCalledWith(`${base}/contact-window`, {
    consentKey: 'grant-A',
    revision: 0,
    availableWindow: '北京时间周五晚',
  });
  expect(api.post).not.toHaveBeenCalled();
  await input('实际沟通时间（北京时间）', '2025-03-10T09:00');
  await input('沟通渠道', 'PHONE');
  await input('本次沟通结果', '确认能参加周五初面');
  button('追加本次沟通')!.click();
  await settle();
  const first = api.post.mock.calls[0]![1];
  expect(first).toEqual({
    consentKey: 'grant-A',
    requestKey: expect.any(String),
    occurredAt: '2025-03-10T09:00:00',
    channel: 'PHONE',
    outcome: '确认能参加周五初面',
  });
  expect(root.textContent).toContain('经办1 (#7)');
  await input('实际沟通时间（北京时间）', '2025-03-09T15:30');
  await input('沟通渠道', 'EMAIL');
  await input('本次沟通结果', '补登收到回复');
  button('追加本次沟通')!.click();
  await settle();
  expect(api.post.mock.calls[1]![1].requestKey).not.toBe(first.requestKey);
  expect(root.textContent).toContain('最近一次实际沟通：2025-03-10');
  button('查看逐次沟通')!.click();
  await nextTick();
  expect([...root.querySelectorAll('li')].map((r) => r.textContent)).toEqual([
    expect.stringContaining('确认能参加周五初面'),
    expect.stringContaining('补登收到回复'),
  ]);
  expect(root.textContent).toContain('经办2 (#8)');
});

it('请求响应丢失后允许对同一沟通重试，保留原请求号及内容', async () => {
  await mount();
  api.post.mockRejectedValueOnce(new Error('连接中断'));
  await input('实际沟通时间（北京时间）', '2025-03-10T09:00');
  await input('沟通渠道', 'EMAIL');
  await input('本次沟通结果', '候选人已回信');
  button('追加本次沟通')!.click();
  await settle();
  expect(root.textContent).toContain('连接中断');
  button('追加本次沟通')!.click();
  await settle();
  expect(api.post.mock.calls[0]).toEqual(api.post.mock.calls[1]);
  expect(root.textContent).toContain('候选人已回信');
});
it('只读招聘角色能核对最近沟通与旧备注，没有修改、撤回或追加入口', async () => {
  history.push({
    id: 5,
    actorId: 9,
    actorName: '受理员',
    channel: 'IN_PERSON',
    occurredAt: '2025-02-10 14:00:00',
    outcome: '收到材料',
    recordedAt: '2025-02-10 15:00:00',
  });
  await mount(false);
  expect(root.textContent).toContain('受理员 (#9)');
  expect(root.textContent).toContain('旧备注：计划回访');
  expect(button('保存联系时段')).toBeUndefined();
  expect(button('追加本次沟通')).toBeUndefined();
  expect(button('保存储备授权')).toBeUndefined();
  expect(button('撤回同意')).toBeUndefined();
});

it('切换候选人时清空旧面板，不显示延迟返回的原授权数据', async () => {
  const id = ref(11);
  let release!: (v: unknown) => void;
  api.get.mockImplementation(async (url: string) =>
    url.includes('/11/')
      ? new Promise((resolve) => {
          release = resolve;
        })
      : {
          ...data,
          consentKey: 'grant-B',
          availableWindow: '第二位候选人可联系时段',
        },
  );
  app = createApp(
    defineComponent(
      () => () => h(TalentFollowUp, { candidateId: id.value, manage: false }),
    ),
  );
  app.mount(root);
  id.value = 12;
  await settle();
  expect(root.textContent).toContain('第二位候选人可联系时段');
  release({ ...data, availableWindow: '不应串入的旧时段' });
  await settle();
  expect(root.textContent).not.toContain('不应串入的旧时段');
});
