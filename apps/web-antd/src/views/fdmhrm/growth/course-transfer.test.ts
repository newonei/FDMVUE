import type { TransferColumn, TransferRow } from '#/api/fdmhrm/course-transfer';

import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as x from 'xlsx';

import { courseDictionaryVersion } from '#/api/fdmhrm/course-transfer';

import Catalog from './Catalog.vue';
import {
  buildCourseWorkbook,
  courseColumns,
  readCourseRows,
  readCourseWorkbook,
} from './course-workbook';
import CourseTransfer from './CourseTransfer.vue';
const mock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient: mock }));
vi.mock('ant-design-vue', async () => {
  const loaded = await import('../employee/test-components');
  const controls = loaded.testComponents();
  return {
    ...controls,
    Row: controls.Card,
    Col: controls.Card,
    InputNumber: controls.Input,
  };
});
it('从现有岗位能力与课程页以所选组织打开目录导出，保持只读', async () => {
  mock.get.mockImplementation(async (url: string) => {
    if (url.endsWith('/directory/options'))
      return {
        companies: [{ id: 2, name: '试点公司' }],
        departments: [{ id: 3, name: '试点部门', parentId: 0 }],
        posts: [],
        scopes: [{ companyId: 2, deptId: 3 }],
      };
    if (url.endsWith('/catalog')) return { standards: [], courses: [] };
    if (url.endsWith('/history')) return [];
    throw new Error(url);
  });
  const app = createApp(Catalog, { manage: false });
  const el = document.createElement('main');
  app.mount(el);
  cleanup = () => app.unmount();
  await vi.waitFor(() =>
    expect(button(el, '课程导入与导出')?.disabled).toBe(false),
  );
  button(el, '课程导入与导出')!.click();
  await tick();
  expect(el.textContent).toContain('试点公司 · 试点部门');
  expect(mock.get).toHaveBeenCalledWith(
    '/fdmhrm/growth/course-transfer/history',
    { params: { companyId: 2, deptId: 3, before: 0 } },
  );
  expect(button(el, '选择 XLSX 文件')).toBeUndefined();
});
const columns: TransferColumn[] = courseColumns.map((field, i) => ({
  field,
  label: [
    '已有课程编号',
    '岗位编码',
    '能力名称',
    '目标等级',
    '课程名称',
    '实践要求',
    '材料或入口',
    '预计分钟',
    '当前状态',
  ][i]!,
  description: '录入规则',
}));
const row: TransferRow = {
  courseId: '',
  postCode: '001',
  skill: '分析',
  targetLevel: '2',
  title: '核对成本',
  practice: '完成实践',
  resource: '原材料',
  minutes: '20',
  status: '',
};
function file(wb: x.WorkBook): File {
  const data = x.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return {
    name: '课程.xlsx',
    size: data.byteLength,
    arrayBuffer: async () => data,
  } as File;
}
let cleanup: (() => void) | undefined;
beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup?.());
it('导出保留前导零与文本，超过100行分工作表，真实公式拒绝导入', async () => {
  const rows = Array.from({ length: 101 }, (_, i) => ({
    ...row,
    courseId: String(i + 1),
    title: i === 0 ? '=原课文本' : `课${i}`,
    status: 'PUBLISHED',
  }));
  const wb = await buildCourseWorkbook(
    columns,
    courseDictionaryVersion,
    rows,
    [],
  );
  expect(wb.Sheets['岗位课程-1']!.E2?.t).toBe('s');
  expect(wb.Sheets['岗位课程-1']!.E2?.f).toBeUndefined();
  const parsed = await readCourseWorkbook(file(wb));
  expect(parsed.sheets).toEqual(['岗位课程-1', '岗位课程-2']);
  const read = await readCourseRows(parsed.wb, parsed.sheets[0]!);
  expect(read).toHaveLength(100);
  expect(read[0]).toEqual(rows[0]);
  expect(await readCourseRows(parsed.wb, parsed.sheets[1]!)).toHaveLength(1);
  wb.Sheets['岗位课程-1']!.E2 = { f: '1+1', t: 'n', v: 2 };
  const formula = await readCourseWorkbook(file(wb));
  await expect(readCourseRows(formula.wb, '岗位课程-1')).rejects.toThrow(
    '公式',
  );
});
it('字典与工作表格式不匹配拒绝导入，实际资源链接可保存为文本', async () => {
  const wb = await buildCourseWorkbook(
    columns,
    courseDictionaryVersion,
    [{ ...row, resource: 'https://example.org/course' }],
    [],
  );
  const result = await readCourseRows(wb, '岗位课程');
  expect(result[0]?.resource).toBe('https://example.org/course');
  wb.Sheets['字段字典']!.B1.v = 'OLD';
  await expect(readCourseWorkbook(file(wb))).rejects.toThrow('版本');
});
async function tick() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
const button = (el: HTMLElement, t: string) =>
  [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === t);
