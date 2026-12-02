<script setup lang="ts">
import { Page } from '@vben/common-ui';

withDefaults(
  defineProps<{
    autoContentHeight?: boolean;
    featured?: boolean;
    section?: string;
    title: string;
  }>(),
  { section: '', autoContentHeight: false, featured: false },
);
</script>

<template>
  <Page
    class="hrm-workspace"
    :auto-content-height="autoContentHeight"
    content-class="hrm-canvas"
  >
    <header class="hrm-mast" :class="{ 'hrm-mast-featured': featured }">
      <div class="hrm-heading">
        <p v-if="section && section !== title" class="hrm-section">
          {{ section }}
        </p>
        <h1>{{ title }}</h1>
        <div v-if="$slots.summary" class="hrm-summary">
          <slot name="summary"></slot>
        </div>
      </div>
      <div v-if="$slots.tools" class="hrm-mast-tools">
        <slot name="tools"></slot>
      </div>
    </header>
    <slot></slot>
  </Page>
</template>

<style src="./workspace.css"></style>
