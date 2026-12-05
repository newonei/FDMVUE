import { createApp, h, nextTick } from 'vue';

import { afterEach, describe, expect, it, vi } from 'vitest';

import ApprovalReminderButton from './ApprovalReminderButton.vue';

const api = vi.hoisted(() => ({
  previewApprovalReminder: vi.fn(),
  sendApprovalReminder: vi.fn(),
}));
vi.mock('#/api/fdmdingtalk/approval-reminders', () => api);
vi.mock('@vben/utils', () => ({ buildUUID: () => 'test-request-id' }));
vi.mock('ant-design-vue', async () => {
  const { defineComponent, h } = await import('vue');
  const content = defineComponent({
    setup(_props, { slots }) {
      return () => h('div', slots.default?.());
    },
  });
  return {
    Alert: defineComponent({
      props: { message: String },
      setup(props) {
        return () => h('p', props.message);
      },
    }),
    Button: defineComponent({
      setup(_props, { attrs, slots }) {
        return () => h('button', attrs, slots.default?.());
      },
    }),
    Modal: defineComponent({
      setup(_props, { slots }) {
        return () => h('section', [slots.default?.(), slots.footer?.()]);
      },
    }),
    Spin: content,
    Tag: content,
  };
});

const eligible = {
  canSend: true,
  recipients: [
    { available: true, name: '张三' },
    { available: false, name: '李四', reason: '未绑定钉钉' },
  ],
  revision: 'revision-one',
};

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  vi.resetAllMocks();
});

function mount() {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    render: () =>
      h(ApprovalReminderButton, { approvalId: 'approval-1', source: 'DOCUMENT' }),
  });
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return {
    host,
    async click(label: string) {
      const button = [...host.querySelectorAll('button')].find(
        (item) => item.textContent?.trim() === label,
      );
      expect(button, label).toBeDefined();
      button?.click();
      await Promise.resolve();
      await nextTick();
      await nextTick();
    },
  };
}

describe('审批催办', () => {
  it('先预览当前待办，再由用户确认发送，并展示部分失败', async () => {
    api.previewApprovalReminder.mockResolvedValue(eligible);
    api.sendApprovalReminder.mockResolvedValue({
      failed: [{ name: '李四', reason: '未绑定钉钉' }],
      sentCount: 1,
      status: 'PARTIAL',
    });
    const { click, host } = mount();
    await click('催办');
    expect(api.previewApprovalReminder).toHaveBeenCalledWith({
      id: 'approval-1',
      source: 'DOCUMENT',
    });
    expect(host.textContent).toContain('张三');
    expect(host.textContent).toContain('未绑定钉钉');
    expect(api.sendApprovalReminder).not.toHaveBeenCalled();

    await click('确认发送');
    expect(api.sendApprovalReminder).toHaveBeenCalledWith({
      id: 'approval-1',
      requestId: expect.any(String),
      revision: 'revision-one',
      source: 'DOCUMENT',
    });
    expect(host.textContent).toContain('部分人员发送失败');
  });

  it('待办变化时刷新审批人，等用户再次确认', async () => {
    api.previewApprovalReminder
      .mockResolvedValueOnce(eligible)
      .mockResolvedValueOnce({
        ...eligible,
        recipients: [{ available: true, name: '王五' }],
        revision: 'revision-two',
      });
    api.sendApprovalReminder.mockRejectedValueOnce({
      code: 500,
      msg: '审批待办已变化，请刷新后重新确认',
    });
    const { click, host } = mount();
    await click('催办');
    await click('确认发送');
    expect(api.previewApprovalReminder).toHaveBeenCalledTimes(2);
    expect(api.sendApprovalReminder).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain('王五');
    expect(host.textContent).toContain('重新确认');
  });

  it('网络中断后确认重试复用请求编号', async () => {
    api.previewApprovalReminder.mockResolvedValue(eligible);
    api.sendApprovalReminder
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockResolvedValueOnce({ failed: [], sentCount: 1, status: 'SENT' });
    const { click } = mount();
    await click('催办');
    await click('确认发送');
    await click('确认重试');
    expect(api.sendApprovalReminder.mock.calls[0]).toEqual(
      api.sendApprovalReminder.mock.calls[1],
    );
  });

  it('关闭已限频的预览后保留状态，并允许点开查看', async () => {
    api.previewApprovalReminder.mockResolvedValue({
      ...eligible,
      canSend: false,
      nextAllowedAt: Date.now() + 60_000,
      reason: '这条审批刚刚催办过',
    });
    const { click, host } = mount();
    await click('催办');
    await click('取消');
    expect(host.textContent).toContain('已催办');
    expect(api.previewApprovalReminder).toHaveBeenCalledTimes(1);
    await click('已催办');
    expect(host.textContent).toContain('下次可催办时间');
    expect(api.sendApprovalReminder).not.toHaveBeenCalled();
  });
});
