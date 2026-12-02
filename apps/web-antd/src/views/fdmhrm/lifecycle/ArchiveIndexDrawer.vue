<script setup lang="ts">
import type {
  ArchiveAccess,
  ArchiveGrant,
  ArchivePurpose,
  ArchiveRead,
  ArchiveRecord,
} from '#/api/fdmhrm/archive-index';
import type { HrmDirectory } from '#/api/fdmhrm/directory';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { useAccess } from '@vben/access';

import {
  Alert,
  Button,
  Drawer,
  FormItem,
  Input,
  Pagination,
  Select,
  Space,
} from 'ant-design-vue';

import {
  archiveCategories,
  archiveFields,
  archivePurposes,
  exportArchivedRecord,
  getArchiveCatalog,
  getArchiveGrants,
  readArchivedRecord,
  withdrawArchivedRecord,
} from '#/api/fdmhrm/archive-index';
import { getHrmDirectoryOptions } from '#/api/fdmhrm/directory';

import ArchiveAccessHistory from './ArchiveAccessHistory.vue';
import ArchiveGrantEditor from './ArchiveGrantEditor.vue';
import ArchiveRegister from './ArchiveRegister.vue';
defineProps<{ canManage: boolean }>();
const emit = defineEmits<{ close: [] }>();
const { hasAccessByCodes } = useAccess();
const canGrant = computed(() => hasAccessByCodes(['fdmhrm:archive:grant']));
const admin = ref(false);
const audit = ref(false);
const filing = ref(false);
const confirmId = ref<number>();
const directory = ref<HrmDirectory>();
const grantId = ref<number>();
const grantPage = ref(1);
const grants = ref<ArchiveGrant[]>([]);
const grantTotal = ref(0);
const grant = computed(() => grants.value.find((g) => g.id === grantId.value));
const archiveNo = ref('');
const basis = ref('');
const purpose = ref<ArchivePurpose>();
const busy = ref(false);
const catalogShown = ref(false);
const loadError = ref('');
const notice = ref('');
const page = ref(1);
const released = ref<ArchiveRead>();
const rows = ref<ArchiveRecord[]>([]);
const total = ref(0);
let grantVersion = 0;
let version = 0;
const access = computed<ArchiveAccess | undefined>(() =>
  grant.value && purpose.value && basis.value.trim()
    ? {
        grantId: grant.value.id,
        purpose: purpose.value,
        reasonRef: basis.value.trim(),
      }
    : undefined,
);
function clear() {
  ++version;
  released.value = undefined;
  rows.value = [];
  catalogShown.value = false;
  total.value = 0;
  filing.value = false;
  confirmId.value = undefined;
  notice.value = '';
  loadError.value = '';
  busy.value = false;
  audit.value = false;
}
watch(grantId, () => {
  purpose.value =
    grant.value?.purposes.length === 1 ? grant.value.purposes[0] : undefined;
  basis.value = '';
  archiveNo.value = '';
  clear();
});
watch([purpose, basis, admin], clear, { flush: 'sync' });
watch(archiveNo, () => {
  version++;
  released.value = undefined;
  confirmId.value = undefined;
  notice.value = '';
  loadError.value = '';
  busy.value = false;
});
async function grantsPage(p = 1) {
  const v = ++grantVersion;
  clear();
  grantId.value = undefined;
  grants.value = [];
  grantPage.value = p;
  grantTotal.value = 0;
  try {
    const a = await getArchiveGrants(false, p);
    if (v === grantVersion) {
      grants.value = a.list;
      grantTotal.value = a.total;
      if (a.list.length === 1) grantId.value = a.list[0]!.id;
    }
  } catch (error) {
    if (v === grantVersion)
      loadError.value =
        error instanceof Error ? error.message : '授权清单读取失败';
  }
}
onMounted(() => {
  void grantsPage();
  void getHrmDirectoryOptions()
    .then((a) => {
      directory.value = a;
    })
    .catch(() => {});
});
onBeforeUnmount(() => {
  version++;
  grantVersion++;
});
function scopeLabel(g: ArchiveGrant) {
  const d = directory.value;
  const companyName =
    d?.companies.find((item) => item.id === g.companyId)?.name ||
    `公司 #${g.companyId}`;
  const departmentName =
    d?.departments.find((item) => item.id === g.deptId)?.name ||
    `部门 #${g.deptId}`;
  return `${archiveCategories[g.category]} · ${companyName} / ${departmentName}`;
}
function begin() {
  released.value = undefined;
  confirmId.value = undefined;
  notice.value = '';
  loadError.value = '';
  filing.value = false;
  audit.value = false;
  busy.value = true;
  return ++version;
}
function failed(e: unknown, v: number) {
  if (v !== version) return;
  clear();
  loadError.value =
    e instanceof Error ? e.message : '授权或资料已变化，请刷新后重试';
}
async function catalog(p = 1) {
  if (!access.value) return;
  const v = begin();
  rows.value = [];
  total.value = 0;
  catalogShown.value = false;
  try {
    const a = await getArchiveCatalog(access.value, p);
    if (v === version) {
      rows.value = a.list;
      total.value = a.total;
      page.value = p;
      catalogShown.value = true;
    }
  } catch (error) {
    failed(error, v);
  } finally {
    if (v === version) busy.value = false;
  }
}
async function act(action: 'EXPORT' | 'READ' | 'WITHDRAW', id?: number) {
  if (!access.value || (!id && !archiveNo.value.trim())) return;
  const body = {
    ...access.value,
    ...(id ? { recordId: id } : { archiveNo: archiveNo.value.trim() }),
  };
  const v = begin();
  try {
    if (action === 'READ') {
      const a = await readArchivedRecord(body);
      if (v === version) released.value = a;
    } else if (action === 'EXPORT') {
      const csv = await exportArchivedRecord(body);
      if (v === version) {
        const href = URL.createObjectURL(
          new Blob([csv], { type: 'text/csv;charset=utf-8' }),
        );
        const a = document.createElement('a');
        a.href = href;
        a.download = '授权档案字段.csv';
        a.click();
        setTimeout(() => URL.revokeObjectURL(href), 0);
        notice.value = '已登记本次导出';
      }
    } else {
      await withdrawArchivedRecord(body);
      if (v === version) {
        await catalog();
        notice.value = '已撤回索引';
      }
    }
  } catch (error) {
    failed(error, v);
  } finally {
    if (v === version) busy.value = false;
  }
}
function showAudit() {
  clear();
  audit.value = true;
}
</script>
<template>
  <Drawer
    open
    title="受控电子档案"
    width="min(900px, 100vw)"
    @close="emit('close')"
  >
    <Space class="mb-3">
      <Button :type="admin ? 'default' : 'primary'" @click="admin = false">
        我的档案授权
