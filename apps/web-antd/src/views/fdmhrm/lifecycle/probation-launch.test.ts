import type { ProbationLaunchOptions } from '#/api/fdmhrm/probation-launch';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Launch from './ProbationAssessmentLaunch.vue';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), push: vi.fn() }));
const launch = ref(true);
const manage = ref(true);
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: api.push, hasRoute: () => true }),
}));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: ([code]: string[]) =>
      code === 'fdmhrm:lifecycle:query' ||
      code === 'fdmperformance:assessment:query' ||
      (code === 'fdmhrm:lifecycle:manage' && manage.value) ||
      (code === 'fdmperformance:assessment:launch' && launch.value),
  }),
}));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const common = loaded.testComponents();
  const { defineComponent, h } = await import('vue');
  const Select = defineComponent({
    props: ['options', 'value'],
    emits: ['change', 'update:value'],
    setup:
      (p, { emit }) =>
      () =>
        h(
          'select',
          {
            value: p.value,
            onChange: (e: Event) => {
              const value = (e.target as HTMLSelectElement).value;
              const next = p.options.find(
                (o: { value: number | string }) => String(o.value) === value,
              )?.value;
              emit('update:value', next);
              emit('change', next);
            },
          },
          p.options.map((o: { label: string; value: number | string }) =>
            h('option', { value: o.value }, o.label),
          ),
        ),
  });
  return { ...common, Select };
});
const base = '/fdmhrm/lifecycle/probation-launch';
const first = '2026-05-PROBATION';
const second = '2026-06-PROBATION';
function preview(periodKey = first): ProbationLaunchOptions {
  return {
    caseId: 9,
    postId: 31,
    employeeName: '试用员工',
    employeeUserId: 41,
    status: 'AVAILABLE',
    periods: [first, second],
    periodKey,
    templates: [
      {
        templateId: 15,
        name: '运营试用考评表',
        supervisorUserId: 3,
        supervisorName: '主管甲',
        managerUserIds: [6, 7],
        managerNames: ['复核乙', '复核丙'],
        confirmationKey: `verified-${periodKey}`,
      },
    ],
  };
}
let dispose = () => {};
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
beforeEach(() => {
  manage.value = true;
  launch.value = true;
  vi.resetAllMocks();
  api.get.mockImplementation(
    async (_u: string, q: { params: { periodKey?: string } }) =>
      preview(q.params.periodKey),
  );
  api.post.mockResolvedValue({ batchId: 201, instanceId: 311 });
});
afterEach(() => dispose());
function mount() {
  const changed = vi.fn();
  const el = document.createElement('div');
  const id = ref(9);
  const app = createApp(
    defineComponent({
      setup: () => () => h(Launch, { caseId: id.value, onLaunched: changed }),
    }),
  );
  app.mount(el);
  dispose = () => app.unmount();
  const button = (name: string) =>
    [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === name,
    );
  return {
    id,
    el,
    changed,
    button,
    check: async () => {
      const box = el.querySelector<HTMLInputElement>('input[type=checkbox]')!;
      box.checked = true;
      box.dispatchEvent(new Event('change'));
      await tick();
    },
    click: async (name: string) => {
      const b = button(name);
      expect(b).toBeDefined();
      b!.click();
      await tick();
    },
    select: async (label: string, value: string) => {
      const s = el.querySelector<HTMLSelectElement>(
        `[data-field="${label}"] select`,
      )!;
      s.value = value;
      s.dispatchEvent(new Event('change'));
      await tick();
    },
  };
}
it('选期间、模板并核对评分人后只把本单和确认版本交给绩效', async () => {
  const m = mount();
  expect(api.get).not.toHaveBeenCalled();
  await m.click('准备试用考核');
  await m.select('试用考核期间', second);
  await m.select('适用试用考评表', '15');
  expect(m.el.textContent).toContain('复核乙 → 复核丙');
  expect(m.el.textContent).toContain('主管甲');
  expect(m.button('确认发起单人试用考核')?.disabled).toBe(true);
  expect(api.post).not.toHaveBeenCalled();
  await m.check();
  await m.click('确认发起单人试用考核');
  expect(api.post).toHaveBeenCalledWith(`${base}/confirm`, {
    caseId: 9,
    periodKey: second,
    templateId: 15,
    confirmationKey: `verified-${second}`,
  });
  expect(m.changed).toHaveBeenCalledOnce();
  await m.click('打开考核详情');
  expect(api.push).toHaveBeenCalledWith({
    name: 'FdmPerformanceInstanceDetail',
    params: { batchId: '201', instanceId: '311' },
  });
});
it('缺少原发起权限时隐藏入口，撤销办理权限后丢弃迟到的评分人资料', async () => {
  launch.value = false;
  const m = mount();
  expect(m.button('准备试用考核')).toBeUndefined();
  let resolve!: (d: ProbationLaunchOptions) => void;
  api.get.mockReturnValueOnce(new Promise((done) => (resolve = done)));
  launch.value = true;
  await tick();
  await m.click('准备试用考核');
  manage.value = false;
  await tick();
  resolve(preview());
  await tick();
  expect(m.el.textContent).not.toContain('试用员工');
  expect(m.el.textContent).not.toContain('准备试用考核');
});
it('更换单据后旧选择与结果清空，账号或岗位待核时不能提交', async () => {
  const m = mount();
  await m.click('准备试用考核');
  await m.select('适用试用考评表', '15');
  m.id.value = 10;
  await tick();
  expect(m.el.textContent).not.toContain('主管甲');
  api.get.mockResolvedValue({
    ...preview(),
    caseId: 10,
    employeeUserId: null,
    status: 'NO_VERIFIED_ACCOUNT',
    periods: [],
    templates: [],
  });
  await m.click('准备试用考核');
  expect(m.el.textContent).toContain('请先核实');
  expect(m.button('确认发起单人试用考核')).toBeUndefined();
  expect(api.post).not.toHaveBeenCalled();
});
it('服务端发现预览过期后清除可提交的旧版本', async () => {
  const m = mount();
  api.post.mockRejectedValue(new Error('岗位或评分人已变化'));
  await m.click('准备试用考核');
  await m.select('适用试用考评表', '15');
  await m.check();
  await m.click('确认发起单人试用考核');
  expect(m.el.textContent).toContain('岗位或评分人已变化');
  expect(m.button('确认发起单人试用考核')).toBeUndefined();
  expect(m.changed).not.toHaveBeenCalled();
});
