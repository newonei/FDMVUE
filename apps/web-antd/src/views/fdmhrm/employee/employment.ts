import type { getHrmDirectoryOptions } from '#/api/fdmhrm/directory';
import type {
  EmployeeDetail,
  EmploymentAssignment,
  EmploymentChange,
} from '#/api/fdmhrm/employee';

export type EmployeeDirectory = Awaited<
  ReturnType<typeof getHrmDirectoryOptions>
>;
export type EmployeeAction = 'BIND' | 'CREATE' | EmploymentChange;
export const changeLabels = {
  TRANSFER: '主岗调动',
  LEAVE: '办理离职',
  REHIRE: '办理返聘',
  ADD_SECONDARY: '增加兼岗',
  END_SECONDARY: '结束兼岗',
} satisfies Record<EmploymentChange, string>;

export function departmentOptions(
  directory: EmployeeDirectory | undefined,
  companyId?: number,
) {
  if (!directory) return [];
  const scopes = directory.scopes.filter(
    (scope) => !companyId || scope.companyId === companyId,
  );
  return directory.departments.filter((dept) =>
    scopes.some(
      (scope) =>
        scope.deptId === null ||
        scope.deptId === undefined ||
        scope.deptId === dept.id,
    ),
  );
}

export function assignmentLabel(assignment: EmploymentAssignment) {
  return [
    assignment.companyName,
    assignment.deptName,
    assignment.postName,
  ].join(' / ');
}

export function bindablePrimary(detail: EmployeeDetail, today: string) {
  const primary = detail.history.filter((row) => row.kind === 'PRIMARY');
  const current = primary.find(
    (row) => row.startDate <= today && (!row.endDate || row.endDate >= today),
  );
  if (current || primary.some((row) => row.startDate <= today)) return current;
  return primary.toSorted((a, b) => a.startDate.localeCompare(b.startDate))[0];
}

export function closableSecondary(
  history: EmploymentAssignment[],
  effectiveDate: string,
) {
  return history.filter(
    (row) =>
      row.kind === 'SECONDARY' &&
      row.startDate < effectiveDate &&
      (!row.endDate || row.endDate >= effectiveDate),
  );
}
