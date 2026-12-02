<script setup lang="ts">
import type { HrmDirectory, HrmOption } from '#/api/fdmhrm/directory';
import type { PhoneDraft } from '#/api/fdmhrm/interview-phone-drafts';
import type { RenewalRow } from '#/api/fdmhrm/invite-renewal';
import type { RecruitingRow, Section } from '#/api/fdmhrm/recruitment';

import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { useAccess } from '@vben/access';
import {
  Bell,
  BookOpenText,
  History,
  LayoutGrid,
  ListOrdered,
  MailCheck,
  SquareCheckBig,
  UserRoundPen,
} from '@vben/icons';

import {
  Alert,
  Button,
  Descriptions,
  DescriptionsItem,
  InputSearch,
  Modal,
  Pagination,
  Select,
  Space,
  Table,
  Tag,
} from 'ant-design-vue';

import { getHrmDirectoryOptions } from '#/api/fdmhrm/directory';
import { getRecruitingPage } from '#/api/fdmhrm/recruitment';

import HrmWorkspace from '../shared/HrmWorkspace.vue';
import CandidateDossier from './CandidateDossier.vue';
import CandidateExchangePanel from './CandidateExchangePanel.vue';
import InterviewDelivery from './InterviewDelivery.vue';
import InterviewPhoneDrafts from './InterviewPhoneDrafts.vue';
import InviteRenewalInbox from './InviteRenewalInbox.vue';
import InviteTemplates from './InviteTemplates.vue';
import { offerPayText } from './offer-pay-range';
import PanelReminderInbox from './PanelReminderInbox.vue';
import RecheckInbox from './RecheckInbox.vue';
import RecruitmentEditor from './RecruitmentEditor.vue';
import RequisitionFunding from './RequisitionFunding.vue';
import TalentPanel from './TalentPanel.vue';
import {
  availableActions,
  labels,
  recruitingActionLabel,
  sections,
  statuses,
  verbs,
} from './workflow';

