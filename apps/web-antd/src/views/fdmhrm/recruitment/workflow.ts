import type { RecruitingRow, Section } from '#/api/fdmhrm/recruitment';

export const sections: { fields: string[]; key: Section; label: string }[] = [
  {
    key: 'REQUISITIONS',
    label: '用人编制',
    fields: [
      'title',
      'company_id',
      'dept_id',
      'post_id',
      'headcount',
      'target_date',
      'status',
    ],
  },
  {
    key: 'CANDIDATES',
    label: '候选人档案',
    fields: ['name', 'channel', 'contact', 'company_id', 'dept_id', 'remarks'],
  },
  {
    key: 'TALENT',
    label: '授权人才库',
    fields: [
      'name',
      'post_id',
      'tags',
      'next_contact',
      'consent_until',
      'dept_id',
    ],
  },
  {
    key: 'APPLICATIONS',
    label: '应聘流程',
    fields: ['name', 'title', 'post_id', 'dept_id', 'status', 'reason'],
  },
  {
    key: 'INTERVIEWS',
    label: '面试邀约',
    fields: [
      'name',
      'title',
      'round_no',
      'post_id',
      'start_at',
      'end_at',
      'venue',
      'status',
    ],
  },
  {
    key: 'OFFERS',
    label: '录用与 Offer',
    fields: [
      'name',
      'title',
      'version',
      'post_id',
      'valid_until',
      'expected_start_date',
      'status',
    ],
  },
  {
    key: 'ONBOARDING',
    label: '待报到交接',
    fields: [
      'name',
      'dept_id',
      'post_id',
      'offer_id',
      'offer_version',
      'expected_start_date',
      'status',
    ],
  },
  {
    key: 'HISTORY',
    label: '办理记录',
    fields: [
      'subject',
      'subject_id',
      'action',
      'reason',
      'creator',
      'create_time',
    ],
  },
];
export const labels: Record<string, string> = {
  tags: '技能与来源标签',
  next_contact: '下次联系',
  consent_until: '储备授权截止',
  consent_ref: '授权凭证',
  notes: '跟进记录',
  id: '记录编号',
  company_id: '公司',
  dept_id: '部门',
  post_id: '岗位',
  title: '招聘职位',
  headcount: '编制人数',
  target_date: '目标到岗日',
  reason: '原因',
  status: '状态',
  name: '候选人',
  contact: '联系方式',
  channel: '来源渠道',
  remarks: '备注',
  application_id: '应聘编号',
  candidate_id: '候选人编号',
  requisition_id: '职位编号',
  round_no: '轮次',
  interviewer_id: '面试官账号编号',
  start_at: '开始时间',
  end_at: '结束时间',
  venue: '地点或会议链接',
  feedback: '面评记录',
  previous_id: '原场次编号',
  terms: '录用条件',
  version: '版本',
  valid_until: '有效期至',
  expected_start_date: '预计报到日',
  offer_id: 'Offer 编号',
  offer_version: 'Offer 版本',
  subject: '业务类型',
  subject_id: '业务编号',
  action: '办理事项',
  creator: '经办人',
  create_time: '时间',
};
export const statuses: Record<string, string> = {
  DRAFT: '草稿',
  SUBMITTED: '待核准',
  APPROVED: '已核准',
  OPEN: '招聘中',
  CLOSED: '已关闭',
  APPLIED: '已投递',
  INTERVIEWING: '面试中',
  QUALIFIED: '通过面评',
  OFFER: '录用中',
  HIRED: '已录用',
  REJECTED: '未通过',
  WITHDRAWN: '已撤回',
  INVITED: '待确认',
  CONFIRMED: '已确认',
  CHANGE_REQUESTED: '申请改期',
  RESCHEDULED: '已改期',
  ATTENDED: '已到场',
  PASSED: '已通过',
  FAILED: '未通过',
  NO_SHOW: '未到场',
  TIMED_OUT: '超时未确认',
  DECLINED: '已拒绝',
  CANCELLED: '已取消',
  ISSUED: '已核准发出',
  ACCEPTED: '已接受',
  EXPIRED: '已失效',
  ABANDONED: '已放弃报到',
  PENDING: '待报到',
  COMPLETED: '已报到',
  ARRIVED: '已报到',
};
export const verbs: Record<string, string> = {
  EDIT_CANDIDATE: '更正档案',
  RESERVE: '储备与跟进',
  END_RESERVE: '撤回储备同意',
  PANEL: '联合面试官',
  EVIDENCE: '岗位证据',
  EDIT: '修改',
  EDIT_POSITION: '修改',
  SUBMIT: '提交核准',
  APPROVE: '核准',
  RETURN: '退回修改',
  PUBLISH: '开放招聘',
  CLOSE: '关闭职位',
  APPLY: '登记应聘',
  INVITE: '安排面试',
  ISSUE: '起草 Offer',
  WITHDRAW: '撤回',
  RESCHEDULE: '改期',
  LINK: '生成回执链接',
  CONFIRM: '登记确认',
  DECLINE: '登记拒绝',
  CHANGE: '登记改期请求',
  CANCEL: '取消场次',
  ATTEND: '登记到场',
  NO_SHOW: '登记未到',
  TIMEOUT: '登记超时未确认',
  PASS: '面评通过',
  FAIL: '面评未通过',
  ACCEPT: '登记接受',
  EXPIRE: '登记过期',
  ABANDON: '放弃报到',
  ABANDON_REQUISITION: '撤销用人需求',
  CREATE: '新建',
  DRAFT: '起草',
  ISSUE_LINK: '生成回执链接',
  ISSUE_CHANGE_LINK: '生成确认后变更链接',
  DETAIL: '详情',
};
export function recruitingActionLabel(action: string, row?: RecruitingRow) {
  return action === 'LINK' && row?.status === 'CONFIRMED'
    ? '生成变更回执链接'
    : verbs[action];
}

