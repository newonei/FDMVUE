<script lang="ts" setup>
import type { OaNoteApi } from '#/api/oa/note';

import { ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { getFileNameFromUrl } from '@vben/utils';

import { getNote } from '#/api/oa/note';
import { useDescription } from '#/components/description';
import FilePreviewButton from '#/views/fdmplatform/components/FilePreviewButton.vue';

import { useDetailSchema } from '../data';

const formData = ref<OaNoteApi.Note>(); // 笔记详情

const [Descriptions] = useDescription({
  bordered: true,
  column: 1,
  schema: useDetailSchema(),
});

const [Modal, modalApi] = useVbenModal({
  async onOpenChange(isOpen: boolean) {
    if (!isOpen) {
      formData.value = undefined;
      return;
    }
    // 加载数据
    const data = modalApi.getData() as { id: number };
    if (!data?.id) {
      return;
    }
    modalApi.lock();
    try {
      // 查询详情，由后端校验当前用户是否有权访问
      formData.value = await getNote(data.id);
    } finally {
      modalApi.unlock();
    }
  },
});
</script>

<template>
  <Modal
    title="笔记详情"
    class="w-1/2"
    :show-cancel-button="false"
    :show-confirm-button="false"
  >
    <Descriptions :data="formData">
      <template #content="{ data }">
        <div
          class="min-h-[120px] break-words [&_img]:max-w-full [&_p]:my-2"
          v-dompurify-html="data?.content || ''"
        ></div>
      </template>
      <template #fileUrls="{ data }">
        <template v-if="data?.fileUrls?.length">
          <FilePreviewButton
            v-for="url in data.fileUrls"
            :key="url"
            :name="getFileNameFromUrl(url)"
            :url="url"
            show-name
            size="small"
          />
        </template>
        <span v-else>-</span>
      </template>
    </Descriptions>
  </Modal>
</template>
