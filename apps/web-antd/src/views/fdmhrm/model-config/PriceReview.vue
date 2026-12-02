<script setup lang="ts">
import type { HrmPriceReport } from '#/api/fdmhrm/model-price';

import { ref, watch } from 'vue';

import { Alert, Button, Card, DatePicker, Input, Space } from 'ant-design-vue';

import { changePrice, readPrice } from '#/api/fdmhrm/model-price';
const props = defineProps<{ companyId: number; scene: string }>();
const data = ref<HrmPriceReport>();
const expiry = ref('');
const basis = ref('');
const error = ref('');
const busy = ref(false);
let serial = 0;
watch(
  () => [props.companyId, props.scene],
  () => {
    ++serial;
    data.value = undefined;
    error.value = '';
    basis.value = '';
    expiry.value = '';
    busy.value = false;
  },
);
async function read() {
  const v = ++serial;
  busy.value = true;
  error.value = '';
  try {
    const r = await readPrice(props.companyId, props.scene);
    if (v === serial) {
      data.value = r;
      basis.value = '';
      expiry.value = '';
    }
  } catch {
    if (v === serial) {
      data.value = undefined;
      error.value = '请先保存可用的场景路由，再检查供应商和计价。';
    }
  } finally {
    if (v === serial) busy.value = false;
  }
}
async function save(confirm: boolean) {
  if (
    !data.value ||
    !basis.value.trim() ||
    busy.value ||
    (confirm && !expiry.value)
  )
    return;
  const v = serial;
  busy.value = true;
  error.value = '';
  try {
    await changePrice({
      companyId: props.companyId,
      scene: props.scene,
      priceHash: data.value.source.hash,
      expectedRevision: data.value.latest?.revision ?? 0,
      confirm,
      basisRef: basis.value.trim(),
      validUntil: confirm ? expiry.value : null,
    });
    if (v === serial) await read();
  } catch {
    if (v === serial)
      error.value = '未能保存。请核对有效期并重新读取实际路由和价格版本。';
  } finally {
    if (v === serial) busy.value = false;
  }
}
</script>
<template>
  <Card title="场景模型价格核验" size="small" class="mt-4">
    <Button :loading="busy" @click="read">读取实际路由价格</Button>
    <Alert v-if="error" type="warning" :message="error" class="my-2" />
    <template v-if="data">
      <p class="my-2">
        {{ data.source.routeKey }} · 供应商账号 #{{
          data.source.providerAccountId
        }}
        · {{ data.source.providerModel }}
      </p>
      <p v-if="data.source.unitPrice == null">
        模型未定价。请在模型中心登记实际单价后再使用此场景。
      </p>
      <p v-else-if="Number(data.source.unitPrice) > 0">
        已登记参考单价 {{ data.source.unitPrice }}
        {{ data.source.currency }}。调用仍受场景预算和企业策略控制。
      </p>
      <template v-else-if="Number(data.source.unitPrice) === 0">
        <p>
          {{
            data.accepted
              ? '已核验零价'
              : '零价尚未核验或已失效，暂停本场景调用。'
          }}
        </p>
        <p v-if="data.latest">
          上次依据 {{ data.latest.basisRef }} ·
          {{ data.latest.confirmed ? '核验' : '撤销' }} · 经办 #{{
            data.latest.actorId
          }}
          <span v-if="data.latest.validUntil">· 有效至 {{ data.latest.validUntil }}</span>
        </p>
        <Space wrap>
          <Input
            v-model:value="basis"
            :maxlength="160"
            placeholder="供应商免费协议、报价单或撤销依据编号"
            style="min-width: 260px"
          />
          <DatePicker
            v-model:value="expiry"
            value-format="YYYY-MM-DD"
            placeholder="免费依据有效至"
          />
          <Button
            :disabled="busy || !basis.trim() || !expiry"
            type="primary"
            @click="save(true)"
          >
            确认零价依据
          </Button>
          <Button
            v-if="data.latest?.confirmed"
            :disabled="busy || !basis.trim()"
            @click="save(false)"
          >
            撤销零价核验
          </Button>
        </Space>
      </template>
      <p v-else>单价异常，请在模型中心更正后重试。</p>
    </template>
  </Card>
</template>
