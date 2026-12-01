import { describe, expect, it } from 'vitest';

import {
  dashboardLatestMonth,
  dashboardOrganizations,
  dashboardPeriods,
  dashboardTotals,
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
  it('六组员工工资保持来源符号，并与扣除单位缴费后的应发对账', () => {
    const summary = dashboardTotals([
      {
        ...payroll('2026-04', 2578, 2100, 1),
        income: {
          adjustment: -12,
          attendanceDeduction: -17,
          base: 1250,
          beeAward: 30,
          bonus: 80,
          commission: 500,
          employerFund: 150,
          employerSocial: 300,
          grade: 120,
          otherAddition: 5,
          otherAllowance: 20,
          performance: 90,
          performanceBase: 120,
          priorBonus: 20,
          shiftAllowance: 10,
          tenurePay: 30,
        },
      },
    ]);
    expect(summary).toMatchObject({
      cashGross: 2128,
      employerFund: 150,
      employerSocial: 300,
    });
    expect(summary.composition).toEqual({
      amounts: {
        allowance: 23,
        attendanceDeduction: -17,
        bonus: 130,
        commission: 500,
        fixed: 1400,
        performance: 90,
      },
      difference: 2,
      total: 2126,
    });
  });

  it('工资项目缺失时保留核对差额及其独立金额', () => {
    const totals = dashboardTotals([
      { ...payroll('2026-04', 1950, 1900, 1), income: { employerFund: 50 } },
    ]);
    expect(totals.composition).toEqual({
      amounts: {
        allowance: 0,
        attendanceDeduction: 0,
        bonus: 0,
        commission: 0,
        fixed: 0,
        performance: 0,
      },
      difference: 1900,
      total: 0,
    });
  });

  it('最近工资月取所选范围内最后有记录月，只与紧邻的上月比较', () => {
    const range = { startMonth: '2026-05', endMonth: '2026-06' };
    const source = [
      payroll('2026-07', 2000, 1500, 1),
      payroll('2026-05', 1800, 1400, 2),
      payroll('2026-04', 1300, 900, 1),
    ];
    expect(dashboardLatestMonth(range, source)).toMatchObject({
      current: { cashGross: 1500, net: 1400, people: 2 },
      month: '2026-05',
      previous: { cashGross: 1000, net: 900 },
    });
    expect(
      dashboardLatestMonth(range, source.slice(0, 2)).previous.net,
    ).toBeNull();
    expect(dashboardLatestMonth(range, [source[0]!]).current.net).toBeNull();
    expect(dashboardPeriods(range, 'month', source)).toHaveLength(2);
  });

  it('切换粒度时保留历史区间，工资缺期留空，已录入的零额保留', () => {
    const range = { endMonth: '2026-04', startMonth: '2025-11' };
    const source = [
      {
        ...payroll('2025-11', 10_000, 8000, 1),
        income: { commission: 1000, employerFund: 100, employerSocial: 200 },
      },
      {
        ...payroll('2025-12', 20_000, 12_000, 3),
        income: { commission: 2500, employerFund: 100, employerSocial: 200 },
      },
      { ...payroll('2026-04', 0, 0, 1), income: { commission: 0 } },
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
      composition: {
        amounts: { commission: 3500 },
        difference: 25_900,
        total: 3500,
      },
      employerFund: 200,
      employerSocial: 400,
      net: 20_000,
      people: 4,
    });
    expect(quarters[1]).toMatchObject({
      cashGross: null,
      composition: {
        amounts: { commission: null, fixed: null },
        difference: null,
        total: null,
      },
      employerFund: null,
      employerSocial: null,
      net: null,
    });
    expect(quarters[2]?.composition).toMatchObject({
      amounts: { commission: 0, fixed: 0 },
      difference: 0,
      total: 0,
    });
    expect(
      dashboardPeriods(range, 'year', source).map(({ composition, label }) => [
        label,
        composition.amounts.commission,
        composition.difference,
      ]),
    ).toEqual([
      ['2025年', 3500, 25_900],
      ['2026年', 0, 0],
    ]);
  });

  it('季度环比和同比使用相同的月位置，缺月模式不同则不计算', () => {
    const range = { endMonth: '2026-11', startMonth: '2026-10' };
    const current = {
      ...payroll('2026-10', 3000, 2000, 1),
      income: { bonus: 2000 },
    };
    const july = {
      ...payroll('2026-07', 2000, 1000, 1),
      income: { bonus: 1500 },
    };
    const august = payroll('2026-08', 3000, 2000, 1);
    const october = {
      ...payroll('2025-10', 1000, 500, 1),
      income: { bonus: 1100 },
    };
    expect(
      dashboardPeriods(range, 'quarter', [current, july, august, october])[0],
    ).toMatchObject({
      composition: { amounts: { bonus: 2000 }, difference: 1000 },
      previous: {
        composition: { amounts: { bonus: 1100 }, difference: -100 },
        endMonth: '2025-11',
        gross: 1000,
        startMonth: '2025-10',
      },
      priorPeriod: undefined,
    });
    expect(
      dashboardPeriods(range, 'quarter', [current, july, october])[0]
        ?.priorPeriod,
    ).toMatchObject({
      composition: { amounts: { bonus: 1500 }, difference: 500 },
      endMonth: '2026-08',
      gross: 2000,
      startMonth: '2026-07',
    });
  });

  it('年度构成按金额加总跨季度记录，正负考勤项保留相同方向', () => {
    const range = { endMonth: '2026-04', startMonth: '2026-01' };
    const source = [
      {
        ...payroll('2026-01', 1100, 900, 1),
        income: { attendanceDeduction: -100, base: 1000, employerSocial: 200 },
      },
      {
        ...payroll('2026-04', 2140, 2040, 1),
        income: { attendanceDeduction: 40, base: 2000, employerFund: 100 },
      },
      {
        ...payroll('2025-01', 880, 880, 1),
        income: { attendanceDeduction: -20, base: 900 },
      },
      {
        ...payroll('2025-04', 508, 508, 1),
        income: { attendanceDeduction: 8, base: 500 },
      },
    ];
    expect(
      dashboardPeriods(range, 'quarter', source)[1]?.composition,
    ).toMatchObject({
      amounts: { attendanceDeduction: 40 },
      difference: 0,
    });
    expect(dashboardPeriods(range, 'year', source)[0]).toMatchObject({
      cashGross: 2940,
      composition: {
        amounts: { attendanceDeduction: -60, fixed: 3000 },
        difference: 0,
        total: 2940,
      },
      previous: {
        composition: {
          amounts: { attendanceDeduction: -12, fixed: 1400 },
          difference: 0,
          total: 1388,
        },
        endMonth: '2025-04',
        startMonth: '2025-01',
      },
      priorPeriod: {
        cashGross: 1388,
        endMonth: '2025-04',
        startMonth: '2025-01',
      },
    });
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
      employerFund: 300,
      employerSocial: 200,
      gross: 2000,
      month: '2026-10',
      net: 1000,
      people: 1,
    };
    const source = [row, { ...row, region: '示例区域' }];
    expect(dashboardOrganizations(source, 'department')).toHaveLength(2);
    expect(dashboardOrganizations(source, 'company')[0]).toMatchObject({
      cashGross: 3000,
      gross: 4000,
    });
    expect(dashboardOrganizations(source, 'region')).toContainEqual(
      expect.objectContaining({
        label: '区域未填写',
        organization: { region: '' },
      }),
    );
  });

  it('组织排序和跨期比较使用扣除同期单位缴费后的员工应发工资', () => {
    const first = {
      company: '甲',
      department: '研发',
      month: '2026-01',
      gross: 9000,
      net: 6800,
      people: 1,
      employerSocial: 1000,
      employerFund: 500,
    };
    const second = {
      ...first,
      company: '乙',
      gross: 9500,
      employerSocial: 3000,
    };
    expect(
      dashboardOrganizations([second, first], 'company').map((row) => [
        row.label,
        row.cashGross,
      ]),
    ).toEqual([
      ['甲', 7500],
      ['乙', 6000],
    ]);
    const source = [
      { ...payroll('2025-01', 9000, 6000, 1), income: { employerFund: 700 } },
      { ...payroll('2025-12', 8000, 6000, 1), income: { employerSocial: 900 } },
      payroll('2026-01', 9000, 6800, 1),
    ];
    expect(
      dashboardPeriods(
        { startMonth: '2026-01', endMonth: '2026-01' },
        'month',
        source,
      )[0],
    ).toMatchObject({
      cashGross: 8700,
      net: 6800,
      previous: { cashGross: 8300, employerFund: 700, employerSocial: 0 },
      priorPeriod: { cashGross: 7100, employerFund: 0, employerSocial: 900 },
    });
  });
});
