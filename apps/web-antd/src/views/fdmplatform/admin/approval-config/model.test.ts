import { describe, expect, it } from 'vitest';

import {
  approvalIdentityMappings,
  approvalImportMappings,
  approvalImportSource,
  configError,
  configPayload,
  moveNode,
  newNode,
  newRule,
} from './model';

const config = {
  docType: 'PAYMENT',
  enabled: true,
  name: '采购付款',
  nodes: [newNode()],
};

describe('approval config', () => {
  it('requires a node before enabling', () => {
    expect(configError([{ ...config, nodes: [] }])).toContain('至少配置一个');
    expect(configError([{ ...config, enabled: false, nodes: [] }])).toBe('');
    expect(configError([config])).toBe('');
  });

  it('requires people for user and role nodes', () => {
    expect(
      configError([{ ...config, nodes: [{ ...newNode(), type: 'USERS' }] }]),
    ).toContain('第 1 个节点请选择审批人');
    expect(
      configError([{ ...config, nodes: [{ ...newNode(), type: 'ROLE' }] }]),
    ).toContain('请选择角色');
  });

  it('采购付款有专属规则时仍须配置默认审批节点', () => {
    const rule = { ...newRule(config), name: '专属付款', enabled: true };
    expect(configError([{ ...config, nodes: [], rules: [rule] }])).toContain(
      '默认审批节点',
    );
    expect(configError([{ ...config, rules: [rule] }])).toBe('');
  });

  it('drops choices of another node type and blank amounts', () => {
    const [saved] = configPayload([
      {
        ...config,
        minAmount: '',
        nodes: [{ ...newNode(), minAmount: '', roleId: 3, userIds: [1] }],
      },
    ]);
    expect(saved?.minAmount).toBeNull();
    expect(saved?.nodes[0]).toMatchObject({
      minAmount: null,
      roleId: null,
      userIds: [],
    });
  });

  it('moves nodes within range only', () => {
    const first = { ...newNode(), name: 'a' };
    const second = { ...newNode(), name: 'b' };
    expect(moveNode([first, second], 0, 1).map((n) => n.name)).toEqual([
      'b',
      'a',
    ]);
    expect(moveNode([first, second], 0, -1).map((n) => n.name)).toEqual([
      'a',
      'b',
    ]);
  });

  it('accepts a JinZhi source export with a Windows BOM', () => {
    expect(
      approvalImportSource('\uFEFF{"workflowRules":[{"rule":{"msgId":"42"}}]}'),
    ).toEqual({ workflowRules: [{ rule: { msgId: '42' } }] });
    expect(() => approvalImportSource('{"workflowRules":[]}')).toThrow(
      '没有金智工作流程规则',
    );
  });

  it('applies only matched identities and keeps manual overrides and removals', () => {
    const verified = approvalIdentityMappings(
      `\uFEFF${JSON.stringify({
        identities: [
          { status: 'matched', sourceId: '42', fdmId: 101 },
          { status: 'matched', sourceId: -56, fdmId: 201 },
          { status: 'matched', sourceId: '99', fdmId: 102 },
          { status: 'missing', sourceId: '50', fdmId: 301 },
          { status: 'ambiguous', sourceId: '51', fdmId: 302 },
        ],
      })}`,
    );
    expect(
      approvalImportMappings(verified, { 42: 111, 99: null, 75: 105 }),
    ).toEqual({
      departmentMappings: { '-56': 201 },
      userMappings: { 42: 111, 75: 105 },
    });
  });

  it('rejects contradictory matched identity rows before preflight', () => {
    expect(() =>
      approvalIdentityMappings(
        JSON.stringify({
          identities: [
            { status: 'matched', sourceId: '42', fdmId: 101 },
            { status: 'matched', sourceId: 42, fdmId: 102 },
          ],
        }),
      ),
    ).toThrow('匹配到多个 FDM 编号');
  });

  it('keeps unresolved import drafts and prevents enabling them', () => {
    const draft = {
      ...newRule(config),
      importIssues: ['待映射审批人'],
      name: '金智测试草稿',
      nodes: [{ ...newNode(), kind: 'CC' as const, type: 'USERS' as const }],
      sourceId: '42',
    };
    expect(configError([{ ...config, rules: [draft] }])).toBe('');
    expect(
      configError([{ ...config, rules: [{ ...draft, enabled: true }] }]),
    ).toContain('请先处理导入差异');
    expect(configPayload([{ ...config, rules: [draft] }])[0]?.rules).toEqual([
      draft,
    ]);
  });

  it('requires explicit priority review and rejects identical enabled priorities', () => {
    const first = { ...newRule(config), enabled: true, name: '第一条' };
    const second = { ...newRule(config), enabled: true, name: '第二条' };
    expect(
      configError([
        { ...config, rules: [{ ...first, priorityReviewRequired: true }] },
      ]),
    ).toContain('请先核对重叠规则的优先级');
    expect(configError([{ ...config, rules: [first, second] }])).toContain(
      '优先级不能重复',
    );
  });
});
