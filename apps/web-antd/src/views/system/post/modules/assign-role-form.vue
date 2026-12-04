<script lang="ts" setup>
import type { SystemPostApi } from '#/api/system/post';
import type { SystemRoleApi } from '#/api/system/role';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import {
  CommonStatusEnum,
  SystemDataScopeEnum,
  SystemRoleTypeEnum,
} from '@vben/constants';

import { Alert, Button, Form, message, Select } from 'ant-design-vue';

import { assignPostRole, getPostRoleConfig } from '#/api/fdm-authz';
import { getSimpleRoleList } from '#/api/system/role';
import { $t } from '#/locales';

const post = ref<SystemPostApi.Post>();
const roles = ref<SystemRoleApi.Role[]>([]);
const roleIds = ref<number[]>([]);
const loaded = ref(false);
const loadFailed = ref(false);

const postEnabled = computed(
  () => post.value?.status === CommonStatusEnum.ENABLE,
);
const availableRoleIds = computed(
  () => new Set(roles.value.map((role) => role.id)),
);
const unavailableRoleIds = computed(() =>
  roleIds.value.filter((id) => !availableRoleIds.value.has(id)),
);
const roleOptions = computed(() => [
  ...roles.value.map((role) => ({
    label: `${role.name}（${role.code}）`,
    value: role.id!,
  })),
  ...unavailableRoleIds.value.map((id) => ({
    label: `角色 #${id}（当前不可选）`,
    value: id,
  })),
]);
const selectedAllDataRoles = computed(() =>
  roles.value.filter(
    (role) =>
      role.id !== undefined &&
      roleIds.value.includes(role.id) &&
      role.dataScope === SystemDataScopeEnum.ALL,
  ),
);
const canSave = computed(
  () =>
    loaded.value &&
    (postEnabled.value
      ? unavailableRoleIds.value.length === 0
      : roleIds.value.length === 0),
);

async function load() {
  const postId = post.value?.id;
  if (postId === undefined) {
    return;
  }
  loaded.value = false;
  loadFailed.value = false;
  modalApi.lock();
  try {
    const [roleList, config] = await Promise.all([
      getSimpleRoleList(),
      getPostRoleConfig(postId),
    ]);
    roles.value = roleList.filter(
      (role) =>
        role.type === SystemRoleTypeEnum.CUSTOM &&
        role.code !== 'super_admin' &&
        role.code !== 'tenant_admin',
    );
    roleIds.value = config.roleIds;
    loaded.value = true;
  } catch {
    loadFailed.value = true;
  } finally {
    modalApi.unlock();
  }
}

const [Modal, modalApi] = useVbenModal<SystemPostApi.Post>({
  async onConfirm() {
    const postId = post.value?.id;
    if (postId === undefined || !canSave.value) {
      return;
    }
    modalApi.lock();
    try {
      await assignPostRole({ postId, roleIds: roleIds.value });
      await modalApi.close();
      message.success($t('ui.actionMessage.operationSuccess'));
    } finally {
      modalApi.unlock();
    }
  },
  async onOpenChange(isOpen) {
    if (isOpen) {
      post.value = modalApi.getData();
      await load();
    }
  },
});
</script>

<template>
  <Modal
    class="w-[600px]"
    title="分配岗位角色"
    :confirm-disabled="!canSave"
  >
    <div class="mx-4">
      <Alert
        class="mb-4"
        message="系统账号关联此岗位后自动继承所选角色，移除此岗位后相应授权即失效。已同步到账号的主岗和兼岗均参与授权。"
        show-icon
        type="info"
      />
      <Alert
        v-if="loadFailed"
        message="岗位角色加载失败"
        show-icon
        type="error"
      >
        <template #action>
          <Button size="small" @click="load">重试</Button>
        </template>
      </Alert>
      <Form v-else layout="vertical">
        <Form.Item label="岗位">
          <div class="font-medium">{{ post?.name }}</div>
        </Form.Item>
        <Form.Item label="岗位角色">
          <Select
            v-model:value="roleIds"
            allow-clear
            mode="multiple"
            option-filter-prop="label"
            :disabled="!loaded"
            :open="postEnabled ? undefined : false"
            :options="roleOptions"
            placeholder="请选择要自动授予的自定义角色"
          />
          <div
            v-if="loaded && !postEnabled"
            class="mt-2 text-sm text-gray-500"
          >
            此岗位已停用，可清空现有配置后保存。
          </div>
          <div
            v-else-if="loaded && unavailableRoleIds.length > 0"
            class="mt-2 text-sm text-gray-500"
          >
            请移除当前不可选的角色后再保存。
          </div>
        </Form.Item>
      </Form>
      <Alert
        v-if="loaded && postEnabled && selectedAllDataRoles.length > 0"
        :message="`所选角色「${selectedAllDataRoles.map((role) => role.name).join('、')}」拥有全部数据权限，请确认授权范围。`"
        show-icon
        type="warning"
      />
    </div>
  </Modal>
</template>
