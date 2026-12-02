export function formatEmployeePosts(
  postIds: null | ReadonlyArray<number | string> | undefined,
  names?: ReadonlyMap<string, string>,
): string {
  if (!postIds?.length) return '未设置';
  return postIds
    .map((id) => {
      const name = names?.get(String(id));
      if (name) return name;
      return names
        ? `岗位 #${id}（已停用或未收录）`
        : `岗位 #${id}（名称未加载）`;
    })
    .join('、');
}
