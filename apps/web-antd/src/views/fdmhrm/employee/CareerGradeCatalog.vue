<script setup lang="ts">
import type { GradeCatalog, GradeVersion } from '#/api/fdmhrm/career-grade';

import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Checkbox,
  Drawer,
  Input,
  InputNumber,
  Select,
  Space,
} from 'ant-design-vue';

import {
  getGradeCatalog,
  proposeGradeVersion,
} from '#/api/fdmhrm/career-grade';

import { gradeKey, gradeStates } from './grade-labels';
import GradeReview from './GradeReview.vue';
const props = defineProps<{
  asOf: string;
  canManage: boolean;
  companyId: number;
  deptId: number;
  postId: number;
  posts: { id: number; name: string }[];
}>();
const emit = defineEmits<{ close: [] }>();
const data = ref<GradeCatalog>();
const day = ref(props.asOf);
const editing = ref(false);
const errorMessage = ref('');
const loading = ref(false);
const saving = ref(false);
const form = reactive({
  code: '',
  label: '',
  rankOrder: undefined as number | undefined,
  enabled: true,
  effectiveDate: '',
  postIds: [] as number[],
  basis: '',
  requestKey: '',
  priorVersionId: undefined as number | undefined,
});
const writable = computed(
  () => props.canManage && data.value?.canManageCompany,
);
const postName = (id: number) =>
  props.posts.find((p) => p.id === id)?.name ?? `岗位 #${id}`;
const options = computed(() =>
  [...new Set([...props.posts.map((p) => p.id), ...form.postIds])].map(
    (id) => ({ value: id, label: postName(id) }),
  ),
);
const latest = computed(() => {
  const byCode = new Map<string, number>();
  for (const v of data.value?.versions ?? [])
    if (v.status === 'APPROVED' && !byCode.has(v.code))
      byCode.set(v.code, v.id);
  return byCode;
});
let serial = 0;
async function load() {
  const n = ++serial;
  data.value = undefined;
  editing.value = false;
  errorMessage.value = '';
  saving.value = false;
  loading.value = !!day.value;
  if (!day.value) return;
  try {
    const view = await getGradeCatalog({
      companyId: props.companyId,
      deptId: props.deptId,
      postId: props.postId,
      asOf: day.value,
    });
    if (n === serial) data.value = view;
  } catch (error) {
    if (n === serial)
      errorMessage.value =
        error instanceof Error ? error.message : '职级目录读取失败';
  } finally {
    if (n === serial) loading.value = false;
  }
}
watch(
  () => props.asOf,
  (value) => {
    day.value = value;
  },
  { flush: 'sync' },
);
watch(
  () => [
    props.companyId,
    props.deptId,
    props.postId,
    day.value,
    props.canManage,
  ],
  load,
  { immediate: true, flush: 'sync' },
);
onBeforeUnmount(() => {
  serial++;
});
function start(row?: GradeVersion) {
  if (!writable.value) return;
  Object.assign(form, {
    code: row?.code ?? '',
    label: row?.label ?? '',
    rankOrder: row?.rankOrder,
    enabled: row?.enabled ?? true,
    effectiveDate: day.value,
    postIds: row ? [...row.postIds] : [props.postId],
    basis: '',
    requestKey: gradeKey(),
    priorVersionId: row?.id,
  });
  editing.value = true;
  errorMessage.value = '';
}
function changeEnabled(enabled: boolean) {
  form.enabled = enabled;
  if (enabled || !form.priorVersionId) return;
  const previous = data.value?.versions.find(
    (v) => v.id === form.priorVersionId,
  );
  if (previous) form.postIds = [...previous.postIds];
}
async function submit() {
  if (!writable.value || saving.value || !editing.value) return;
  if (
    !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,47}$/.test(form.code.trim()) ||
    !form.label.trim() ||
    !form.rankOrder ||
    !form.effectiveDate ||
    form.postIds.length === 0 ||
    !form.basis.trim()
  ) {
    errorMessage.value =
      '请填写职级代码、名称、顺序、生效日、适用岗位和批准依据。';
    return;
  }
  const n = serial;
  saving.value = true;
  errorMessage.value = '';
  try {
    await proposeGradeVersion({
      ...form,
      companyId: props.companyId,
      deptId: props.deptId,
      code: form.code.trim(),
      label: form.label.trim(),
      rankOrder: form.rankOrder,
      postIds: [...form.postIds],
      basis: form.basis.trim(),
    });
    if (n === serial) await load();
  } catch (error) {
    if (n === serial)
      errorMessage.value = error instanceof Error ? error.message : '提报失败';
  } finally {
    if (n === serial) saving.value = false;
  }
}
</script>
<template>
  <Drawer open :width="720" title="本岗职级目录" @close="emit('close')">
    <p>{{ postName(postId) }}</p>
    <Space>
      <label>查询日<Input v-model:value="day" type="date" /></label><Button :loading="loading" @click="load">刷新目录</Button>
    </Space>
    <Alert v-if="errorMessage" type="error" :message="errorMessage" />
    <template v-if="data">
      <h3>当日可选职级</h3>
      <p v-if="!data.options.length">此岗位在所选日期没有已生效职级。</p>
      <ul v-else>
        <li v-for="v in data.options" :key="v.versionId">
          {{ v.code }} · {{ v.label }} · 顺序 {{ v.rankOrder }} · 版本 #{{
            v.versionId
          }}
        </li>
      </ul>
      <Button v-if="writable && !editing" @click="start()">新增职级</Button>
      <form v-if="writable && editing" @submit.prevent="submit">
        <fieldset :disabled="saving">
          <legend>
            {{ form.priorVersionId ? '修订职级版本' : '新增职级' }}
          </legend>
          <label>职级代码<Input
              v-model:value="form.code"
              :maxlength="48"
              :disabled="!!form.priorVersionId"
          /></label>
          <label>职级名称<Input v-model:value="form.label" :maxlength="80" /></label>
          <label>顺序（数字越大，职级越高）<InputNumber
              v-model:value="form.rankOrder"
              :min="1"
              :max="1000000"
              :precision="0"
          /></label>
          <label>生效日<Input v-model:value="form.effectiveDate" type="date" /></label>
          <Checkbox
            :checked="form.enabled"
            :disabled="!form.priorVersionId"
            @update:checked="changeEnabled"
          >
            启用
          </Checkbox>
          <label>适用岗位<Select
              v-model:value="form.postIds"
              mode="multiple"
              :options="options"
              :disabled="!form.enabled"
          /></label>
          <label>批准依据<Input
              v-model:value="form.basis"
              :maxlength="300"
