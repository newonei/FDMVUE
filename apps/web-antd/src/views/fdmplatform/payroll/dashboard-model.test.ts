import { describe, expect, it } from 'vitest';

import {
  dashboardOrganizations,
  dashboardPeriods,
  payrollQueryWindows,
} from './dashboard-model';

function payroll(month: string, gross: number, net: number, people: number) {
  return {
    gross,
    income: { employerFund: 100, employerSocial: 200 },
    month,
    net,
    people,
  };
}

describe('薪酬看板按期统计', () => {
  it('切换粒度时保留历史区间，工资缺期留空，已录入的零额保留', () => {
    const range = { endMonth: '2026-04', startMonth: '2025-11' };
    const source = [
      payroll('2025-11', 10_000, 8000, 1),
      payroll('2025-12', 20_000, 12_000, 3),
      payroll('2026-04', 0, 0, 1),
    ];
    expect(
      dashboardPeriods(range, 'month', source).map(({ label, gross }) => [
        label,
        gross,
      ]),
    ).toEqual([
      ['2025-11', 10_000],
      ['2025-12', 20_000],
      ['2026-01', null],
      ['2026-02', null],
      ['2026-03', null],
      ['2026-04', 0],
    ]);
    const quarters = dashboardPeriods(range, 'quarter', source);
    expect(
      quarters.map(({ label, gross, expectedMonths }) => [
        label,
        gross,
        expectedMonths,
      ]),
    ).toEqual([
      ['2025 Q4', 30_000, 2],
      ['2026 Q1', null, 3],
      ['2026 Q2', 0, 1],
    ]);
    expect(quarters[0]).toMatchObject({
      averageNet: 5000,
      cashGross: 29_400,
      employer: 600,
      net: 20_000,
      people: 4,
    });
    expect(
      dashboardPeriods(range, 'year', source).map(({ label }) => label),
    ).toEqual(['2025年', '2026年']);
  });

  it('季度环比和同比使用相同的月位置，缺月模式不同则不计算', () => {
    const range = { endMonth: '2026-11', startMonth: '2026-10' };
    const current = payroll('2026-10', 3000, 2000, 1);
    const july = payroll('2026-07', 2000, 1000, 1);
    const august = payroll('2026-08', 3000, 2000, 1);
    const october = payroll('2025-10', 1000, 500, 1);
    expect(
      dashboardPeriods(range, 'quarter', [current, july, august, october])[0],
    ).toMatchObject({ previous: { gross: 1000 }, priorPeriod: undefined });
    expect(
      dashboardPeriods(range, 'quarter', [current, july, october])[0]
        ?.priorPeriod?.gross,
    ).toBe(2000);
  });

  it('长历史按连续且不重叠的 120 个月分批', () => {
    expect(
      payrollQueryWindows({ endMonth: '2026-04', startMonth: '2000-01' }),
    ).toEqual([
      { endMonth: '2009-12', startMonth: '2000-01' },
      { endMonth: '2019-12', startMonth: '2010-01' },
      { endMonth: '2026-04', startMonth: '2020-01' },
    ]);
  });

  it('地区未填写具有独立筛选值，跨区域同名部门保留各自身份', () => {
    const row = {
      company: '示例公司',
      department: '研发',
      gross: 2000,
      month: '2026-10',
      net: 1000,
      people: 1,
    };
    const source = [row, { ...row, region: '示例区域' }];
    expect(dashboardOrganizations(source, 'department')).toHaveLength(2);
    expect(dashboardOrganizations(source, 'company')[0]).toMatchObject({
      gross: 4000,
    });
    expect(dashboardOrganizations(source, 'region')).toContainEqual(
      expect.objectContaining({
        label: '区域未填写',
        organization: { region: '' },
      }),
    );
  });
});