function interviewTime(value: unknown) {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return Number.NaN;
  // The recruitment API returns local interview timestamps in Asia/Shanghai.
  const raw = value.trim().replace(' ', 'T');
  const zoned = /Z$|[+-]\d{2}:?\d{2}$/.test(raw) ? raw : `${raw}+08:00`;
  return Date.parse(zoned);
}
export function availableActions(
  section: Section,
  row: RecruitingRow,
): string[] {
  const state = row.status ?? '';
  switch (section) {
    case 'APPLICATIONS': {
      return (
        (
          {
            APPLIED: ['INVITE', 'WITHDRAW'],
            INTERVIEWING: ['INVITE', 'WITHDRAW'],
            QUALIFIED: ['ISSUE', 'INVITE', 'WITHDRAW'],
          } as Record<string, string[]>
        )[state] ?? []
      );
    }
    case 'CANDIDATES': {
      return ['EDIT_CANDIDATE', 'APPLY'];
    }
    case 'INTERVIEWS': {
      return (
        (
          {
            INVITED: [
              'LINK',
              'CONFIRM',
              'CHANGE',
              'RESCHEDULE',
              'DECLINE',
              'CANCEL',
              ...(interviewTime(row.end_at) <= Date.now() ? ['TIMEOUT'] : []),
            ],
            CONFIRMED: [
              ...(interviewTime(row.start_at) > Date.now()
                ? ['LINK', 'CHANGE', 'DECLINE']
                : []),
              'ATTEND',
              'RESCHEDULE',
              'NO_SHOW',
              'CANCEL',
            ],
            CHANGE_REQUESTED: ['RESCHEDULE', 'CANCEL'],
            ATTENDED: ['PASS', 'FAIL', 'CANCEL'],
          } as Record<string, string[]>
        )[state] ?? []
      );
    }
    case 'OFFERS': {
      return (
        (
          {
            DRAFT: ['APPROVE', 'WITHDRAW', 'EXPIRE'],
            ISSUED: ['ACCEPT', 'DECLINE', 'WITHDRAW', 'EXPIRE'],
            ACCEPTED: ['ABANDON'],
          } as Record<string, string[]>
        )[state] ?? []
      );
    }
    case 'REQUISITIONS': {
      return (
        (
          {
            DRAFT: ['EDIT_POSITION', 'SUBMIT', 'ABANDON_REQUISITION'],
            SUBMITTED: ['APPROVE', 'RETURN', 'ABANDON_REQUISITION'],
            APPROVED: ['PUBLISH', 'RETURN', 'ABANDON_REQUISITION'],
            OPEN: ['CLOSE'],
          } as Record<string, string[]>
        )[state] ?? []
      );
    }
    case 'TALENT': {
      return ['APPLY'];
    }
    default: {
      return [];
    }
  }
}
