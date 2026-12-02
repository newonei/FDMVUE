<script setup lang="ts">
import { useAccess } from '@vben/access';

import { Tabs } from 'ant-design-vue';

import HrmWorkspace from '../shared/HrmWorkspace.vue';
import Conversation from './Conversation.vue';
import PolicyAdmin from './PolicyAdmin.vue';
import PolicyAsk from './PolicyAsk.vue';
defineOptions({ name: 'FdmHrmAdviser' });
const { hasAccessByCodes } = useAccess();
</script>
<template>
  <HrmWorkspace section="人事服务" title="制度问答与绩效面谈">
    <Tabs destroy-inactive-tab-pane>
      <Tabs.TabPane
        v-if="hasAccessByCodes(['fdmhrm:adviser:query'])"
        key="ask"
        tab="制度问答"
      >
        <PolicyAsk />
      </Tabs.TabPane>
      <Tabs.TabPane
        v-if="hasAccessByCodes(['fdmhrm:adviser:policy'])"
        key="policy"
        tab="制度版本"
      >
        <PolicyAdmin />
      </Tabs.TabPane>
      <Tabs.TabPane
        v-if="hasAccessByCodes(['fdmhrm:adviser:review'])"
        key="conversation"
        tab="绩效面谈"
      >
        <Conversation />
      </Tabs.TabPane>
    </Tabs>
  </HrmWorkspace>
</template>