</Button><Button
        v-if="canGrant"
        :type="admin ? 'primary' : 'default'"
        @click="admin = true"
      >
        分类授权管理
      </Button>
    </Space>
    <ArchiveGrantEditor v-if="canGrant && admin" @changed="grantsPage()" />
    <section v-else>
      <div class="grid gap-x-3 md:grid-cols-2">
        <FormItem label="现场档案范围">
          <Select
            v-model:value="grantId"
            :options="
              grants.map((g) => ({ value: g.id, label: scopeLabel(g) }))
            "
            placeholder="选择授权分类与部门"
          />
        </FormItem>
        <FormItem label="授权状态">
          <Button @click="grantsPage(grantPage)"> 刷新我的授权 </Button>
        </FormItem>
      </div>
      <Pagination
        v-if="grantTotal > 20"
        :current="grantPage"
        :total="grantTotal"
        :page-size="20"
        :show-size-changer="false"
        @change="grantsPage"
      />
      <p v-if="!grants.length && !loadError">当前没有生效的分类授权</p>
      <template v-if="grant">
        <p>
          授权 v{{ grant.revision }} · {{ grant.startDate }} 至
          {{ grant.endDate }}
        </p>
        <div class="grid gap-x-3 md:grid-cols-2">
          <FormItem label="本次业务用途" required>
            <Select
              v-model:value="purpose"
              :options="
                grant.purposes.map((value) => ({
                  value,
                  label: archivePurposes[value],
                }))
              "
            />
          </FormItem>
          <FormItem label="办理单或凭据编号" required>
            <Input
              v-model:value="basis"
              :maxlength="100"
              placeholder="填写本次查阅所依据的单据编号"
            />
          </FormItem>
        </div>
        <Space wrap class="mb-3">
          <Button :disabled="!access || busy" @click="catalog()">
            查看授权目录
</Button><Button
            v-if="canManage && grant.canFile"
            :disabled="!access || busy"
            @click="
              clear();
              filing = true;
            "
          >
            登记现场档案
</Button><Button @click="showAudit">我的操作记录</Button>
        </Space>
        <div
          v-if="grant.readFields.includes('ARCHIVE_NO')"
          class="mb-3 flex flex-wrap gap-2"
        >
          <Input
            v-model:value="archiveNo"
            class="max-w-xs"
            :maxlength="80"
            placeholder="完整受控档号"
          /><Button
            :disabled="!access || !archiveNo.trim() || busy"
            @click="act('READ')"
          >
            按档号查阅
          </Button>
        </div>
        <ArchiveRegister
          v-if="filing && access && canManage && grant.canFile"
          :grant="grant"
          :access="access"
          @cancel="filing = false"
          @saved="catalog()"
        />
        <ArchiveAccessHistory
          v-if="audit"
          :grant-id="grant.id"
          :admin="false"
        />
        <p v-if="catalogShown && !rows.length">授权范围内没有可用索引</p>
        <div v-for="r in rows" :key="r.id" class="mb-2 border-b py-2">
          <p>
            索引 #{{ r.id }} · 任职归属日 {{ r.asOf }} · 留存至
            {{ r.retainUntil }}
          </p>
          <Space>
            <Button :disabled="busy" size="small" @click="act('READ', r.id)">
              查阅字段
</Button><Button
              v-if="grant.exportFields.length"
              :disabled="busy"
              size="small"
              @click="act('EXPORT', r.id)"
            >
              导出授权字段
            </Button>
            <Button
              v-if="canManage && grant.canFile"
              :disabled="busy"
              danger
              size="small"
              @click="confirmId = r.id"
            >
              撤回索引
            </Button>
          </Space>
          <p v-if="confirmId === r.id">
            撤回会清除档号、员工关联和现场索引内容。<Button
              danger
              @click="act('WITHDRAW', r.id)"
            >
              确认撤回索引
</Button><Button @click="confirmId = undefined">取消</Button>
          </p>
        </div>
        <Pagination
          v-if="total > 20"
          :current="page"
          :total="total"
          :page-size="20"
          :show-size-changer="false"
          @change="catalog"
        />
        <section v-if="released" class="my-3 border p-3">
          <h4>索引 #{{ released.id }} 本次授权内容</h4>
          <dl
            v-for="(val, field) in released.fields"
            :key="field"
            class="grid grid-cols-[9rem_1fr]"
          >
            <dt>{{ archiveFields[field] }}</dt>
            <dd>{{ val || '未登记' }}</dd>
          </dl>
        </section>
      </template>
      <Alert v-if="loadError" type="error" :message="loadError" /><Alert
        v-if="notice"
        type="success"
        :message="notice"
      />
    </section>
  </Drawer>
</template>
