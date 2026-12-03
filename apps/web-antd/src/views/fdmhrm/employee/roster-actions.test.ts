import { createApp, nextTick } from 'vue';

import { expect, it, vi } from 'vitest';

import RosterExport from './RosterExport.vue';
import RosterImport from './RosterImport.vue';
const api = vi.hoisted(() => ({
  getHrmUserOptions: vi.fn(),
  getUnboundRosterAccounts: vi.fn(),
  getRosterReceiptLines: vi.fn(),
  previewRoster: vi.fn(),
  confirmRoster: vi.fn(),
  getRosterHistory: vi.fn(),
  extractRoster: vi.fn(),
  getRosterExports: vi.fn(),
}));
const book = vi.hoisted(() => ({
  writeFile: vi.fn(),
  utils: {
    aoa_to_sheet: vi.fn(),
    book_new: vi.fn(),
    book_append_sheet: vi.fn(),
  },
}));
vi.mock('#/api/fdmhrm/roster', () => api);
vi.mock('#/api/fdmhrm/directory', () => api);
vi.mock('xlsx', () => book);
vi.mock('ant-design-vue', async () => {
  const { testComponents } = await import('./test-components');
  return testComponents();
});
const dir = {
  companies: [{ id: 2, name: '组织' }],
  departments: [{ id: 3, name: '部门', parentId: 0 }],
  posts: [{ id: 5, name: '岗位', code: 'OPS' }],
  scopes: [{ companyId: 2, deptId: 3 }],
};
const tick = async () => {
  await Promise.resolve();
  await nextTick();
  await nextTick();
};
function btn(root: Element, label: string) {
  return [...root.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  )!;
}
function type(input: HTMLInputElement, value: string) {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
async function selectMode(host: Element, mode: 'ENTRY' | 'EXISTING_STAFF') {
  const picker = host.querySelector<HTMLSelectElement>(
    '[aria-label=建档类型]',
  )!;
  picker.value = mode;
  picker.dispatchEvent(new Event('change'));
  await tick();
}

it('存量在岗必须由服务回显类型才能提交，模式独立保存待核名单，重试使用同一凭据', async () => {
  api.getRosterHistory.mockResolvedValue([]);
  const confirmCount = api.confirmRoster.mock.calls.length;
  const line = { lineNo: 1, issues: [], postId: 5, postName: '岗位' };
  api.previewRoster.mockResolvedValueOnce({
    previewHash: 'old-server',
    lines: [line],
  });
  api.previewRoster.mockResolvedValue({
    importMode: 'EXISTING_STAFF',
    previewHash: 'existing-v1',
    lines: [line],
  });
  api.confirmRoster
    .mockRejectedValueOnce(new Error('网络暂时中断'))
    .mockResolvedValueOnce(73);
  const host = document.createElement('div');
  const app = createApp(RosterImport, {
    directory: dir,
    companyId: 2,
    deptId: 3,
  });
  app.mount(host);
  try {
    const fields = () => host.querySelectorAll<HTMLInputElement>('label input');
    type(fields()[0]!, '入职批准');
    type(fields()[1]!, 'A01\t甲\tOPS\t2026-01-01');
    await tick();
    await selectMode(host, 'EXISTING_STAFF');
    expect(fields()[0]?.value).toBe('');
    expect(fields()[1]?.value).toBe('');
    expect(host.textContent).toContain('在岗确认日');
    expect(host.textContent).toContain('实际入职日期留空');
    type(fields()[0]!, '存量核准');
    type(fields()[1]!, 'B02\t乙\tOPS\t2026-02-25');
    await tick();
    btn(host, '预览分岗').click();
    await tick();
    expect(host.textContent).toContain('服务未确认所选建档类型');
    expect(btn(host, '确认登记存量在岗')).toBeUndefined();
    expect(api.confirmRoster.mock.calls.length).toBe(confirmCount);

    btn(host, '预览分岗').click();
    await tick();
    expect(btn(host, '确认登记存量在岗').disabled).toBe(true);
    await selectMode(host, 'ENTRY');
    expect(fields()[0]?.value).toBe('入职批准');
    expect(fields()[1]?.value).toContain('A01');
    expect(btn(host, '确认整批建档')).toBeUndefined();
    await selectMode(host, 'EXISTING_STAFF');
    expect(fields()[0]?.value).toBe('存量核准');
    expect(fields()[1]?.value).toContain('B02');
    expect(btn(host, '确认登记存量在岗')).toBeUndefined();
    btn(host, '预览分岗').click();
    await tick();
    expect(api.previewRoster).toHaveBeenLastCalledWith(
      expect.objectContaining({
        importMode: 'EXISTING_STAFF',
        evidenceRef: '存量核准',
        rows: [
          {
            employeeNo: 'B02',
            name: '乙',
            postCode: 'OPS',
            effectiveDate: '2026-02-25',
            userId: undefined,
          },
        ],
      }),
    );
    const check = host.querySelector<HTMLInputElement>('input[type=checkbox]')!;
    check.checked = true;
    check.dispatchEvent(new Event('change'));
    await tick();
    btn(host, '确认登记存量在岗').click();
    await tick();
    btn(host, '确认登记存量在岗').click();
    await tick();
    const calls = api.confirmRoster.mock.calls.slice(confirmCount);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual(calls[1]);
    expect(calls[0]?.[0]).toMatchObject({
      roster: { importMode: 'EXISTING_STAFF' },
      previewHash: 'existing-v1',
    });
    expect(host.textContent).toContain('已为 1 人登记存量在岗');
  } finally {
    app.unmount();
    api.confirmRoster.mockReset();
    api.previewRoster.mockReset();
  }
});

it('历史按回执行的实际类型展示入职或在岗确认日，范围外保持未知', async () => {
  api.getRosterHistory.mockResolvedValueOnce([{ id: 9 }]);
  api.getRosterReceiptLines.mockResolvedValueOnce([
    {
      lineNo: 1,
      name: '甲',
      reason: 'EXISTING_STAFF',
      effectiveDate: '2026-02-25',
      entryDate: null,
    },
    { lineNo: 2, name: '乙', entryDate: '2025-10-01' },
    {
      lineNo: 3,
      name: null,
      reason: null,
      entryDate: null,
      effectiveDate: null,
    },
  ]);
  const host = document.createElement('div');
  const app = createApp(RosterImport, {
    directory: dir,
    companyId: 2,
    deptId: 3,
  });
  app.mount(host);
  try {
    await tick();
    btn(host, '查看批次明细').click();
    await tick();
    const rows = host.querySelectorAll('table:last-of-type tr');
    expect(
      [...rows[0]!.querySelectorAll('td')].slice(-2).map((c) => c.textContent),
    ).toEqual(['2026-02-25', '—']);
    expect(rows[0]?.textContent).toContain('存量在岗登记');
    expect(
      [...rows[1]!.querySelectorAll('td')].slice(-2).map((c) => c.textContent),
    ).toEqual(['—', '2025-10-01']);
    expect(rows[1]?.textContent).toContain('入职建档');
    expect(rows[2]?.textContent).toContain('当前部门范围不可见');
    expect(rows[2]?.textContent).not.toContain('入职建档');
  } finally {
    app.unmount();
  }
});
it('can add a real directory role and verified departmental account to the pending list without committing it', async () => {
  api.getRosterHistory.mockResolvedValue([]);
  api.getHrmUserOptions.mockResolvedValue([{ id: 71, name: '甲' }]);
  const app = createApp(RosterImport, {
    directory: dir,
    companyId: 2,
    deptId: 3,
    postId: 5,
  });
  const host = document.createElement('div');
  app.mount(host);
  try {
    btn(host, '选择岗位逐人录入').click();
    await tick();
    const group = host.querySelector('.rounded.border')!;
    const fields = group.querySelectorAll<HTMLInputElement>('label input');
    type(fields[0]!, '00052');
    type(fields[1]!, '甲');
    type(fields[2]!, '2026-02-02');
    btn(host, '查本部门账号').click();
    await tick();
    expect(api.getHrmUserOptions).toHaveBeenCalledWith(2, 3, '');
    const account = group.querySelectorAll('select')[1]!;
    account.value = '71';
    account.dispatchEvent(new Event('change'));
    await tick();
    btn(host, '加入待核名单').click();
    await tick();
    const inputs = host.querySelectorAll<HTMLInputElement>('label input');
    expect(inputs[1]?.value).toBe('00052\t甲\tOPS\t2026-02-02\t71');
    expect(api.confirmRoster).not.toHaveBeenCalled();
  } finally {
    app.unmount();
  }
});
it('从本部门未建档账号起草一行，手选正式岗位并补全工号、生效日后才加入名单', async () => {
  api.getRosterHistory.mockResolvedValue([]);
  const account = {
    accountId: 71,
    accountName: '账号甲',
    accountPosts: [{ postId: 5, code: 'OPS', name: '岗位' }],
  };
  api.getUnboundRosterAccounts
    .mockResolvedValueOnce({ items: [account], nextAfterId: 71 })
    .mockResolvedValueOnce({ items: [], nextAfterId: null })
    .mockResolvedValueOnce({ items: [account], nextAfterId: null });
  const host = document.createElement('div');
  const app = createApp(RosterImport, {
    directory: dir,
    companyId: 2,
    deptId: 3,
  });
  app.mount(host);
  try {
    btn(host, '从本部门未建档账号选人').click();
    await tick();
    expect(api.getUnboundRosterAccounts).toHaveBeenLastCalledWith(2, 3, 0);
    btn(host, '下一页').click();
    await tick();
    expect(api.getUnboundRosterAccounts).toHaveBeenLastCalledWith(2, 3, 71);
    expect(host.textContent).toContain('本页没有尚未绑定员工档案');
    btn(host, '上一页').click();
    await tick();
    btn(host, '带入此账号').click();
    await tick();
    const entry = host.querySelector('.rounded.border')!;
    const fields = entry.querySelectorAll<HTMLInputElement>('label input');
    expect(fields[1]?.value).toBe('账号甲');
    expect(fields[0]?.value).toBe('');
    expect(fields[2]?.value).toBe('');
    expect(btn(host, '加入待核名单').disabled).toBe(true);
    type(fields[0]!, 'A0001');
    type(fields[2]!, '2026-12-01');
    await tick();
    expect(btn(host, '加入待核名单').disabled).toBe(true);
    btn(host, '选用岗位为主岗').click();
    await tick();
    btn(host, '加入待核名单').click();
    await tick();
    expect(
      host.querySelectorAll<HTMLInputElement>('label input')[1]?.value,
    ).toBe('A0001\t账号甲\tOPS\t2026-12-01\t71');
    expect(api.confirmRoster).not.toHaveBeenCalled();
  } finally {
    app.unmount();
  }
});

it('keeps pending lists in their original company and department when switching scopes', async () => {
  api.getRosterHistory.mockResolvedValue([]);
  const directory = {
    ...dir,
    departments: [...dir.departments, { id: 4, name: '另一部', parentId: 0 }],
    scopes: [{ companyId: 2, deptId: null }],
  };
  const app = createApp(RosterImport, { directory, companyId: 2, deptId: 3 });
  const host = document.createElement('div');
  app.mount(host);
  try {
    const inputs = () => host.querySelectorAll<HTMLInputElement>('label input');
    const department = host.querySelectorAll('select')[1]!;
    type(inputs()[0]!, '字号001');
    type(inputs()[1]!, '0001\t甲\tHR\t2026-01-01');
    await tick();
    department.value = '4';
    department.dispatchEvent(new Event('change'));
    await tick();
    expect(inputs()[0]?.value).toBe('');
    expect(inputs()[1]?.value).toBe('');
    type(inputs()[0]!, '另一部名单');
    await tick();
    department.value = '3';
    department.dispatchEvent(new Event('change'));
    await tick();
    expect(inputs()[0]?.value).toBe('字号001');
    expect(inputs()[1]?.value).toContain('0001');
    expect(btn(host, '确认整批建档')).toBeUndefined();
  } finally {
    app.unmount();
  }
});
it('requires a verified preview and preserves the confirmation key on a transport retry', async () => {
  api.getRosterHistory.mockResolvedValue([]);
  api.previewRoster.mockResolvedValue({
    previewHash: 'signature',
    lines: [{ lineNo: 1, postId: 5, postName: '岗位', issues: [] }],
  });
  api.confirmRoster
    .mockRejectedValueOnce(new Error('响应超时'))
    .mockResolvedValue(12);
  const host = document.createElement('div');
  const app = createApp(RosterImport, {
    directory: dir,
    companyId: 2,
    deptId: 3,
  });
  app.mount(host);
  try {
    const [source, body] = host.querySelectorAll('label input');
    type(source as HTMLInputElement, '已签名清单');
    type(body as HTMLInputElement, '007\t示例甲\tOPS\t2026-02-01');
    await tick();
    btn(host, '预览分岗').click();
    await tick();
    expect(api.previewRoster.mock.calls[0]?.[0].rows[0].employeeNo).toBe('007');
    expect(btn(host, '确认整批建档').disabled).toBe(true);
    const check = host.querySelector<HTMLInputElement>('input[type=checkbox]')!;
    check.checked = true;
    check.dispatchEvent(new Event('change', { bubbles: true }));
    await tick();
    expect(btn(host, '确认整批建档').disabled).toBe(false);
    btn(host, '确认整批建档').click();
    await tick();
    expect(api.confirmRoster).toHaveBeenCalledTimes(1);
    btn(host, '确认整批建档').click();
    await tick();
    expect(api.confirmRoster).toHaveBeenCalledTimes(2);
    expect(api.confirmRoster.mock.calls[0]?.[0]).toEqual(
      api.confirmRoster.mock.calls[1]?.[0],
    );
    expect(host.textContent).toContain('批次 #12');
  } finally {
    app.unmount();
  }
});
it('downloads the audited position extract with employee numbers as text', async () => {
  api.getRosterExports.mockResolvedValue([]);
  api.extractRoster.mockResolvedValue({
    auditId: 19,
    nextAfterId: null,
    rows: [
      {
        employeeNo: '0007',
        name: '员工',
        company: '公司',
        department: '部门',
        post: '岗位',
        kind: 'SECONDARY',
        startDate: '2025-01-01',
      },
    ],
  });
  const host = document.createElement('div');
  const app = createApp(RosterExport, {
    directory: dir,
    companyId: 2,
    deptId: 3,
    postId: 5,
    asOf: '2026-02-01',
  });
  app.mount(host);
  try {
    type(host.querySelector('label input')!, '核对试点岗位');
    await tick();
    btn(host, '导出任职名册').click();
    await vi.waitFor(() => expect(book.writeFile).toHaveBeenCalled());
    expect(api.extractRoster).toHaveBeenCalledWith({
      companyId: 2,
      deptId: 3,
      postId: 5,
      asOf: '2026-02-01',
      purpose: '核对试点岗位',
      afterId: 0,
    });
    expect(book.utils.aoa_to_sheet.mock.calls[0]?.[0][1]).toEqual([
      '0007',
      '员工',
      '公司',
      '部门',
      '岗位',
      '兼岗',
      '2025-01-01',
      '',
    ]);
  } finally {
    app.unmount();
  }
});
