/* eslint-disable vue/one-component-per-file -- UI adapters expose the preview input and modal controls. */
import { createApp, defineComponent, h, nextTick } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import FilePreviewButton from './FilePreviewButton.vue';

const mocks = vi.hoisted(() => ({
  downloadBlob: vi.fn(),
  downloadUrl: vi.fn(),
  error: vi.fn(),
}));
vi.mock('@vben/utils', () => ({
  downloadFileFromBlobPart: mocks.downloadBlob,
  downloadFileFromUrl: mocks.downloadUrl,
}));
vi.mock('../data', () => ({ errorText: (error: Error) => error.message }));
vi.mock(
  './attachment-preview',
  () => import('../../../components/file-preview/formats'),
);
vi.mock(
  '#/components/file-preview/formats',
  () => import('../../../components/file-preview/formats'),
);
vi.mock('#/components/file-preview', () => ({
  FilePreview: defineComponent({
    props: ['fileName', 'fileType', 'url'],
    setup: (props) => () =>
      h('div', {
        'data-file-name': props.fileName,
        'data-file-type': props.fileType,
        'data-file-url': props.url,
      }),
  }),
}));
vi.mock('ant-design-vue', () => ({
  Button: defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h('button', slots.default?.()),
  }),
  Modal: defineComponent({
    props: ['open'],
    setup:
      (props, { slots }) =>
      () =>
        props.open ? h('div', { role: 'dialog' }, slots.default?.()) : null,
  }),
  message: { error: mocks.error },
}));

const cleanup: (() => void)[] = [];
beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup.splice(0).forEach((dispose) => dispose()));

function mount(props: InstanceType<typeof FilePreviewButton>['$props']) {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp(() => h(FilePreviewButton, props));
  app.mount(host);
  cleanup.push(() => {
    app.unmount();
    host.remove();
  });
  return host;
}

it('opens named URL attachments using the supplied file type', async () => {
  const url = 'https://files.example.test/attachment?id=5';
  const host = mount({
    name: '凭证',
    showName: true,
    url,
    fileType: 'application/pdf',
  });
  const name = host.querySelector('button')!;

  expect(name.textContent).toBe('凭证');
  name.click();
  await nextTick();

  const preview = host.querySelector<HTMLElement>('[data-file-name]');
  expect(preview?.dataset.fileType).toBe('application/pdf');
  expect(preview?.dataset.fileUrl).toBe(url);
});

it('loads an unsupported attachment only after the user chooses download', async () => {
  const blob = new Blob(['archive']);
  const load = vi.fn().mockResolvedValue(blob);
  const host = mount({ name: '资料.zip', showName: true, load });
  host.querySelector('button')!.click();
  await nextTick();

  expect(host.querySelector('[role="dialog"]')).toBeTruthy();
  expect(load).not.toHaveBeenCalled();
  host.querySelector<HTMLButtonElement>('[role="dialog"] button')!.click();
  await nextTick();

  expect(load).toHaveBeenCalledOnce();
  expect(mocks.downloadBlob).toHaveBeenCalledWith({
    fileName: '资料.zip',
    source: blob,
  });
});
