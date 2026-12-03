import { createApp, h, nextTick } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';

import FileUpload from './file-upload.vue';

vi.mock('@vben/icons', () => ({ IconifyIcon: () => null }));
vi.mock('@vben/locales', () => ({ $t: (key: string) => key }));
vi.mock('@vben/utils', () => ({
  checkFileType: () => true,
  getFileNameFromUrl: (url: string) => url.split('/').at(-1),
  isFunction: (value: unknown) => typeof value === 'function',
  isObject: (value: unknown) => typeof value === 'object',
  isString: (value: unknown) => typeof value === 'string',
}));
vi.mock('./use-upload', () => ({
  useUpload: vi.fn(),
  useUploadType: () => ({ getStringAccept: '' }),
}));
vi.mock('#/components/file-preview', async () => {
  const { h } = await import('vue');
  return {
    FilePreview: (props: { url: string }) =>
      h('div', { 'data-preview-url': props.url }),
  };
});
vi.mock('ant-design-vue', async (importOriginal) => {
  const { Upload } = await importOriginal<typeof import('ant-design-vue')>();
  const { defineComponent, h } = await import('vue');
  return {
    Upload,
    Button: defineComponent({
      props: ['href'],
      setup:
        ({ href }, { slots, attrs }) =>
        () =>
          h(href ? 'a' : 'button', { ...attrs, href }, slots.default?.()),
    }),
    Modal: defineComponent({
      props: ['open', 'title'],
      setup:
        (props, { slots }) =>
        () =>
          props.open
            ? h(
                'div',
                { role: 'dialog', 'aria-label': props.title },
                slots.default?.(),
              )
            : null,
    }),
    message: { warning: vi.fn() },
  };
});

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  vi.restoreAllMocks();
});

async function mount(props: InstanceType<typeof FileUpload>['$props']) {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp(() => h(FileUpload, props));
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  await nextTick();
  return host;
}

describe('FileUpload attachment names', () => {
  it('opens the internal preview from a saved name even in a read-only list', async () => {
    const originalUrl = 'https://files.example.com/report.zip';
    const previewUrlTransform = vi.fn(
      () => 'https://preview.example.com/report.zip',
    );
    const host = await mount({
      disabled: true,
      value: originalUrl,
      previewUrlTransform,
    });
    host.querySelector<HTMLElement>('.ant-upload-list-item-name')!.click();
    await nextTick();

    expect(previewUrlTransform).toHaveBeenCalledWith(originalUrl, 'preview');
    const dialog = host.querySelector(
      '[role="dialog"][aria-label="report.zip"]',
    );
    expect(
      dialog
        ?.querySelector('[data-preview-url]')
        ?.getAttribute('data-preview-url'),
    ).toBe('https://preview.example.com/report.zip');
    expect(
      dialog?.querySelector('a[download="report.zip"]')?.getAttribute('href'),
    ).toBe(originalUrl);
  });

  it('preserves existing preview callbacks when clicking the attachment name', async () => {
    const onPreview = vi.fn();
    const host = await mount({
      value: 'https://files.example.com/report.pdf',
      onPreview,
    });
    host.querySelector<HTMLElement>('.ant-upload-list-item-name')!.click();
    await nextTick();

    expect(onPreview).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ name: 'report.pdf' }),
    );
    expect(host.querySelector('[role="dialog"]')).toBeNull();
  });

  it('previews a local attachment by name while its upload is still in progress', async () => {
    const pending = vi.fn(() => new Promise<never>(() => {}));
    const createUrl = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:local-pdf');
    const host = await mount({ api: pending });
    const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File(['test'], 'pending.pdf', { type: 'application/pdf' });
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() => expect(pending).toHaveBeenCalledOnce());

    host.querySelector<HTMLElement>('.ant-upload-list-item-name')!.click();
    await nextTick();

    expect(createUrl).toHaveBeenCalledExactlyOnceWith(file);
    expect(
      host
        .querySelector('[data-preview-url]')
        ?.getAttribute('data-preview-url'),
    ).toBe('blob:local-pdf');
  });

  it('keeps downloads hidden inside the preview when the upload disables them', async () => {
    const host = await mount({
      value: 'https://files.example.com/report.zip',
      showDownloadIcon: false,
    });
    host.querySelector<HTMLElement>('.ant-upload-list-item-name')!.click();
    await nextTick();

    const dialog = host.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.querySelector('a')).toBeNull();
  });
});
