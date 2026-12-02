import type { JixiaoApi } from '#/api/fdmperformance';

export function employmentText(snapshot?: JixiaoApi.EmploymentSnapshot) {
  if (!snapshot) return '未记录任职快照';
  const positions = snapshot.positions.map(position =>
    `${position.kind === 'PRIMARY' ? '主岗' : '兼岗'} · ${position.companyName} / ${position.deptName} / ${position.postName}`);
  return `${snapshot.asOf} ｜ ${positions.join('、') || '无已核验的有效任职'}`;
}
