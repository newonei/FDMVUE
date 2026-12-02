<script setup lang="ts">
import ReimbursementWorkspace from '../../finance/procurement/reimbursements/ReimbursementWorkspace.vue';

defineOptions({ name: 'FdmPlatformTradeReimbursements' });
</script>
<template>
  <ReimbursementWorkspace
    department="外贸部门"
    initial-group="CONTRACT"
    :payable="false"
  />
</template>
