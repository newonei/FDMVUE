import { describe, expect, it } from 'vitest';

import { formatEmployeePosts } from './post-names';

describe('员工岗位显示', () => {
  const names = new Map([['9', '销售专员']]);

  it.each([null, undefined, []])('无分配记录时显示未设置', (ids) => {
    expect(formatEmployeePosts(ids, names)).toBe('未设置');
  });

  it('显示数字和历史字符串岗位编号，保留目录外的岗位', () => {
    expect(formatEmployeePosts([9, '21'], names)).toBe(
      '销售专员、岗位 #21（已停用或未收录）',
    );
    expect(formatEmployeePosts(['9'], names)).toBe('销售专员');
  });

  it('目录未加载时仍显示已分配编号', () => {
    expect(formatEmployeePosts([9])).toBe('岗位 #9（名称未加载）');
  });
});
