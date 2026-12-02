import type {
  GroupProposal,
  GroupRule,
  GroupTotal,
} from '#/api/fdmhrm/attendance-groups';

import { createApp, defineComponent, h, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Attendance from './index.vue';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: http }));
vi.mock('@vben/utils', () => ({ buildUUID: () => crypto.randomUUID() }));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: (codes: string[]) =>
      codes.every((c) =>
        ['fdmhrm:attendance:manage', 'fdmhrm:attendance:query'].includes(c),
      ),
  }),
}));
vi.mock('@vben/common-ui', async () => {
  const { testComponents } = await import('../employee/test-components');
  return { Page: testComponents().Card };
});
vi.mock('ant-design-vue', async () => {
  const real =
    await vi.importActual<typeof import('ant-design-vue')>('ant-design-vue');
  const { testComponents } = await import('../employee/test-components');
  const controls = testComponents();
  const select = defineComponent({
    props: ['mode', 'value', 'options', 'disabled'],
    emits: ['update:value', 'change'],
    setup(p, { emit }) {
      return () =>
        h(
          'select',
          {
            multiple: p.mode === 'multiple',
            disabled: p.disabled,
            onChange: (ev: Event) => {
              const input = ev.target as HTMLSelectElement;
              const selected = [...input.options]
                .filter((o) => o.selected)
                .map((o) => Number(o.value));
              const value =
                p.mode === 'multiple'
                  ? selected
                  : Number(input.value) || undefined;
              emit('update:value', value);
              emit('change', value);
            },
          },
          [
            h('option', { value: '' }, '请选择'),
            ...(p.options ?? []).map((o: { label: string; value: number }) =>
              h(
                'option',
                {
                  value: o.value,
                  selected: Array.isArray(p.value)
                    ? p.value.includes(o.value)
                    : p.value === o.value,
                },
                o.label,
              ),
            ),
          ],
        );
    },
  });
  return {
    ...real,
    ...controls,
    Select: select,
    Table: real.Table,
    InputNumber: real.InputNumber,
  };
});

const base = '/fdmhrm/attendance';
const group = `${base}/groups`;
const directory = {
  companies: [{ id: 3, name: '样例公司' }],
  departments: [{ id: 5, parentId: 0, name: '样例部门' }],
  posts: [{ id: 7, name: '质检岗' }],
  scopes: [{ companyId: 3, deptId: 5 }],
};
const recorded: GroupRule = {
  id: 43,
  companyId: 3,
  deptId: 5,
  postId: 7,
  version: 2,
  effectiveFrom: '2030-09-01',
  useDefault: false,
  groupName: '晚班',
  groupCode: 'NIGHT',
  weekdays: [2, 5],
  shiftStart: '22:00',
  shiftEnd: '06:00',
  breakStart: '01:00',
  breakEnd: '01:30',
  basis: '秋季班表',
  status: 'APPROVED',
  submittedBy: 10,
};
let dispose: (() => void) | undefined;
let rules: GroupRule[];
let totals: GroupTotal[];
async function flush() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
async function page() {
  const root = document.createElement('div');
  const app = createApp(Attendance);
  app.mount(root);
  dispose = () => app.unmount();
  await flush();
  return root;
}
async function click(root: HTMLElement, text: string) {
  const el = [...root.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === text,
  );
  expect(el).toBeTruthy();
  el!.click();
  await flush();
}
async function choose(root: HTMLElement, selector: string, value: string) {
  const field = root.querySelector<HTMLSelectElement>(selector)!;
  field.value = value;
  field.dispatchEvent(new Event('change', { bubbles: true }));
  await flush();
}
function input(root: HTMLElement, label: string, value: string) {
  const field = root.querySelector<HTMLInputElement>(
    `[data-field="${label}"] input`,
  )!;
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
}
beforeEach(() => {
  rules = [{ ...recorded }];
  totals = [];
  http.get.mockReset();
  http.post.mockReset();
  http.get.mockImplementation(async (url: string) => {
    if (url === '/fdmhrm/directory/options') return directory;
    if (url === `${base}/periods`)
      return {
        list: [
          {
            id: 84,
            company_id: 3,
            dept_id: 5,
            period: '2030-09',
            status: 'LOCKED',
            lock_version: 3,
          },
        ],
        total: 1,
      };
    if (url === `${group}/list`) return [...rules];
    if (url === `${group}/summary`) return [...totals];
    if (url === `${base}/periods/84/records`) return { list: [], total: 0 };
    throw new Error(url);
  });
  http.post.mockImplementation(async (url: string, data: GroupProposal) => {
    if (url !== `${group}/propose`) throw new Error(url);
    rules.push({
      ...recorded,
      ...data,
      useDefault: !!data.useDefault,
      version: data.expectedVersion + 1,
      id: 51 + rules.length,
      status: 'PENDING',
    });
    return rules.at(-1)!.id;
  });
});
afterEach(() => {
  dispose?.();
  dispose = undefined;
});

