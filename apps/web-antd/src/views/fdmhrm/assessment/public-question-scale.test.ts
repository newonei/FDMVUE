import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

import { expect, it, vi } from 'vitest';

const html = readFileSync(
  resolve(
    process.cwd(),
    '../FDMServer/yudao-module-fdmhrm/src/main/resources/fdmhrm/assessment-session.html',
  ),
  'utf8',
);

function openSession(task: Record<string, unknown>) {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const fetch = vi.fn(async () => ({
    ok: true,
    json: async () => ({ code: 0, data: task }),
  }));
  const location = { hash: '#token=fixture', pathname: '/assessment-session' };
  runInNewContext(page.querySelector('script')!.textContent!, {
    document: page,
    location,
    URLSearchParams,
    fetch,
  });
  return { page, fetch };
}
const questions = [
  {
    key: 'case',
    prompt: '证据是否齐备',
    format: 'CASE',
    maxScore: 2,
    choices: [],
  },
  { key: 'old', prompt: '选取材料', format: 'SINGLE', choices: ['A', 'B'] },
];

it('候选人开始作答时可见本卷的逐题满分，提交待双评期间隐藏结果', async () => {
  const { page, fetch } = openSession({ status: 'ISSUED', questions });
  await vi.waitFor(() =>
    expect(page.querySelectorAll('legend')).toHaveLength(2),
  );
  expect(
    [...page.querySelectorAll('legend')].map((n) => n.textContent),
  ).toEqual(['证据是否齐备（满分 2 分）', '选取材料（满分 5 分）']);
  expect(page.querySelector<HTMLElement>('#result')!.hidden).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(1);
  const pending = openSession({
    status: 'SUBMITTED',
    receipt: 'R-1',
    questions,
  }).page;
  await vi.waitFor(() =>
    expect(pending.querySelector('#state')!.textContent).toContain('R-1'),
  );
  expect(pending.querySelector<HTMLElement>('#result')!.hidden).toBe(true);
  expect(pending.querySelector('#scores')!.textContent).toBe('');
});

it('完成及异议结果回执同时显示真实满分、原始得分和当前总分；缺历史分数时标明待核', async () => {
  const { page } = openSession({
    status: 'REVIEWED',
    receipt: 'R-2',
    questions,
    questionScores: { case: 2, old: 5 },
    originalScores: { case: 1.5, old: 5 },
    scoreTotal: 7,
    originalTotal: 6.5,
    maximumTotal: 7,
    appeal: { status: 'AMENDED', decisionNote: '已核对' },
  });
  await vi.waitFor(() =>
    expect(page.querySelectorAll('#scores li')).toHaveLength(2),
  );
  expect(page.querySelector('#scoreTotal')!.textContent).toContain(
    '当前总分 7 / 7（原总分 6.5）',
  );
  expect(page.querySelector('#scores')!.textContent).toContain(
    '2 / 2（原评分 1.5）',
  );
  expect(page.querySelector('#scores')!.textContent).toContain('5 / 5');
  expect(page.querySelector('#appealState')!.textContent).toContain(
    '评分已更正',
  );
  expect(page.querySelector<HTMLElement>('#appeal')!.hidden).toBe(true);
  const legacy = openSession({
    status: 'REVIEWED',
    receipt: 'R-3',
    questions,
  }).page;
  await vi.waitFor(() =>
    expect(legacy.querySelector('#scoreTotal')!.textContent).toBe('总分待核'),
  );
  expect(legacy.querySelector('#scores')!.textContent).toContain('待核 / 2');
  expect(legacy.querySelector<HTMLElement>('#appeal')!.hidden).toBe(false);
});
