import type {
  ApprovalCondition,
  ApprovalConfig,
  ApprovalImportRequest,
  ApprovalNode,
  ApprovalRule,
} from '#/api/fdmplatform/approval-config';

export const nodeTypes = [
  { label: '申请人的部门负责人', value: 'DEPT_LEADER' },
  { label: '指定人员', value: 'USERS' },
  { label: '角色', value: 'ROLE' },
];

export const actionTypes = [
  { label: '或签（一人同意即可）', value: 'OR' },
  { label: '会签（所有人同意）', value: 'AND' },
];

export const conditionOperators = [
  { label: '等于', value: 'EQ' },
  { label: '不等于', value: 'NE' },
  { label: '大于', value: 'GT' },
  { label: '大于或等于', value: 'GTE' },
  { label: '小于', value: 'LT' },
  { label: '小于或等于', value: 'LTE' },
  { label: '在区间内', value: 'BETWEEN' },
];

export const dedupOptions = [
  { label: '沿用原有去重策略', value: 'LEGACY' },
  { label: '合并相邻的相同审批人', value: 'ADJACENT' },
  { label: '每人只在首次出现时审批', value: 'FIRST' },
  { label: '每次出现均须审批', value: 'NONE' },
];

export function newCondition(): ApprovalCondition {
  return { field: 'AMOUNT', operator: 'GTE', values: [''] };
}

export function approvalImportSource(content: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(content.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('无法读取 JSON，请选择金智导出的源配置文件。');
  }
  if (
    !value ||
    typeof value !== 'object' ||
    !('workflowRules' in value) ||
    !Array.isArray(value.workflowRules) ||
    value.workflowRules.length === 0
  ) {
    throw new Error(
      '文件没有金智工作流程规则。请选择包含 workflowRules 的源配置。',
    );
  }
  return { ...value };
}

export interface ApprovalIdentityMapping {
  fdmId: number;
  kind: 'department' | 'user';
  label: string;
  sourceKey: string;
}

