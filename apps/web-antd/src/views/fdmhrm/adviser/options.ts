export const labels = (map: Record<string, string>) =>
  Object.entries(map).map(([value, label]) => ({ value, label }));
export const topics = {
  LEAVE: '请休假',
  ONBOARDING: '入职',
  EXPENSE: '报销',
  ATTENDANCE: '考勤',
  TRAINING: '培训',
};
export const intents = {
  GENERAL: '条款说明',
  ELIGIBILITY: '适用资格',
  PROCESS: '办理流程',
  DEADLINE: '期限',
};
export const competencies = {
  COLLABORATION: '协作',
  COMMUNICATION: '沟通',
  DELIVERY: '交付',
  PROBLEM_SOLVING: '问题解决',
  CUSTOMER_SERVICE: '客户服务',
  QUALITY: '质量',
  PLANNING: '计划',
};
