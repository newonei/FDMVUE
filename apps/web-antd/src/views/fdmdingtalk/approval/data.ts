import type { VbenFormSchema } from '#/adapter/form';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import dayjs from 'dayjs';

import { APPROVAL_TIME_ZONE, formatApprovalTime } from '#/utils/approval-time';
import { getRangePickerDefaultProps } from '#/utils/rangePickerProps';

const DEFAULT_LOOKBACK_DAYS = 30;

/** 当前用户审批单的搜索条件。 */
export function useGridFormSchema(): VbenFormSchema[] {
  const now = dayjs().tz(APPROVAL_TIME_ZONE);
  const start = now.subtract(DEFAULT_LOOKBACK_DAYS, 'day').startOf('day');

  return [
    {
      fieldName: 'keyword',
      label: '关键词',
      component: 'Input',
      componentProps: {
        allowClear: true,
        maxlength: 100,
        placeholder: '审批标题、流程、发起人或部门',
      },
    },
    {
      fieldName: 'timeRange',
      label: '发起时间',
      component: 'RangePicker',
      componentProps: {
        ...getRangePickerDefaultProps(now),
        allowClear: true,
      },
      defaultValue: [
        formatApprovalTime(start.valueOf()),
        formatApprovalTime(now.valueOf()),
      ],
    },
  ];
}

/** 审批列表字段。 */
export function useGridColumns(): VxeTableGridOptions['columns'] {
  return [
    {
      field: 'title',
      title: '审批单',
      minWidth: 260,
      align: 'left',
      slots: { default: 'approval-title' },
    },
    {
      field: 'templateName',
      title: '审批流程',
      minWidth: 170,
    },
    {
      field: 'originatorUserId',
      title: '发起人',
      minWidth: 150,
      slots: { default: 'originator' },
    },
    {
      field: 'createTime',
      title: '发起时间',
      minWidth: 175,
      formatter: ({ cellValue }) => formatApprovalTime(cellValue),
    },
    {
      field: 'finishTime',
      title: '完成时间',
      minWidth: 175,
      formatter: ({ cellValue }) => formatApprovalTime(cellValue),
    },
    {
      field: 'status',
      title: '审批状态',
      minWidth: 150,
      slots: { default: 'approval-status' },
    },
    {
      field: 'processInstanceId',
      title: '审批实例 ID',
      minWidth: 290,
      showOverflow: 'tooltip',
    },
    {
      title: '操作',
      width: 100,
      fixed: 'right',
      slots: { default: 'actions' },
    },
  ];
}
