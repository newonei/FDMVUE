import { describe, expect, it, vi } from 'vitest';

import { loadLocalesMapFromDir } from './i18n';

const localePath = /\.\/langs\/([^/]+)\/(.*)\.json$/;

describe('loadLocalesMapFromDir', () => {
  it('starts loaders for the selected language together and preserves file order', async () => {
    const first = Promise.withResolvers<{ default: string }>();
    const loadSecond = vi.fn().mockResolvedValue({ default: '第二项' });
    const loadEnglish = vi.fn().mockResolvedValue({ default: 'English' });
    const loaders = loadLocalesMapFromDir(localePath, {
      './langs/zh-CN/first.json': () => first.promise,
      './langs/zh-CN/second.json': loadSecond,
      './langs/en-US/first.json': loadEnglish,
    });

    const messages = loaders['zh-CN']!();

    expect(loadSecond).toHaveBeenCalledOnce();
    expect(loadEnglish).not.toHaveBeenCalled();
    first.resolve({ default: '第一项' });

    expect(Object.entries((await messages).default)).toEqual([
      ['first', '第一项'],
      ['second', '第二项'],
    ]);
  });

  it('rejects an incomplete language bundle and allows a later retry', async () => {
    const error = new Error('Failed to load language file');
    const loadMessage = vi
      .fn()
      .mockRejectedValueOnce(error)
      .mockResolvedValue({ default: '消息' });
    const loaders = loadLocalesMapFromDir(localePath, {
      './langs/zh-CN/messages.json': loadMessage,
    });

    await expect(loaders['zh-CN']!()).rejects.toBe(error);
    await expect(loaders['zh-CN']!()).resolves.toEqual({
      default: { messages: '消息' },
    });
  });
});
