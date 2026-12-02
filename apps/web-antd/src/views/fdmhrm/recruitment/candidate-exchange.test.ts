import { createApp, defineComponent, h, nextTick } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  candidateExportTsv,
  parseCandidates,
  readCandidateFile,
  templateBody,
} from './candidate-exchange-file';
import Panel from './CandidateExchangePanel.vue';
import Recruitment from './index.vue';
const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  saveText: vi.fn(),
  saveExcel: vi.fn(),
  writeFile: vi.fn(),
  manage: true,
}));
vi.mock('xlsx', async (original) => ({
  ...(await original<typeof import('xlsx')>()),
  writeFile: api.writeFile,
}));
vi.mock('#/api/request', () => ({ requestClient: api }));
vi.mock('@vben/hooks', () => ({
  useAppConfig: () => ({ apiURL: '/admin-api' }),
}));
vi.mock('@vben/access', () => ({
  useAccess: () => ({
    hasAccessByCodes: (codes: string[]) =>
      codes.every(
        (code) =>
          code === 'fdmhrm:recruitment:query' ||
          (api.manage && code === 'fdmhrm:recruitment:manage'),
      ),
  }),
}));
vi.mock('@vben/common-ui', async () => {
  const { testComponents } = await import('../employee/test-components');
  return {
    Page: testComponents().Card,
  };
});
vi.mock('./candidate-exchange-file', async (original) => ({
  ...(await original<typeof import('./candidate-exchange-file')>()),
  downloadText: api.saveText,
  downloadCandidateWorkbook: api.saveExcel,
}));
vi.mock('ant-design-vue', async () => {
  const real =
    await vi.importActual<typeof import('ant-design-vue')>('ant-design-vue');
  const { testComponents } = await import('../employee/test-components');
  const shared = testComponents();
  return {
    ...real,
    ...shared,
    Tabs: real.Tabs,
    TabPane: real.TabPane,
    Modal: defineComponent({
      props: { open: Boolean, title: String },
      emits: ['cancel'],
      setup:
        (p, { slots }) =>
        () =>
          p.open
            ? h('section', { role: 'dialog' }, [
                h('h2', p.title),
                slots.default?.(),
              ])
            : null,
    }),
    Select: defineComponent({
      props: ['value', 'options', 'disabled'],
      emits: ['update:value', 'change'],
      setup:
        (p, { emit }) =>
        () =>
          h(
            'select',
            {
              value: p.value ?? '',
              disabled: p.disabled,
              onChange: (e: Event) => {
                const val = p.options?.find(
                  (o: { value: unknown }) =>
                    String(o.value) === (e.target as HTMLSelectElement).value,
                )?.value;
                emit('update:value', val);
                emit('change', val);
              },
            },
            [
              h('option'),
              ...(p.options ?? []).map(
                (o: { label: string; value: number | string }) =>
                  h('option', { value: o.value }, o.label),
              ),
            ],
          ),
    }),
  };
});
const root = document.createElement('div');
let mounted: ReturnType<typeof createApp>;
const base = '/fdmhrm/recruitment/candidates/exchange';
const scope = {
  companies: [{ id: 2, name: '测试公司' }],
  departments: [{ id: 3, name: '测试部门' }],
  posts: [],
  scopes: [{ companyId: 2, deptId: 3 }],
};
const timeline = async () => {
  await new Promise((r) => setTimeout(r, 0));
  await nextTick();
};
function button(caption: string) {
  return [
    ...root.querySelectorAll<HTMLButtonElement>('button,[role="tab"]'),
  ].find((b) => b.textContent?.trim() === caption);
}
async function click(caption: string) {
  const b = button(caption);
  expect(b).toBeDefined();
  b!.click();
  await timeline();
}
async function fill(selector: string, value: string, kind = 'input') {
  const el = root.querySelector<HTMLInputElement | HTMLSelectElement>(
    selector,
  )!;
  el.value = value;
  el.dispatchEvent(new Event(kind));
  await nextTick();
}
function chooseFile(body: string) {
  const el = root.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(el, 'files', {
    configurable: true,
    value: [
      {
        name: '候选.tsv',
        size: body.length,
        arrayBuffer: async () => new TextEncoder().encode(body).buffer,
      },
    ],
  });
  el.dispatchEvent(new Event('change'));
}
async function page() {
  const router = createRouter({ history: createMemoryHistory(), routes: [] });
  mounted = createApp(Recruitment);
  mounted.use(router);
  mounted.mount(root);
  await timeline();
}
async function panel() {
  mounted = createApp(Panel, {
    companyId: 2,
    deptId: 3,
    scopeLabel: '测试公司 / 测试部门',
    page: 2,
    total: 43,
    ids: [10, 11],
  });
  mounted.mount(root);
  await timeline();
}
beforeEach(() => {
  vi.resetAllMocks();
  api.manage = true;
  api.get.mockImplementation(async (url, opts) => {
    if (url.endsWith('/options')) return scope;
    if (url.endsWith('/page'))
      return {
        list:
          opts.params.section === 'CANDIDATES'
            ? [{ id: 10, name: '模拟候选', company_id: 2, dept_id: 3 }]
            : [],
        total: 1,
      };
    return [];
  });
});
afterEach(() => {
  mounted?.unmount();
});

