import type { App } from 'vue';

import type {
  DocumentApprovalTarget,
  DocumentApprovalView,
} from '#/api/fdmplatform/document-approval';

import { createApp } from 'vue';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  nodeModeLabel,
  overallLabel,
  progressText,
  recordLabel,
  remarkProblem,
  timeText,
  waitedText,
} from './document-approval';
import DocumentApprovalPanel from './DocumentApprovalPanel.vue';

const getDocumentApproval = vi.hoisted(() => vi.fn());
vi.mock('#/api/fdmplatform/document-approval', () => ({
  approveDocument: vi.fn(),
  getDocumentApproval,
  rejectDocument: vi.fn(),
}));
vi.mock('#/components/approval-reminder/ApprovalReminderButton.vue', () => ({
  default: () => null,
}));
vi.mock('../data', () => ({ errorText: (error: Error) => error.message }));

function view(overrides: Partial<DocumentApprovalView> = {}) {
  return {
    canAction: false,
    nodes: [
      {
        actionType: 'NONE',
        index: 1,
        state: 'AGREE',
        users: [{ name: '张辉', state: 'AGREE', userId: 1 }],
      },
      {
        actionType: 'AND',
        index: 2,
        state: 'RUNNING',
        users: [
          { name: '陈娜', state: 'RUNNING', userId: 2 },
          { name: '张珍珍', state: 'WAITING', userId: 3 },
        ],
      },
    ],
    originator: { name: '张迁', userId: 9 },
    records: [],
    state: 'RUNNING',
    status: 'RUNNING',
    ...overrides,
  } as DocumentApprovalView;
}

describe('document approval panel', () => {
  it('counts passed nodes like 金智 0/3', () => {
    expect(progressText(view())).toBe('1/2');
  });

  it('labels the overall state from FDM record first, then DingTalk', () => {
    expect(overallLabel(view())).toBe('审批中');
    expect(overallLabel(view({ state: 'AGREED', status: 'AGREED' }))).toBe(
      '已通过',
    );
    expect(overallLabel(view({ status: 'CANCELLED' }))).toBe('已撤回');
    expect(
      overallLabel(view({ lastError: '网络错误', status: 'STARTING' })),
    ).toBe('发起失败，系统重试中');
  });

  it('shows 会签 or 或签 only for multi-person nodes', () => {
    const [single, multiple] = view().nodes;
    expect(nodeModeLabel(single!)).toBe('');
    expect(nodeModeLabel(multiple!)).toBe('会签');
    expect(nodeModeLabel({ ...multiple!, actionType: 'OR' })).toBe('或签');
  });

  it('requires a reason only when refusing', () => {
    expect(remarkProblem(true, '')).toBe('');
    expect(remarkProblem(false, '  ')).toBe('拒绝时请填写原因');
    expect(remarkProblem(false, '价格偏高')).toBe('');
  });

  it('uses Beijing time for the minute display in the shared approval panel', () => {
    expect(timeText(1_796_177_494_000)).toBe('2026-12-02 10:11');
    expect(timeText(1_796_180_272_859)).toBe('2026-12-02 10:57');
  });

  it('formats waiting time and record types', () => {
    expect(waitedText(0, 1000)).toBe('');
    expect(waitedText(0 + 1, 1 + 5 * 60_000)).toBe('已等待 5 分钟');
    expect(waitedText(1, 1 + 26 * 3_600_000)).toBe('已等待 1 天 2 小时');
    expect(recordLabel('EXECUTE_TASK_NORMAL', 'AGREE')).toBe('同意');
    expect(recordLabel('START_PROCESS_INSTANCE', 'NONE')).toBe('发起审批');
  });
});

describe('opening an approval', () => {
  const target: DocumentApprovalTarget = {
    approvalId: 'approval-1',
    docType: 'SALES_CONTRACT',
    id: 'contract-1',
  };
  let root: HTMLDivElement;
  let app: App;
  const onChanged = vi.fn();

  function mount(initialView?: DocumentApprovalView) {
    root = document.createElement('div');
    document.body.append(root);
    app = createApp(DocumentApprovalPanel, { initialView, onChanged, target });
    return app.mount(root) as unknown as { reload: () => Promise<void> };
  }

  afterEach(() => {
    app?.unmount();
    root?.remove();
    getDocumentApproval.mockReset();
    onChanged.mockReset();
  });

  it('only reads once while loading and emits the synchronized result once', async () => {
    const result = view({
      state: 'AGREED',
      status: 'AGREED',
      synchronized: true,
    });
    let finish!: (result: DocumentApprovalView) => void;
    getDocumentApproval.mockReturnValue(
      new Promise((resolve) => (finish = resolve)),
    );

    const panel = mount();
    await panel.reload();
    expect(getDocumentApproval).toHaveBeenCalledExactlyOnceWith(target);

    finish(result);
    await vi.waitFor(() =>
      expect(onChanged).toHaveBeenCalledExactlyOnceWith(target, result),
    );
  });

  it('displays the matching prefetched view and reads again only on refresh', async () => {
    const initial = view({ approvalId: target.approvalId, synchronized: true });
    getDocumentApproval.mockResolvedValue(view());

    const panel = mount(initial);
    expect(getDocumentApproval).not.toHaveBeenCalled();
    expect(onChanged).toHaveBeenCalledExactlyOnceWith(target, initial);

    await panel.reload();
    expect(getDocumentApproval).toHaveBeenCalledExactlyOnceWith(target);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('ignores a prefetched view for a different approval', async () => {
    getDocumentApproval.mockResolvedValue(view());
    mount(view({ approvalId: 'other-approval', synchronized: true }));

    await vi.waitFor(() => expect(root.textContent).toContain('审批中'));
    expect(getDocumentApproval).toHaveBeenCalledExactlyOnceWith(target);
    expect(onChanged).not.toHaveBeenCalled();
  });
});