defineOptions({ name: 'FdmHrmRecruitment' });
const { hasAccessByCodes } = useAccess();
const router = useRouter();
const assessmentRoute = computed(() =>
  router
    .getRoutes()
    .find(
      (r) => r.name === 'FdmHrmAssessment' || r.path === '/renshi/assessment',
    ),
);
const extra = ref('');
const exchangeOpen = ref(false);
const phoneApplication = ref<RecruitingRow>();
const phoneDraft = ref<PhoneDraft>();
const fundingId = ref<number>();
const inviteTemplatesOpen = ref(false);
const canReadRecruitment = computed(() =>
  hasAccessByCodes(['fdmhrm:recruitment:query']),
);
const canResolvePanel = computed(() =>
  hasAccessByCodes(['fdmhrm:recruitment:panel-review']),
);
const manage = computed(() => hasAccessByCodes(['fdmhrm:recruitment:manage']));
const canViewOfferPay = computed(
  () => manage.value && canReadRecruitment.value,
);
watch(
  manage,
  (granted) => {
    if (!granted) {
      fundingId.value = undefined;
      clearPhoneDraft();
    }
  },
  { flush: 'sync' },
);
const canRecheck = computed(
  () => manage.value && hasAccessByCodes(['fdmhrm:recruitment:query']),
);
const showPanelTodos = ref(false);
const showRechecks = ref(false);
const renewalRevision = ref(0);
const showRenewals = ref(false);
watch(
  canRecheck,
  (ok) => {
    if (!ok) {
      showRechecks.value = false;
      showRenewals.value = false;
    }
  },
  { flush: 'sync' },
);
const directory = ref<HrmDirectory>({
  companies: [],
  departments: [],
  posts: [],
  scopes: [],
});
const company = ref<number>();
const dept = ref<number>();
const page = ref(1);
const section = ref<Section>('REQUISITIONS');
const total = ref(0);
const sectionIcons = {
  REQUISITIONS: LayoutGrid,
  CANDIDATES: UserRoundPen,
  TALENT: BookOpenText,
  APPLICATIONS: ListOrdered,
  INTERVIEWS: Bell,
  OFFERS: MailCheck,
  ONBOARDING: SquareCheckBig,
  HISTORY: History,
};
const busy = ref(false);
const dirError = ref(false);
const error = ref('');
const rows = ref<RecruitingRow[]>([]);
const search = ref('');
const term = ref('');
const current = ref<RecruitingRow>();
const mode = ref('');
const showDetail = ref(false);
const option = (o: HrmOption) => ({ value: o.id, label: o.name });
const departments = computed(() =>
  company.value
    ? directory.value.departments.filter((d) =>
        directory.value.scopes.some(
          (s) =>
            s.companyId === company.value &&
            (s.deptId === null || s.deptId === d.id),
        ),
      )
    : directory.value.departments,
);
const columns = computed(() => {
  const fields = sections.find((s) => s.key === section.value)?.fields ?? [];
  return [
    ...fields.map((f) => ({ title: labels[f], key: f, dataIndex: f })),
    { title: '操作', key: 'actions', dataIndex: 'actions' },
  ];
});
let generation = 0;
async function load() {
  const currentGeneration = ++generation;
  busy.value = true;
  error.value = '';
  rows.value = [];
  try {
    const result = await getRecruitingPage({
      section: section.value,
      pageNo: page.value,
      pageSize: 20,
      companyId: company.value,
      deptId: dept.value,
      keyword: search.value,
    });
    if (currentGeneration === generation) {
      rows.value = result.list;
      total.value = result.total;
    }
  } catch {
    if (currentGeneration === generation) {
      error.value = '招聘记录加载失败，请重试。';
      total.value = 0;
    }
  } finally {
    if (currentGeneration === generation) busy.value = false;
  }
}
async function loadDirectory() {
  try {
    directory.value = await getHrmDirectoryOptions();
    dirError.value = false;
  } catch {
    dirError.value = true;
  }
}
watch(
  [section, company, dept],
  () => {
    exchangeOpen.value = false;
    clearPhoneDraft();
    if (extra.value === 'panel') extra.value = '';
  },
  { flush: 'sync' },
);
watch([section, company, dept, search], () => {
  fundingId.value = undefined;
  if (page.value === 1) void load();
  else page.value = 1;
});
watch(page, () => void load());
onMounted(() => {
  void load();
  void loadDirectory();
});
function open(action: string, row?: RecruitingRow) {
  phoneDraft.value = undefined;
  current.value = row;
  if (action === 'DETAIL') showDetail.value = true;
  else mode.value = action;
}
function clearPhoneDraft() {
  phoneApplication.value = undefined;
  if (phoneDraft.value) mode.value = '';
  phoneDraft.value = undefined;
}
function scheduleDraft(draft: PhoneDraft) {
  const application = phoneApplication.value;
  if (!manage.value || !application) return;
  phoneApplication.value = undefined;
  open('INVITE', application);
  phoneDraft.value = draft;
}
function rescheduleRenewal(row: RenewalRow) {
  open('RESCHEDULE', {
    id: row.interviewId,
    application_id: row.applicationId,
    company_id: row.companyId,
    dept_id: row.deptId,
    name: row.candidateName,
    status: 'INVITED',
  });
}
function cell(row: RecruitingRow, key: string) {
  const value = row[key];
  if (value === null || value === undefined || value === '') return '—';
  const sets: Record<string, HrmOption[]> = {
    company_id: directory.value.companies,
    dept_id: directory.value.departments,
    post_id: directory.value.posts,
  };
  if (sets[key])
    return sets[key].find((o) => o.id === Number(value))?.name ?? `#${value}`;
  if (key === 'status') return statuses[String(value)] ?? value;
  if (key === 'action') return verbs[String(value)] ?? value;
  if (key === 'subject')
    return (
      (
        {
          REQUISITION: '用人申请',
          CANDIDATE: '候选人',
          APPLICATION: '应聘',
          INTERVIEW: '面试',
          OFFER: 'Offer',
        } as Record<string, string>
      )[value] ?? value
    );
  if (key === 'creator' && value === 'candidate') return '候选人回执';
  if (
    [
      'consent_until',
      'create_time',
      'end_at',
      'expected_start_date',
      'next_contact',
      'start_at',
      'target_date',
      'valid_until',
    ].includes(key)
  ) {
    if (typeof value === 'number')
      return new Intl.DateTimeFormat('sv-SE', {
        dateStyle: 'short',
        timeStyle:
          key.endsWith('_at') || key === 'create_time' ? 'short' : undefined,
        timeZone: 'Asia/Shanghai',
      }).format(value);
    return String(value).replace('T', ' ').replace(/\.0+$/, '');
  }
  return value;
}
</script>
<template>
  <HrmWorkspace section="人才获取" title="招聘管理">
    <template #tools>
      <Button
        v-if="manage && section === 'REQUISITIONS'"
        type="primary"
        @click="open('NEW_POSITION')"
      >
        新建用人申请
      </Button>
      <Button
        v-if="manage && section === 'CANDIDATES'"
        type="primary"
        @click="open('NEW_CANDIDATE')"
      >
        登记候选人
      </Button>
    </template>
    <section class="hrm-panel recruiting-panel">
      <Alert
        v-if="dirError"
        type="warning"
        message="组织目录加载失败"
        class="mb-3"
        show-icon
      >
        <template #action>
          <Button size="small" @click="loadDirectory">重试</Button>
        </template>
      </Alert>
      <nav class="recruiting-nav" aria-label="招聘业务队列">
        <button
          v-for="item in sections"
          :key="item.key"
          type="button"
          :aria-pressed="section === item.key"
          @click="section = item.key"
        >
          <component
            :is="sectionIcons[item.key]"
            :size="19"
            aria-hidden="true"
          />
          {{ item.label }}
        </button>
      </nav>
      <details v-if="canReadRecruitment" class="hrm-details">
        <summary>面试邀约与跟进工具</summary>
        <div class="hrm-actions">
          <Button v-if="canRecheck" @click="showRechecks = !showRechecks">
            我的面试补核
          </Button>
          <Button @click="inviteTemplatesOpen = true">面试邀约模板</Button>
          <Button v-if="canRecheck" @click="showRenewals = !showRenewals">
            重新邀约申请
          </Button>
          <Button @click="showPanelTodos = !showPanelTodos">
            我的面评催办
          </Button>
        </div>
      </details>
      <InviteTemplates
        v-if="inviteTemplatesOpen && canReadRecruitment"
        :directory="directory"
        :manage="manage"
        :company="company"
        :department="dept"
        @close="inviteTemplatesOpen = false"
      />

      <InviteRenewalInbox
        v-if="canRecheck && showRenewals"
        :company-id="company"
        :dept-id="dept"
        :revision="renewalRevision"
        @reschedule="rescheduleRenewal"
      />

      <PanelReminderInbox v-if="canReadRecruitment && showPanelTodos" />
      <RecheckInbox
        v-if="canRecheck && showRechecks"
        @close="showRechecks = false"
      />

      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Space wrap>
          <Select
            v-model:value="company"
            allow-clear
            placeholder="全部公司"
            style="min-width: 140px"
            :options="directory.companies.map(option)"
            @change="dept = undefined"
          />
          <Select
            v-model:value="dept"
            show-search
            allow-clear
            option-filter-prop="label"
            placeholder="全部部门"
            style="min-width: 155px"
            :options="departments.map(option)"
          />
          <InputSearch
            v-model:value="term"
            placeholder="搜索当前记录"
            allow-clear
            @search="search = term.trim()"
          />
        </Space>
        <Space v-if="section === 'CANDIDATES' && canReadRecruitment && manage">
          <span v-if="!company || !dept">选择公司及部门后可导入导出候选目录。</span>
          <Button
            :disabled="!company || !dept || busy || !!error"
            @click="exchangeOpen = true"
          >
            候选目录导入导出
          </Button>
        </Space>
      </div>
      <div class="hrm-list-heading">
        <h2>{{ sections.find((item) => item.key === section)?.label }}</h2>
        <span v-if="!busy && !error" class="hrm-record-count">共 {{ total }} 条记录</span>
      </div>
      <CandidateExchangePanel
        v-if="
          exchangeOpen &&
          section === 'CANDIDATES' &&
          canReadRecruitment &&
          manage &&
          company &&
          dept
        "
        :key="[company, dept, page, search].join('/')"
        :company-id="company"
        :dept-id="dept"
        :ids="rows.map((r) => r.id)"
        :page="page"
        :total="total"
        :scope-label="`${
          directory.companies.find((c) => c.id === company)?.name ||
          `#${company}`
        } / ${
          directory.departments.find((d) => d.id === dept)?.name || `#${dept}`
        }`"
        @close="exchangeOpen = false"
        @imported="load"
      />
      <Alert v-if="error" type="error" :message="error" show-icon>
        <template #action>
          <Button size="small" @click="load">重试</Button>
        </template>
      </Alert>
      <Table
        :data-source="rows"
        :columns="columns"
        :loading="busy"
        row-key="id"
        :pagination="false"
        size="middle"
        :scroll="{ x: 'max-content' }"
      >
        <template #emptyText>
          <div v-if="!busy && !error" class="hrm-list-empty">
            <strong>暂无{{
                sections.find((item) => item.key === section)?.label
              }}记录</strong>
            <span v-if="company || dept || search">可调整公司、部门或搜索条件。</span>
            <span v-else-if="section === 'REQUISITIONS' && manage">从「新建用人申请」登记招聘岗位与计划人数。</span>
          </div>
        </template>
        <template #bodyCell="{ column, record }">
          <Space v-if="column.key === 'actions'" :size="4">
            <Button
              type="link"
              size="small"
              @click="open('DETAIL', record as RecruitingRow)"
            >
              详情
            </Button>
            <Button
              v-if="section === 'TALENT'"
              type="link"
              size="small"
              @click="
                current = record as RecruitingRow;
                extra = 'dossier';
              "
            >
              简历与同人记录
            </Button>
            <Button
              v-if="section === 'TALENT' && !manage"
              type="link"
              size="small"
              @click="
                current = record as RecruitingRow;
                extra = 'reserve';
              "
            >
              查看储备与跟进
            </Button>
            <template v-if="manage">
              <Button
                v-if="section === 'APPLICATIONS'"
                type="link"
                size="small"
                @click="phoneApplication = record as RecruitingRow"
              >
                电话邀约拟稿
              </Button>
              <Button
                v-if="section === 'REQUISITIONS'"
                size="small"
                type="link"
                @click="fundingId = Number(record.id)"
              >
                编制与预算
              </Button>
              <Button
                v-if="section === 'CANDIDATES' || section === 'TALENT'"
                type="link"
                size="small"
                @click="
                  current = record as RecruitingRow;
                  extra = 'reserve';
                "
              >
                储备与跟进
              </Button>
              <Button
                v-for="action in availableActions(
                  section,
                  record as RecruitingRow,
                )"
                :key="action"
                type="link"
                size="small"
                @click="open(action, record as RecruitingRow)"
              >
                {{ recruitingActionLabel(action, record as RecruitingRow) }}
              </Button>
            </template>
            <Button
              v-if="section === 'INTERVIEWS'"
              type="link"
              size="small"
              @click="
                current = record as RecruitingRow;
                extra = 'panel';
              "
            >
              面试官与岗位证据
            </Button>
            <Button
              v-if="section === 'INTERVIEWS'"
              type="link"
              size="small"
              @click="
                current = record as RecruitingRow;
                extra = 'delivery';
              "
            >
              时区与交付
            </Button>
            <Button
              v-if="section === 'APPLICATIONS' && assessmentRoute"
              type="link"
              size="small"
              @click="
                router.push({
                  path: assessmentRoute.path,
                  query: { applicationId: String(record.id) },
                })
              "
            >
              岗位测评
            </Button>
          </Space>
          <Tag v-else-if="column.key === 'status'">
            {{ cell(record as RecruitingRow, 'status') }}
          </Tag>
          <template v-else>
            {{ cell(record as RecruitingRow, String(column.key)) }}
          </template>
        </template>
      </Table>
      <Pagination
        v-model:current="page"
        class="mt-4 text-right"
        :total="total"
        :page-size="20"
        :show-size-changer="false"
        :show-total="(count) => `共 ${count} 条`"
      />
    </section>
    <RecruitmentEditor
      :open="!!mode"
      :mode="mode"
      :section="section"
      :row="current"
      :company="company"
      :dept="dept"
      :can-view-offer-pay="canViewOfferPay"
      :phone-draft="phoneDraft"
      :directory="directory"
      @close="
        mode = '';
        clearPhoneDraft();
      "
      @saved="
        mode = '';
        clearPhoneDraft();
        renewalRevision++;
        load();
      "
    />
    <InterviewPhoneDrafts
      v-if="manage && phoneApplication"
      :application="phoneApplication.id"
      :active="
        ['APPLIED', 'INTERVIEWING', 'QUALIFIED'].includes(
          phoneApplication.status ?? '',
        )
      "
      @close="clearPhoneDraft"
      @schedule="scheduleDraft"
    />
    <RequisitionFunding
      v-if="fundingId && manage"
      :id="fundingId"
      @close="fundingId = undefined"
      @saved="load"
    />
    <CandidateDossier
      v-if="extra === 'dossier' && current"
      :candidate="Number(current.candidate_id)"
      :name="current.name"
      :manage="manage"
      @close="extra = ''"
    />
    <InterviewDelivery
      v-if="extra === 'delivery' && current"
      :id="Number(current.id)"
      :manage="manage"
      @close="extra = ''"
    />
    <TalentPanel
      v-if="
        extra &&
        extra !== 'dossier' &&
        extra !== 'delivery' &&
        current &&
        (extra !== 'panel' || canReadRecruitment)
      "
      :key="
        [
          extra,
          current.id,
          current.status,
          manage,
          canResolvePanel,
          company,
          dept,
        ].join('-')
      "
      :mode="extra"
      :row="current"
      :directory="directory"
      :manage="manage"
      @close="extra = ''"
      @saved="load"
    />
    <Modal v-model:open="showDetail" title="记录详情" :footer="null">
      <Descriptions v-if="current" :column="1" size="small">
        <template
          v-for="key in Object.keys(current).filter(
            (key) => !key.startsWith('pay_'),
          )"
          :key="key"
        >
          <DescriptionsItem :label="labels[key] ?? key">
            {{ cell(current, key) }}
          </DescriptionsItem>
          <DescriptionsItem
            v-if="key === 'terms' && section === 'OFFERS' && canViewOfferPay"
            label="本版定薪区间"
          >
            {{ offerPayText(current) }}
          </DescriptionsItem>
        </template>
      </Descriptions>
    </Modal>
  </HrmWorkspace>
</template>