/></label><Space>
            <Button type="primary" :loading="saving" @click="submit">
              提报职级版本
</Button><Button :disabled="saving" @click="editing = false"> 取消 </Button>
          </Space>
        </fieldset>
      </form>
      <h3>版本与办理记录</h3>
      <p v-if="!data.versions.length">尚无本岗职级版本。</p>
      <section v-for="v in data.versions" :key="v.id">
        <strong>{{ v.code }} · {{ v.label }} · #{{ v.id }}</strong>
        <p>
          {{ gradeStates[v.status] }} · {{ v.enabled ? '启用' : '停用' }} ·
          {{ v.effectiveDate }} 生效 · 顺序 {{ v.rankOrder
          }}<template v-if="v.priorVersionId">
            · 修订自 #{{ v.priorVersionId }}
          </template>
        </p>
        <p>
          适用岗位：{{ v.postIds.map(postName).join('、') }}。依据：{{
            v.basis
          }}
        </p>
        <p v-if="v.reviewNote">复核依据：{{ v.reviewNote }}</p>
        <p v-if="v.withdrawNote">撤回依据：{{ v.withdrawNote }}</p>
        <Button
          v-if="writable && !editing && latest.get(v.code) === v.id"
          size="small"
          @click="start(v)"
        >
          修订此职级
        </Button>
        <GradeReview
          v-if="writable"
          kind="catalog"
          :record="v"
          :dept-id="deptId"
          @saved="load"
        />
      </section>
    </template>
  </Drawer>
</template>
<style scoped>
h3 {
  margin: 18px 0 8px;
}

section,
fieldset {
  padding: 12px;
  margin: 12px 0;
  border: 1px solid var(--ant-color-border, #ddd);
}

label {
  display: grid;
  gap: 3px;
  margin: 6px 0;
}

p {
  margin: 6px 0;
}
</style>