export function approvalIdentityMappings(
  content: string,
): ApprovalIdentityMapping[] {
  let value: unknown;
  try {
    value = JSON.parse(content.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('无法读取 JSON，请选择金智与 FDM 的审批身份映射核对文件。');
  }
  if (
    !value ||
    typeof value !== 'object' ||
    !('identities' in value) ||
    !Array.isArray(value.identities)
  ) {
    throw new Error(
      '文件没有身份核对记录。请选择包含 identities 的核对 JSON。',
    );
  }
  const verified = new Map<string, ApprovalIdentityMapping>();
  for (const identity of value.identities) {
    if (identity?.status !== 'matched') continue;
    const { fdmId, sourceId, sourceLabel } = identity;
    const sourceKey =
      typeof sourceId === 'string' || Number.isSafeInteger(sourceId)
        ? String(sourceId)
        : '';
    if (
      !/^-?[1-9]\d*$/.test(sourceKey) ||
      !Number.isSafeInteger(fdmId) ||
      fdmId <= 0
    ) {
      throw new Error('核对文件中有一条已匹配身份缺少有效的金智或 FDM 编号。');
    }
    if (verified.has(sourceKey) && verified.get(sourceKey)?.fdmId !== fdmId) {
      throw new Error(
        `金智编号 ${sourceKey} 在核对文件中匹配到多个 FDM 编号。`,
      );
    }
    verified.set(sourceKey, {
      fdmId,
      kind: sourceKey.startsWith('-') ? 'department' : 'user',
      label: typeof sourceLabel === 'string' ? sourceLabel : sourceKey,
      sourceKey,
    });
  }
  return [...verified.values()];
}

export function approvalImportMappings(
  verified: ApprovalIdentityMapping[],
  manual: Record<string, null | number>,
): Pick<ApprovalImportRequest, 'departmentMappings' | 'userMappings'> {
  const effective = {
    ...Object.fromEntries(
      verified.map((identity) => [identity.sourceKey, identity.fdmId]),
    ),
    ...manual,
  };
  const userMappings: Record<string, number> = {};
  const departmentMappings: Record<string, number> = {};
  for (const [sourceKey, fdmId] of Object.entries(effective)) {
    if (fdmId === null) continue;
    const mappings = sourceKey.startsWith('-')
      ? departmentMappings
      : userMappings;
    mappings[sourceKey] = fdmId;
  }
  return { departmentMappings, userMappings };
}

export function newRule(config: ApprovalConfig): ApprovalRule {
  return {
    conditions: [],
    dedupMode: 'LEGACY',
    departmentIds: [],
    enabled: false,
    id: `rule-${Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16)).join('-')}`,
    initiatorIds: [],
    name: '',
    nodes: [newNode()],
    priority:
      Math.max(0, ...(config.rules ?? []).map((rule) => rule.priority)) + 1,
    removeCreator: true,
  };
}

export function newNode(): ApprovalNode {
  return {
    actionType: 'OR',
    kind: 'REVIEW',
    minAmount: null,
    name: '',
    roleId: null,
    type: 'DEPT_LEADER',
    userIds: [],
  };
}

/** 换位置；超出范围时不动。 */
export function moveNode(nodes: ApprovalNode[], index: number, offset: number) {
  const target = index + offset;
  if (target < 0 || target >= nodes.length) return nodes;
  const moved = [...nodes];
  const [node] = moved.splice(index, 1);
  moved.splice(target, 0, node as ApprovalNode);
  return moved;
}

export function configError(configs: ApprovalConfig[]) {
  for (const config of configs) {
    const copyOnly = ['SHIPMENT_NOTE', 'STOCK_OUT'].includes(config.docType);
    const shipment = config.docType === 'SHIPMENT_NOTE';
    if (
      config.enabled &&
      shipment &&
      config.nodes.some((node) => node.kind !== 'CC')
    ) {
      return `${config.name}流程只支持抄送`;
    }
    if (
      config.docType === 'PAYMENT' &&
      config.enabled &&
      !config.nodes.some((node) => node.kind !== 'CC')
    )
      return '启用采购付款审批前请至少配置一个默认审批节点';
    if (
      config.enabled &&
      !config.nodes.some((node) => node.kind !== 'CC') &&
      !(copyOnly && config.nodes.length > 0) &&
      !config.rules?.some((rule) => rule.enabled)
    )
      return `启用${config.name}审批前请至少配置一个审批节点`;
    const legacyError = nodeError(config.nodes, config.name);
    if (legacyError) return legacyError;
    const priorities = new Set<number>();
    for (const rule of config.rules ?? []) {
      const where = `${config.name}规则「${rule.name || '未命名'}」`;
      if (!rule.name.trim()) return `${where}请填写规则名称`;
      if (
        !Number.isInteger(rule.priority) ||
        rule.priority < 0 ||
        rule.priority > 10_000
      )
        return `${where}的优先级应在 0 至 10000`;
      for (const condition of rule.conditions) {
        if (
          condition.values.length === 0 ||
          condition.values.some((value) => !value.trim())
        )
          return `${where}请填写完整的条件值`;
      }
      if (!rule.enabled) continue;
      if (rule.priorityReviewRequired)
        return `${where}请先核对重叠规则的优先级`;
      if (priorities.has(rule.priority))
        return `${config.name}已启用规则的优先级不能重复`;
      priorities.add(rule.priority);
      if (rule.importIssues?.length) return `${where}请先处理导入差异`;
      const review = rule.nodes.some((node) => node.kind !== 'CC');
      if (shipment && review) return `${where}只支持抄送`;
      if (!review && !(copyOnly && rule.nodes.length > 0))
        return `${where}请至少配置一个审批节点`;
      const error = nodeError(rule.nodes, where);
      if (error) return error;
    }
  }
  return '';
}

function nodeError(nodes: ApprovalNode[], label: string) {
  let copying = false;
  for (const [index, node] of nodes.entries()) {
    const where = `${label}第 ${index + 1} 个节点`;
    if (copying && node.kind !== 'CC')
      return `${label}的抄送节点须放在所有审批节点之后`;
    copying ||= node.kind === 'CC';
    if (node.type === 'USERS' && node.userIds.length === 0)
      return `${where}请选择审批人`;
    if (node.type === 'ROLE' && !node.roleId) return `${where}请选择角色`;
  }
  return '';
}

function amount(value: ApprovalNode['minAmount']) {
  return value === '' || value === undefined ? null : value;
}

/** 门槛留空表示都要审批；切换类型后不带上另一种类型的选择。 */
export function configPayload(configs: ApprovalConfig[]): ApprovalConfig[] {
  return configs.map((config) => ({
    ...config,
    minAmount: amount(config.minAmount),
    nodes: nodePayload(config.nodes),
    rules: (config.rules ?? []).map((rule) => ({
      ...rule,
      conditions: rule.conditions.map((condition) => ({
        ...condition,
        values: condition.values.map((value) =>
          condition.field === 'CURRENCY'
            ? value.trim().toUpperCase()
            : value.trim(),
        ),
      })),
      name: rule.name.trim(),
      nodes: nodePayload(rule.nodes),
    })),
  }));
}

function nodePayload(nodes: ApprovalNode[]): ApprovalNode[] {
  return nodes.map((node) => ({
    ...node,
    minAmount: amount(node.minAmount),
    roleId: node.type === 'ROLE' ? node.roleId : null,
    userIds: node.type === 'USERS' ? node.userIds : [],
  }));
}
