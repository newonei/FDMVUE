<script setup lang="ts">
import type { Evidence, Panel } from '#/api/fdmhrm/portfolio';

import { computed, ref, watch } from 'vue';

import { useAccess } from '@vben/access';

import { Alert, Button, Card, Modal, Space } from 'ant-design-vue';

import { reviewEvidence, shareEvidence } from '#/api/fdmhrm/portfolio';
const props = defineProps<{ reviewId: number }>();
const emit = defineEmits<{ changed: [] }>();
const { hasAccessByCodes } = useAccess();
const canShare = computed(() => hasAccessByCodes(['fdmhrm:growth:self']));
const busy = ref(false);
const data = ref<Panel>();
const err = ref('');
let seq = 0;
function same(a: Evidence, b: Evidence) {
  return (
    a.sourceKind === b.sourceKind &&
    a.sourceId === b.sourceId &&
    a.revision === b.revision
  );
}
async function load() {
  const id = props.reviewId;
  const n = ++seq;
  data.value = undefined;
  err.value = '';
  try {
    const result = await reviewEvidence(id);
    if (n === seq) data.value = result;
  } catch (error) {
    if (n === seq)
      err.value = error instanceof Error ? error.message : '无法读取面谈证据';
  }
}
watch(() => props.reviewId, load, { immediate: true });
async function change(e: Evidence, enable: boolean) {
  const id = props.reviewId;
  const n = seq;
  const recipient = Number(data.value?.recipientId);
  if (!id || busy.value) return;
  busy.value = true;
  try {
    await shareEvidence(
      id,
      e.sourceKind,
      e.sourceId,
      e.revision,
      enable,
      enable ? recipient : undefined,
    );
    if (seq === n) {
      await load();
      emit('changed');
    }
  } catch (error) {
    if (seq === n)
      err.value = error instanceof Error ? error.message : '授权操作未完成';
  } finally {
    busy.value = false;
  }
}
function grant(e: Evidence) {
  const id = props.reviewId;
  const recipient = data.value?.recipientId;
  Modal.confirm({
    title: '向本次指定主管分享这一条证据？',
    content: `${e.title} · 接收人 ${data.value?.recipientName || ''} #${
      recipient
    }`,
    onOk: () =>
      props.reviewId === id && data.value?.recipientId === recipient
        ? change(e, true)
        : undefined,
  });
}
</script>
<template>
  <Card size="small" title="本次面谈的发展证据" class="my-3">
    <Alert v-if="err" :message="err" type="error" /><Button
      v-if="err"
      @click="load"
    >
      重新读取
    </Button>
    <template v-if="data">
      <p v-if="data.owner && data.recipientId">
        周期 {{ data.period }} · 指定主管 {{ data.recipientName }} #{{
          data.recipientId
        }}
      </p>
      <p v-if="!data.shared.length">本次面谈暂无本人已授权的有效证据。</p>
      <div
        v-for="e in data.shared"
        :key="e.sourceKind + e.sourceId"
        class="mb-2"
      >
        <strong>{{ e.title }}</strong>
        <p>
          {{ e.sourceKind === 'REVIEW_PASS' ? '成长复评' : '已核验证据' }} #{{
            e.sourceId
          }}
          · V{{ e.revision
          }}<span v-if="e.archiveRef"> · {{ e.archiveRef }}</span>
        </p>
        <p v-if="e.description">{{ e.description }}</p>
        <p>{{ e.verificationNote }}</p>
        <Button
          v-if="data.owner && canShare"
          size="small"
          :loading="busy"
          @click="change(e, false)"
        >
          撤回本条授权
        </Button>
      </div>
      <template v-if="data.owner && data.open && canShare">
        <div
          v-for="e in data.available.filter(
            (item) => !data?.shared.some((s) => same(s, item)),
          )"
          :key="e.sourceKind + e.sourceId"
          class="mb-2"
        >
          <Space>
            <strong>{{ e.title }}</strong><Button :loading="busy" size="small" @click="grant(e)">
              授权本次主管查看
            </Button>
          </Space>
          <p>
            {{ e.sourceKind === 'REVIEW_PASS' ? '成长复评' : '已核验证据' }} #{{
              e.sourceId
            }}
            · V{{ e.revision
            }}<span v-if="e.archiveRef"> · {{ e.archiveRef }}</span>
          </p>
          <p v-if="e.description">{{ e.description }}</p>
          <p>{{ e.verificationNote }}</p>
        </div>
      </template>
    </template>
  </Card>
</template>
