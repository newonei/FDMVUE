<script setup lang="ts">
import type { HrmDirectory, HrmOption } from '#/api/fdmhrm/directory';
import type { RosterAccountCandidate, RosterRow } from '#/api/fdmhrm/roster';

import { computed, ref, watch } from 'vue';

import {
  Alert,
  Button,
  DatePicker,
  Input,
  Select,
  Space,
} from 'ant-design-vue';

import { getHrmUserOptions } from '#/api/fdmhrm/directory';

const props = defineProps<{
  companyId: number;
  dateLabel?: string;
  deptId: number;
  disabled: boolean;
  postId?: number;
  posts: HrmDirectory['posts'];
  seed?: RosterAccountCandidate;
}>();
const emit = defineEmits<{ add: [RosterRow]; close: [] }>();
const date = ref('');
const name = ref(props.seed?.accountName ?? '');
const number = ref('');
const accountId = ref<number | undefined>(props.seed?.accountId);
const postId = ref(
  props.posts.find((post) => post.id === props.postId && post.code)?.id,
);
const accounts = ref<HrmOption[]>([]);
const keyword = ref('');
const error = ref('');
const loading = ref(false);
const posts = computed(() =>
  props.posts
    .filter((post) => post.code)
    .map((post) => ({ ...post, label: `${post.name}（${post.code}）` })),
);
const sourcePosts = computed(() =>
  (props.seed?.accountPosts ?? []).filter((item) =>
    posts.value.some(
      (post) => post.id === item.postId && post.code === item.code,
    ),
  ),
);
let version = 0;
watch(
  keyword,
  () => {
    version++;
    accounts.value = [];
    accountId.value = undefined;
    error.value = '';
    loading.value = false;
  },
  { flush: 'sync' },
);
async function search() {
  const ticket = ++version;
  accounts.value = [];
  accountId.value = undefined;
  error.value = '';
  loading.value = true;
  try {
    const rows = await getHrmUserOptions(
      props.companyId,
      props.deptId,
      keyword.value.trim(),
    );
    if (version === ticket) {
      accounts.value = rows;
      if (rows.length === 0)
        error.value = '本部门没有匹配的启用账号，可核对后重新搜索或暂时留空。';
    }
  } catch {
    if (version === ticket) error.value = '读取部门账号失败，请重新搜索。';
  } finally {
    if (version === ticket) loading.value = false;
  }
}
function add() {
  const code = posts.value.find((post) => post.id === postId.value)?.code;
  if (code && name.value.trim() && number.value.trim() && date.value)
    emit('add', {
      employeeNo: number.value,
      name: name.value,
      postCode: code,
      effectiveDate: date.value,
      userId: accountId.value,
    });
}
</script>
<template>
  <div class="rounded border p-3">
    <Space wrap>
      <label>工号<Input v-model:value="number" :maxlength="64" /></label>
      <label>姓名<Input v-model:value="name" :maxlength="128" /></label>
      <label>主岗<Select
          v-model:value="postId"
          class="w-56"
          show-search
          option-filter-prop="label"
          :options="posts"
          :field-names="{ label: 'label', value: 'id' }"
      /></label>
      <label>{{ dateLabel ?? '生效日'
        }}<DatePicker v-model:value="date" value-format="YYYY-MM-DD" /></label>
    </Space>
    <div v-if="seed" class="my-3">
      <p>
        待核账号 {{ seed.accountId }} ·
        {{ seed.accountName }}。请根据核准名单填写工号、{{
          dateLabel ?? '生效日'
        }}和正式主岗。
      </p>
      <Space v-if="sourcePosts.length" wrap>
        <span>当前账号关联的岗位</span>
        <Button
          v-for="p in sourcePosts"
          :key="p.postId"
          size="small"
          :disabled="disabled"
          @click="postId = p.postId"
        >
          选用{{ p.name }}为主岗
        </Button>
      </Space>
    </div>
    <Space v-else wrap class="my-3">
      <Input
        v-model:value="keyword"
        :maxlength="80"
        placeholder="账号姓名或 ID（选填）"
        @press-enter="search"
      />
      <Button :loading="loading" @click="search">查本部门账号</Button>
      <Select
        v-model:value="accountId"
        class="w-60"
        allow-clear
        placeholder="选择已核验的账号，可留空"
        :options="
          accounts.map((a) => ({
            value: a.id,
            label: `${a.name}（${a.id}）`,
          }))
        "
      />
    </Space>
    <Alert v-if="error" :message="error" type="warning" show-icon />
    <Space>
      <Button
        :disabled="
          disabled || !number.trim() || !name.trim() || !date || !postId
        "
        @click="add"
      >
        加入待核名单
      </Button>
      <Button @click="emit('close')">收起录入</Button>
    </Space>
  </div>
</template>
