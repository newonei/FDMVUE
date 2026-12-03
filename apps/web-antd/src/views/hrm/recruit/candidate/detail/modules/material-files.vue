<script lang="ts" setup>
import type { HrmRecruitCandidateApi } from '#/api/hrm/recruit/candidate';

import { computed } from 'vue';

import { downloadFileFromUrl, getFileNameFromUrl } from '@vben/utils';

import { Button, Empty } from 'ant-design-vue';

import FilePreviewButton from '#/views/fdmplatform/components/FilePreviewButton.vue';

const props = defineProps<{
  candidate: HrmRecruitCandidateApi.RecruitCandidate;
}>();

const resumeUrls = computed(() => props.candidate.resumeUrls || []);

/** 下载附件 */
function handleDownload(url: string) {
  downloadFileFromUrl({ source: url, fileName: getFileNameFromUrl(url) });
}
</script>

<template>
  <div v-if="resumeUrls.length" class="space-y-2">
    <div
      v-for="url in resumeUrls"
      :key="url"
      class="flex items-center justify-between gap-4 border-b py-3 last:border-b-0"
    >
      <FilePreviewButton :name="getFileNameFromUrl(url)" :url="url" show-name />
      <div class="shrink-0">
        <Button type="link" @click="handleDownload(url)">下载</Button>
      </div>
    </div>
  </div>
  <Empty v-else description="暂无材料附件" />
</template>
