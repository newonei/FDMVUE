import { describe, expect, it } from 'vitest';

import {
  departmentChanges,
  departmentComparison,
  departmentIncomeChanges,
} from './department-change-model';

function department(
  month: string,
  gross: number,
  people: number,
  region = '区域甲',
) {
  return {
    company: '公司',
    department: '部门',
    employerFund: 100,
    employerSocial: 200,
    gross,
    month,
    net: gross - 500,
    people,
    region,
  };
}

describe('部门工资变动', () => {
  it('最后一个季度缺少九月时用上季度相同位置的四月、五月', () => {
    const comparison = departmentComparison(
      { startMonth: '2026-07', endMonth: '2026-08', label: '2026 Q3' },
      'quarter',
      ['2026-04', '2026-05', '2026-06', '2026-07', '2026-08'],
    );
    expect(comparison).toMatchObject({
      comparable: true,
      expectedMonths: 2,
      previous: { startMonth: '2026-04', endMonth: '2026-05' },
    });
    const rows = [
      department('2026-04', 6000, 3),
      department('2026-05', 4000, 1),
      department('2026-06', 99_000, 4),
      department('2026-07', 9000, 3),
      department('2026-08', 4500, 2),
    ];
    expect(departmentChanges(rows, comparison)[0]).toMatchObject({
      averageDelta: 230,
      currentWages: 12_900,
      netDelta: 3500,
      peopleDelta: 1,
      previousWages: 9400,
      wagesDelta: 3500,
    });
  });

  it('记录数量相同但在不同月份时保留金额，禁止计算差异', () => {
    const comparison = departmentComparison(
      { startMonth: '2026-07', endMonth: '2026-09', label: '2026 Q3' },
      'quarter',
      ['2026-04', '2026-06', '2026-07', '2026-08'],
    );
    const rows = [
      department('2026-04', 4000, 1),
      department('2026-07', 6000, 2),
    ];
    expect(comparison.comparable).toBe(false);
    expect(departmentChanges(rows, comparison)[0]).toMatchObject({
      averageDelta: null,
      coverage: '覆盖月份不可比',
      currentWages: 5700,
      netDelta: null,
      peopleDelta: null,
      previousWages: 3700,
      rate: null,
      wagesDelta: null,
    });
  });

  it('仅在可比覆盖下把一侧无部门记录视为零贡献，保留无记录状态', () => {
    const comparison = departmentComparison(
      { startMonth: '2026-07', endMonth: '2026-07', label: '2026-07' },
      'month',
      ['2026-06', '2026-07'],
    );
    const rows = [
      department('2026-06', 5000, 2),
      department('2026-07', 4000, 3, '区域乙'),
    ];
    expect(departmentChanges(rows, comparison)).toEqual([
      expect.objectContaining({
        coverage: '仅上期有记录',
        currentWages: null,
        peopleDelta: -2,
        previousWages: 4700,
        rate: -1,
        wagesDelta: -4700,
      }),
      expect.objectContaining({
        coverage: '仅本期有记录',
        currentWages: 3700,
        peopleDelta: 3,
        previousWages: null,
        rate: null,
        wagesDelta: 3700,
      }),
    ]);
    const noPrior = departmentComparison(
      { startMonth: '2026-07', endMonth: '2026-07', label: '2026-07' },
      'month',
      ['2026-07'],
    );
    expect(departmentChanges(rows, noPrior)[0]).toMatchObject({
      coverage: '覆盖月份不可比',
      wagesDelta: null,
    });
  });

  it('匹配两边缺月位置并与上年相同月份比较', () => {
    const comparison = departmentComparison(
      { startMonth: '2026-01', endMonth: '2026-03', label: '2026年' },
      'year',
      ['2025-01', '2025-03', '2026-01', '2026-03'],
    );
    expect(comparison).toMatchObject({
      comparable: true,
      expectedMonths: 3,
      previous: { recorded: ['2025-01', '2025-03'] },
    });
  });

  it('以未取整的上期人均计算人数影响并把舍入误差留给人均影响', () => {
    const comparison = departmentComparison(
      { startMonth: '2026-07', endMonth: '2026-07', label: '2026-07' },
      'month',
      ['2026-06', '2026-07'],
    );
    const rows = [
      department('2026-06', 1301, 3),
      department('2026-07', 2800, 5),
      department('2026-07', 1300, 1, '区域乙'),
    ];
    expect(departmentChanges(rows, comparison)).toEqual([
      expect.objectContaining({
        peopleEffect: 667,
        rateEffect: 832,
        wagesDelta: 1499,
      }),
      expect.objectContaining({
        peopleEffect: null,
        rateEffect: null,
        wagesDelta: 1000,
      }),
    ]);
  });

  it('部门变动按员工工资项目计算，并保留考勤和单位缴费的独立列', () => {
    const comparison = departmentComparison(
      { startMonth: '2026-07', endMonth: '2026-07', label: '2026-07' },
      'month',
      ['2026-06', '2026-07'],
    );
    const rows = [
      {
        month: '2026-06',
        gross: 4000,
        net: 3600,
        people: 1,
        income: {
          attendanceDeduction: -100,
          beeAward: 20,
          bonus: 100,
          commission: 650,
          employerFund: 200,
          employerSocial: 300,
          performance: 200,
        },
      },
      {
        month: '2026-07',
        gross: 5000,
        net: 4700,
        people: 1,
        income: {
          attendanceDeduction: -250,
          bonus: 40,
          commission: 850,
          employerFund: 300,
          employerSocial: 275,
          performance: 150,
          priorBonus: 40,
        },
      },
    ];
    expect(departmentIncomeChanges(rows, comparison)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          current: -250,
          delta: -150,
          key: '考勤扣款',
          previous: -100,
        }),
        expect.objectContaining({
          current: 850,
          delta: 200,
          key: '提成',
          previous: 650,
        }),
        expect.objectContaining({
          current: 80,
          delta: -40,
          key: '奖金',
          previous: 120,
        }),
        expect.objectContaining({
          current: 150,
          delta: -50,
          key: '绩效工资',
          previous: 200,
        }),
        expect.objectContaining({
          current: 275,
          delta: -25,
          key: '单位社保',
          previous: 300,
        }),
        expect.objectContaining({
          current: 300,
          delta: 100,
          key: '单位公积金',
          previous: 200,
        }),
      ]),
    );
  });
});
