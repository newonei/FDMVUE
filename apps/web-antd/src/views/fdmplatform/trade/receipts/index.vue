<script setup lang="ts">
import DocumentWorkspace from '../../documents/DocumentWorkspace.vue';

defineOptions({ name: 'FdmPlatformTradeReceipts' });
</script>

<template>
  <DocumentWorkspace kind="receipts" sales-channel="FOREIGN" read-only />
</template>
