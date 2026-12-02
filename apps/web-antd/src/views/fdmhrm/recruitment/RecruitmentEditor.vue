<script setup lang="ts">
import type { HrmDirectory, HrmOption } from '#/api/fdmhrm/directory';
import type { PhoneDraft } from '#/api/fdmhrm/interview-phone-drafts';
import type { RecruitingRow, Section } from '#/api/fdmhrm/recruitment';

import { computed, reactive, ref, watch } from 'vue';

import { useAppConfig } from '@vben/hooks';

import {
  Alert,
  Form,
  FormItem,
  Input,
  InputNumber,
  message,
  Modal,
  Select,
  Textarea,
} from 'ant-design-vue';

import { getHrmUserOptions } from '#/api/fdmhrm/directory';
import { schedulePhoneDraft } from '#/api/fdmhrm/interview-phone-drafts';
import {
  createRecruitingRecord,
  editCandidate,
  getRecruitingPage,
  issueRecruitingLink,
  recruitingAction,
  updateRecruitingPosition,
} from '#/api/fdmhrm/recruitment';

import PostCapacity from '../employee/PostCapacity.vue';
import { invitationAddress } from './invitation-link';
import InviteTemplatePicker from './InviteTemplatePicker.vue';
import {
  newPayRangeForm,
  offerPayPeriods,
  offerPayRange,
  offerPayText,
} from './offer-pay-range';
import { recruitingActionLabel } from './workflow';

