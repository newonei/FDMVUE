import { requestClient } from '#/api/request';
export type TodoKind = 'CASE' | 'REQUEST';
export interface InternalTodo {
  enabled: boolean;
  open: boolean;
  status: 'DONE' | 'FAILED' | 'NONE' | 'OPEN' | 'QUEUED';
  executorId?: number;
  handlers: { id: number; name: string }[];
}
export const getInternalTodo = (kind: TodoKind, id: number, keyword = '') =>
  requestClient.get<InternalTodo>(`/fdmhrm/internal-todo/${kind}/${id}`, {
    params: { keyword },
  });
export const syncInternalTodo = (
  kind: TodoKind,
  id: number,
  executor?: number,
) =>
  requestClient.post<InternalTodo>(
    `/fdmhrm/internal-todo/${kind}/${id}`,
    undefined,
    { params: { executor } },
  );
