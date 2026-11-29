import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getUnreadNotifyMessageCount,
  updateAllNotifyMessageRead,
  updateNotifyMessageRead,
} from './index';

const { access, get, put } = vi.hoisted(() => ({
  access: {
    accessToken: 'account-a',
    tenantId: 1,
    visitTenantId: 2,
  },
  get: vi.fn(),
  put: vi.fn(),
}));

vi.mock('@vben/stores', () => ({ useAccessStore: () => access }));
vi.mock('#/api/request', () => ({ requestClient: { get, put } }));

describe('unread notification count', () => {
  beforeEach(() => {
    get.mockReset();
    put.mockReset();
    Object.assign(access, {
      accessToken: 'account-a',
      tenantId: 1,
      visitTenantId: 2,
    });
  });

  it('shares a pending request and fetches a fresh count after it settles', async () => {
    get.mockResolvedValueOnce(3).mockResolvedValueOnce(4);

    const header = getUnreadNotifyMessageCount();
    const homepage = getUnreadNotifyMessageCount();

    expect(homepage).toBe(header);
    expect(get).toHaveBeenCalledExactlyOnceWith(
      '/system/notify-message/get-unread-count',
    );
    await expect(homepage).resolves.toBe(3);
    await expect(getUnreadNotifyMessageCount()).resolves.toBe(4);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('isolates pending requests by account and tenant and allows retry after failure', async () => {
    const unavailable = new Error('Unavailable');
    get.mockRejectedValueOnce(unavailable).mockResolvedValue(1);

    const firstAccount = getUnreadNotifyMessageCount();
    access.visitTenantId = 3;
    const otherTenant = getUnreadNotifyMessageCount();
    access.accessToken = 'account-b';
    const otherAccount = getUnreadNotifyMessageCount();

    expect(new Set([firstAccount, otherTenant, otherAccount]).size).toBe(3);
    await expect(firstAccount).rejects.toBe(unavailable);
    await Promise.all([otherTenant, otherAccount]);
    Object.assign(access, { accessToken: 'account-a', visitTenantId: 2 });
    await expect(getUnreadNotifyMessageCount()).resolves.toBe(1);
    expect(get).toHaveBeenCalledTimes(4);
  });

  it.each([
    ['one message', () => updateNotifyMessageRead([42])],
    ['all messages', updateAllNotifyMessageRead],
  ] as const)(
    'refreshes after marking %s read even if an old count is pending',
    async (_, markRead) => {
      const old = Promise.withResolvers<number>();
      const fresh = Promise.withResolvers<number>();
      get.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
      put.mockResolvedValue(undefined);

      const stale = getUnreadNotifyMessageCount();
      await markRead();
      const current = getUnreadNotifyMessageCount();
      old.resolve(3);
      await stale;

      expect(getUnreadNotifyMessageCount()).toBe(current);
      fresh.resolve(2);
      await expect(current).resolves.toBe(2);
      expect(get).toHaveBeenCalledTimes(2);
    },
  );
});