const props = defineProps<{
  canViewOfferPay?: boolean;
  company?: number;
  dept?: number;
  directory: HrmDirectory;
  mode: string;
  open: boolean;
  phoneDraft?: PhoneDraft;
  row?: RecruitingRow;
  section: Section;
}>();
const emit = defineEmits<{ close: []; saved: [] }>();
const { apiURL } = useAppConfig(import.meta.env, import.meta.env.PROD);
const empty = () => ({
  companyId: undefined as number | undefined,
  deptId: undefined as number | undefined,
  postId: undefined as number | undefined,
  title: '',
  headcount: 1,
  targetDate: '',
  name: '',
  contact: '',
  channel: '',
  remarks: '',
  reason: '',
  requisitionId: undefined as number | undefined,
  interviewerId: undefined as number | undefined,
  startAt: '',
  endAt: '',
  venue: '',
  expectedStartDate: '',
  validUntil: '',
  terms: '',
  pay: newPayRangeForm(),
});
const form = reactive(empty());
const payChoices = [
  { value: 'AGREED', label: '登记定薪区间' },
  { value: 'UNSPECIFIED', label: '本版没有约定定薪区间' },
];
const payPeriods = Object.entries(offerPayPeriods).map(([value, label]) => ({
  value,
  label: `每${label}`,
}));
function clearUnspecifiedPay() {
  if (form.pay.choice === 'UNSPECIFIED')
    form.pay = { ...newPayRangeForm(), choice: 'UNSPECIFIED' };
}
const invitePicker = ref<InstanceType<typeof InviteTemplatePicker>>();
const busy = ref(false);
const errorMessage = ref('');
const link = ref('');
const users = ref<HrmOption[]>([]);
const vacancies = ref<{ label: string; value: number }[]>([]);
let userQuery = 0;
let vacancyQuery = 0;
const orgForm = computed(() =>
  ['EDIT_POSITION', 'NEW_CANDIDATE', 'NEW_POSITION'].includes(props.mode),
);
const meeting = computed(() => ['INVITE', 'RESCHEDULE'].includes(props.mode));
const meetingApplication = computed(() =>
  props.mode === 'RESCHEDULE' ? props.row?.application_id : props.row?.id,
);
const title = computed(
  () =>
    ({
      NEW_POSITION: '新建用人申请',
      EDIT_POSITION: '修改用人申请',
      NEW_CANDIDATE: '登记候选人',
      EDIT_CANDIDATE: '更正候选人档案',
    })[props.mode] ??
    recruitingActionLabel(props.mode, props.row) ??
    '办理',
);
const depts = computed(() =>
  props.directory.departments.filter((d) =>
    props.directory.scopes.some(
      (scope) =>
        scope.companyId === form.companyId &&
        (scope.deptId === null || scope.deptId === d.id),
    ),
  ),
);
const option = (o: HrmOption) => ({ value: o.id, label: o.name });
async function loadUsers(term = '') {
  const request = ++userQuery;
  if (!props.row) return;
  try {
    const data = await getHrmUserOptions(
      props.row.company_id,
      props.row.dept_id,
      term,
    );
    if (request === userQuery) users.value = data;
  } catch {
    if (request === userQuery) errorMessage.value = '面试官目录加载失败。';
  }
}
async function loadVacancies(term = '') {
  const request = ++vacancyQuery;
  try {
    const data = await getRecruitingPage({
      section: 'REQUISITIONS',
      companyId: props.row?.company_id,
      keyword: term,
      status: 'OPEN',
      pageNo: 1,
      pageSize: 50,
    });
    if (request === vacancyQuery)
      vacancies.value = data.list.map((r) => ({
        value: r.id,
        label: `${r.title} · ${props.directory.departments.find((d) => d.id === r.dept_id)?.name ?? r.dept_id} (#${r.id})`,
      }));
  } catch {
    if (request === vacancyQuery) errorMessage.value = '招聘职位加载失败。';
  }
}
watch(
  () => props.open,
  (open) => {
    userQuery++;
    vacancyQuery++;
    if (!open) return;
    Object.assign(form, empty(), {
      companyId: props.company ?? props.directory.companies[0]?.id,
      deptId: props.dept,
    });
    if (form.deptId && !depts.value.some((d) => d.id === form.deptId))
      form.deptId = undefined;
    if (!form.deptId && depts.value.length === 1)
      form.deptId = depts.value[0]?.id;
    errorMessage.value = '';
    link.value = '';
    users.value = [];
    vacancies.value = [];
    if (props.mode === 'EDIT_CANDIDATE' && props.row) {
      const r = props.row;
      Object.assign(form, {
        companyId: r.company_id,
        deptId: r.dept_id,
        name: r.name,
        contact: r.contact,
        channel: r.channel,
        remarks: r.remarks,
      });
    }
    if (props.mode === 'EDIT_POSITION' && props.row) {
      const r = props.row;
      Object.assign(form, {
        companyId: r.company_id,
        deptId: r.dept_id,
        postId: r.post_id,
        title: r.title,
        headcount: r.headcount,
        targetDate:
          typeof r.target_date === 'number'
            ? new Intl.DateTimeFormat('sv-SE', {
                timeZone: 'Asia/Shanghai',
              }).format(r.target_date)
            : String(r.target_date).slice(0, 10),
        reason: r.reason,
      });
    }
    if (props.mode === 'APPLY') void loadVacancies();
    if (meeting.value) {
      form.venue = props.row?.venue ?? '';
      form.interviewerId = props.row?.interviewer_id;
      void loadUsers();
    }
  },
);
const needsReason = computed(
  () =>
    [
      'ABANDON',
      'ABANDON_REQUISITION',
      'CANCEL',
      'CHANGE',
      'CLOSE',
      'FAIL',
      'PASS',
      'RESCHEDULE',
      'RETURN',
      'WITHDRAW',
    ].includes(props.mode) ||
    (props.mode === 'DECLINE' && props.section === 'OFFERS'),
);
async function submit() {
  if (busy.value) return;
  errorMessage.value = '';
  const row = props.row;
  if (orgForm.value && (!form.companyId || !form.deptId)) {
    errorMessage.value = '请选择公司与部门。';
    return;
  }
  if (needsReason.value && !form.reason.trim()) {
    errorMessage.value = '请填写原因或面评记录。';
    return;
  }
  busy.value = true;
  try {
    switch (props.mode) {
      case 'APPLY': {
        if (!row || !form.requisitionId)
          throw new Error('请选择招聘中的职位。');
        await createRecruitingRecord('applications', {
          candidateId: props.section === 'TALENT' ? row.candidate_id : row.id,
          requisitionId: form.requisitionId,
        });
        break;
      }
      case 'EDIT_CANDIDATE':
      case 'NEW_CANDIDATE': {
        if (!form.name.trim() || !form.contact.trim() || !form.channel.trim())
          throw new Error('请填写候选人、联系方式和来源。');
        const data = {
          companyId: form.companyId,
          deptId: form.deptId,
          name: form.name,
          contact: form.contact,
          channel: form.channel,
          remarks: form.remarks,
        };
        await (props.mode === 'EDIT_CANDIDATE' && row
          ? editCandidate(row.id, data)
          : createRecruitingRecord('candidates', data));
        break;
      }
      case 'EDIT_POSITION':
      case 'NEW_POSITION': {
        if (
          !form.postId ||
          !form.title.trim() ||
          !form.targetDate ||
          !form.reason.trim()
        )
          throw new Error('请填写岗位、职位名、目标到岗日和用人理由。');
        const data = {
          companyId: form.companyId,
          deptId: form.deptId,
          postId: form.postId,
          title: form.title,
          headcount: form.headcount,
          targetDate: form.targetDate,
          reason: form.reason,
        };
        await (props.mode === 'EDIT_POSITION' && row
          ? updateRecruitingPosition(row.id, data)
          : createRecruitingRecord('requisitions', data));
        break;
      }
      case 'INVITE':
      case 'RESCHEDULE': {
        if (
          !row ||
          !form.startAt ||
          !form.endAt ||
          !form.venue.trim() ||
          !form.interviewerId
        )
          throw new Error('请填写完整的面试安排。');
        if (!invitePicker.value) throw new Error('请重新读取本场邀约配置。');
        const templateVersionId = invitePicker.value.confirmedVersion();
        const interview = {
          ...(templateVersionId ? { templateVersionId } : {}),
          applicationId:
            props.mode === 'RESCHEDULE' ? row.application_id : row.id,
          previousId: props.mode === 'RESCHEDULE' ? row.id : undefined,
          interviewerId: form.interviewerId,
          startAt: form.startAt,
          endAt: form.endAt,
          venue: form.venue,
          reason: form.reason,
        };
        await (props.mode === 'INVITE' && props.phoneDraft
          ? schedulePhoneDraft(row.id, props.phoneDraft, interview)
          : createRecruitingRecord('interviews', interview));
        break;
      }
      case 'ISSUE': {
        if (
          !row ||
          !form.expectedStartDate ||
          !form.validUntil ||
          !form.terms.trim()
        )
          throw new Error('请填写报到日、有效期和录用条件。');
        const payRange = offerPayRange(form.pay);
        await createRecruitingRecord('offers', {
          applicationId: row.id,
          expectedStartDate: form.expectedStartDate,
          validUntil: form.validUntil,
          terms: form.terms,
          ...(payRange ? { payRange } : { payRangeUnspecified: true }),
        });
        break;
      }
      case 'LINK': {
        if (!row) return;
        const result = await issueRecruitingLink(row.id);
        link.value = invitationAddress(apiURL, result);
        return;
      }
      default: {
        if (!row) return;
        const entity = (
          {
            REQUISITIONS: 'requisitions',
            APPLICATIONS: 'applications',
            INTERVIEWS: 'interviews',
            OFFERS: 'offers',
          } as const
        )[
          props.section as
            | 'APPLICATIONS'
            | 'INTERVIEWS'
            | 'OFFERS'
            | 'REQUISITIONS'
        ];
        await recruitingAction(
          entity,
          row.id,
          props.mode === 'ABANDON_REQUISITION' ? 'ABANDON' : props.mode,
          form.reason,
        );
        break;
      }
    }
    message.success('已保存');
    emit('saved');
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : '保存失败，请刷新后重试。';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Modal
    :open="open"
    :title="title"
    :confirm-loading="busy"
    :mask-closable="!busy"
    :closable="!busy"
    :cancel-button-props="{ disabled: busy }"
    :ok-text="link ? '完成' : '确认'"
    @cancel="emit('close')"
    @ok="link ? emit('close') : submit()"
  >
    <Form layout="vertical">
      <Alert
        v-if="phoneDraft && mode === 'INVITE'"
        type="info"
        class="mb-3"
        :message="`从电话拟稿定场 · 版本 ${phoneDraft.revision}`"
        :description="
          [
            phoneDraft.contactNote,
            phoneDraft.possibleTimes && `备选时段 ${phoneDraft.possibleTimes}`,
          ]
            .filter(Boolean)
            .join('；')
        "
      />
      <Alert
        v-if="errorMessage"
        :message="errorMessage"
        type="error"
        show-icon
        class="mb-3"
      />
      <template v-if="orgForm">
        <FormItem label="公司">
          <Select
            v-model:value="form.companyId"
            :options="directory.companies.map(option)"
            @change="form.deptId = undefined"
          />
        </FormItem>
        <FormItem label="部门">
          <Select
            v-model:value="form.deptId"
            show-search
            option-filter-prop="label"
            :options="depts.map(option)"
          />
        </FormItem>
      </template>
      <template v-if="mode === 'NEW_POSITION' || mode === 'EDIT_POSITION'">
        <FormItem label="岗位">
          <Select
            v-model:value="form.postId"
            show-search
            option-filter-prop="label"
            :options="directory.posts.map(option)"
          />
        </FormItem>
        <FormItem label="招聘职位">
          <Input v-model:value="form.title" :maxlength="120" />
        </FormItem>
        <FormItem label="编制人数">
          <InputNumber
            v-model:value="form.headcount"
            :min="1"
            :max="10000"
            :precision="0"
          />
        </FormItem>
        <FormItem label="目标到岗日">
          <Input v-model:value="form.targetDate" type="date" />
        </FormItem>
        <PostCapacity
          :company-id="form.companyId"
          :dept-id="form.deptId"
          :post-id="form.postId"
          :as-of="form.targetDate"
        />
        <FormItem label="用人理由">
          <Textarea v-model:value="form.reason" :maxlength="1000" />
        </FormItem>
      </template>
      <template
        v-else-if="mode === 'NEW_CANDIDATE' || mode === 'EDIT_CANDIDATE'"
      >
        <FormItem label="候选人姓名">
          <Input v-model:value="form.name" :maxlength="100" />
        </FormItem>
        <FormItem label="联系方式">
          <Input v-model:value="form.contact" :maxlength="120" />
        </FormItem>
        <FormItem label="来源渠道">
          <Input
            v-model:value="form.channel"
            placeholder="内推、校招、招聘平台等"
            :maxlength="80"
          />
        </FormItem>
        <FormItem label="备注">
          <Textarea v-model:value="form.remarks" :maxlength="500" />
        </FormItem>
      </template>
      <template v-else-if="mode === 'APPLY'">
        <FormItem label="应聘职位">
          <Select
            v-model:value="form.requisitionId"
            show-search
            :filter-option="false"
            :options="vacancies"
            placeholder="按职位名称搜索"
            @search="loadVacancies"
          />
        </FormItem>
      </template>
      <template v-else-if="meeting">
        <FormItem label="面试官">
          <Select
            v-model:value="form.interviewerId"
            show-search
            :filter-option="false"
            :options="users.map(option)"
            placeholder="搜索本部门面试官"
            @search="loadUsers"
          />
        </FormItem>
        <FormItem label="开始时间（北京时间）">
          <Input v-model:value="form.startAt" type="datetime-local" />
        </FormItem>
        <FormItem label="结束时间（北京时间）">
          <Input v-model:value="form.endAt" type="datetime-local" />
        </FormItem>
        <FormItem label="地点或会议链接">
          <Input v-model:value="form.venue" :maxlength="255" />
        </FormItem>
        <FormItem v-if="mode === 'RESCHEDULE'" label="改期原因">
          <Textarea v-model:value="form.reason" :maxlength="500" />
        </FormItem>
        <InviteTemplatePicker
          v-if="open && meetingApplication"
          ref="invitePicker"
          :application-id="meetingApplication"
          :previous-id="mode === 'RESCHEDULE' ? row?.id : undefined"
          :start-at="form.startAt"
          :end-at="form.endAt"
          :venue="form.venue"
        />
      </template>
      <template v-else-if="mode === 'ISSUE'">
        <FormItem label="有效期至">
          <Input v-model:value="form.validUntil" type="date" />
        </FormItem>
        <FormItem label="预计报到日">
          <Input v-model:value="form.expectedStartDate" type="date" />
        </FormItem>
        <FormItem label="录用条件">
          <Textarea v-model:value="form.terms" :maxlength="1000" />
        </FormItem>
        <FormItem label="本版定薪约定" required>
          <Select
            v-model:value="form.pay.choice"
            placeholder="请选择本版的定薪约定"
            :options="payChoices"
            @change="clearUnspecifiedPay"
          />
        </FormItem>
        <template v-if="form.pay.choice === 'AGREED'">
          <FormItem label="定薪币种" required>
            <Input
              v-model:value="form.pay.currency"
              placeholder="三位币种代码，如 CNY、USD、JPY"
            />
          </FormItem>
          <FormItem label="计薪周期" required>
            <Select
              v-model:value="form.pay.period"
              placeholder="选择计薪周期"
              :options="payPeriods"
            />
          </FormItem>
          <FormItem label="金额下限（原币）" required>
            <Input
              v-model:value="form.pay.minimum"
              inputmode="decimal"
              placeholder="例如 10000.00"
            />
          </FormItem>
          <FormItem label="金额上限（原币）" required>
            <Input
              v-model:value="form.pay.maximum"
              inputmode="decimal"
              placeholder="固定金额可与下限相同"
            />
          </FormItem>
        </template>
      </template>
      <template v-else-if="mode === 'LINK'">
        <Alert
          :message="
            row?.status === 'CONFIRMED'
              ? '候选人可用新链接申请改期或拒绝本场面试。链接仅限一次，最迟在七天后或开场时失效；重新生成会替换上一份。'
              : '生成后可复制给候选人。回执限本场次使用，最迟在七天后或面试开始时失效。重新生成将替换原链接。'
          "
          type="info"
          show-icon
        />
        <FormItem v-if="link" label="候选人回执链接">
          <Textarea
            :value="link"
            readonly
            @focus="($event.target as HTMLTextAreaElement).select()"
          />
        </FormItem>
      </template>
      <template v-else>
        <p class="mb-3">{{ row?.name ?? row?.title }} · #{{ row?.id }}</p>
        <template v-if="mode === 'APPROVE' && section === 'OFFERS' && row">
          <p>核准发出 Offer 第 {{ row.version }} 版</p>
          <FormItem label="录用条件">{{ row.terms || '未登记' }}</FormItem>
          <FormItem v-if="canViewOfferPay" label="本版定薪区间">
            {{ offerPayText(row) }}
          </FormItem>
        </template>
        <p v-if="mode === 'TIMEOUT'">
          本场已过预约结束时间（北京时间），候选人仍待确认。登记后原回执失效，可从原应聘安排下一场。
        </p>
        <FormItem
          :label="
            ['PASS', 'FAIL'].includes(mode)
              ? '面评记录'
              : needsReason
                ? '办理原因'
                : '备注（选填）'
          "
        >
          <Textarea v-model:value="form.reason" :maxlength="500" />
        </FormItem>
      </template>
    </Form>
  </Modal>
</template>
