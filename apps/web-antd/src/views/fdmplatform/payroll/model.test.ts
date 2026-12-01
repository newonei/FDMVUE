import { describe, expect, it } from 'vitest';

import {
  fields,
  payrollEmployeeOption,
  payrollEmployeeOptionKey,
  payrollPayerLabel,
  payrollPayingCompanies,
} from './model';

const person = {
  company: '归属甲',
  department: '示例部门',
  employeeKey: 'example',
  firstMonth: '2021-01',
  lastMonth: '2024-09',
  name: '示例人员',
  region: '示例区域',
};

describe('发薪公司与工号', () => {
  it('区分已知公司、待确认记录和旧接口缺失的字段', () => {
    expect(
      payrollPayingCompanies([
        { ...person, payingCompany: '付款甲' },
        { ...person, payingCompany: '' },
        { ...person, payingCompany: '付款甲' },
        person,
      ]),
    ).toEqual(expect.arrayContaining(['', '付款甲']));
    expect(payrollPayingCompanies([person])).toEqual([]);
    expect(payrollPayingCompanies([person], '已选公司')).toEqual(['已选公司']);
    expect(payrollPayerLabel('')).toBe('待确认');
  });

  it('将已核实工号作为文本显示，并保留同一人员的发薪公司及工资记录范围', () => {
    const option = payrollEmployeeOption({
      ...person,
      candidateEmployeeNo: '8000',
      employeeNo: '0012',
      payingCompanies: ['付款甲', ''],
      recordedEmployeeNo: '0999',
    });
    expect(option).toEqual({
      label: '示例人员 · 工号 0012',
      metadata: [
        '发薪公司 付款甲、待确认',
        '工资记录 2021-01 至 2024-09',
        '归属 示例区域 / 归属甲 / 示例部门',
      ],
      value: '["example","示例区域"]',
    });
  });

  it('将候选工号标为待核实，并单独显示没有发薪公司记录的单月', () => {
    const option = payrollEmployeeOption({
      ...person,
      candidateEmployeeNo: '0075',
      employeeNo: null,
      lastMonth: person.firstMonth,
      recordedEmployeeNo: '0008',
    });
    expect(option.label).toBe(person.name);
    expect(option.metadata).toContain('工号 0075 待核实');
    expect(option.metadata).toContain('原表工号 0008（未核实）');
    expect(option.metadata).toContain('发薪公司 待确认');
    expect(option.metadata).toContain('工资记录 2021-01');
  });

  it('在模板中保留工资归属列并单列实际发薪公司与工号', () => {
    const labels = new Map<string, string>(fields);
    expect(labels.get('company')).toBe('所属公司');
    expect(labels.get('payingCompany')).toBe('发薪公司');
    expect(labels.get('employeeNo')).toBe('工号');
  });

  it('以人员键和区域区分同一人员的跨区工资选项', () => {
    expect(payrollEmployeeOptionKey(person)).not.toBe(
      payrollEmployeeOptionKey({ ...person, region: '其他区域' }),
    );
    expect(payrollEmployeeOptionKey({ ...person, region: '' })).toBe(
      payrollEmployeeOptionKey({ employeeKey: person.employeeKey }),
    );
  });
});
