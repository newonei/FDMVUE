import type { RecruitingRow } from '#/api/fdmhrm/recruitment';

import { describe, expect, it, vi } from 'vitest';

import { availableActions, recruitingActionLabel, sections } from './workflow';

const row = (status: string): RecruitingRow => ({
  id: 10,
  company_id: 5,
  dept_id: 6,
  status,
});

describe('招聘操作入口', () => {
  it('为未来已确认场次提供变更链接与现场回执，已开场仍按到场结果办理', () => {
    for (const start_at of [Date.now() + 86_400_000, '2099-05-01 10:30:00']) {
      const confirmed = { ...row('CONFIRMED'), start_at };
      const actions = availableActions('INTERVIEWS', confirmed);
      expect(actions).toEqual(
        expect.arrayContaining(['LINK', 'CHANGE', 'DECLINE', 'RESCHEDULE']),
      );
      expect(actions).not.toContain('CONFIRM');
      expect(recruitingActionLabel('LINK', confirmed)).toBe('生成变更回执链接');
    }
    const past = availableActions('INTERVIEWS', {
      ...row('CONFIRMED'),
      start_at: Date.now() - 1,
    });
    expect(past).toContain('ATTEND');
    for (const action of ['LINK', 'CHANGE', 'DECLINE'])
      expect(past).not.toContain(action);
    expect(
      availableActions('INTERVIEWS', row('CHANGE_REQUESTED')),
    ).not.toContain('LINK');
  });
  it('仅北京时间预约结束后才提供待确认场次的超时登记', () => {
    const clock = vi
      .spyOn(Date, 'now')
      .mockReturnValue(Date.parse('2026-12-02T02:00:00Z'));
    try {
      const actions = (status: string, end_at?: string) =>
        availableActions('INTERVIEWS', { ...row(status), end_at });
      expect(actions('INVITED', '2026-12-02 10:00:00')).toContain('TIMEOUT');
      expect(actions('INVITED', '2026-12-02 10:00:01')).not.toContain(
        'TIMEOUT',
      );
      expect(actions('INVITED')).not.toContain('TIMEOUT');
      expect(actions('CONFIRMED', '2026-12-02 09:00:00')).not.toContain(
        'TIMEOUT',
      );
      expect(actions('TIMED_OUT')).toEqual([]);
      expect(recruitingActionLabel('TIMEOUT')).toBe('登记超时未确认');
    } finally {
      clock.mockRestore();
    }
  });
  it('人才储备与候选档案都能发起投岗，岗位贯穿应聘、面试、Offer 和待报到', () => {
    expect(availableActions('CANDIDATES', row(''))).toContain('APPLY');
    expect(availableActions('TALENT', row('ACTIVE'))).toContain('APPLY');
    for (const key of [
      'REQUISITIONS',
      'APPLICATIONS',
      'INTERVIEWS',
      'OFFERS',
      'ONBOARDING',
    ]) {
      expect(sections.find((s) => s.key === key)?.fields).toContain('post_id');
    }
  });
  it('面评完成才能起草 Offer，发出后才能登记接受', () => {
    expect(availableActions('APPLICATIONS', row('INTERVIEWING'))).not.toContain(
      'ISSUE',
    );
    expect(availableActions('APPLICATIONS', row('QUALIFIED'))).toContain(
      'ISSUE',
    );
    expect(availableActions('INTERVIEWS', row('CONFIRMED'))).toContain(
      'ATTEND',
    );
    expect(availableActions('INTERVIEWS', row('ATTENDED'))).toContain('PASS');
    expect(availableActions('OFFERS', row('DRAFT'))).not.toContain('ACCEPT');
    expect(availableActions('OFFERS', row('ISSUED'))).toContain('ACCEPT');
    expect(availableActions('OFFERS', row('ACCEPTED'))).toEqual(['ABANDON']);
  });
});