it('招聘候选页必须先选择公司和部门才能打开，可从实际入口下载无样例的版本模板', async () => {
  await page();
  await click('候选人档案');
  expect(button('候选目录导入导出')!.disabled).toBe(true);
  await fill('select[placeholder="全部公司"]', '2', 'change');
  await fill('select[placeholder="全部部门"]', '3', 'change');
  await timeline();
  await click('候选目录导入导出');
  await click('下载导入模板');
  expect(root.textContent).toContain('测试公司 / 测试部门');
  expect(api.saveText).toHaveBeenCalledWith(
    '候选目录导入模板.tsv',
    templateBody,
  );
  expect(api.post).not.toHaveBeenCalled();
});
it('仅查询角色没有候选目录批量入口', async () => {
  api.manage = false;
  await page();
  await click('候选人档案');
  expect(button('候选目录导入导出')).toBeUndefined();
});
it('逐行核实命中既有候选后确认，失败重试保留请求号，成功后显示候选编号', async () => {
  await panel();
  chooseFile(`${templateBody}人招-014\t测试候选\t0001234\t校招\r\n`);
  await timeline();
  api.post.mockResolvedValueOnce([
    {
      sourceRef: '人招-014',
      status: 'REVIEW',
      fingerprint: 'ab'.repeat(32),
      matches: [
        { candidateId: 21, name: '测试候选', maskedContact: '••••1234' },
      ],
      moreMatches: false,
      earlierSources: [],
    },
  ]);
  await click('预览 1 行');
  expect(api.post.mock.calls[0]?.[1].rows).toEqual([
    {
      sourceRef: '人招-014',
      name: '测试候选',
      contact: '0001234',
      channel: '校招',
    },
  ]);
  expect(button('确认本批逐行处置')!.disabled).toBe(true);
  await fill('[data-field="本行处置"] select', 'LINK_EXISTING', 'change');
  await fill('[data-field="已核实的既有候选"] select', '21', 'change');
  await fill('[data-field="同人核对依据编号"] input', '核验-甲');
  await fill('[data-field="本批接收工单或批准档号"] input', '人招-工单');
  api.post.mockRejectedValueOnce(new Error('回执暂未收到'));
  await click('确认本批逐行处置');
  api.post.mockResolvedValueOnce({
    schemaVersion: 'CANDIDATE_TSV_V1',
    requestKey: 'done',
    rows: [{ sourceRef: '人招-014', action: 'LINK_EXISTING', candidateId: 21 }],
  });
  await click('确认本批逐行处置');
  expect(api.post.mock.calls[1]).toEqual(api.post.mock.calls[2]);
  expect(api.post).toHaveBeenLastCalledWith(
    `${base}/confirm`,
    expect.objectContaining({
      approvalRef: '人招-工单',
      reviews: [
        expect.objectContaining({
          decision: 'LINK_EXISTING',
          existingId: 21,
          reviewRef: '核验-甲',
        }),
      ],
    }),
  );
  expect(root.textContent).toContain('候选 #21');
});
it('当前页用途导出显示准确范围、授权剔除数量，零可用行不下载', async () => {
  await panel();
  expect(root.textContent).toContain('第 2 / 3 页的 2 条');
  expect(button('导出本页 TSV')!.disabled).toBe(true);
  await fill('[data-field="导出用途"] select', 'POOL_CONTACT', 'change');
  await fill('[data-field="导出申请或用途凭据编号"] input', '授权-201');
  api.post.mockResolvedValueOnce({
    schemaVersion: 'CANDIDATE_TSV_V1',
    fields: [{ code: 'CONTACT', label: '联系方式' }],
    rows: [['0001200']],
    excluded: 1,
  });
  await click('导出本页 TSV');
  expect(api.post).toHaveBeenLastCalledWith(
    `${base}/export`,
    expect.objectContaining({
      companyId: 2,
      deptId: 3,
      purpose: 'POOL_CONTACT',
      candidateIds: [10, 11],
      approvalRef: '授权-201',
    }),
  );
  expect(api.saveText).toHaveBeenCalledWith(
    '候选目录.tsv',
    expect.stringContaining("'0001200"),
  );
  expect(root.textContent).toContain('因储备联络授权不满足而排除 1 条');
  api.post.mockResolvedValueOnce({
    schemaVersion: 'CANDIDATE_TSV_V1',
    fields: [],
    rows: [],
    excluded: 2,
  });
  await click('导出本页 Excel');
  expect(api.saveExcel).not.toHaveBeenCalled();
});
it('中文、前导零、大小写来源号及版本校验，文件和批次大小均有界', async () => {
  const parsed = parseCandidates(
    `${
      templateBody
    }人招-A\t合成甲\t000123\t校招\r\n人招-a\t合成乙\t'+86 010-012\t内推\r\n`,
  );
  expect(parsed.map((r) => r.contact)).toEqual(['000123', '+86 010-012']);
  expect(() =>
    parseCandidates(
      templateBody +
        Array.from(
          { length: 51 },
          (_, i) => '档-' + i + '\t姓名\t001\t内推',
        ).join('\n'),
    ),
  ).toThrow('50');
  expect(() =>
    parseCandidates(
      `${templateBody}同档\t合成甲\t001\t内推\n同档\t合成乙\t002\t校招`,
    ),
  ).toThrow('重复');
  expect(() =>
    parseCandidates(templateBody.replace('CANDIDATE_TSV_V1', 'V0')),
  ).toThrow('版本');
  await expect(
    readCandidateFile({ name: '大文件.tsv', size: 200_000 } as File),
  ).rejects.toThrow('128');
  await expect(
    readCandidateFile({ name: '宏.xlsm', size: 10 } as File),
  ).rejects.toThrow(/UTF-8/);
  await expect(
    readCandidateFile({
      name: '异常.tsv',
      size: 1,
      arrayBuffer: async () => Uint8Array.from([255]).buffer,
    } as File),
  ).rejects.toThrow(/UTF-8/);
});
it('tSV 对导出输入里的公式起始符、嵌入换行、引号和电话号码安全输出', () => {
  const out = candidateExportTsv({
    schemaVersion: 'CANDIDATE_TSV_V1',
    excluded: 0,
    fields: [
      { code: 'NAME', label: '姓名' },
      { code: 'CONTACT', label: '联系方式' },
      { code: 'CHANNEL', label: '来源' },
    ],
    rows: [
      [' =SUM(1,2)', '001234', '内推\n首次'],
      ['@link', '+86100', '带"引号"'],
    ],
  });
  expect(out).toContain(`"' =SUM(1,2)"`);
  expect(out).toContain(`"'001234"`);
  expect(out).toContain(`"'@link"`);
  expect(out).toContain(`"'+86100"`);
  expect(out).toContain('"内推 首次"');
  expect(out).toContain('"带""引号"""');
  expect(out.trimEnd().split('\r\n')).toHaveLength(3);
});
it('实际构造的 Excel 工作簿用文本单元格保存联系方式和疑似公式，不含公式节点', async () => {
  const original = await vi.importActual<
    typeof import('./candidate-exchange-file')
  >('./candidate-exchange-file');
  await original.downloadCandidateWorkbook({
    schemaVersion: 'CANDIDATE_TSV_V1',
    fields: [
      { code: 'NAME', label: '姓名' },
      { code: 'CONTACT', label: '联系方式' },
    ],
    excluded: 0,
    rows: [['=SUM(1,2)', '00123']],
  });
  const book = api.writeFile.mock.calls[0]?.[0];
  const x = await import('xlsx');
  const saved = x.read(x.write(book, { type: 'array', bookType: 'xlsx' }), {
    type: 'array',
    cellNF: true,
  }).Sheets['候选目录']!;
  expect(saved.A2).toMatchObject({ t: 's', v: '=SUM(1,2)' });
  expect(saved.B2).toMatchObject({ t: 's', v: '00123', z: '@' });
  expect(saved.A2?.f).toBeUndefined();
});