async function mount(manage: boolean) {
  const dept = ref(3);
  const el = document.createElement('main');
  const write = ref(manage);
  mock.get.mockResolvedValue([]);
  const app = createApp(
    defineComponent({
      setup: () => () =>
        h(CourseTransfer, {
          companyId: 2,
          deptId: dept.value,
          manage: write.value,
          scopeLabel: '测试部门',
        }),
    }),
  );
  app.mount(el);
  cleanup = () => app.unmount();
  await tick();
  return { el, dept, write };
}
it('只读人员有导出入口，不显示选文件或确认写入', async () => {
  const { el } = await mount(false);
  expect(button(el, '导出本组织课程')).toBeDefined();
  expect(button(el, '选择 XLSX 文件')).toBeUndefined();
  expect(mock.post).not.toHaveBeenCalled();
});
it('必须核对预览才可提交，网络重试保持相同批次请求号，撤权立即移除写入界面', async () => {
  const { el, write } = await mount(true);
  const wb = await buildCourseWorkbook(
    columns,
    courseDictionaryVersion,
    [row],
    [],
  );
  const input = el.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { value: [file(wb)] });
  input.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(button(el, '逐行预览')?.disabled).toBe(false));
  mock.post.mockResolvedValueOnce({
    previewHash: 'e'.repeat(64),
    lines: [
      {
        lineNo: 2,
        action: 'CREATE',
        standardId: 4,
        criterion: '真实练习',
        postName: '运营岗',
        issues: [],
      },
    ],
  });
  button(el, '逐行预览')!.click();
  await vi.waitFor(() => expect(el.textContent).toContain('真实练习'));
  const confirm = button(el, '确认本批导入')!;
  expect(confirm.disabled).toBe(true);
  const check = el.querySelector<HTMLInputElement>('input[type=checkbox]')!;
  check.checked = true;
  check.dispatchEvent(new Event('change'));
  await tick();
  mock.post.mockRejectedValueOnce(new Error('连接中断'));
  confirm.click();
  await vi.waitFor(() => expect(el.textContent).toContain('连接中断'));
  const first = mock.post.mock.calls[1]![1];
  expect(first.input).toEqual({
    companyId: 2,
    deptId: 3,
    dictionaryVersion: courseDictionaryVersion,
    rows: [row],
  });
  mock.post.mockResolvedValueOnce({
    id: 4,
    dictionaryVersion: courseDictionaryVersion,
    columns,
    actorId: 7,
    createdAt: '2025-01-01',
    lines: [],
  });
  confirm.click();
  await vi.waitFor(() => expect(el.textContent).toContain('批次 #4'));
  expect(mock.post.mock.calls[2]![1].requestKey).toBe(first.requestKey);
  write.value = false;
  await tick();
  expect(button(el, '选择 XLSX 文件')).toBeUndefined();
  expect(el.textContent).not.toContain('真实练习');
});