it('从考勤管理提报岗位跨夜班与每周出勤日，再按下一版本提报恢复月模板', async () => {
  const root = await page();
  const entry = [...root.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === '岗位考勤组',
  )!;
  expect(entry.disabled).toBe(true);
  await choose(root, 'select[placeholder="全部公司"]', '3');
  await choose(root, 'select[placeholder="全部部门"]', '5');
  await click(root, '岗位考勤组');
  expect(http.get).toHaveBeenCalledWith(`${group}/list`, {
    params: { companyId: 3, deptId: 5 },
  });
  await choose(root, 'select[placeholder="选择岗位"]', '7');
  await click(root, '提报岗位考勤组');
  input(root, '生效日', '2030-10-01');
  input(root, '考勤组编码', 'NIGHT');
  input(root, '考勤组名称', '夜班');
  const weekdays = root.querySelector<HTMLSelectElement>(
    '[data-field="每周出勤日"] select',
  )!;
  for (const day of weekdays.options)
    day.selected = ['1', '3', '6'].includes(day.value);
  weekdays.dispatchEvent(new Event('change', { bubbles: true }));
  input(root, '上班', '21:30');
  input(root, '下班', '05:30');
  input(root, '休息开始（选填）', '23:50');
  input(root, '休息结束', '00:20');
  input(root, '制度或批准依据', '冬季排班批件');
  await click(root, '提交复核');
  const proposed = {
    companyId: 3,
    deptId: 5,
    postId: 7,
    expectedVersion: 2,
    effectiveFrom: '2030-10-01',
    useDefault: false,
    groupCode: 'NIGHT',
    groupName: '夜班',
    weekdays: [1, 3, 6],
    shiftStart: '21:30',
    shiftEnd: '05:30',
    breakStart: '23:50',
    breakEnd: '00:20',
    basis: '冬季排班批件',
    requestId: expect.any(String),
  };
  expect(http.post).toHaveBeenCalledWith(`${group}/propose`, proposed);
  expect(root.textContent).toContain('周一、周三、周六');
  expect(root.textContent).toContain('21:30–05:30');
  expect(root.textContent).toContain('待核准');
  // The department subsequently approved the first proposal; the next opening reads its accepted version.
  rules = rules.map((r) => ({ ...r, status: 'APPROVED' }));
  await click(root, '刷新规则');
  await click(root, '提报岗位考勤组');
  input(root, '生效日', '2031-01-01');
  const restore = root.querySelector<HTMLInputElement>(
    'input[type="checkbox"]',
  )!;
  restore.checked = true;
  restore.dispatchEvent(new Event('change', { bubbles: true }));
  await flush();
  expect(root.querySelector('[data-field="每周出勤日"]')).toBeNull();
  input(root, '制度或批准依据', '新年度恢复标准月历');
  await click(root, '提交复核');
  expect(http.post).toHaveBeenLastCalledWith(`${group}/propose`, {
    companyId: 3,
    deptId: 5,
    postId: 7,
    expectedVersion: 3,
    effectiveFrom: '2031-01-01',
    useDefault: true,
    basis: '新年度恢复标准月历',
    requestId: expect.any(String),
  });
  expect(root.textContent).toContain('恢复部门月模板');
});

it('打开已锁账期按编码合计人天与分钟，区分未留来源的历史行，并可逐版对回', async () => {
  const first: GroupTotal = {
    source: 'GROUP',
    ruleId: 41,
    ruleVersion: 2,
    groupCode: 'NIGHT',
    groupName: '晚班',
    days: 2,
    scheduledMinutes: 900,
    workedMinutes: 830,
    leaveMinutes: 60,
    overtimeMinutes: 15,
    unpaidMinutes: 10,
  };
  totals = [
    first,
    {
      ...first,
      ruleId: 59,
      ruleVersion: 4,
      groupName: '夜班',
      days: 3,
      scheduledMinutes: 1350,
      workedMinutes: 1250,
      leaveMinutes: 90,
      overtimeMinutes: 25,
      unpaidMinutes: 20,
    },
    {
      ...first,
      source: 'HISTORICAL_UNKNOWN',
      ruleId: null,
      ruleVersion: null,
      groupCode: null,
      groupName: null,
      days: 4,
    },
    {
      ...first,
      source: 'PERIOD_DEFAULT',
      ruleId: null,
      ruleVersion: null,
      groupCode: null,
      groupName: null,
      days: 6,
    },
  ];
  const root = await page();
  await click(root, '打开账期');
  await click(root, '按考勤组查看锁月汇总');
  expect(http.get).toHaveBeenCalledWith(`${group}/summary`, {
    params: { periodId: 84, version: 3 },
  });
  const drawer = root.querySelector('article[title="锁月考勤组汇总"]')!;
  const rows = () =>
    [...drawer.querySelectorAll('tbody tr[data-row-key]')].map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => td.textContent?.trim() || ''),
    );
  const combined = rows();
  expect(combined).toHaveLength(3);
  expect(combined.find(([name]) => name?.includes('NIGHT'))?.slice(1)).toEqual([
    '5',
    '2250',
    '2080',
    '150',
    '40',
    '30',
  ]);
  expect(
    combined.find(([name]) => name?.includes('历史版本缺少分组凭据'))?.[1],
  ).toBe('4');
  expect(combined.find(([name]) => name?.includes('部门月模板'))?.[1]).toBe(
    '6',
  );
  await click(root, '查看规则版本明细');
  const detailed = rows();
  expect(detailed).toHaveLength(4);
  expect(
    detailed.find(([name]) => name?.includes('#41 第 2 版'))?.slice(1),
  ).toEqual(['2', '900', '830', '60', '15', '10']);
  expect(
    detailed.find(([name]) => name?.includes('#59 第 4 版'))?.slice(1),
  ).toEqual(['3', '1350', '1250', '90', '25', '20']);
  await click(root, '按考勤组合计');
  expect(rows()).toEqual(combined);
  expect(http.post).not.toHaveBeenCalled();
});
