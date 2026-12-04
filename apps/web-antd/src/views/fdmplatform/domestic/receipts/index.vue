<script setup lang="ts">
import DocumentWorkspace from '../../documents/DocumentWorkspace.vue';

defineOptions({ name: 'FdmPlatformDomesticReceipts' });
</script>

<template>
  <DocumentWorkspace kind="receipts" sales-channel="DOMESTIC" read-only />
</template>
