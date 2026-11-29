import type { PageParam, PageResult } from '@vben/request';

import { useAccessStore } from '@vben/stores';

import { requestClient } from '#/api/request';

const pendingUnreadCounts = new Map<string, Promise<number>>();

function unreadCountScope() {
  const { accessToken, tenantId, visitTenantId } = useAccessStore();
  return JSON.stringify([accessToken, tenantId, visitTenantId]);
}

export namespace SystemNotifyMessageApi {
  /** 站内信消息信息 */
  export interface NotifyMessage {
    id: number;
    userId: number;
    userType: number;
    templateId: number;
    templateCode: string;
    templateNickname: string;
    templateContent: string;
    templateType: number;
    templateParams: string;
    readStatus: boolean;
    readTime: Date;
    createTime: Date;
  }
}

/** 查询站内信消息列表 */
export function getNotifyMessagePage(params: PageParam) {
  return requestClient.get<PageResult<SystemNotifyMessageApi.NotifyMessage>>(
    '/system/notify-message/page',
    { params },
  );
}

/** 获得我的站内信分页 */
export function getMyNotifyMessagePage(params: PageParam) {
  return requestClient.get<PageResult<SystemNotifyMessageApi.NotifyMessage>>(
    '/system/notify-message/my-page',
    { params },
  );
}

/** 批量标记已读 */
export async function updateNotifyMessageRead(ids: number[]) {
  const scope = unreadCountScope();
  const result = await requestClient.put(
    '/system/notify-message/update-read',
    {},
    {
      params: { ids },
    },
  );
  pendingUnreadCounts.delete(scope);
  return result;
}

/** 标记所有站内信为已读 */
export async function updateAllNotifyMessageRead() {
  const scope = unreadCountScope();
  const result = await requestClient.put(
    '/system/notify-message/update-all-read',
  );
  pendingUnreadCounts.delete(scope);
  return result;
}

/** 获取当前用户的最新站内信列表 */
export function getUnreadNotifyMessageList() {
  return requestClient.get<SystemNotifyMessageApi.NotifyMessage[]>(
    '/system/notify-message/get-unread-list',
  );
}

/** 获得当前用户的未读站内信数量 */
export function getUnreadNotifyMessageCount() {
  const scope = unreadCountScope();
  const pending = pendingUnreadCounts.get(scope);
  if (pending) return pending;

  const request = requestClient
    .get<number>('/system/notify-message/get-unread-count')
    .finally(() => {
      if (pendingUnreadCounts.get(scope) === request) {
        pendingUnreadCounts.delete(scope);
      }
    });
  pendingUnreadCounts.set(scope, request);
  return request;
}
