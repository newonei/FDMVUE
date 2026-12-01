/* eslint-disable vue/one-component-per-file -- UI adapters exercise the real approval workbench without external writes. */
import type { PropType } from 'vue';

import type {
  MyApprovalRow,
  MyApprovalScope,
} from '#/api/fdmplatform/my-approvals';

import { createApp, defineComponent, h, nextTick } from 'vue';

import { afterEach, describe, expect, it, vi } from 'vitest';

import MyApprovals from './index.vue';

const mocks = vi.hoisted(() => ({
  page: vi.fn(),
  resolve: vi.fn(),
}));

vi.mock('vue-router', () => ({
  useRoute: () => ({ path: '/dashboard/my-approvals' }),
  useRouter: () => ({ resolve: mocks.resolve }),
}));
vi.mock('#/api/fdmplatform/my-approvals', () => ({
  getMyApprovals: mocks.page,
}));
vi.mock('../data', () => ({ errorText: (error: Error) => error.message }));
vi.mock('@vben/common-ui', () => ({
  Page: defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h('main', slots.default?.()),
  }),
}));
vi.mock('#/components/fdm-resizable-drawer', () => ({
  FdmResizableDrawer: defineComponent({
    props: { open: Boolean },
    setup:
      (props, { slots }) =>
      () =>
        props.open && h('aside', slots.default?.()),
  }),
}));
vi.mock('../components/DocumentApprovalPanel.vue', () => ({
  default: defineComponent({
    props: {
      target: {
        type: Object as PropType<{ approvalId: string }>,
        required: true,
      },
    },
    emits: ['changed'],
    setup:
      (props, { emit }) =>
      () =>
        h(
          'button',
          { onClick: () => emit('changed') },
          props.target.approvalId,
        ),
  }),
}));
vi.mock('ant-design-vue', () => {
  const block = defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h('div', slots.default?.()),
  });
  const tabs = defineComponent({
    emits: ['change'],
    setup:
      (_, { emit, slots }) =>
      () =>
        h(
          'div',
          slots
            .default?.()
            .flatMap((node) =>
              Array.isArray(node.children)
                ? (node.children as (typeof node)[]).map((child) =>
                    h(
                      'button',
                      { onClick: () => emit('change', child.key) },
                      child.props?.tab,
                    ),
                  )
                : [],
            ),
        ),
  });
  return {
    Alert: block,
    Button: defineComponent({
      setup:
        (_, { attrs, slots }) =>
        () =>
          h('button', attrs, slots.default?.()),
    }),
    Card: block,
    Descriptions: Object.assign({}, block, { Item: block }),
    Input: { Search: block },
    Select: block,
    Space: block,
    Table: defineComponent({
      props: {
        dataSource: {
          type: Array as PropType<MyApprovalRow[]>,
          default: () => [],
        },
        columns: {
          type: Array as PropType<{ key: string }[]>,
          default: () => [],
        },
      },
      setup:
        (props, { slots }) =>
        () =>
          h(
            'section',
            props.dataSource.map((record) =>
              h(
                'div',
                props.columns.map((column) =>
                  slots.bodyCell?.({ column, record }),
                ),
              ),
            ),
          ),
    }),
    Tabs: Object.assign({}, tabs, { TabPane: block }),
    Tag: block,
  };
});

let app: ReturnType<typeof createApp> | undefined;
let root: HTMLDivElement | undefined;
afterEach(() => {
  app?.unmount();
  root?.remove();
  vi.clearAllMocks();
});

function row(approvalId: string, canAction: boolean): MyApprovalRow {
  return {
    approvalId,
    canAction,
    createTime: 1,
    currentApproverNames: [],
    detailPath: '/neixiao/platform-contracts?contractId=contract-1',
    docType: 'SALES_CONTRACT',
    id: 'contract-1',
    originatorName: '测试申请人',
    status: canAction ? 'RUNNING' : 'REFUSED',
    title: '测试合同',
  };
}

async function click(text: string) {
  const button = [...(root?.querySelectorAll('button') ?? [])].find(
    (item) => item.textContent?.trim() === text,
  );
  expect(button?.textContent?.trim()).toBe(text);
  button?.click();
  await nextTick();
}

describe('my approvals', () => {
  it('opens the matching approval round, then refreshes the active scope after a decision', async () => {
    const current = row('current-attempt', true);
    const previous = row('previous-attempt', false);
    mocks.resolve.mockReturnValue({
      fullPath: current.detailPath,
      path: '/neixiao/platform-contracts',
      matched: [],
    });
    mocks.page.mockImplementation(
      async ({ scope }: { scope: MyApprovalScope }) => {
        const list = scope === 'TODO' ? [current] : [previous];
        return { list, partial: false, total: list.length };
      },
    );
    root = document.createElement('div');
    document.body.append(root);
    app = createApp(MyApprovals);
    app.mount(root);
    await vi.waitFor(() => expect(root?.textContent).toContain('办理审批'));
    await click('办理审批');
    await click('current-attempt');
    await vi.waitFor(() => expect(mocks.page).toHaveBeenCalledTimes(2));
    expect(mocks.page).toHaveBeenLastCalledWith(
      expect.objectContaining({ scope: 'TODO' }),
    );

    await click('我已处理');
    await vi.waitFor(() => expect(root?.textContent).toContain('查看审批'));
    await click('查看审批');
    expect(root?.querySelector('aside')?.textContent).toContain(
      'previous-attempt',
    );
    expect(root?.querySelector('aside')?.textContent).not.toContain(
      'current-attempt',
    );
    expect(mocks.page).toHaveBeenLastCalledWith(
      expect.objectContaining({ pageNo: 1, scope: 'DONE' }),
    );
  });
});
